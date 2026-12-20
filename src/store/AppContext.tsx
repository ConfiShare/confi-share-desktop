import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type { CdcContainer, ConfiDocument, ModalState, DocumentStatus } from '../types';
import { ACCESS_MESSAGES, AccessError, classifyAccessError, type AccessErrorKind } from '../services/drmService';
import {
  checkDocumentStatus,
  collectOfflineTokenWithOtp,
  getBlockedMessage,
  localOfflineState,
  openProtectedDocument,
  readCdcDocId,
  readCdcOffline,
  syncOnline,
} from '../services/documentAccess';
import { type AccountRef, accountRefFor, offlineStore } from '../services/offlineAccess';
import { useAuth } from './authContext';

export type ActiveView = 'home' | 'document' | 'settings' | 'tracking';

export interface OpenDocumentResult {
  /** /offline-token wants the email code before the doc can work offline. */
  offlineOtpEmail?: string;
}

interface AppContextValue {
  documents: ConfiDocument[];
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  filteredDocuments: ConfiDocument[];
  modal: ModalState;
  openModal: (state: ModalState) => void;
  closeModal: () => void;
  addDocument: (doc: ConfiDocument) => Promise<void>;
  removeDocument: (id: string) => Promise<void>;
  clearAllDocuments: () => Promise<void>;
  getDocumentById: (id: string) => ConfiDocument | undefined;
  activeView: ActiveView;
  activeDocumentId: string | null;
  navigateTo: (view: ActiveView, docId?: string) => void;
  /** The single open flow (openProtectedDocument) for every entry point. */
  openDocument: (docId: string, passKey: string, options?: { otp?: string }) => Promise<OpenDocumentResult>;
  /** Email-code step for POST /drm/:docId/offline-token. */
  completeOfflineOtp: (docId: string, otp?: string) => Promise<void>;
  /** Blocklist message for this list entry, if it may not be opened. */
  getBlockedNotice: (docId: string) => Promise<string | null>;
  /** Saved pass key for this list entry (signed-in account only). */
  getSavedPassKey: (docId: string) => Promise<string | null>;
}

const AppContext = createContext<AppContextValue | null>(null);

const NOTICE_TITLES: Partial<Record<AccessErrorKind, string>> = {
  document_expired: 'Document expired',
  recipient_expired: 'Access ended',
  recipient_revoked: 'Access removed',
  document_revoked: 'Document revoked',
  not_a_recipient: 'Not shared with you',
};

/** Re-check (activate) an offline-opened document this often while it is open. */
const ONLINE_RECHECK_MS = 60_000;
const OFFLINE_EXPIRY_CHECK_MS = 15_000;
/** How often closed documents' statuses are re-checked with the server. */
const STATUS_REFRESH_MS = 3 * 60_000;

function base64ToBlobUrl(base64: string, mime: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

function isoOrNull(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toISOString();
}

/** The stored .cdc is the source of truth (documents.json keeps no token). */
async function loadContainer(doc: ConfiDocument): Promise<CdcContainer> {
  if (doc.localPath && window.drmApi) {
    try {
      const bytes = await window.drmApi.readLocalFile(doc.localPath);
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as CdcContainer;
      if (parsed && typeof parsed === 'object' && parsed.meta) return parsed;
    } catch (error) {
      console.warn('Could not read the stored .cdc, using the cached container:', error);
    }
  }
  if (!doc.cdcContainer) throw new AccessError('failed', 'Document not found or not a protected file');
  return doc.cdcContainer;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [documents, setDocuments] = useState<ConfiDocument[]>([]);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<ModalState>({ type: null });
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);

  const { user } = useAuth();
  const userId = user?.id;
  const userEmail = user?.email;
  const account = useMemo<AccountRef | null>(
    () => (userEmail ? accountRefFor({ id: userId, email: userEmail }) : null),
    [userId, userEmail]
  );

  // Refs so async flows always see the latest state.
  const documentsRef = useRef(documents);
  documentsRef.current = documents;
  const accountRef = useRef(account);
  accountRef.current = account;
  const activeDocumentIdRef = useRef(activeDocumentId);
  activeDocumentIdRef.current = activeDocumentId;

  const isInitialized = useRef(false);

  // Load documents from disk on mount
  useEffect(() => {
    if (isInitialized.current) return;
    isInitialized.current = true;

    async function loadDocs() {
      try {
        if (!window.drmApi) return;
        const storedDocs = await window.drmApi.loadList();
        // Reset transient fields
        const hydrated = storedDocs.map((d) => {
          const doc = { ...(d as ConfiDocument & { expiresAt?: unknown }) };
          delete doc.expiresAt; // old builds saved a (fake) expiry in plain JSON
          return {
            ...doc,
            fileObject: undefined,
            fileUrl: undefined,
            viewMode: undefined,
            offlineUntil: undefined,
            isLocked: true, // Always start locked as per user request
          } as ConfiDocument;
        });
        setDocuments(hydrated);
        setDocumentsLoaded(true);
      } catch (error) {
        console.error('Failed to load documents:', error);
      }
    }
    loadDocs();
  }, []);

  // Save documents to disk whenever they change
  useEffect(() => {
    if (window.drmApi && documentsLoaded) {
      const toSave = documents.map((doc) => {
        const serializableDoc: Partial<ConfiDocument> = { ...doc };
        delete serializableDoc.fileUrl;
        delete serializableDoc.fileObject;
        // Access state lives only in the secure store.
        delete serializableDoc.viewMode;
        delete serializableDoc.offlineUntil;
        if (serializableDoc.cdcContainer) {
          // A protected document's real access code must never enter documents.json,
          // and neither may its offline token (the stored .cdc keeps it).
          delete serializableDoc.accessCode;
          const container = { ...serializableDoc.cdcContainer };
          delete container.offline;
          serializableDoc.cdcContainer = container as CdcContainer;
        }
        return serializableDoc;
      });
      window.drmApi.saveList(toSave).catch((error) => console.error('Failed to save documents:', error));
    }
  }, [documents, documentsLoaded]);

  const filteredDocuments = searchQuery.trim()
    ? documents.filter((d) =>
        d.name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : documents;

  const navigateTo = useCallback((view: ActiveView, docId?: string) => {
    setActiveView(view);
    setActiveDocumentId(docId ?? null);
  }, []);

  const openModal = useCallback((state: ModalState) => {
    setModal(state);
  }, []);

  const closeModal = useCallback(() => {
    setModal({ type: null });
  }, []);

  const addDocument = useCallback(async (doc: ConfiDocument) => {
    const finalDoc = { ...doc };

    // If it has a fileObject, save it locally
    if (doc.fileObject && window.drmApi) {
      try {
        const buffer = await doc.fileObject.arrayBuffer();
        const localPath = await window.drmApi.saveFileLocally(doc.id, doc.name, buffer);
        finalDoc.localPath = localPath;
      } catch (e) {
        console.error('Failed to save file locally:', e);
        throw e;
      }
    }

    setDocuments((prev) => {
      const newList = [...prev, finalDoc];
      return newList;
    });
  }, []);

  /** Closes a document: drops its decrypted copy from memory. */
  const lockDocuments = useCallback((predicate: (doc: ConfiDocument) => boolean) => {
    const current = activeDocumentIdRef.current;
    if (current && documentsRef.current.some((d) => d.id === current && predicate(d))) {
      setActiveView('home');
      setActiveDocumentId(null);
    }
    setDocuments((prev) =>
      prev.map((doc) => {
        if (!doc.cdcContainer || !predicate(doc)) return doc;
        if (doc.fileUrl?.startsWith('blob:')) URL.revokeObjectURL(doc.fileUrl);
        return { ...doc, fileUrl: undefined, isLocked: true, accessCode: '', viewMode: undefined };
      })
    );
  }, []);

  /** Old builds kept the token / content key / pass key outside the account namespace. */
  const removeLegacySecureData = useCallback(async (ids: Array<string | undefined>) => {
    if (!window.drmApi) return;
    await Promise.all(
      ids.filter(Boolean).map((id) =>
        window.drmApi.removeDocData(id!).catch((error) => console.error('Failed to remove legacy data:', error))
      )
    );
  }, []);

  /**
   * Section 4, "delete the local copy": close, delete token / expiry dates /
   * pass key, decrypted content, the app's stored .cdc; blocklist the docId and
   * drop it from the list. Files outside the app's data folder are never touched
   * (deleteLocalFile only deletes inside stored_docs).
   */
  const purgeDocument = useCallback(
    async (
      localId: string,
      realDocId: string | undefined,
      notice: { title: string; message: string },
      options: { showNotice?: boolean } = {}
    ) => {
      const targets = documentsRef.current.filter(
        (d) => d.id === localId || (realDocId && d.realDocId === realDocId)
      );
      const targetIds = new Set(targets.map((d) => d.id));

      // 1. Close the viewer first, and let React unmount it before deleting.
      lockDocuments((d) => targetIds.has(d.id));
      await new Promise((resolve) => setTimeout(resolve, 0));

      // 5 (part). Remove from the recent files list.
      setDocuments((prev) => prev.filter((d) => !targetIds.has(d.id)));

      const acct = accountRef.current;
      try {
        if (acct && realDocId) {
          // 2. Token, offlineExpiresAt, expiresAt, saved pass key.
          await offlineStore.clearDoc(acct, realDocId);
          // 5. Blocklist with the message shown.
          await offlineStore.block(acct, realDocId, notice.message);
        }
        await removeLegacySecureData([realDocId, ...targets.map((d) => d.id)]);
        // 4. The app's own stored copy of the .cdc.
        await Promise.all(
          targets
            .filter((d) => d.localPath)
            .map((d) => window.drmApi?.deleteLocalFile(d.localPath!).catch(() => false))
        );
      } catch (error) {
        console.error('Failed to delete the local copy:', error);
      }

      if (options.showNotice !== false) setModal({ type: 'access_notice', notice });
    },
    [lockDocuments, removeLegacySecureData]
  );

  /** Applies the "Then" column of the refusal table. */
  const applyRefusal = useCallback(
    async (doc: ConfiDocument, err: AccessError, realDocId: string | undefined) => {
      if (err.action === 'delete') {
        await purgeDocument(doc.id, realDocId, { title: NOTICE_TITLES[err.kind] ?? 'Access ended', message: err.message });
      } else if (err.action === 'forget_token') {
        const acct = accountRef.current;
        if (acct && realDocId) await offlineStore.forgetToken(acct, realDocId).catch(() => undefined);
      }
    },
    [purgeDocument]
  );

  /**
   * Removes an imported document from this device: the list entry, the stored
   * file, and its saved passkey / offline token. It does not touch the sender's
   * copy or anything on the server.
   */
  const removeDocument = useCallback(async (id: string) => {
    const doc = documents.find((d) => d.id === id);

    setDocuments((prev) => prev.filter((d) => d.id !== id));
    if (activeDocumentId === id) {
      setActiveView('home');
      setActiveDocumentId(null);
    }
    if (!doc) return;

    if (doc.fileUrl?.startsWith('blob:')) URL.revokeObjectURL(doc.fileUrl);

    if (window.drmApi) {
      try {
        if (doc.localPath) await window.drmApi.deleteLocalFile(doc.localPath);
        await window.drmApi.removeDocData(doc.id);
        // Another import of the same document still needs its saved passkey/token.
        const realIdStillUsed =
          doc.realDocId && documents.some((d) => d.id !== id && d.realDocId === doc.realDocId);
        if (doc.realDocId && !realIdStillUsed) {
          await window.drmApi.removeDocData(doc.realDocId);
          if (account) await offlineStore.clearDoc(account, doc.realDocId);
        }
      } catch (error) {
        console.error('Failed to clean up removed document:', error);
      }
    }
  }, [documents, activeDocumentId, account]);

  /** Removes every imported document from this device (same cleanup as removeDocument). */
  const clearAllDocuments = useCallback(async () => {
    const toClear = documents;
    setDocuments([]);
    if (activeView === 'document') {
      setActiveView('home');
      setActiveDocumentId(null);
    }

    for (const doc of toClear) {
      if (doc.fileUrl?.startsWith('blob:')) URL.revokeObjectURL(doc.fileUrl);
    }
    if (!window.drmApi) return;

    const secureIds = new Set<string>();
    for (const doc of toClear) {
      secureIds.add(doc.id);
      if (doc.realDocId) secureIds.add(doc.realDocId);
    }
    await Promise.all([
      ...toClear
        .filter((doc) => doc.localPath)
        .map((doc) =>
          window.drmApi.deleteLocalFile(doc.localPath!).catch((error) => {
            console.error('Failed to delete local file:', error);
          })
        ),
      ...[...secureIds].map((id) =>
        window.drmApi.removeDocData(id).catch((error) => {
          console.error('Failed to remove saved document data:', error);
        })
      ),
      ...(account
        ? toClear
            .filter((doc) => doc.realDocId)
            .map((doc) => offlineStore.clearDoc(account, doc.realDocId!).catch(() => undefined))
        : []),
    ]);
  }, [documents, activeView, account]);

  const getDocumentById = useCallback(
    (id: string) => documents.find((d) => d.id === id),
    [documents]
  );

  // Sign-out / account switch: close everything and drop decrypted copies.
  // (Tokens are cleared by AuthProvider.logout; a 401 keeps them so the
  // user can still sign in again and keep their offline access.)
  const previousAccountKey = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const key = account?.key ?? null;
    if (previousAccountKey.current !== undefined && previousAccountKey.current !== key) {
      lockDocuments(() => true);
      setModal({ type: null });
    }
    previousAccountKey.current = key;
  }, [account, lockDocuments]);

  // -------------------------------------------------------------------------
  // Automatic list statuses. While online, every closed document is checked
  // with the server (checkDocumentStatus → /offline-token): revoked / expired
  // ones are removed with the brief's cleanup, new offline windows are picked
  // up. Offline, statuses come from the locally held token.
  // Runs at start, on reconnect / disconnect, after imports, and on a timer.
  // -------------------------------------------------------------------------
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const statusRefreshRunning = useRef(false);
  const statusRefreshAgain = useRef(false);
  /** Docs whose check asked for the email code: don't email again this session. */
  const otpPendingDocIds = useRef(new Set<string>());

  const refreshAccessStatuses = useCallback(async () => {
    if (statusRefreshRunning.current) {
      statusRefreshAgain.current = true;
      return;
    }
    statusRefreshRunning.current = true;
    try {
      do {
        statusRefreshAgain.current = false;
        const acct = accountRef.current;
        if (!acct) return;
        // One unreachable / signed-out answer stops asking for the rest.
        let askServer = navigator.onLine !== false;

        for (const listed of [...documentsRef.current]) {
          // The list may have changed while awaiting (purges, sign-out).
          const doc = documentsRef.current.find((d) => d.id === listed.id);
          if (!doc?.cdcContainer || !doc.isLocked || accountRef.current?.key !== acct.key) continue;
          const docId = doc.realDocId ?? readCdcDocId(doc.cdcContainer) ?? undefined;
          if (!docId) continue;

          let status: DocumentStatus;
          let offlineUntilMs: number | null;
          if (askServer && !otpPendingDocIds.current.has(docId)) {
            const result = await checkDocumentStatus(acct, docId);
            if (result.kind === 'refused') {
              const err = result.error;
              if (err.action === 'delete') {
                const current = modalRef.current;
                await purgeDocument(
                  doc.id,
                  docId,
                  { title: NOTICE_TITLES[err.kind] ?? 'Access ended', message: `${doc.name}: ${err.message}` },
                  { showNotice: current.type === null || current.documentId === doc.id }
                );
                continue;
              }
              await offlineStore.forgetToken(acct, docId).catch(() => undefined);
              status = 'code_expired';
              offlineUntilMs = null;
            } else if (result.kind === 'ok') {
              status = 'active';
              offlineUntilMs = result.offlineUntilMs;
            } else {
              if (result.reason === 'unreachable' || result.reason === 'sign_in') askServer = false;
              if (result.reason === 'otp') otpPendingDocIds.current.add(docId);
              offlineUntilMs = result.offlineUntilMs;
              status =
                offlineUntilMs === null ? 'code_expired' : result.reason === 'unreachable' ? 'offline' : 'active';
            }
          } else {
            const { offlineUntilMs: localUntil } = await localOfflineState(acct, docId);
            offlineUntilMs = localUntil;
            status = offlineUntilMs === null ? 'code_expired' : askServer ? 'active' : 'offline';
          }

          const offlineUntil = isoOrNull(offlineUntilMs);
          setDocuments((prev) =>
            prev.map((d) =>
              d.id !== doc.id || !d.isLocked || (d.status === status && d.offlineUntil === offlineUntil)
                ? d
                : { ...d, status, offlineUntil, realDocId: d.realDocId ?? docId }
            )
          );
        }
      } while (statusRefreshAgain.current);
    } catch (error) {
      console.error('Failed to refresh document statuses:', error);
    } finally {
      statusRefreshRunning.current = false;
    }
  }, [purgeDocument]);

  const documentCount = documents.length;
  useEffect(() => {
    if (!documentsLoaded || !account) return;
    void refreshAccessStatuses();
    const timer = setInterval(() => void refreshAccessStatuses(), STATUS_REFRESH_MS);
    const onNetworkChange = () => void refreshAccessStatuses();
    window.addEventListener('online', onNetworkChange);
    window.addEventListener('offline', onNetworkChange);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onNetworkChange);
      window.removeEventListener('offline', onNetworkChange);
    };
  }, [account, documentsLoaded, documentCount, refreshAccessStatuses]);

  const getBlockedNotice = useCallback(async (localId: string) => {
    const acct = accountRef.current;
    const doc = documentsRef.current.find((d) => d.id === localId);
    if (!acct || !doc?.cdcContainer) return null;
    return getBlockedMessage(acct, [doc.realDocId, readCdcDocId(doc.cdcContainer)]);
  }, []);

  const getSavedPassKey = useCallback(async (localId: string) => {
    const acct = accountRef.current;
    const doc = documentsRef.current.find((d) => d.id === localId);
    if (!acct || !doc?.realDocId) return null;
    try {
      return (
        (await offlineStore.getPassKey(acct, doc.realDocId)) ??
        // Saved by an older build, before keys were per account.
        (await window.drmApi?.getSecureData(doc.realDocId, 'passKey')) ??
        null
      );
    } catch {
      return null;
    }
  }, []);

  const openDocument = useCallback(
    async (localId: string, passKey: string, options?: { otp?: string }): Promise<OpenDocumentResult> => {
      const doc = documentsRef.current.find((d) => d.id === localId);
      if (!doc || !doc.cdcContainer) throw new Error('Document not found or not a protected file');

      let realDocId = doc.realDocId;
      try {
        const container = await loadContainer(doc);
        realDocId = realDocId ?? readCdcDocId(container) ?? undefined;
        const opened = await openProtectedDocument({
          account: accountRef.current,
          container,
          passKey,
          otp: options?.otp,
          knownDocId: doc.realDocId,
        });
        realDocId = opened.docId;

        const fileUrl = base64ToBlobUrl(opened.fileBase64, container.meta.mime);
        setDocuments((prev) =>
          prev.map((d) => {
            if (d.id !== localId) return d;
            if (d.fileUrl?.startsWith('blob:')) URL.revokeObjectURL(d.fileUrl);
            return {
              ...d,
              fileUrl,
              realDocId: opened.docId,
              isLocked: false,
              accessCode: passKey, // in memory only, for "View Access Code"
              viewMode: opened.mode,
              offlineUntil: isoOrNull(opened.offlineUntilMs),
              status: opened.mode === 'online' ? 'active' : 'offline',
            };
          })
        );
        if (opened.mode === 'online') {
          // Pass key now lives in the account namespace; drop pre-change data
          // (old activate tokens, content key, docId mapping).
          void removeLegacySecureData([opened.docId, localId]);
        }
        return { offlineOtpEmail: opened.offlineOtpEmail };
      } catch (error) {
        const err = classifyAccessError(error);
        console.error('Failed to open document:', err.kind, err.message);
        await applyRefusal(doc, err, err.docId ?? realDocId);
        throw err;
      }
    },
    [applyRefusal, removeLegacySecureData]
  );

  const completeOfflineOtp = useCallback(
    async (localId: string, otp?: string) => {
      const doc = documentsRef.current.find((d) => d.id === localId);
      const acct = accountRef.current;
      if (!doc?.realDocId || !acct) return;
      try {
        const container = await loadContainer(doc);
        const state = await collectOfflineTokenWithOtp(acct, doc.realDocId, otp, readCdcOffline(container));
        setDocuments((prev) =>
          prev.map((d) => (d.id === localId ? { ...d, offlineUntil: isoOrNull(state.offlineUntilMs) } : d))
        );
      } catch (error) {
        const err = classifyAccessError(error);
        await applyRefusal(doc, err, doc.realDocId);
        throw err;
      }
    },
    [applyRefusal]
  );

  // -------------------------------------------------------------------------
  // Section 2d: while a protected document is open.
  // -------------------------------------------------------------------------
  const activeDoc =
    activeView === 'document' && activeDocumentId
      ? documents.find((d) => d.id === activeDocumentId)
      : undefined;
  const watchId = activeDoc && activeDoc.cdcContainer && !activeDoc.isLocked ? activeDoc.id : null;
  const watchMode = activeDoc?.viewMode;
  const watchOfflineUntil = activeDoc?.offlineUntil ?? null;
  const recheckInFlight = useRef(false);

  useEffect(() => {
    if (!watchId) return;

    const endIfOfflineWindowPassed = () => {
      if (watchMode !== 'offline') return;
      const until = watchOfflineUntil ? Date.parse(watchOfflineUntil) : NaN;
      if (Number.isFinite(until) && Date.now() < until) return;
      lockDocuments((d) => d.id === watchId);
      setModal({
        type: 'access_notice',
        notice: { title: 'Offline access ended', message: ACCESS_MESSAGES.offlineEnded },
      });
    };

    // Back online: activate again and apply the result.
    const recheckOnline = async () => {
      if (recheckInFlight.current) return;
      const doc = documentsRef.current.find((d) => d.id === watchId);
      const acct = accountRef.current;
      if (!doc || doc.isLocked || !doc.realDocId || !doc.accessCode || !acct) return;
      recheckInFlight.current = true;
      try {
        const container = await loadContainer(doc);
        const synced = await syncOnline({
          account: acct,
          docId: doc.realDocId,
          passKey: doc.accessCode,
          fileOffline: readCdcOffline(container),
        });
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === watchId && !d.isLocked
              ? { ...d, viewMode: 'online', status: 'active', offlineUntil: isoOrNull(synced.offlineUntilMs) }
              : d
          )
        );
      } catch (error) {
        const err = classifyAccessError(error);
        // Refusals close the viewer before anything is deleted (purgeDocument).
        if (err.action === 'delete' || err.action === 'forget_token') {
          await applyRefusal(doc, err, doc.realDocId);
        } else if (err.kind !== 'unreachable') {
          console.info('Re-check while open did not succeed:', err.kind, err.message);
        }
      } finally {
        recheckInFlight.current = false;
      }
    };

    endIfOfflineWindowPassed();
    const expiryTimer = setInterval(endIfOfflineWindowPassed, OFFLINE_EXPIRY_CHECK_MS);
    const untilMs = watchOfflineUntil ? Date.parse(watchOfflineUntil) : NaN;
    const exactTimer =
      watchMode === 'offline' && Number.isFinite(untilMs)
        ? setTimeout(endIfOfflineWindowPassed, Math.min(Math.max(untilMs - Date.now(), 0), 2 ** 31 - 1))
        : undefined;
    // The OS flag can stay "online" while the API is unreachable, so an
    // offline-opened document also retries on a timer.
    const recheckTimer =
      watchMode === 'offline' ? setInterval(() => void recheckOnline(), ONLINE_RECHECK_MS) : undefined;
    const onOnline = () => void recheckOnline();
    window.addEventListener('online', onOnline);

    return () => {
      clearInterval(expiryTimer);
      if (exactTimer) clearTimeout(exactTimer);
      if (recheckTimer) clearInterval(recheckTimer);
      window.removeEventListener('online', onOnline);
    };
  }, [watchId, watchMode, watchOfflineUntil, lockDocuments, applyRefusal]);

  return (
    <AppContext.Provider
      value={{
        documents,
        searchQuery,
        setSearchQuery,
        filteredDocuments,
        modal,
        openModal,
        closeModal,
        addDocument,
        removeDocument,
        clearAllDocuments,
        getDocumentById,
        activeView,
        activeDocumentId,
        navigateTo,
        openDocument,
        completeOfflineOtp,
        getBlockedNotice,
        getSavedPassKey,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export function getStatusLabel(status: DocumentStatus): string {
  switch (status) {
    case 'active': return 'Active';
    case 'offline': return 'Offline';
    case 'code_expired': return 'Verify Again';
    case 'revoked': return 'Revoked';
    default: return status;
  }
}

/** List label: until when this document opens without internet. */
export function formatOfflineAccess(doc: Pick<ConfiDocument, 'offlineUntil' | 'realDocId'>): string | null {
  if (!doc.realDocId || doc.offlineUntil === undefined) return null;
  if (doc.offlineUntil === null) return ACCESS_MESSAGES.onlineOnly;
  const date = new Date(doc.offlineUntil);
  const isExpired = date < new Date();
  const month = date.toLocaleString('en-US', { month: 'short' });
  return `Offline access ${isExpired ? 'expired' : 'until'} ${month} ${date.getDate()}, ${date.getFullYear()}`;
}
