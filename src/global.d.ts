export {}

declare global {
  interface Window {
    drmApi: {
      decryptCDC: (container: unknown, passKey: string) => Promise<{ decryptedPayload: string; contentKey: string }>;
      decryptPayload: (container: unknown, contentKey: string) => Promise<string>;
      setSecureData: (docId: string, key: string, value: string) => Promise<boolean>;
      getSecureData: (docId: string, key: string) => Promise<string | null>;
      removeDocData: (docId: string) => Promise<boolean>;
      /** Removes every secure-store namespace whose name starts with prefix. */
      removeDataWithPrefix: (prefix: string) => Promise<number>;
      /** Latest server time seen in an API `Date` header (ms since epoch), or null. */
      getLastServerTime: () => Promise<number | null>;
      saveList: (documents: unknown[]) => Promise<boolean>;
      loadList: () => Promise<unknown[]>;
      saveFileLocally: (docId: string, fileName: string, arrayBuffer: ArrayBuffer) => Promise<string>;
      readLocalFile: (localPath: string) => Promise<Uint8Array>;
      deleteLocalFile: (localPath: string) => Promise<boolean>;
      convertToPdf: (docId: string, base64Data: string, originalName: string, originalMime: string) => Promise<Uint8Array>;
    };
    /** Files opened from outside the app. Missing when running in a plain browser. */
    fileOpen?: {
      takePending: () => Promise<{ files: { name: string; data: ArrayBuffer }[]; skipped: string[] }>;
      /** Returns a function that stops listening. */
      onAvailable: (callback: () => void) => () => void;
    };
    ipcRenderer: {
      invoke: (channel: string, ...args: unknown[]) => Promise<unknown>;
      send: (channel: string, ...args: unknown[]) => void;
      on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void;
      off: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void;
    };
  }
}
