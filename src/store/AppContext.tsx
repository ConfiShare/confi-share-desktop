import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import type { ConfiDocument, ModalState, DocumentStatus } from '../types';
import { drmService } from '../services/drmService';

export type ActiveView = 'home' | 'document' | 'settings' | 'tracking';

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
  unlockDocument: (docId: string, passKey: string, options?: { otp?: string }) => Promise<void>;
  markDocumentRevoked: (docId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [documents, setDocuments] = useState<ConfiDocument[]>([]);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<ModalState>({ type: null });
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);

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
          const doc = d as Partial<ConfiDocument> & { expiresAt?: string | Date };
          return {
            ...doc,
            fileObject: undefined,
            fileUrl: undefined,
            isLocked: true, // Always start locked as per user request
            expiresAt: doc.expiresAt ? new Date(doc.expiresAt) : new Date(),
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
      // We don't save fileUrl or fileObject to the json
      const toSave = documents.map((doc) => {
        const serializableDoc: Partial<ConfiDocument> = { ...doc };
        delete serializableDoc.fileUrl;
        delete serializableDoc.fileObject;
        // A protected document's real access code must never enter documents.json.
        if (serializableDoc.cdcContainer) delete serializableDoc.accessCode;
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
        if (doc.realDocId && !realIdStillUsed) await window.drmApi.removeDocData(doc.realDocId);
      } catch (error) {
        console.error('Failed to clean up removed document:', error);
      }
    }
  }, [documents, activeDocumentId]);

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
    ]);
  }, [documents, activeView]);

  const markDocumentRevoked = useCallback((docId: string) => {
    setDocuments((prev) =>
      prev.map((doc) =>
        doc.id === docId
          ? {
              ...doc,
              status: 'revoked',
              isLocked: true,
              fileUrl: undefined,
            }
          : doc
      )
    );
  }, []);

  const getDocumentById = useCallback(
    (id: string) => documents.find((d) => d.id === id),
    [documents]
  );

  const resolveDocumentStatus = useCallback(async (doc: ConfiDocument): Promise<DocumentStatus> => {
    if (doc.status === 'revoked') return 'revoked';
    if (!doc.cdcContainer) return 'active';

    const unlocked = await drmService.isDocumentUnlocked(doc.id);
    if (unlocked) return 'active';
    return doc.realDocId ? 'code_expired' : 'active';
  }, []);

  const refreshStatuses = useCallback(async () => {
    if (documents.length === 0) return;

    const updated = await Promise.all(
      documents.map(async (doc) => {
        const status = await resolveDocumentStatus(doc);
        return status === doc.status ? doc : { ...doc, status };
      })
    );

    const hasChanges = updated.some((doc, index) => doc !== documents[index]);
    if (hasChanges) {
      setDocuments(updated);
    }
  }, [documents, resolveDocumentStatus]);

  useEffect(() => {
    refreshStatuses();
  }, [refreshStatuses]);

  useEffect(() => {
    const handleOnline = () => {
      refreshStatuses();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [refreshStatuses]);

  const unlockDocument = useCallback(async (docId: string, passKey: string, options?: { otp?: string }) => {
    const doc = getDocumentById(docId);
    if (!doc || !doc.cdcContainer) throw new Error('Document not found or not a protected file');

    try {
      const { decryptedData, realDocId, offlineExpiresAt } = await drmService.unlockDocument(docId, doc.cdcContainer, passKey, options);
      
      // decryptedData.file is base64
      const byteCharacters = atob(decryptedData.file);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: doc.cdcContainer.meta.mime });
      const fileUrl = URL.createObjectURL(blob);
      const now = new Date();
      const status: DocumentStatus =
        offlineExpiresAt && new Date(offlineExpiresAt) > now ? 'active' : 'code_expired';

      setDocuments(prev => prev.map(d => 
        d.id === docId ? { 
          ...d, 
          fileUrl, 
          realDocId, 
          isLocked: false,
          accessCode: passKey, // Store the access code for "View Access Code" section
          expiresAt: offlineExpiresAt ? new Date(offlineExpiresAt) : d.expiresAt,
          status,
        } : d
      ));
    } catch (error) {
      console.error('Failed to unlock document:', error);
      throw error;
    }
  }, [getDocumentById]);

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
        unlockDocument,
        markDocumentRevoked,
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

export function formatExpiry(date: Date): string {
  const now = new Date();
  const isExpired = date < now;
  const month = date.toLocaleString('en-US', { month: 'short' });
  const day = date.getDate();
  const year = date.getFullYear();
  return `Offline access ${isExpired ? 'expired' : 'expires'} ${month} ${day}, ${year}`;
}
