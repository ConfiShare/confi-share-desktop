import { useEffect, useState } from "react";
import { Eye, EyeOff, Copy, KeyRound, ShieldAlert } from "lucide-react";
import { Modal } from "./Modal";
import { useApp } from "../store/AppContext";

export function ViewAccessCodeModal() {
  const { closeModal, openModal, modal, getDocumentById } = useApp();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const document = modal.documentId ? getDocumentById(modal.documentId) : null;
  const docName = document?.displayName ?? "Document";
  // Only a passkey the user actually entered to open the document is shown.
  // A newly imported document has none yet.
  const [savedCode, setSavedCode] = useState("");
  const code = document?.accessCode || savedCode;
  const hasCode = code.length > 0;

  const docId = document?.id;
  const docRealId = document?.realDocId;
  const hasInlineCode = Boolean(document?.accessCode);

  // A passkey entered in an earlier session is kept (encrypted) in secure storage.
  useEffect(() => {
    if (!docId || hasInlineCode) return;
    let cancelled = false;
    (async () => {
      try {
        const realId = docRealId ?? (await window.drmApi?.getSecureData(docId, "realDocId"));
        const saved = realId ? await window.drmApi?.getSecureData(realId, "passKey") : null;
        if (!cancelled && saved) setSavedCode(saved);
      } catch (err) {
        console.debug("Could not read saved access code", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docId, docRealId, hasInlineCode]);

  function handleCopy() {
    if (!hasCode) return;
    navigator.clipboard.writeText(code).catch(() => {
      // fallback: no-op in environments without clipboard
    });
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleEnterPasskey() {
    if (!document) return;
    openModal({ type: "enter_access_code", documentId: document.id });
  }

  const displayCode = visible ? code : "•".repeat(Math.min(code.length, 28));

  return (
    <Modal onClose={closeModal}>
      <div className="px-7 py-6">
        {/* Header */}
        <h2 className="text-[1.125rem] font-semibold text-gray-900 mb-5 pr-8">
          Access Code
        </h2>

        {/* Document label */}
        <div className="mb-5">
          <p className="text-xs text-gray-400 font-medium tracking-wide mb-0.5">
            Document
          </p>
          <p className="text-sm font-semibold text-gray-900">{docName}</p>
        </div>

        {/* Code field */}
        <div className="flex items-center justify-between border-b border-gray-200 pb-3 mb-5">
          {hasCode ? (
            <span
              className="text-sm text-gray-700 tracking-[0.15em] font-mono select-none"
              style={{ letterSpacing: visible ? "0.05em" : "0.15em" }}
            >
              {displayCode}
            </span>
          ) : (
            <span className="text-sm text-gray-400 italic select-none">
              Paste passkey here...
            </span>
          )}
          {hasCode && (
            <button
              onClick={() => setVisible((v) => !v)}
              className="ml-3 text-gray-400 hover:text-gray-600 transition-colors shrink-0"
              aria-label={visible ? "Hide code" : "Show code"}
            >
              {visible ? (
                <EyeOff className="w-6 h-6" />
              ) : (
                <Eye className="w-6 h-6" />
              )}
            </button>
          )}
        </div>

        {/* Warning box */}
        <div className="flex items-start gap-3 bg-yellow-50 rounded-xl px-4 py-3.5 mb-6 border border-yellow-100">
          <ShieldAlert className="w-8 h-8 text-yellow-500 mt-0.5" />
          <p className="text-xs text-yellow-700 leading-relaxed">
            {hasCode ? (
              <>
                This code is required to access this document.
                <br />
                Keep it secure and don't share it publicly.
              </>
            ) : (
              <>
                No passkey has been entered for this document yet.
                <br />
                Enter the passkey you received from the sender to open it.
              </>
            )}
          </p>
        </div>

        {/* Action button */}
        {hasCode ? (
          <button
            onClick={handleCopy}
            className="w-full flex items-center justify-center gap-2 py-3.5 size-14 bg-[#059669] hover:bg-green-700 active:bg-green-800 text-white font-semibold text-sm rounded-xl transition-colors"
          >
            <Copy className="w-4 h-4" />
            {copied ? "Copied!" : "Copy code"}
          </button>
        ) : (
          <button
            onClick={handleEnterPasskey}
            className="w-full flex items-center justify-center gap-2 py-3.5 size-14 bg-[#059669] hover:bg-green-700 active:bg-green-800 text-white font-semibold text-sm rounded-xl transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            Enter passkey
          </button>
        )}
      </div>
    </Modal>
  );
}
