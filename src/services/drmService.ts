/**
 * Viewer DRM endpoints (ConfiShare API v1) and the refusal table that maps
 * every activate / offline-token failure to what the app shows and does.
 *
 *   POST /drm/activate              { docId, passKey, deviceId, otp? }
 *     → { docId, fileName, relation, expiresAt, offlineExpiresAt }   (no token)
 *   POST /drm/:docId/offline-token  { deviceId, otp? }
 *     → { offlineToken, offlineExpiresAt }
 *
 * Both need the signed-in viewer's token (`Authorization: Bearer`).
 * Offline tokens are no longer returned by activate, and lease renewal is gone.
 */
import { ApiError, apiRequest, unwrapData } from './apiClient';
import { getDeviceId } from './deviceId';

export interface ActivationResult {
  docId?: string;
  fileName?: string;
  relation?: string;
  /** When this viewer's access ends; null = no end date. */
  expiresAt: string | null;
  /** End of this viewer's current offline window; null = none. */
  offlineExpiresAt: string | null;
}

export interface OfflineTokenResult {
  offlineToken: string;
  offlineExpiresAt: string | null;
}

/** Texts shown to the user (section 3 of the backend brief). */
export const ACCESS_MESSAGES = {
  documentExpired: 'This document has expired',
  recipientExpired: 'Your access to this document has ended',
  recipientRevoked: 'The sender has removed your access to this document',
  documentRevoked: 'The sender revoked this document',
  notARecipient: "This document wasn't shared with your account",
  onlineOnly: 'Available online only',
  signIn: 'Sign in to ConfiShare to open this document.',
  sessionExpired: 'Your session has expired. Please sign in again.',
  invalidPassKey: 'That pass key is not correct',
  connectToOpen: 'Connect to the internet to open this document',
  differentAccount:
    'This copy was shared with a different account. Sign in with that account or connect to the internet.',
  offlineEnded:
    'Your offline access to this document has ended. Connect to the internet to keep viewing it.',
} as const;

export type AccessErrorKind =
  | 'document_expired'
  | 'recipient_expired'
  | 'recipient_revoked'
  | 'document_revoked'
  | 'not_a_recipient'
  | 'offline_not_granted'
  | 'auth_required'
  | 'session_expired'
  | 'email_otp_required'
  | 'invalid_email_otp'
  | 'invalid_pass_key'
  /** Network error, timeout or 5xx: use the offline path, never delete. */
  | 'unreachable'
  /** Offline path refused (no token, expired, clock set back, ...). */
  | 'offline_unavailable'
  /** Offline token's email is not the signed-in account. */
  | 'wrong_account'
  /** docId is on the local blocklist. */
  | 'blocked'
  | 'failed';

/**
 * What the app must do about a refusal:
 *  - delete:       close, delete local copy + token, blocklist (section 4)
 *  - forget_token: delete this doc's offline token only, keep the file
 *  - sign_in:      show sign-in, then retry
 *  - otp:          show email-code entry, retry with otp
 *  - offline:      fall back to the offline path
 *  - none:         just show the message
 */
export type AccessAction = 'delete' | 'forget_token' | 'sign_in' | 'otp' | 'offline' | 'none';

const ACTION_BY_KIND: Record<AccessErrorKind, AccessAction> = {
  document_expired: 'delete',
  recipient_expired: 'delete',
  recipient_revoked: 'delete',
  document_revoked: 'delete',
  not_a_recipient: 'forget_token',
  offline_not_granted: 'none',
  auth_required: 'sign_in',
  session_expired: 'sign_in',
  email_otp_required: 'otp',
  invalid_email_otp: 'otp',
  invalid_pass_key: 'none',
  unreachable: 'offline',
  offline_unavailable: 'none',
  wrong_account: 'none',
  blocked: 'none',
  failed: 'none',
};

export class AccessError extends Error {
  kind: AccessErrorKind;
  action: AccessAction;
  status?: number;
  /** For email_otp_required: where the 5-digit code was sent (data.email). */
  email?: string;
  /** Backend docId the refusal is about, when known (used for section 4 cleanup). */
  docId?: string;

  constructor(kind: AccessErrorKind, message: string, extra: { status?: number; email?: string } = {}) {
    super(message);
    this.name = 'AccessError';
    this.kind = kind;
    this.action = ACTION_BY_KIND[kind];
    this.status = extra.status;
    this.email = extra.email;
  }
}

/**
 * Maps an activate / offline-token failure to an AccessError. Branches on the
 * HTTP status and `code` (data.code, or top-level code), never on wording,
 * except for the two 400s the API sends without a code.
 */
export function classifyAccessError(error: unknown): AccessError {
  if (error instanceof AccessError) return error;
  if (!(error instanceof ApiError)) {
    // fetch threw something unexpected: treat as unreachable, never delete.
    return new AccessError('unreachable', error instanceof Error ? error.message : 'Network error');
  }

  const { status, code } = error;
  // apiClient fills in "Request failed (<status>)" when the body had no message.
  const message = /^Request failed \(\d+\)$/.test(error.message) ? '' : error.message;
  const opts = { status };

  if (status === 0 || status >= 500) return new AccessError('unreachable', message, opts);
  if (status === 410) return new AccessError('document_expired', ACCESS_MESSAGES.documentExpired, opts);

  switch (code) {
    case 'DOCUMENT_EXPIRED':
      return new AccessError('document_expired', ACCESS_MESSAGES.documentExpired, opts);
    case 'RECIPIENT_EXPIRED':
      return new AccessError('recipient_expired', message?.trim() || ACCESS_MESSAGES.recipientExpired, opts);
    case 'RECIPIENT_REVOKED':
      return new AccessError('recipient_revoked', ACCESS_MESSAGES.recipientRevoked, opts);
    case 'DOCUMENT_REVOKED':
      return new AccessError('document_revoked', ACCESS_MESSAGES.documentRevoked, opts);
    case 'NOT_A_RECIPIENT':
      return new AccessError('not_a_recipient', ACCESS_MESSAGES.notARecipient, opts);
    case 'OFFLINE_ACCESS_NOT_GRANTED':
      return new AccessError('offline_not_granted', ACCESS_MESSAGES.onlineOnly, opts);
    case 'AUTH_REQUIRED':
      return new AccessError('auth_required', ACCESS_MESSAGES.signIn, opts);
    case 'EMAIL_OTP_REQUIRED':
      return new AccessError('email_otp_required', message, {
        status,
        email: typeof error.data?.email === 'string' ? error.data.email : undefined,
      });
    case 'INVALID_EMAIL_OTP':
      return new AccessError('invalid_email_otp', message, opts);
  }

  // 401 token error, and 401 "Account not found. Please sign in again."
  if (status === 401 || /account not found/i.test(message)) {
    return new AccessError('session_expired', ACCESS_MESSAGES.sessionExpired, opts);
  }
  if (status === 400 && /invalid pass ?key/i.test(message)) {
    return new AccessError('invalid_pass_key', ACCESS_MESSAGES.invalidPassKey, opts);
  }
  // "Document has been revoked and cannot be activated" / "Document revoked"
  if (status === 400 && /revoked/i.test(message)) {
    return new AccessError('document_revoked', ACCESS_MESSAGES.documentRevoked, opts);
  }
  return new AccessError('failed', message || 'Could not open this document.', opts);
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export const drmService = {
  /** POST /drm/activate. Records the open in the owner's log; returns access dates. */
  async activate(docId: string, passKey: string, otp?: string): Promise<ActivationResult> {
    const deviceId = await getDeviceId();
    try {
      const body = await apiRequest('/drm/activate', {
        method: 'POST',
        auth: 'required',
        body: { docId, passKey, ...(deviceId ? { deviceId } : {}), ...(otp ? { otp } : {}) },
      });
      const data = (unwrapData<Record<string, unknown>>(body) ?? {}) as Record<string, unknown>;
      return {
        docId: asNullableString(data.docId) ?? undefined,
        fileName: asNullableString(data.fileName) ?? undefined,
        relation: asNullableString(data.relation) ?? undefined,
        expiresAt: asNullableString(data.expiresAt),
        offlineExpiresAt: asNullableString(data.offlineExpiresAt),
      };
    } catch (error) {
      throw classifyAccessError(error);
    }
  },

  /** POST /drm/:docId/offline-token. Same access checks as activate. */
  async collectOfflineToken(
    docId: string,
    otp?: string,
    options: { background?: boolean } = {}
  ): Promise<OfflineTokenResult> {
    const deviceId = await getDeviceId();
    try {
      const body = await apiRequest(`/drm/${encodeURIComponent(docId)}/offline-token`, {
        method: 'POST',
        auth: 'required',
        signOutOn401: !options.background,
        body: { ...(deviceId ? { deviceId } : {}), ...(otp ? { otp } : {}) },
      });
      const data = (unwrapData<Record<string, unknown>>(body) ?? {}) as Record<string, unknown>;
      const offlineToken = asNullableString(data.offlineToken);
      if (!offlineToken) throw new AccessError('failed', 'The server did not return an offline token.');
      return { offlineToken, offlineExpiresAt: asNullableString(data.offlineExpiresAt) };
    } catch (error) {
      throw classifyAccessError(error);
    }
  },
};
