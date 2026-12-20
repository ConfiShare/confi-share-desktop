/**
 * Offline access state for protected documents, kept in the encrypted secure
 * store (Electron safeStorage via window.drmApi), never in plain JSON.
 *
 * Everything is keyed by the signed-in account AND the document id:
 *   acct:<account>:doc:<docId>   offlineToken, offlineExpiresAt, accessExpiresAt, passKey
 *   blocklist:<account>:<docId>  message   (survives sign-out on purpose)
 * Sign-out removes the whole `acct:<account>:` prefix.
 *
 * The decision "may this open offline?" is the pure evaluateOfflineToken().
 */

export interface AccountRef {
  /** Account id, or the lowercased email when the API gave no id. */
  key: string;
  /** Normalised (trimmed, lowercased) email of the signed-in account. */
  email: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function accountRefFor(user: { id?: string; email: string }): AccountRef {
  const email = normalizeEmail(user.email);
  return { key: user.id?.trim() || email, email };
}

function docNamespace(account: AccountRef, docId: string) {
  return `acct:${account.key}:doc:${docId}`;
}
function accountPrefix(account: AccountRef) {
  return `acct:${account.key}:`;
}
function blockNamespace(account: AccountRef, docId: string) {
  return `blocklist:${account.key}:${docId}`;
}

// The secure store has no per-key delete, so "no value" is stored as ''.
async function getValue(namespace: string, key: string): Promise<string | null> {
  if (!window.drmApi) return null;
  const value = await window.drmApi.getSecureData(namespace, key);
  return value ? value : null;
}
async function setValue(namespace: string, key: string, value: string | null): Promise<void> {
  if (!window.drmApi) return;
  await window.drmApi.setSecureData(namespace, key, value ?? '');
}

export interface StoredDocAccess {
  offlineToken: string | null;
  /** End of the held token's offline window (ISO). */
  offlineExpiresAt: string | null;
  /** When this viewer's access ends (ISO), from the last activate; null = none known. */
  accessExpiresAt: string | null;
  passKey: string | null;
}

export const offlineStore = {
  async read(account: AccountRef, docId: string): Promise<StoredDocAccess> {
    const ns = docNamespace(account, docId);
    const [offlineToken, offlineExpiresAt, accessExpiresAt, passKey] = await Promise.all([
      getValue(ns, 'offlineToken'),
      getValue(ns, 'offlineExpiresAt'),
      getValue(ns, 'accessExpiresAt'),
      getValue(ns, 'passKey'),
    ]);
    return { offlineToken, offlineExpiresAt, accessExpiresAt, passKey };
  },

  async saveToken(account: AccountRef, docId: string, token: string, expiresAt: string | null) {
    const ns = docNamespace(account, docId);
    await setValue(ns, 'offlineToken', token);
    await setValue(ns, 'offlineExpiresAt', expiresAt);
  },

  /** NOT_A_RECIPIENT: drop the token for this doc, keep everything else. */
  async forgetToken(account: AccountRef, docId: string) {
    const ns = docNamespace(account, docId);
    await setValue(ns, 'offlineToken', null);
    await setValue(ns, 'offlineExpiresAt', null);
  },

  async saveAccessExpiry(account: AccountRef, docId: string, expiresAt: string | null) {
    await setValue(docNamespace(account, docId), 'accessExpiresAt', expiresAt);
  },

  async getPassKey(account: AccountRef, docId: string): Promise<string | null> {
    return getValue(docNamespace(account, docId), 'passKey');
  },

  async savePassKey(account: AccountRef, docId: string, passKey: string) {
    await setValue(docNamespace(account, docId), 'passKey', passKey);
  },

  /** Token, both expiry dates and the saved pass key for this doc. */
  async clearDoc(account: AccountRef, docId: string) {
    await window.drmApi?.removeDocData(docNamespace(account, docId));
  },

  /** Sign-out: every token / expiry / pass key of this account. */
  async clearAccount(account: AccountRef) {
    await window.drmApi?.removeDataWithPrefix(accountPrefix(account));
  },

  async getBlock(account: AccountRef, docId: string): Promise<string | null> {
    return getValue(blockNamespace(account, docId), 'message');
  },

  async block(account: AccountRef, docId: string, message: string) {
    await setValue(blockNamespace(account, docId), 'message', message);
  },

  async unblock(account: AccountRef, docId: string) {
    await window.drmApi?.removeDocData(blockNamespace(account, docId));
  },

  async getLastServerTime(): Promise<number | null> {
    try {
      return (await window.drmApi?.getLastServerTime()) ?? null;
    } catch {
      return null;
    }
  },
};

// ---------------------------------------------------------------------------
// JWT + offline decision (pure)
// ---------------------------------------------------------------------------

/** Decodes a JWT's payload (base64url JSON). The signature cannot be checked on the client. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    b64 += '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function claimString(payload: Record<string, unknown>, ...names: string[]): string | null {
  for (const name of names) {
    const value = payload[name];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return null;
}

/** True when the token names the signed-in account (and this doc, if it names one). */
export function tokenBelongsTo(token: string, accountEmail: string, docId: string): boolean {
  const payload = decodeJwtPayload(token);
  if (!payload) return false;
  const email = claimString(payload, 'email');
  if (!email || normalizeEmail(email) !== normalizeEmail(accountEmail)) return false;
  const tokenDocId = claimString(payload, 'docId', 'documentId', 'doc');
  return !tokenDocId || tokenDocId === docId;
}

/** When a held token stops working: the earlier of its window end and `exp` (null if neither is known). */
export function tokenExpiryMs(token: string, windowEnd: string | null): number | null {
  const payload = decodeJwtPayload(token);
  const ends: number[] = [];
  const windowMs = windowEnd ? Date.parse(windowEnd) : NaN;
  if (Number.isFinite(windowMs)) ends.push(windowMs);
  const exp = payload?.exp;
  if (typeof exp === 'number' && Number.isFinite(exp)) ends.push(exp * 1000);
  return ends.length ? Math.min(...ends) : null;
}

/** How far the device clock may lag the last seen server time (clock skew). */
export const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

export interface OfflineCheckInput {
  token: string | null;
  /** offline.expiresAt from the file, or the stored offlineExpiresAt for that token. */
  windowEnd: string | null;
  /** Viewer's access end date from the last activate, if known. */
  accessExpiresAt?: string | null;
  accountEmail: string;
  docId: string;
  nowMs: number;
  lastServerTimeMs: number | null;
}

export type OfflineCheck =
  | { ok: true; untilMs: number }
  | { ok: false; kind: 'offline_unavailable' | 'wrong_account'; reason: string };

/** Section 2b / 2c: may this document open without internet right now? */
export function evaluateOfflineToken(input: OfflineCheckInput): OfflineCheck {
  const refuse = (reason: string, kind: 'offline_unavailable' | 'wrong_account' = 'offline_unavailable') =>
    ({ ok: false, kind, reason }) as const;

  if (!input.token) return refuse('no offline token');
  const payload = decodeJwtPayload(input.token);
  if (!payload) return refuse('offline token is not a readable JWT');

  const email = claimString(payload, 'email');
  if (!email) return refuse('offline token has no email claim');
  if (normalizeEmail(email) !== normalizeEmail(input.accountEmail)) {
    return refuse('offline token belongs to a different account', 'wrong_account');
  }

  const tokenDocId = claimString(payload, 'docId', 'documentId', 'doc');
  if (tokenDocId && tokenDocId !== input.docId) return refuse('offline token is for another document');

  // Clock tampering: the device clock is behind the newest server time seen.
  if (input.lastServerTimeMs !== null && input.nowMs < input.lastServerTimeMs - CLOCK_SKEW_TOLERANCE_MS) {
    return refuse('device clock is earlier than the last server time');
  }

  const ends: number[] = [];
  const windowMs = input.windowEnd ? Date.parse(input.windowEnd) : NaN;
  if (Number.isFinite(windowMs)) ends.push(windowMs);
  const exp = payload.exp;
  if (typeof exp === 'number' && Number.isFinite(exp)) ends.push(exp * 1000);
  if (!ends.length) return refuse('offline token has no expiry');
  const accessMs = input.accessExpiresAt ? Date.parse(input.accessExpiresAt) : NaN;
  if (Number.isFinite(accessMs)) ends.push(accessMs);

  const untilMs = Math.min(...ends);
  if (input.nowMs >= untilMs) return refuse('offline window has ended');
  return { ok: true, untilMs };
}
