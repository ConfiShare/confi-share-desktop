import * as J from "electron";
import { app as C } from "electron";
import { fileURLToPath as Z } from "node:url";
import a from "node:path";
import c from "node:fs";
import F from "node:crypto";
import { execFile as Q } from "node:child_process";
import "child_process";
function Y(t, e) {
  try {
    const r = typeof t == "string" ? JSON.parse(t) : t;
    if (typeof r != "object" || r === null)
      throw new Error("Invalid wrappedKey structure");
    const n = r, o = typeof n.iv == "string" ? n.iv : n.wrappedIv, i = typeof n.tag == "string" ? n.tag : n.authTag, f = typeof n.wrapped == "string" ? n.wrapped : typeof n.ciphertext == "string" ? n.ciphertext : n.encryptedKey;
    if (typeof o != "string" || typeof i != "string" || typeof f != "string")
      throw new Error("Invalid wrappedKey fields");
    const s = Buffer.from(o, "base64"), u = Buffer.from(i, "base64"), d = Buffer.from(f, "base64"), l = F.createDecipheriv("aes-256-gcm", e, s);
    return l.setAuthTag(u), Buffer.concat([l.update(d), l.final()]);
  } catch (r) {
    const n = r instanceof Error ? r.message : "Unknown unwrap error";
    throw console.error("unwrapKeyWithPass failed:", n), r;
  }
}
function $(t, e, r, n) {
  try {
    const o = F.createDecipheriv("aes-256-gcm", e, r);
    return o.setAuthTag(n), Buffer.concat([o.update(t), o.final()]);
  } catch (o) {
    const i = o instanceof Error ? o.message : "Unknown decrypt error";
    throw console.error("aesGcmDecrypt failed:", i), o;
  }
}
async function M(t, e) {
  if (typeof t != "object" || t === null)
    throw new Error("Invalid container format");
  const r = t, n = r.meta;
  if (typeof n != "object" || n === null)
    throw new Error("Invalid container metadata");
  const o = n, i = r.payload;
  if (typeof i != "string")
    throw new Error("Invalid container payload");
  if (typeof o.iv != "string" || typeof o.tag != "string")
    throw new Error("Invalid container crypto metadata");
  const f = F.createHash("sha256").update(e).digest("hex"), s = typeof o.salt == "string" ? o.salt : String(o.salt ?? ""), u = Buffer.from(s, "base64"), d = Buffer.from(s, "base64url"), l = [
    { name: "Raw PassKey + String Salt", p: e, s },
    { name: "Raw PassKey + Base64 Salt", p: e, s: u },
    { name: "Raw PassKey + Base64url Salt", p: e, s: d },
    { name: "Hashed PassKey + String Salt", p: f, s },
    { name: "Hashed PassKey + Base64 Salt", p: f, s: u },
    { name: "Hashed PassKey + Base64url Salt", p: f, s: d }
  ];
  let h = null;
  for (const x of l)
    try {
      const g = F.pbkdf2Sync(x.p, x.s, 1e5, 32, "sha256"), E = Y(o.wrappedKey, g), H = Buffer.from(o.iv, "base64"), X = Buffer.from(o.tag, "base64"), q = Buffer.from(i, "base64"), G = $(q, E, H, X);
      return console.log(`Successfully decrypted using ${x.name}`), {
        decryptedPayload: G.toString("utf8"),
        contentKey: E.toString("base64")
      };
    } catch (g) {
      const E = g instanceof Error ? g.message : "Unknown variation error";
      console.error(`${x.name} failed:`, E), h = g;
    }
  const L = h instanceof Error ? h.message : "Unknown decryption error";
  throw new Error(`Decryption failed: All variations failed. Last error: ${L}`);
}
async function ee(t, e) {
  if (typeof t != "object" || t === null)
    throw new Error("Invalid container format");
  const r = t, n = r.meta;
  if (typeof n != "object" || n === null)
    throw new Error("Invalid container metadata");
  const o = n, i = r.payload;
  if (typeof i != "string")
    throw new Error("Invalid container payload");
  if (typeof o.iv != "string" || typeof o.tag != "string")
    throw new Error("Invalid container crypto metadata");
  const f = Buffer.from(e, "base64"), s = Buffer.from(o.iv, "base64"), u = Buffer.from(o.tag, "base64"), d = Buffer.from(i, "base64");
  return $(d, f, s, u).toString("utf8");
}
function N() {
  return process.mas === !0;
}
const te = "MAS_OFFICE_CONVERSION_UNAVAILABLE", re = "Office-to-PDF conversion is unavailable in the Mac App Store build. This build previews DOCX, XLSX, PPTX, ODT, ODS, ODP, CSV, TSV, TXT, RTF, PDF, and image files in-app. Legacy .doc and .ppt files are not supported in the App Store build; .xls uses the built-in preview.";
function K() {
  return new Error(`${te}: ${re}`);
}
const O = a.join(C.getPath("userData"), "temp_conversions");
let R = Promise.resolve(), S = null;
function ne() {
  if (N())
    throw K();
  if (S) return S;
  const t = process.platform, e = [], r = t === "win32" ? "soffice.exe" : "soffice", n = a.join("libreoffice", "program", r), o = process.env.APP_ROOT ? a.resolve(process.env.APP_ROOT) : process.cwd();
  if (e.push(a.join(C.getAppPath(), "resources", n)), e.push(a.join(a.dirname(C.getAppPath()), "resources", n)), e.push(a.join(o, "resources", n)), e.push(a.join(process.resourcesPath, n)), e.push(a.join(process.cwd(), "resources", n)), e.push(a.join(process.cwd(), "..", "resources", n)), t === "win32") {
    const i = process.env.PROGRAMFILES || "C:\\Program Files", f = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    e.push(
      a.join(i, "LibreOffice", "program", r),
      a.join(f, "LibreOffice", "program", r)
    );
  } else t === "darwin" ? e.push("/Applications/LibreOffice.app/Contents/MacOS/soffice") : e.push(
    "/usr/bin/soffice",
    "/usr/bin/libreoffice",
    "/usr/local/bin/soffice",
    "/usr/bin/soffice.bin"
  );
  for (const i of e)
    if (c.existsSync(i))
      return S = i, console.log(`[LibreOffice] Detected soffice executable at: ${i}`), i;
  return S = r, console.log("[LibreOffice] soffice executable not found in standard paths; falling back to global PATH lookup."), S;
}
function oe(t, e, r) {
  const n = (f) => {
    if (!f) return null;
    const s = a.extname(f).toLowerCase();
    return s === ".pdf" ? { ext: ".pdf", mime: "application/pdf" } : s === ".txt" ? { ext: ".txt", mime: "text/plain" } : s === ".csv" ? { ext: ".csv", mime: "text/csv" } : s === ".rtf" ? { ext: ".rtf", mime: "application/rtf" } : s === ".docx" ? { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } : s === ".doc" ? { ext: ".doc", mime: "application/msword" } : s === ".odt" ? { ext: ".odt", mime: "application/vnd.oasis.opendocument.text" } : s === ".xlsx" ? { ext: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } : s === ".xls" ? { ext: ".xls", mime: "application/vnd.ms-excel" } : s === ".ods" ? { ext: ".ods", mime: "application/vnd.oasis.opendocument.spreadsheet" } : s === ".pptx" ? { ext: ".pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" } : s === ".ppt" ? { ext: ".ppt", mime: "application/vnd.ms-powerpoint" } : s === ".odp" ? { ext: ".odp", mime: "application/vnd.oasis.opendocument.presentation" } : s === ".png" ? { ext: ".png", mime: "image/png" } : s === ".jpg" || s === ".jpeg" ? { ext: s, mime: "image/jpeg" } : s === ".gif" ? { ext: ".gif", mime: "image/gif" } : s === ".bmp" ? { ext: ".bmp", mime: "image/bmp" } : s === ".webp" ? { ext: ".webp", mime: "image/webp" } : s === ".svg" ? { ext: ".svg", mime: "image/svg+xml" } : s === ".tif" || s === ".tiff" ? { ext: s, mime: "image/tiff" } : s === ".ico" ? { ext: ".ico", mime: "image/x-icon" } : s === ".avif" ? { ext: ".avif", mime: "image/avif" } : null;
  };
  if (t.length >= 4) {
    const f = t.toString("hex", 0, 4).toUpperCase();
    if (f === "25504446") return { ext: ".pdf", mime: "application/pdf" };
    if (f === "89504E47") return { ext: ".png", mime: "image/png" };
    if (f === "47494638") return { ext: ".gif", mime: "image/gif" };
    if (t[0] === 255 && t[1] === 216) return { ext: ".jpg", mime: "image/jpeg" };
    if (t.toString("hex", 0, 2).toUpperCase() === "424D") return { ext: ".bmp", mime: "image/bmp" };
    if (t.toString("hex", 0, 4).toUpperCase() === "00000100") return { ext: ".ico", mime: "image/x-icon" };
    if (t.toString("ascii", 0, 4) === "RIFF" && t.toString("ascii", 8, 12) === "WEBP")
      return { ext: ".webp", mime: "image/webp" };
    const s = t.toString("hex", 0, 4).toUpperCase();
    if (s === "49492A00" || s === "4D4D002A")
      return { ext: ".tiff", mime: "image/tiff" };
    if (t.toString("utf8", 0, 5) === "{\\rtf")
      return { ext: ".rtf", mime: "application/rtf" };
    if (f === "504B0304") {
      if (e) {
        if (e.includes("word") || e.includes("docx")) return { ext: ".docx", mime: e };
        if (e.includes("sheet") || e.includes("xlsx") || e.includes("excel")) return { ext: ".xlsx", mime: e };
        if (e.includes("presentation") || e.includes("pptx") || e.includes("powerpoint")) return { ext: ".pptx", mime: e };
        if (e.includes("vnd.oasis.opendocument.text")) return { ext: ".odt", mime: e };
        if (e.includes("vnd.oasis.opendocument.spreadsheet")) return { ext: ".ods", mime: e };
        if (e.includes("vnd.oasis.opendocument.presentation")) return { ext: ".odp", mime: e };
      }
      const d = n(r);
      if (d) return d;
      const l = t.toString("utf8");
      return l.includes("word/") ? { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } : l.includes("xl/") ? { ext: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } : l.includes("ppt/") ? { ext: ".pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" } : l.includes("vnd.oasis.opendocument.text") ? { ext: ".odt", mime: "application/vnd.oasis.opendocument.text" } : l.includes("vnd.oasis.opendocument.spreadsheet") ? { ext: ".ods", mime: "application/vnd.oasis.opendocument.spreadsheet" } : l.includes("vnd.oasis.opendocument.presentation") ? { ext: ".odp", mime: "application/vnd.oasis.opendocument.presentation" } : { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    }
    if (t.toString("hex", 0, 8).toUpperCase() === "D0CF11E0A1B11AE1") {
      if (e) {
        if (e.includes("msword") || e.includes("word")) return { ext: ".doc", mime: e };
        if (e.includes("excel") || e.includes("sheet")) return { ext: ".xls", mime: e };
        if (e.includes("powerpoint") || e.includes("presentation")) return { ext: ".ppt", mime: e };
      }
      const d = n(r);
      return d && [".doc", ".xls", ".ppt"].includes(d.ext) ? d : { ext: ".doc", mime: "application/msword" };
    }
  }
  if (t.toString("utf8", 0, 256).trim().toLowerCase().startsWith("<svg"))
    return { ext: ".svg", mime: "image/svg+xml" };
  if (e) {
    if (e === "application/pdf") return { ext: ".pdf", mime: "application/pdf" };
    if (e === "text/plain") return { ext: ".txt", mime: "text/plain" };
    if (e.includes("csv")) return { ext: ".csv", mime: "text/csv" };
    if (e.includes("image/")) {
      if (e.includes("png")) return { ext: ".png", mime: e };
      if (e.includes("jpeg") || e.includes("jpg")) return { ext: ".jpg", mime: e };
      if (e.includes("gif")) return { ext: ".gif", mime: e };
      if (e.includes("bmp")) return { ext: ".bmp", mime: e };
      if (e.includes("webp")) return { ext: ".webp", mime: e };
      if (e.includes("svg")) return { ext: ".svg", mime: e };
      if (e.includes("tiff")) return { ext: ".tiff", mime: e };
      if (e.includes("icon")) return { ext: ".ico", mime: e };
      if (e.includes("avif")) return { ext: ".avif", mime: e };
    }
  }
  const i = n(r);
  return i || { ext: ".txt", mime: "text/plain" };
}
function se() {
  try {
    c.existsSync(O) && c.rmSync(O, { recursive: !0, force: !0 }), c.mkdirSync(O, { recursive: !0 });
  } catch (t) {
    console.error("[LibreOffice] Failed to initialise conversions temp directory:", t);
  }
}
function ie(t, e, r = 3e4) {
  return new Promise((n, o) => {
    const i = Q(t, e, (s, u, d) => {
      if (f && clearTimeout(f), s)
        return console.error("[LibreOffice] soffice execution error:", s), console.error("[LibreOffice] stderr:", d), console.log("[LibreOffice] stdout:", u), o(new Error(`LibreOffice conversion failed: ${s.message}`));
      n();
    }), f = setTimeout(() => {
      console.warn(`[LibreOffice] Conversion timed out after ${r / 1e3}s. Killing soffice...`), i.kill("SIGKILL"), o(new Error("LibreOffice conversion timed out. Please try again."));
    }, r);
  });
}
function ce(t, e, r, n) {
  const o = R.then(async () => {
    const i = oe(e, r, n);
    if (console.log(`[LibreOffice] Detected format for docId ${t}: ${i.ext} (${i.mime})`), i.ext === ".pdf")
      return e;
    if (N())
      throw K();
    const f = Math.random().toString(36).substring(2, 10), s = a.join(O, `${t}_${f}`), u = a.join(s, `input${i.ext}`), d = a.join(s, "input.pdf");
    try {
      c.mkdirSync(s, { recursive: !0 }), c.writeFileSync(u, e);
      const l = ne(), h = a.join(s, "profile"), L = [
        "--headless",
        `-env:UserInstallation=file:///${h.replace(/\\/g, "/")}`,
        "--convert-to",
        "pdf",
        u,
        "--outdir",
        s
      ];
      if (console.log(`[LibreOffice] Starting conversion for docId ${t} using userProfileDir: ${h}`), await ie(l, L), !c.existsSync(d))
        throw new Error("LibreOffice finished converting but no PDF output was found.");
      const x = c.readFileSync(d);
      return console.log(`[LibreOffice] Successfully converted docId ${t} to PDF, size: ${x.length} bytes.`), x;
    } finally {
      try {
        if (c.existsSync(u)) {
          const l = c.statSync(u).size, h = Buffer.alloc(l);
          c.writeFileSync(u, h);
        }
        if (c.existsSync(d)) {
          const l = c.statSync(d).size, h = Buffer.alloc(l);
          c.writeFileSync(d, h);
        }
      } catch (l) {
        console.warn("[LibreOffice] Failed to safely overwrite temporary files during shredding:", l);
      }
      try {
        c.existsSync(s) && (c.rmSync(s, { recursive: !0, force: !0 }), console.log(`[LibreOffice] Safely destroyed temporary session directory: ${s}`));
      } catch (l) {
        console.error(`[LibreOffice] Error deleting temporary session directory ${s}:`, l);
      }
    }
  });
  return R = o.catch((i) => {
    console.error("[LibreOffice] Conversion queue item failed:", i);
  }), o;
}
a.join(C.getPath("temp"), "confi-share");
const T = /* @__PURE__ */ new Set();
function ae(t) {
  try {
    if (c.existsSync(t)) {
      const e = c.readdirSync(t);
      for (const r of e) {
        const n = a.join(t, r);
        if (c.statSync(n).isFile())
          try {
            const o = c.statSync(n).size;
            c.writeFileSync(n, Buffer.alloc(o));
          } catch (o) {
            console.warn(`[documentProcessor] Could not zero file ${r}:`, o);
          }
      }
      c.rmSync(t, { recursive: !0, force: !0 }), console.log(`[documentProcessor] Safely destroyed temp session directory: ${t}`);
    }
  } catch (e) {
    console.error(`[documentProcessor] Error during session cleanup for ${t}:`, e);
  }
  T.delete(t);
}
function fe() {
  console.log(`[documentProcessor] Performing final secure cleanup of ${T.size} active sessions...`);
  for (const t of T)
    ae(t);
}
const { app: y, BrowserWindow: I, ipcMain: m, safeStorage: v, session: V, shell: le } = J, k = a.dirname(Z(import.meta.url)), D = a.join(y.getPath("userData"), "secure_metadata.json"), B = a.join(y.getPath("userData"), "documents.json"), j = a.join(y.getPath("userData"), "stored_docs");
c.existsSync(j) || c.mkdirSync(j, { recursive: !0 });
function w() {
  if (!c.existsSync(D)) return {};
  try {
    return JSON.parse(c.readFileSync(D, "utf-8"));
  } catch {
    return {};
  }
}
function A(t) {
  c.writeFileSync(D, JSON.stringify(t, null, 2));
}
m.handle("docs:save-list", async (t, e) => {
  try {
    return c.writeFileSync(B, JSON.stringify(e, null, 2)), !0;
  } catch (r) {
    return console.error("Failed to save document list:", r), !1;
  }
});
m.handle("docs:load-list", async () => {
  try {
    if (!c.existsSync(B)) return [];
    const t = c.readFileSync(B, "utf-8");
    return JSON.parse(t);
  } catch (t) {
    return console.error("Failed to load document list:", t), [];
  }
});
m.handle("docs:save-file-locally", async (t, e, r, n) => {
  try {
    const o = a.extname(r), i = a.join(j, `${e}${o}`);
    return c.writeFileSync(i, Buffer.from(n)), i;
  } catch (o) {
    throw console.error("Failed to save file locally:", o), o;
  }
});
m.handle("docs:delete-local-file", async (t, e) => {
  try {
    if (typeof e != "string" || !e) return !1;
    const r = a.resolve(e), n = a.resolve(j) + a.sep;
    return r.startsWith(n) ? (c.existsSync(r) && c.unlinkSync(r), !0) : !1;
  } catch (r) {
    return console.error("Failed to delete local file:", r), !1;
  }
});
m.handle("docs:read-local-file", async (t, e) => {
  try {
    if (!c.existsSync(e)) throw new Error("File not found");
    return c.readFileSync(e);
  } catch (r) {
    throw console.error("Failed to read local file:", r), r;
  }
});
m.handle("drm:decrypt-cdc", async (t, e, r) => {
  try {
    return await M(e, r);
  } catch (n) {
    throw console.error("Decryption failed:", n), new Error(`Decryption failed: ${n.message}`);
  }
});
m.handle("drm:decrypt-payload", async (t, e, r) => {
  try {
    return await ee(e, r);
  } catch (n) {
    throw console.error("Payload decryption failed:", n), new Error(`Payload decryption failed: ${n.message}`);
  }
});
m.handle("drm:convert-office-to-pdf", async (t, e, r, n, o) => {
  try {
    const i = Buffer.from(r, "base64");
    return await ce(e, i, o, n);
  } catch (i) {
    throw console.error("Office document conversion IPC failed:", i), new Error(`Office document conversion IPC failed: ${i.message}`);
  }
});
m.handle("secure:set-data", async (t, e, r, n) => {
  if (!v.isEncryptionAvailable())
    throw new Error("Safe storage is not available on this system");
  const o = v.encryptString(n), i = w();
  return i[e] || (i[e] = {}), i[e][r] = o.toString("base64"), A(i), !0;
});
m.handle("secure:get-data", async (t, e, r) => {
  if (!v.isEncryptionAvailable())
    throw new Error("Safe storage is not available on this system");
  const o = w()[e]?.[r];
  if (!o) return null;
  try {
    return v.decryptString(Buffer.from(o, "base64"));
  } catch (i) {
    return console.error(`Failed to decrypt ${r} for ${e}:`, i), null;
  }
});
m.handle("secure:remove-doc-data", async (t, e) => {
  const r = w();
  return r[e] ? (delete r[e], A(r), !0) : !1;
});
m.handle("secure:remove-prefix", async (t, e) => {
  if (typeof e != "string" || !e) return 0;
  const r = w(), n = Object.keys(r).filter((o) => o.startsWith(e));
  for (const o of n) delete r[o];
  return n.length && A(r), n.length;
});
const de = { urls: ["https://server.confishare.io/*"] }, _ = "__confishare_clock__", U = "lastServerTime";
let b = null;
function pe() {
  try {
    if (!v.isEncryptionAvailable()) return null;
    const t = w()[_]?.[U];
    if (!t) return null;
    const e = Number(v.decryptString(Buffer.from(t, "base64")));
    return Number.isFinite(e) ? e : null;
  } catch {
    return null;
  }
}
function ue(t) {
  const e = Date.parse(t);
  if (Number.isFinite(e) && !(b !== null && e <= b)) {
    b = e;
    try {
      if (!v.isEncryptionAvailable()) return;
      const r = w();
      r[_] || (r[_] = {}), r[_][U] = v.encryptString(String(e)).toString("base64"), A(r);
    } catch (r) {
      console.error("Failed to save server time:", r);
    }
  }
}
function me() {
  b = pe(), V.defaultSession.webRequest.onHeadersReceived(de, (t, e) => {
    const r = t.responseHeaders ?? {}, n = Object.keys(r).find((i) => i.toLowerCase() === "date"), o = n ? r[n]?.[0] : void 0;
    o && ue(o), e({});
  });
}
m.handle("clock:get-last-server-time", async () => b);
process.env.APP_ROOT = a.join(k, "..");
const P = process.env.VITE_DEV_SERVER_URL, Ee = a.join(process.env.APP_ROOT, "dist-electron"), W = a.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = P ? a.join(process.env.APP_ROOT, "public") : W;
let p;
const ye = a.join(process.env.VITE_PUBLIC, "app-icon.png");
m.handle("window:set-content-protection", async (t, e) => {
  try {
    const r = I.fromWebContents(t.sender);
    return r ? (r.setContentProtection(!!e), !0) : !1;
  } catch (r) {
    return console.error("Failed to set content protection:", r), !1;
  }
});
function he(t) {
  const e = (t.control || t.meta) && ["Equal", "NumpadAdd", "Minus", "NumpadSubtract", "Digit0", "Numpad0"].includes(t.code), r = (t.control || t.meta) && t.code === "KeyP", n = (t.control || t.meta) && t.code === "KeyS", o = (y.isPackaged || !P) && (t.code === "F12" || (t.control || t.meta) && t.shift && t.code === "KeyI" || (t.control || t.meta) && t.alt && t.code === "KeyI");
  return e || r || n || o;
}
function z() {
  p = new I({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    backgroundColor: "#ffffff",
    show: !1,
    // Don't show the window until it's ready to avoid white screen
    icon: ye,
    webPreferences: {
      preload: a.join(k, "preload.js"),
      contextIsolation: !0,
      nodeIntegration: !1,
      sandbox: !0
    }
  }), p.setContentProtection(!1), p.webContents.setZoomFactor(1), p.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {
  }), p.webContents.on("zoom-changed", (t) => {
    t.preventDefault(), p?.webContents.setZoomFactor(1);
  }), p.webContents.on("before-input-event", (t, e) => {
    e.type === "keyDown" && he(e) && t.preventDefault();
  }), p.webContents.on("context-menu", (t) => {
    t.preventDefault();
  }), p.once("ready-to-show", () => {
    p?.show();
  }), p.webContents.setWindowOpenHandler(({ url: t }) => ((t === "https://confishare.io/privacy-policy" || t === "https://confishare.io/terms-of-service") && le.openExternal(t).catch((e) => {
    console.error("Failed to open legal page:", e);
  }), { action: "deny" })), p.webContents.on("will-navigate", (t) => {
    t.preventDefault();
  }), (y.isPackaged || !P) && p.webContents.on("devtools-opened", () => {
    p?.webContents.closeDevTools();
  }), P ? p.loadURL(P) : p.loadFile(a.join(W, "index.html"));
}
y.on("window-all-closed", () => {
  process.platform !== "darwin" && (y.quit(), p = null);
});
y.on("activate", () => {
  I.getAllWindows().length === 0 && z();
});
y.whenReady().then(() => {
  V.defaultSession.on("will-download", (t) => {
    t.preventDefault();
  }), se(), me(), z();
});
y.on("will-quit", () => {
  try {
    fe();
  } catch (t) {
    console.error("Failed to securely wipe active CDC sessions:", t);
  }
  try {
    const t = a.join(y.getPath("userData"), "temp_conversions");
    c.existsSync(t) && c.rmSync(t, { recursive: !0, force: !0 });
  } catch (t) {
    console.error("Failed to clean up temp conversions directory on quit:", t);
  }
});
export {
  Ee as MAIN_DIST,
  W as RENDERER_DIST,
  P as VITE_DEV_SERVER_URL
};
//# sourceMappingURL=main.js.map
