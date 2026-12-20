/**
 * openProtectedDocument: the one way a .cdc is opened (section 2 of the
 * backend brief). Every entry point (the document list, "View document",
 * re-entering a pass key) goes through AppContext.openDocument, which calls this.
 *
 *  1. Parse the .cdc (meta, payload, optional `offline` { token, expiresAt }).
 *  2. Blocklisted docId → stored message, unless the API is reachable and
 *     activate succeeds again (re-shared), which clears the entry.
 *  3. Signed-in account required (caller passes it).
 *  4. Pass key decrypts the payload locally (wrong key → nothing deleted).
 *  5. Online (API reachable): ALWAYS activate, seed the file's token, collect
 *     a newer one from /offline-token when the server has a later window.
 *     Offline (network error / timeout / 5xx): offline token rules only.
 */
import type { CdcContainer } from '../types';
import { ACCESS_MESSAGES, AccessError, classifyAccessError, drmService } from './drmService';
import {
  type AccountRef,
  evaluateOfflineToken,
  offlineStore,
  tokenBelongsTo,
  tokenExpiryMs,
} from './offlineAccess';

export interface CdcOfflineField {
  token: string;
  expiresAt: string | null;
}

/** The file's own offline token (files shared before the change have none). */
export function readCdcOffline(container: CdcContainer | Record<string, unknown>): CdcOfflineField | null {
  const offline = (container as Record<string, unknown>).offline;
  if (!offline || typeof offline !== 'object') return null;
  const { token, expiresAt } = offline as Record<string, unknown>;
  if (typeof token !== 'string' || !token.trim()) return null;
  return { token, expiresAt: typeof expiresAt === 'string' && expiresAt.trim() ? expiresAt : null };
}

/** docId from the container metadata, when the file carries it in clear. */
export function readCdcDocId(container: CdcContainer | Record<string, unknown>): string | null {
  const meta = (container as Record<string, unknown>).meta;
  if (!meta || typeof meta !== 'object') return null;
  const m = meta as Record<string, unknown>;
  for (const value of [m.docId, m.documentId, m.id]) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

export interface OfflineState {
  /** When offline viewing stops being allowed (ms), or null = online only. */
  offlineUntilMs: number | null;
}

export interface OnlineSyncResult extends OfflineState {
  /** /offline-token asked for the email code: offer it so the doc works offline. */
  offlineOtpEmail?: string;
}

export interface OpenedDocument extends OnlineSyncResult {
  docId: string;
  /** Decrypted file, base64. */
  fileBase64: string;
  mode: 'online' | 'offline';
}

function isApiReachableHint(): boolean {
  // The OS flag only short-circuits the obvious case; "online" is decided by
  // whether the request actually succeeds.
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** The best offline window currently held for a doc (stored token, else the file's). */
async function currentOfflineState(
  account: AccountRef,
  docId: string,
  fileOffline: CdcOfflineField | null
): Promise<{ check: ReturnType<typeof evaluateOfflineToken> }> {
  const [held, lastServerTimeMs] = await Promise.all([
    offlineStore.read(account, docId),
    offlineStore.getLastServerTime(),
  ]);
  const candidates: Array<{ token: string | null; windowEnd: string | null }> = [];
  if (held.offlineToken) candidates.push({ token: held.offlineToken, windowEnd: held.offlineExpiresAt });
  if (fileOffline) candidates.push({ token: fileOffline.token, windowEnd: fileOffline.expiresAt });
  if (!candidates.length) candidates.push({ token: null, windowEnd: null });

  const checks = candidates.map((c) =>
    evaluateOfflineToken({
      token: c.token,
      windowEnd: c.windowEnd,
      accessExpiresAt: held.accessExpiresAt,
      accountEmail: account.email,
      docId,
      nowMs: Date.now(),
      lastServerTimeMs,
    })
  );
  const ok = checks.filter((c) => c.ok);
  if (ok.length) {
    const best = ok.reduce((a, b) => (a.ok && b.ok && b.untilMs > a.untilMs ? b : a));
    return { check: best };
  }
  // Prefer the "different account" reason so the user sees why.
  return { check: checks.find((c) => !c.ok && c.kind === 'wrong_account') ?? checks[0] };
}

async function offlineStateOf(account: AccountRef, docId: string, fileOffline: CdcOfflineField | null) {
  const { check } = await currentOfflineState(account, docId, fileOffline);
  return check.ok ? check.untilMs : null;
}

/** Offline window from the locally stored token only (no network). */
export async function localOfflineState(account: AccountRef, docId: string): Promise<OfflineState> {
  return { offlineUntilMs: await offlineStateOf(account, docId, null) };
}

/**
 * Section 2a steps 1-4 (without decryption): activate, then seed / collect the
 * offline token. Throws AccessError on any refusal; kind 'unreachable' means
 * the caller should take the offline path.
 */
export async function syncOnline(params: {
  account: AccountRef;
  docId: string;
  passKey: string;
  fileOffline: CdcOfflineField | null;
  otp?: string;
}): Promise<OnlineSyncResult> {
  const { account, docId, passKey, fileOffline, otp } = params;
  if (!isApiReachableHint()) throw new AccessError('unreachable', 'No network connection');

  const activation = await drmService.activate(docId, passKey, otp);

  // Access confirmed: a re-shared doc comes off the blocklist.
  await offlineStore.unblock(account, docId);
  await offlineStore.saveAccessExpiry(account, docId, activation.expiresAt);
  await offlineStore.savePassKey(account, docId, passKey);

  // Seed: first token for this doc comes from the file, if it is ours.
  let held = await offlineStore.read(account, docId);
  if (!held.offlineToken && fileOffline && tokenBelongsTo(fileOffline.token, account.email, docId)) {
    await offlineStore.saveToken(account, docId, fileOffline.token, fileOffline.expiresAt);
    held = await offlineStore.read(account, docId);
  }

  // Collect: the server has a later offline window than the token we hold.
  let offlineOtpEmail: string | undefined;
  const serverWindowMs = activation.offlineExpiresAt ? Date.parse(activation.offlineExpiresAt) : NaN;
  if (Number.isFinite(serverWindowMs)) {
    // Compare like with like: the server's window against the held token's
    // window (its `exp` claim, which is truncated to seconds, only as fallback).
    const heldWindowMs = held.offlineExpiresAt ? Date.parse(held.offlineExpiresAt) : NaN;
    const heldUntil = !held.offlineToken
      ? null
      : Number.isFinite(heldWindowMs)
        ? heldWindowMs
        : tokenExpiryMs(held.offlineToken, null);
    if (heldUntil === null || serverWindowMs > heldUntil) {
      try {
        await collectAndStoreToken(account, docId);
      } catch (error) {
        const err = classifyAccessError(error);
        if (err.action === 'delete' || err.action === 'forget_token') throw err;
        if (err.kind === 'email_otp_required') offlineOtpEmail = err.email ?? '';
        // offline_not_granted → online only; unreachable / other → try next open.
        else console.info('Offline token not collected:', err.kind, err.message);
      }
    }
  }

  return { offlineUntilMs: await offlineStateOf(account, docId, fileOffline), offlineOtpEmail };
}

async function collectAndStoreToken(account: AccountRef, docId: string, otp?: string) {
  const result = await drmService.collectOfflineToken(docId, otp);
  if (!tokenBelongsTo(result.offlineToken, account.email, docId)) {
    // Never keep a token that names another account.
    throw new AccessError('failed', 'The offline token was issued for a different account.');
  }
  await offlineStore.saveToken(account, docId, result.offlineToken, result.offlineExpiresAt);
}

/** Email code step for /offline-token (restricted docs, section 2a step 2). */
export async function collectOfflineTokenWithOtp(
  account: AccountRef,
  docId: string,
  otp: string | undefined,
  fileOffline: CdcOfflineField | null
): Promise<OfflineState> {
  await collectAndStoreToken(account, docId, otp);
  return { offlineUntilMs: await offlineStateOf(account, docId, fileOffline) };
}

export type BackgroundStatus =
  /** Access confirmed by the server. offlineUntilMs null = online only. */
  | { kind: 'ok'; offlineUntilMs: number | null }
  /** Server refused access (revoked, expired, not a recipient...). */
  | { kind: 'refused'; error: AccessError }
  /** Couldn't ask the server; offlineUntilMs is from the locally held token. */
  | { kind: 'unknown'; reason: 'unreachable' | 'sign_in' | 'otp' | 'error'; offlineUntilMs: number | null };

/**
 * List status check, run automatically while the app is online. Uses
 * POST /drm/:docId/offline-token: same access checks as activate, but no
 * pass key and no "opened" entry in the owner's log. A 200 also refreshes
 * the offline token, so newly granted offline windows are picked up too.
 */
export async function checkDocumentStatus(account: AccountRef, docId: string): Promise<BackgroundStatus> {
  const local = async () => offlineStateOf(account, docId, null);
  if (!isApiReachableHint()) return { kind: 'unknown', reason: 'unreachable', offlineUntilMs: await local() };
  try {
    const result = await drmService.collectOfflineToken(docId, undefined, { background: true });
    if (tokenBelongsTo(result.offlineToken, account.email, docId)) {
      await offlineStore.saveToken(account, docId, result.offlineToken, result.offlineExpiresAt);
    }
    await offlineStore.unblock(account, docId);
    return { kind: 'ok', offlineUntilMs: await local() };
  } catch (error) {
    const err = classifyAccessError(error);
    err.docId = docId;
    // No offline window right now: access itself is fine. Delete nothing.
    if (err.kind === 'offline_not_granted') return { kind: 'ok', offlineUntilMs: await local() };
    if (err.action === 'delete' || err.action === 'forget_token') return { kind: 'refused', error: err };
    const reason =
      err.kind === 'unreachable' ? 'unreachable' : err.action === 'sign_in' ? 'sign_in' : err.action === 'otp' ? 'otp' : 'error';
    return { kind: 'unknown', reason, offlineUntilMs: await local() };
  }
}

/** Pre-check before asking for the pass key (section 2 step 2). */
export async function getBlockedMessage(account: AccountRef, docIds: Array<string | null | undefined>) {
  for (const id of docIds) {
    if (!id) continue;
    const message = await offlineStore.getBlock(account, id);
    if (message) return message;
  }
  return null;
}

async function decryptWithPassKey(container: CdcContainer, passKey: string) {
  if (!window.drmApi) {
    throw new AccessError('failed', 'Internal Error: DRM interface not available. Please restart the application.');
  }
  let payload: Record<string, unknown>;
  try {
    const result = await window.drmApi.decryptCDC(container, passKey);
    payload = JSON.parse(result.decryptedPayload) as Record<string, unknown>;
  } catch {
    throw new AccessError('invalid_pass_key', ACCESS_MESSAGES.invalidPassKey);
  }
  if (typeof payload.file !== 'string') throw new AccessError('failed', 'Invalid secure document payload.');
  const id = [payload.docId, payload.id].find((v): v is string => typeof v === 'string' && !!v.trim());
  return { fileBase64: payload.file, payloadDocId: id ?? null };
}

export async function openProtectedDocument(params: {
  account: AccountRef | null;
  container: CdcContainer;
  passKey: string;
  otp?: string;
  /** docId learned on an earlier open of this list entry. */
  knownDocId?: string;
}): Promise<OpenedDocument> {
  const { account, container, passKey, otp, knownDocId } = params;

  // 1. Parse.
  const fileOffline = readCdcOffline(container);
  const metaDocId = readCdcDocId(container);

  // 3. Sign-in required for every viewer call.
  if (!account) throw new AccessError('auth_required', ACCESS_MESSAGES.signIn);

  // 2. Blocklist (offline: stop now; online: activate decides).
  const earlyBlock = await getBlockedMessage(account, [metaDocId, knownDocId]);
  if (earlyBlock && !isApiReachableHint()) throw new AccessError('blocked', earlyBlock);

  // 4. Pass key decrypts locally.
  const { fileBase64, payloadDocId } = await decryptWithPassKey(container, passKey);
  const docId = payloadDocId ?? metaDocId ?? knownDocId;
  if (!docId) throw new AccessError('failed', 'Invalid document: docId missing.');
  const blocked = earlyBlock ?? (await offlineStore.getBlock(account, docId));

  // 5a. Online path, always taken when the API answers.
  try {
    const synced = await syncOnline({ account, docId, passKey, fileOffline, otp });
    return { docId, fileBase64, mode: 'online', ...synced };
  } catch (error) {
    const err = classifyAccessError(error);
    if (err.kind !== 'unreachable') {
      err.docId = docId;
      throw err;
    }
  }

  // 5b. Offline path.
  if (blocked) throw new AccessError('blocked', blocked);
  const { check } = await currentOfflineState(account, docId, fileOffline);
  if (!check.ok) {
    console.info('Offline open refused:', check.reason);
    throw check.kind === 'wrong_account'
      ? new AccessError('wrong_account', ACCESS_MESSAGES.differentAccount)
      : new AccessError('offline_unavailable', ACCESS_MESSAGES.connectToOpen);
  }
  return { docId, fileBase64, mode: 'offline', offlineUntilMs: check.untilMs };
}
