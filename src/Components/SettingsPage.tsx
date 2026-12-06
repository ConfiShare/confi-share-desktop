import { useState, type FormEvent } from "react";
import { ChevronRight, Mail, ArrowLeft, Trash2, KeyRound } from "lucide-react";
import { useApp } from "../store/AppContext";
import { useAuth } from "../store/authContext";
import { authService } from "../services/authService";
import { Modal } from "./Modal";
import { AuthAlert, PasswordField } from "./auth/AuthFormControls";
import { validateNewPassword, validatePasswordConfirmation } from "./auth/authValidation";

interface SettingsPageProps {
  onBack: () => void;
}

interface SettingsSectionProps {
  title: string;
  children: React.ReactNode;
}

function SettingsSection({ title, children }: SettingsSectionProps) {
  return (
    <div className="mb-2">
      <p className="text-base text-gray-400 font-normal mb-3 px-1">{title}</p>
      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden divide-y divide-gray-100">
        {children}
      </div>
    </div>
  );
}

interface SettingsRowProps {
  title: string;
  description: string;
  onClick?: () => void;
  children?: React.ReactNode;
}

function SettingsRow({
  title,
  description,
  onClick,
  children,
}: SettingsRowProps) {
  const isClickable = !!onClick;

  return (
    <div
      onClick={onClick}
      style={{ padding: "0.6rem" }}
      className={`flex items-center justify-between px-6 py-4 ${
        isClickable ? "cursor-pointer hover:bg-gray-50 transition-colors" : ""
      }`}
    >
      <div className="flex-1 min-w-0 pr-4">
        <p className="text-base font-semibold text-gray-900 mb-1">{title}</p>
        <p className="text-sm text-gray-500 leading-relaxed">{description}</p>
        {children}
      </div>
      {isClickable && (
        <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
      )}
    </div>
  );
}

function SettingsLinkRow({ title, description, href }: { title: string; description: string; href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ padding: "0.6rem" }}
      className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors"
    >
      <div className="flex-1 min-w-0 pr-4">
        <p className="text-base font-semibold text-gray-900 mb-1">{title}</p>
        <p className="text-sm text-gray-500 leading-relaxed">{description}</p>
      </div>
      <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
    </a>
  );
}

export function SettingsPage({ onBack }: SettingsPageProps) {
  const { documents, openModal, clearAllDocuments } = useApp();
  const { logout } = useAuth();
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<{ old?: string | null; next?: string | null; confirm?: string | null }>({});
  const [passwordError, setPasswordError] = useState("");
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const documentCount = documents.length;

  function resetChangePassword() {
    setShowChangePassword(false);
    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordErrors({});
    setPasswordError("");
  }

  function closeChangePassword() {
    if (!isChangingPassword) resetChangePassword();
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = {
      old: validateNewPassword(oldPassword),
      next: validateNewPassword(newPassword),
      confirm: validatePasswordConfirmation(newPassword, confirmPassword),
    };
    if (!errors.next && oldPassword === newPassword) errors.next = "Choose a different password";
    setPasswordErrors(errors);
    setPasswordError("");
    if (Object.values(errors).some(Boolean)) return;

    setIsChangingPassword(true);
    try {
      await authService.changePassword({ oldPassword, newPassword });
      setPasswordChanged(true);
      setIsChangingPassword(false);
      resetChangePassword();
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Could not change your password. Please try again.");
      setIsChangingPassword(false);
    }
  }

  async function handleDeleteAccount() {
    setIsDeletingAccount(true);
    setDeleteError("");
    try {
      await authService.deleteAccount();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete your account. Please try again.");
      setIsDeletingAccount(false);
      return;
    }

    try {
      await clearAllDocuments();
    } catch (error) {
      console.error("Failed to clear local documents after account deletion:", error);
    } finally {
      await logout();
    }
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-6 py-4 bg-white border-b border-gray-100 shrink-0">
        <button
          onClick={onBack}
          className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-colors"
          aria-label="Go back"
        >
          <ArrowLeft className="w-4 h-4 text-gray-700" />
        </button>
        <h1 className="text-base font-semibold text-gray-900">About ConfiShare</h1>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-2xl mx-auto">
          {/* Security */}
          <SettingsSection title="Security">
            <SettingsRow
              title="How security works"
              description="Every document is protected with a unique access code. Only recipients with the correct code can view the document contents."
            />
          </SettingsSection>

          {/* Account */}
          <SettingsSection title="Account">
            <SettingsRow
              title="Change password"
              description="Update the password for your ConfiShare account."
            >
              <button
                type="button"
                onClick={() => { setPasswordChanged(false); setShowChangePassword(true); }}
                className="inline-flex items-center gap-1.5 mt-2 text-sm font-medium text-[#059669] hover:text-green-700 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Change password
              </button>
              {passwordChanged && <p role="status" className="mt-2 text-sm text-[#059669]">Password changed successfully.</p>}
            </SettingsRow>
            <SettingsRow
              title="Delete account"
              description="Permanently delete your ConfiShare account and remove imported documents from this device."
            >
              <button
                type="button"
                onClick={() => setShowDeleteAccount(true)}
                className="inline-flex items-center gap-1.5 mt-2 text-sm font-medium text-red-600 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete my account
              </button>
            </SettingsRow>
          </SettingsSection>

          {/* Documents */}
          <SettingsSection title="Documents">
            <SettingsRow
              title="Clear all documents"
              description={
                documentCount === 0
                  ? "There are no imported documents on this device."
                  : `Remove all ${documentCount} imported ${
                      documentCount === 1 ? "document" : "documents"
                    } from this device, including their saved passkeys.`
              }
            >
              <button
                type="button"
                onClick={() => openModal({ type: "clear_all_documents" })}
                disabled={documentCount === 0}
                className="inline-flex items-center gap-1.5 mt-2 text-sm font-medium text-red-600 hover:text-red-700 disabled:text-gray-300 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear all documents
              </button>
            </SettingsRow>
          </SettingsSection>

          {/* Support */}
          <SettingsSection title="Support">
            <SettingsRow
              title="Help & Support"
              description="Need help opening a document or renewing access? Our support team is here to help you"
            >
              <a
                href="mailto:info@confishare.io"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center font-medium justify-between gap-1.5 mt-2 text-sm text-[#059669] hover:text-green-700 transition-colors"
              >
                <Mail className="w-5 h-5" />
                info@confishare.io
              </a>
            </SettingsRow>
          </SettingsSection>

          {/* Legal */}
          <SettingsSection title="Legal">
            <SettingsLinkRow
              title="Privacy Policy"
              description="Learn how we handle your data and protect your privacy."
              href="https://confishare.io/privacy-policy"
            />
            <SettingsLinkRow
              title="Terms of Service"
              description="Read the terms that govern your use of ConfiShare."
              href="https://confishare.io/terms-of-service"
            />
          </SettingsSection>

          {/* More Info */}
          <SettingsSection title="More Info">
            <SettingsRow
              title="More Info"
              description="Confishare is a secure document viewer designed to give you trusted, controlled access to sensitive files across desktop devices."
            />
          </SettingsSection>
        </div>
      </div>
      {showChangePassword && (
        <Modal onClose={closeChangePassword} size="md">
          <form onSubmit={(event) => void handleChangePassword(event)} noValidate className="max-h-[80vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Change password</h2>
            <p className="text-sm text-gray-500 mb-5">Enter your current password and choose a new one.</p>
            {passwordError && <AuthAlert kind="error">{passwordError}</AuthAlert>}
            <PasswordField
              label="Current password"
              autoComplete="current-password"
              value={oldPassword}
              disabled={isChangingPassword}
              error={passwordErrors.old}
              onChange={(event) => { setOldPassword(event.target.value); setPasswordErrors((prev) => ({ ...prev, old: null })); }}
            />
            <PasswordField
              label="New password"
              autoComplete="new-password"
              value={newPassword}
              disabled={isChangingPassword}
              error={passwordErrors.next}
              onChange={(event) => { setNewPassword(event.target.value); setPasswordErrors((prev) => ({ ...prev, next: null })); }}
            />
            <PasswordField
              label="Confirm new password"
              autoComplete="new-password"
              value={confirmPassword}
              disabled={isChangingPassword}
              error={passwordErrors.confirm}
              onChange={(event) => { setConfirmPassword(event.target.value); setPasswordErrors((prev) => ({ ...prev, confirm: null })); }}
            />
            <div className="flex gap-3 mt-6">
              <button type="button" onClick={closeChangePassword} disabled={isChangingPassword} className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200 disabled:opacity-60 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={isChangingPassword} className="flex-1 py-3 rounded-xl bg-[#059669] text-white font-semibold hover:bg-green-700 disabled:opacity-60 cursor-pointer">
                {isChangingPassword ? "Updating..." : "Update password"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {showDeleteAccount && (
        <Modal onClose={() => { if (!isDeletingAccount) setShowDeleteAccount(false); }} size="sm">
          <div className="px-4 py-5 text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-5">
              <Trash2 className="w-7 h-7 text-red-600" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Delete your account?</h2>
            <p className="text-sm text-gray-500 leading-relaxed mb-5">
              This permanently deletes your ConfiShare account. Imported documents and saved access data on this device will also be removed. This cannot be undone.
            </p>
            {deleteError && <p role="alert" className="text-sm text-red-600 mb-4">{deleteError}</p>}
            <div className="flex w-full gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteAccount(false)}
                disabled={isDeletingAccount}
                className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200 disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                disabled={isDeletingAccount}
                className="flex-1 py-3 rounded-xl bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {isDeletingAccount ? "Deleting..." : "Delete account"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
