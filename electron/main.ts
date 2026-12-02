import * as electron from 'electron'
import type { BrowserWindow as BrowserWindowType } from 'electron'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import { decryptCDCContainer, decryptPayloadWithKey } from './crypto.js'
import { convertToPdfSecurely, ensureConversionDirReady } from './conversion.js'
import { openCDCFile, cleanupSession, cleanupAllSessions } from './documentProcessor.js'

const { app, BrowserWindow, ipcMain, safeStorage, session, shell } = electron

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// --- DRM IPC Handlers ---

const SECURE_DATA_PATH = path.join(app.getPath('userData'), 'secure_metadata.json');
const DOCUMENTS_LIST_PATH = path.join(app.getPath('userData'), 'documents.json');
const STORED_DOCS_DIR = path.join(app.getPath('userData'), 'stored_docs');

// Create stored_docs directory if it doesn't exist
if (!fs.existsSync(STORED_DOCS_DIR)) {
  fs.mkdirSync(STORED_DOCS_DIR, { recursive: true });
}

function readSecureMetadata() {
  if (!fs.existsSync(SECURE_DATA_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(SECURE_DATA_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

function writeSecureMetadata(data: any) {
  fs.writeFileSync(SECURE_DATA_PATH, JSON.stringify(data, null, 2));
}

// Handler to save the document list
ipcMain.handle('docs:save-list', async (_event, documents) => {
  try {
    fs.writeFileSync(DOCUMENTS_LIST_PATH, JSON.stringify(documents, null, 2));
    return true;
  } catch (error) {
    console.error('Failed to save document list:', error);
    return false;
  }
});

// Handler to load the document list
ipcMain.handle('docs:load-list', async () => {
  try {
    if (!fs.existsSync(DOCUMENTS_LIST_PATH)) return [];
    const data = fs.readFileSync(DOCUMENTS_LIST_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Failed to load document list:', error);
    return [];
  }
});

// Handler to save an imported file locally
ipcMain.handle('docs:save-file-locally', async (_event, docId, fileName, arrayBuffer) => {
  try {
    const fileExt = path.extname(fileName);
    const localPath = path.join(STORED_DOCS_DIR, `${docId}${fileExt}`);
    fs.writeFileSync(localPath, Buffer.from(arrayBuffer));
    return localPath;
  } catch (error) {
    console.error('Failed to save file locally:', error);
    throw error;
  }
});

// Handler to delete an imported file. Only files inside stored_docs can be removed.
ipcMain.handle('docs:delete-local-file', async (_event, localPath) => {
  try {
    if (typeof localPath !== 'string' || !localPath) return false;
    const resolved = path.resolve(localPath);
    const storedRoot = path.resolve(STORED_DOCS_DIR) + path.sep;
    if (!resolved.startsWith(storedRoot)) return false;
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
    return true;
  } catch (error) {
    console.error('Failed to delete local file:', error);
    return false;
  }
});

// Handler to read a local file
ipcMain.handle('docs:read-local-file', async (_event, localPath) => {
  try {
    if (!fs.existsSync(localPath)) throw new Error('File not found');
    return fs.readFileSync(localPath);
  } catch (error) {
    console.error('Failed to read local file:', error);
    throw error;
  }
});

// Handler to decrypt the CDC container using passKey
ipcMain.handle('drm:decrypt-cdc', async (_event, container, passKey) => {
  try {
    return await decryptCDCContainer(container, passKey);
  } catch (error: any) {
    console.error('Decryption failed:', error);
    throw new Error(`Decryption failed: ${error.message}`);
  }
});

// Handler to decrypt payload using already unwrapped contentKey
ipcMain.handle('drm:decrypt-payload', async (_event, container, contentKey) => {
  try {
    return await decryptPayloadWithKey(container, contentKey);
  } catch (error: any) {
    console.error('Payload decryption failed:', error);
    throw new Error(`Payload decryption failed: ${error.message}`);
  }
});

// IPC Handler to convert Word, Excel, PowerPoint, RTF, or TXT documents to PDF securely
ipcMain.handle('drm:convert-office-to-pdf', async (_event, docId, base64Data, originalName, originalMime) => {
  try {
    const buffer = Buffer.from(base64Data, 'base64');
    const pdfBuffer = await convertToPdfSecurely(docId, buffer, originalMime, originalName);
    return pdfBuffer;
  } catch (error: any) {
    console.error('Office document conversion IPC failed:', error);
    throw new Error(`Office document conversion IPC failed: ${error.message}`);
  }
});

// IPC Handler to open CDC document through secure pipeline
ipcMain.handle('open-cdc-file', async (_event, filePath, passKey) => {
  try {
    return await openCDCFile(filePath, passKey);
  } catch (error: any) {
    console.error('Secure CDC document viewer pipeline failed:', error);
    throw new Error(error.message || 'Secure CDC document viewer pipeline failed.');
  }
});

// IPC Handler to close CDC session workspace
ipcMain.handle('close-cdc-session', async (_event, sessionDir) => {
  try {
    cleanupSession(sessionDir);
    return true;
  } catch (error) {
    console.error('Failed to close secure session:', error);
    return false;
  }
});

// Secure storage handlers using Electron's safeStorage
ipcMain.handle('secure:set-data', async (_event, docId, key, value) => {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Safe storage is not available on this system');
  }

  const encrypted = safeStorage.encryptString(value);
  const metadata = readSecureMetadata();
  
  if (!metadata[docId]) metadata[docId] = {};
  metadata[docId][key] = encrypted.toString('base64');
  
  writeSecureMetadata(metadata);
  return true;
});

ipcMain.handle('secure:get-data', async (_event, docId, key) => {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Safe storage is not available on this system');
  }

  const metadata = readSecureMetadata();
  const encryptedBase64 = metadata[docId]?.[key];
  
  if (!encryptedBase64) return null;
  
  try {
    const decrypted = safeStorage.decryptString(Buffer.from(encryptedBase64, 'base64'));
    return decrypted;
  } catch (error) {
    console.error(`Failed to decrypt ${key} for ${docId}:`, error);
    return null;
  }
});

ipcMain.handle('secure:remove-doc-data', async (_event, docId) => {
  const metadata = readSecureMetadata();
  if (metadata[docId]) {
    delete metadata[docId];
    writeSecureMetadata(metadata);
    return true;
  }
  return false;
});

// The built directory structure
//
// ├─┬─┬ dist
// │ │ └── index.html
// │ │
// │ ├─┬ dist-electron
// │ │ ├── main.js
// │ │ └── preload.js
// │
process.env.APP_ROOT = path.join(__dirname, '..')

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron')
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist')

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(process.env.APP_ROOT, 'public')
  : RENDERER_DIST

let win: BrowserWindowType | null
const APP_ICON_PATH = path.join(process.env.VITE_PUBLIC!, 'app-icon.png')

// IPC handlers belong to the app process, so register this only once.
ipcMain.handle('window:set-content-protection', async (event, enable: boolean) => {
  try {
    const senderWindow = BrowserWindow.fromWebContents(event.sender)
    if (!senderWindow) return false
    senderWindow.setContentProtection(Boolean(enable))
    return true
  } catch (err) {
    console.error('Failed to set content protection:', err)
    return false
  }
})

function isBlockedShortcut(input: Electron.Input): boolean {
  const isZoomShortcut =
    (input.control || input.meta) &&
    ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'Digit0', 'Numpad0'].includes(input.code)
  const isPrintShortcut = (input.control || input.meta) && input.code === 'KeyP'
  const isSaveOrDownloadShortcut = (input.control || input.meta) && input.code === 'KeyS'
  
  // Strictly block DevTools key combos in production
  const isDevTools = (app.isPackaged || !VITE_DEV_SERVER_URL) && (
    input.code === 'F12' ||
    ((input.control || input.meta) && input.shift && input.code === 'KeyI') ||
    ((input.control || input.meta) && input.alt && input.code === 'KeyI')
  )
  
  return isZoomShortcut || isPrintShortcut || isSaveOrDownloadShortcut || isDevTools
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#ffffff',
    show: false, // Don't show the window until it's ready to avoid white screen
    icon: APP_ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Allow screenshots and screen sharing/recording tools to capture the app window.
  win.setContentProtection(false)

  // Keep app-level zoom fixed; the document viewer controls zoom itself.
  win.webContents.setZoomFactor(1)
  win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {})
  win.webContents.on('zoom-changed', (event) => {
    event.preventDefault()
    win?.webContents.setZoomFactor(1)
  })
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && isBlockedShortcut(input)) {
      event.preventDefault()
    }
  })
  win.webContents.on('context-menu', (event) => {
    event.preventDefault()
  })

  // Show window when it's ready to handle the 'white screen' flash
  win.once('ready-to-show', () => {
    win?.show()
  })

  // Open only the legal pages in the system browser. Keep other popups blocked.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url === 'https://confishare.io/privacy-policy' ||
      url === 'https://confishare.io/terms-of-service'
    ) {
      void shell.openExternal(url).catch((error) => {
        console.error('Failed to open legal page:', error)
      })
    }
    return { action: 'deny' }
  })

  // Prevent navigation inside the window to any untrusted external domains
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  // Block DevTools from opening in production environment
  if (app.isPackaged || !VITE_DEV_SERVER_URL) {
    win.webContents.on('devtools-opened', () => {
      win?.webContents.closeDevTools()
    })
  }

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }
}

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.whenReady().then(() => {
  // Block file downloads for restricted document viewing.
  session.defaultSession.on('will-download', (event) => {
    event.preventDefault()
  })
  ensureConversionDirReady(); // Prepare secure temp dir
  createWindow()
})

app.on('will-quit', () => {
  // Wipes all active in-memory CDC session directories
  try {
    cleanupAllSessions()
  } catch (err) {
    console.error('Failed to securely wipe active CDC sessions:', err)
  }

  // Clear any remaining temporary conversion files on quit
  try {
    const tempDir = path.join(app.getPath('userData'), 'temp_conversions');
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.error('Failed to clean up temp conversions directory on quit:', err);
  }
})
