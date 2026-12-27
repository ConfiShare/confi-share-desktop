import { useEffect } from 'react';
import { useApp } from '../store/AppContext';

/**
 * Sends .cdc files (and zips of them) opened from outside the app, such as a
 * double-click on an email attachment, to the usual import confirmation.
 * Mounted inside the signed-in app, so a file opened before sign-in waits in
 * the main process until the user has signed in.
 */
export function useOpenedFiles() {
  const { openModal } = useApp();

  useEffect(() => {
    const bridge = window.fileOpen;
    if (!bridge) return;
    let cancelled = false;

    async function importPending() {
      try {
        const { files } = await bridge!.takePending();
        if (cancelled || files.length === 0) return;
        const pendingFiles = files.map(
          (f) =>
            new File([f.data], f.name, {
              type: f.name.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/json',
            }),
        );
        openModal({ type: 'import_confirm', pendingFiles });
      } catch (error) {
        console.error('Failed to open files from outside the app:', error);
      }
    }

    void importPending();
    const stop = bridge.onAvailable(() => void importPending());
    return () => {
      cancelled = true;
      stop();
    };
  }, [openModal]);
}
