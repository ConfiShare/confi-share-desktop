import { useEffect, useState } from "react";
import { ShieldCheck, Loader2, WifiOff } from "lucide-react";
import { Modal } from "./Modal";
import { useApp } from "../store/AppContext";
import { AccessError, classifyAccessError } from "../services/drmService";
import { useAuth } from "../store/authContext";
import { featureFlags } from "../config/featureFlags";

/** Which call asked for the email code: activate, or /offline-token after a successful open. */
type OtpStage = "activate" | "offline_token";

export function EnterAccessCodeModal() {
  const {
    closeModal,
    modal,
    getDocumentById,
    navigateTo,
    openDocument,
    completeOfflineOtp,
    getBlockedNotice,
    getSavedPassKey,
  } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const { expireSession } = useAuth();
  // Email-code step (403 EMAIL_OTP_REQUIRED): null = not needed.
  const [otpStage, setOtpStage] = useState<OtpStage | null>(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpInfo, setOtpInfo] = useState('');
  // Blocklisted docId while offline: show the stored message and stop.
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

  const doc = modal.documentId ? getDocumentById(modal.documentId) : null;
  const docName = doc?.displayName ?? 'Document';
  // True when the code was filled in from a previous successful open.
  const [isPrefilled, setIsPrefilled] = useState(false);

  const docId = doc?.id;
  const docRealId = doc?.realDocId;
  const isProtected = Boolean(doc?.cdcContainer);

  // Section 2 step 2: a blocklisted document can't be opened offline.
  useEffect(() => {
    if (!docId || !isProtected) return;
    let cancelled = false;
    void getBlockedNotice(docId).then((message) => {
      if (!cancelled && message && !navigator.onLine) setBlockedMessage(message);
    });
    return () => {
      cancelled = true;
    };
  }, [docId, isProtected, getBlockedNotice]);

  // Documents opened before: fill in the access code saved (encrypted) for this account.
  useEffect(() => {
    if (!docId || !isProtected) return;
    let cancelled = false;
    void getSavedPassKey(docId).then((saved) => {
      if (!cancelled && saved) {
        setCode((current) => current || saved);
        setIsPrefilled(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [docId, docRealId, isProtected, getSavedPassKey]);

  function showOtpStep(stage: OtpStage, err: AccessError) {
    const isResend = otpStage === stage;
    setOtpStage(stage);
    setOtpEmail(err.email ?? '');
    setOtp('');
    setError('');
    setOtpInfo(isResend ? 'A new code has been sent.' : '');
  }

  /** Shared refusal handling. Returns true when the modal was handed off. */
  function handleAccessError(err: AccessError, stage: OtpStage): boolean {
    if (err.action === 'delete') {
      // purgeDocument closed the viewer, removed the local copy and is showing
      // the notice in place of this modal.
      return true;
    }
    if (err.kind === 'email_otp_required') {
      showOtpStep(stage, err);
      return true;
    }
    if (err.action === 'sign_in' && featureFlags.authPreview) {
      // Show sign-in; the user opens the document again afterwards.
      expireSession(err.kind === 'auth_required' ? err.message : undefined);
      return true;
    }
    setError(err.message);
    return false;
  }

  async function handleVerify(otpCode?: string) {
    if (!code.trim()) {
      setError('Please enter an access code');
      return;
    }
    if (otpCode !== undefined && !/^\d{5}$/.test(otpCode.trim())) {
      setError('Enter the 5-digit code from the email');
      return;
    }
    if (!doc) {
      setError('Document not found because it was deleted by the owner');
      return;
    }

    setIsVerifying(true);
    setError('');

    try {
      if (doc.cdcContainer) {
        // The single open flow: activate when online, offline token otherwise.
        const result = await openDocument(doc.id, code.trim(), otpCode ? { otp: otpCode.trim() } : undefined);
        navigateTo('document', doc.id);
        if (result.offlineOtpEmail !== undefined) {
          // Opened online; /offline-token needs the email code for offline use.
          setOtpStage('offline_token');
          setOtpEmail(result.offlineOtpEmail);
          setOtp('');
          setOtpInfo('');
          return;
        }
      } else if (code.trim() !== doc.accessCode) {
        // Legacy (non-.cdc) flow: simple code match
        throw new Error('Invalid access code. Please try again.');
      } else {
        navigateTo('document', doc.id);
      }
      closeModal();
    } catch (err) {
      if (err instanceof Error && !(err instanceof AccessError) && !doc.cdcContainer) {
        setError(err.message);
      } else {
        handleAccessError(classifyAccessError(err), 'activate');
      }
    } finally {
      setIsVerifying(false);
    }
  }

  /** Email code for POST /drm/:docId/offline-token. No code = resend. */
  async function handleOfflineOtp(otpCode?: string) {
    if (!doc) return;
    if (otpCode !== undefined && !/^\d{5}$/.test(otpCode.trim())) {
      setError('Enter the 5-digit code from the email');
      return;
    }
    setIsVerifying(true);
    setError('');
    try {
      await completeOfflineOtp(doc.id, otpCode?.trim());
      closeModal();
    } catch (err) {
      handleAccessError(classifyAccessError(err), 'offline_token');
    } finally {
      setIsVerifying(false);
    }
  }

  if (blockedMessage) {
    return (
      <Modal onClose={closeModal}>
        <div className="flex flex-col items-center px-8 py-10">
          <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-5">
            <WifiOff className="w-7 h-7 text-gray-500" />
          </div>
          <h2 className="text-[1.125rem] font-semibold text-gray-900 mb-3">Can't open {docName}</h2>
          <p className="text-sm text-gray-500 text-center mb-7 leading-relaxed">{blockedMessage}</p>
          <button
            onClick={closeModal}
            className="w-full py-3.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-sm rounded-xl transition-colors cursor-pointer"
          >
            OK
          </button>
        </div>
      </Modal>
    );
  }

  if (otpStage !== null) {
    const forOffline = otpStage === 'offline_token';
    const submit = (value?: string) => (forOffline ? handleOfflineOtp(value) : handleVerify(value));
    return (
      <Modal onClose={closeModal}>
        <div className="px-7 py-6">
          <h2 className="text-[1.125rem] font-semibold text-gray-900 mb-5 pr-8">
            Confirm your email
          </h2>
          <hr className="text-gray-300 mb-5" />

          <p className="text-sm text-gray-500 leading-relaxed mb-4">
            Enter the code we sent to{" "}
            <span className="font-semibold text-gray-900">{otpEmail || "your email"}</span>
            {forOffline ? (
              <> to make <span className="font-semibold text-gray-900">{docName}</span> available offline.</>
            ) : (
              <> to open <span className="font-semibold text-gray-900">{docName}</span>.</>
            )}{" "}
            The code expires in 10 minutes.
          </p>
          {otpInfo && <p className="text-xs text-[#059669] mb-3">{otpInfo}</p>}

          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={5}
            placeholder="5-digit code"
            value={otp}
            autoFocus
            onChange={(e) => {
              setOtp(e.target.value.replace(/\D/g, ""));
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit(otp);
            }}
            style={{ padding: "1rem" }}
            className={`w-full text-sm text-gray-700 rounded-xl size-12 placeholder-gray-400 outline-none border pb-3 mb-4 transition-colors ${
              error ? "border-red-400" : "border-gray-200 focus:border-[#059669]"
            }`}
          />
          {error && <p className="text-xs text-red-500 mb-3 -mt-2">{error}</p>}

          <button
            onClick={() => void submit(otp)}
            disabled={isVerifying}
            className="w-full flex items-center justify-center gap-2 py-3.5 size-14 bg-[#059669] hover:bg-green-700 active:bg-green-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl transition-colors"
          >
            {isVerifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Verifying...
              </>
            ) : forOffline ? (
              "Confirm"
            ) : (
              "Confirm & View Document"
            )}
          </button>
          <button
            onClick={() => void submit()}
            disabled={isVerifying}
            className="w-full mt-3 text-sm font-medium text-gray-500 hover:text-gray-700 cursor-pointer disabled:opacity-60 transition-colors"
          >
            Resend code
          </button>
          {forOffline && (
            <button
              onClick={closeModal}
              disabled={isVerifying}
              className="w-full mt-2 text-sm font-medium text-gray-400 hover:text-gray-600 cursor-pointer disabled:opacity-60 transition-colors"
            >
              Not now (view online only)
            </button>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal onClose={closeModal}>
      <div className="px-7 py-6">
        {/* Header */}
        <h2 className="text-[1.125rem] font-semibold text-gray-900 mb-5 pr-8">
          Enter Access Code
        </h2>


        <hr className="text-gray-300 mb-5" />

        {/* Document label */}
        <div className="mb-5">
          <p className="text-xs text-gray-400 font-medium tracking-wide mb-0.5">
            Document
          </p>
          <p className="text-sm font-semibold text-gray-900">{docName}</p>
        </div>


        {/* Code input */}
        <input
          type="text"
          placeholder="Enter access code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError("");
            setIsPrefilled(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleVerify();
          }}
          autoFocus
          style={{padding:"1rem"}}
          className={`w-full text-sm text-gray-700 rounded-xl size-12 placeholder-gray-400 outline-none border pb-3 mb-4 transition-colors ${
            error ? "border-red-400" : "border-gray-200 focus:border-[#059669]"
          }`}
        />

        {/* Saved code notice */}
        {isPrefilled && !error && (
          <p className="text-xs text-[#059669] mb-3 -mt-2">
            Saved access code filled in from the last time you opened this document.
          </p>
        )}

        {/* Error message */}
        {error && <p className="text-xs text-red-500 mb-3 -mt-2">{error}</p>}

        {/* Info box */}
        <div className="flex items-start gap-3 bg-gray-50 rounded-xl px-4 py-3.5 mb-6">
          <ShieldCheck className="w-8 h-8 text-gray-400 shrink-0 mt-0.5" />
          <p className="text-xs text-gray-500 leading-relaxed">
            Enter the access code to view this document.
            <br />
            The code was shared with you by the document owner.
          </p>
        </div>

        <button
          onClick={() => void handleVerify()}
          disabled={isVerifying}
          className="w-full flex items-center justify-center gap-2 py-3.5 size-14 bg-[#059669] hover:bg-green-700 active:bg-green-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl transition-colors"
        >
          {isVerifying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Verifying...
            </>
          ) : (
            'Verify & View Document'
          )}
        </button>
      </div>
    </Modal>
  );
}
