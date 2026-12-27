import * as ee from "electron";
import { app as F } from "electron";
import { fileURLToPath as te } from "node:url";
import a from "node:path";
import c from "node:fs";
import L from "node:crypto";
import { execFile as re } from "node:child_process";
import "child_process";
function ne(t, e) {
  try {
    const r = typeof t == "string" ? JSON.parse(t) : t;
    if (typeof r != "object" || r === null)
      throw new Error("Invalid wrappedKey structure");
    const n = r, o = typeof n.iv == "string" ? n.iv : n.wrappedIv, i = typeof n.tag == "string" ? n.tag : n.authTag, f = typeof n.wrapped == "string" ? n.wrapped : typeof n.ciphertext == "string" ? n.ciphertext : n.encryptedKey;
    if (typeof o != "string" || typeof i != "string" || typeof f != "string")
      throw new Error("Invalid wrappedKey fields");
    const s = Buffer.from(o, "base64"), m = Buffer.from(i, "base64"), u = Buffer.from(f, "base64"), d = L.createDecipheriv("aes-256-gcm", e, s);
    return d.setAuthTag(m), Buffer.concat([d.update(u), d.final()]);
  } catch (r) {
    const n = r instanceof Error ? r.message : "Unknown unwrap error";
    throw console.error("unwrapKeyWithPass failed:", n), r;
  }
}
function U(t, e, r, n) {
  try {
    const o = L.createDecipheriv("aes-256-gcm", e, r);
    return o.setAuthTag(n), Buffer.concat([o.update(t), o.final()]);
  } catch (o) {
    const i = o instanceof Error ? o.message : "Unknown decrypt error";
    throw console.error("aesGcmDecrypt failed:", i), o;
  }
}
async function oe(t, e) {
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
  const f = L.createHash("sha256").update(e).digest("hex"), s = typeof o.salt == "string" ? o.salt : String(o.salt ?? ""), m = Buffer.from(s, "base64"), u = Buffer.from(s, "base64url"), d = [
    { name: "Raw PassKey + String Salt", p: e, s },
    { name: "Raw PassKey + Base64 Salt", p: e, s: m },
    { name: "Raw PassKey + Base64url Salt", p: e, s: u },
    { name: "Hashed PassKey + String Salt", p: f, s },
    { name: "Hashed PassKey + Base64 Salt", p: f, s: m },
    { name: "Hashed PassKey + Base64url Salt", p: f, s: u }
  ];
  let h = null;
  for (const x of d)
    try {
      const S = L.pbkdf2Sync(x.p, x.s, 1e5, 32, "sha256"), O = ne(o.wrappedKey, S), Z = Buffer.from(o.iv, "base64"), Q = Buffer.from(o.tag, "base64"), Y = Buffer.from(i, "base64"), M = U(Y, O, Z, Q);
      return console.log(`Successfully decrypted using ${x.name}`), {
        decryptedPayload: M.toString("utf8"),
        contentKey: O.toString("base64")
      };
    } catch (S) {
      const O = S instanceof Error ? S.message : "Unknown variation error";
      console.error(`${x.name} failed:`, O), h = S;
    }
  const D = h instanceof Error ? h.message : "Unknown decryption error";
  throw new Error(`Decryption failed: All variations failed. Last error: ${D}`);
}
async function se(t, e) {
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
  const f = Buffer.from(e, "base64"), s = Buffer.from(o.iv, "base64"), m = Buffer.from(o.tag, "base64"), u = Buffer.from(i, "base64");
  return U(u, f, s, m).toString("utf8");
}
function V() {
  return process.mas === !0;
}
const ie = "MAS_OFFICE_CONVERSION_UNAVAILABLE", ce = "Office-to-PDF conversion is unavailable in the Mac App Store build. This build previews DOCX, XLSX, PPTX, ODT, ODS, ODP, CSV, TSV, TXT, RTF, PDF, and image files in-app. Legacy .doc and .ppt files are not supported in the App Store build; .xls uses the built-in preview.";
function z() {
  return new Error(`${ie}: ${ce}`);
}
const _ = a.join(F.getPath("userData"), "temp_conversions");
let K = Promise.resolve(), b = null;
function ae() {
  if (V())
    throw z();
  if (b) return b;
  const t = process.platform, e = [], r = t === "win32" ? "soffice.exe" : "soffice", n = a.join("libreoffice", "program", r), o = process.env.APP_ROOT ? a.resolve(process.env.APP_ROOT) : process.cwd();
  if (e.push(a.join(F.getAppPath(), "resources", n)), e.push(a.join(a.dirname(F.getAppPath()), "resources", n)), e.push(a.join(o, "resources", n)), e.push(a.join(process.resourcesPath, n)), e.push(a.join(process.cwd(), "resources", n)), e.push(a.join(process.cwd(), "..", "resources", n)), t === "win32") {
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
      return b = i, console.log(`[LibreOffice] Detected soffice executable at: ${i}`), i;
  return b = r, console.log("[LibreOffice] soffice executable not found in standard paths; falling back to global PATH lookup."), b;
}
function fe(t, e, r) {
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
      const u = n(r);
      if (u) return u;
      const d = t.toString("utf8");
      return d.includes("word/") ? { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } : d.includes("xl/") ? { ext: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } : d.includes("ppt/") ? { ext: ".pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" } : d.includes("vnd.oasis.opendocument.text") ? { ext: ".odt", mime: "application/vnd.oasis.opendocument.text" } : d.includes("vnd.oasis.opendocument.spreadsheet") ? { ext: ".ods", mime: "application/vnd.oasis.opendocument.spreadsheet" } : d.includes("vnd.oasis.opendocument.presentation") ? { ext: ".odp", mime: "application/vnd.oasis.opendocument.presentation" } : { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    }
    if (t.toString("hex", 0, 8).toUpperCase() === "D0CF11E0A1B11AE1") {
      if (e) {
        if (e.includes("msword") || e.includes("word")) return { ext: ".doc", mime: e };
        if (e.includes("excel") || e.includes("sheet")) return { ext: ".xls", mime: e };
        if (e.includes("powerpoint") || e.includes("presentation")) return { ext: ".ppt", mime: e };
      }
      const u = n(r);
      return u && [".doc", ".xls", ".ppt"].includes(u.ext) ? u : { ext: ".doc", mime: "application/msword" };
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
function le() {
  try {
    c.existsSync(_) && c.rmSync(_, { recursive: !0, force: !0 }), c.mkdirSync(_, { recursive: !0 });
  } catch (t) {
    console.error("[LibreOffice] Failed to initialise conversions temp directory:", t);
  }
}
function de(t, e, r = 3e4) {
  return new Promise((n, o) => {
    const i = re(t, e, (s, m, u) => {
      if (f && clearTimeout(f), s)
        return console.error("[LibreOffice] soffice execution error:", s), console.error("[LibreOffice] stderr:", u), console.log("[LibreOffice] stdout:", m), o(new Error(`LibreOffice conversion failed: ${s.message}`));
      n();
    }), f = setTimeout(() => {
      console.warn(`[LibreOffice] Conversion timed out after ${r / 1e3}s. Killing soffice...`), i.kill("SIGKILL"), o(new Error("LibreOffice conversion timed out. Please try again."));
    }, r);
  });
}
function ue(t, e, r, n) {
  const o = K.then(async () => {
    const i = fe(e, r, n);
    if (console.log(`[LibreOffice] Detected format for docId ${t}: ${i.ext} (${i.mime})`), i.ext === ".pdf")
      return e;
    if (V())
      throw z();
    const f = Math.random().toString(36).substring(2, 10), s = a.join(_, `${t}_${f}`), m = a.join(s, `input${i.ext}`), u = a.join(s, "input.pdf");
    try {
      c.mkdirSync(s, { recursive: !0 }), c.writeFileSync(m, e);
      const d = ae(), h = a.join(s, "profile"), D = [
        "--headless",
        `-env:UserInstallation=file:///${h.replace(/\\/g, "/")}`,
        "--convert-to",
        "pdf",
        m,
        "--outdir",
        s
      ];
      if (console.log(`[LibreOffice] Starting conversion for docId ${t} using userProfileDir: ${h}`), await de(d, D), !c.existsSync(u))
        throw new Error("LibreOffice finished converting but no PDF output was found.");
      const x = c.readFileSync(u);
      return console.log(`[LibreOffice] Successfully converted docId ${t} to PDF, size: ${x.length} bytes.`), x;
    } finally {
      try {
        if (c.existsSync(m)) {
          const d = c.statSync(m).size, h = Buffer.alloc(d);
          c.writeFileSync(m, h);
        }
        if (c.existsSync(u)) {
          const d = c.statSync(u).size, h = Buffer.alloc(d);
          c.writeFileSync(u, h);
        }
      } catch (d) {
        console.warn("[LibreOffice] Failed to safely overwrite temporary files during shredding:", d);
      }
      try {
        c.existsSync(s) && (c.rmSync(s, { recursive: !0, force: !0 }), console.log(`[LibreOffice] Safely destroyed temporary session directory: ${s}`));
      } catch (d) {
        console.error(`[LibreOffice] Error deleting temporary session directory ${s}:`, d);
      }
    }
  });
  return K = o.catch((i) => {
    console.error("[LibreOffice] Conversion queue item failed:", i);
  }), o;
}
a.join(F.getPath("temp"), "confi-share");
const j = /* @__PURE__ */ new Set();
function pe(t) {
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
  j.delete(t);
}
function me() {
  console.log(`[documentProcessor] Performing final secure cleanup of ${j.size} active sessions...`);
  for (const t of j)
    pe(t);
}
const ye = [".cdc", ".zip"], he = 100 * 1024 * 1024, ve = 50, g = [];
function xe(t) {
  return typeof t != "string" || !t || t.startsWith("-") ? !1 : ye.includes(a.extname(t).toLowerCase());
}
function R(t) {
  let e = 0;
  for (const r of t) {
    if (!xe(r)) continue;
    const n = a.resolve(r);
    g.includes(n) || g.length >= ve || (g.push(n), e++);
  }
  return e;
}
function ge() {
  return g.length > 0;
}
function we() {
  const t = g.splice(0, g.length), e = [], r = [];
  for (const n of t) {
    const o = a.basename(n);
    try {
      const i = c.statSync(n);
      if (!i.isFile() || i.size > he) {
        r.push(o);
        continue;
      }
      const f = c.readFileSync(n);
      e.push({ name: o, data: f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) });
    } catch {
      r.push(o);
    }
  }
  return { files: e, skipped: r };
}
const { app: p, BrowserWindow: $, ipcMain: y, safeStorage: v, session: W, shell: Se } = ee, H = a.dirname(te(import.meta.url)), I = a.join(p.getPath("userData"), "secure_metadata.json"), B = a.join(p.getPath("userData"), "documents.json"), A = a.join(p.getPath("userData"), "stored_docs");
c.existsSync(A) || c.mkdirSync(A, { recursive: !0 });
function w() {
  if (!c.existsSync(I)) return {};
  try {
    return JSON.parse(c.readFileSync(I, "utf-8"));
  } catch {
    return {};
  }
}
function T(t) {
  c.writeFileSync(I, JSON.stringify(t, null, 2));
}
y.handle("docs:save-list", async (t, e) => {
  try {
    return c.writeFileSync(B, JSON.stringify(e, null, 2)), !0;
  } catch (r) {
    return console.error("Failed to save document list:", r), !1;
  }
});
y.handle("docs:load-list", async () => {
  try {
    if (!c.existsSync(B)) return [];
    const t = c.readFileSync(B, "utf-8");
    return JSON.parse(t);
  } catch (t) {
    return console.error("Failed to load document list:", t), [];
  }
});
y.handle("docs:save-file-locally", async (t, e, r, n) => {
  try {
    const o = a.extname(r), i = a.join(A, `${e}${o}`);
    return c.writeFileSync(i, Buffer.from(n)), i;
  } catch (o) {
    throw console.error("Failed to save file locally:", o), o;
  }
});
y.handle("docs:delete-local-file", async (t, e) => {
  try {
    if (typeof e != "string" || !e) return !1;
    const r = a.resolve(e), n = a.resolve(A) + a.sep;
    return r.startsWith(n) ? (c.existsSync(r) && c.unlinkSync(r), !0) : !1;
  } catch (r) {
    return console.error("Failed to delete local file:", r), !1;
  }
});
y.handle("docs:read-local-file", async (t, e) => {
  try {
    if (!c.existsSync(e)) throw new Error("File not found");
    return c.readFileSync(e);
  } catch (r) {
    throw console.error("Failed to read local file:", r), r;
  }
});
y.handle("drm:decrypt-cdc", async (t, e, r) => {
  try {
    return await oe(e, r);
  } catch (n) {
    throw console.error("Decryption failed:", n), new Error(`Decryption failed: ${n.message}`);
  }
});
y.handle("drm:decrypt-payload", async (t, e, r) => {
  try {
    return await se(e, r);
  } catch (n) {
    throw console.error("Payload decryption failed:", n), new Error(`Payload decryption failed: ${n.message}`);
  }
});
y.handle("drm:convert-office-to-pdf", async (t, e, r, n, o) => {
  try {
    const i = Buffer.from(r, "base64");
    return await ue(e, i, o, n);
  } catch (i) {
    throw console.error("Office document conversion IPC failed:", i), new Error(`Office document conversion IPC failed: ${i.message}`);
  }
});
y.handle("secure:set-data", async (t, e, r, n) => {
  if (!v.isEncryptionAvailable())
    throw new Error("Safe storage is not available on this system");
  const o = v.encryptString(n), i = w();
  return i[e] || (i[e] = {}), i[e][r] = o.toString("base64"), T(i), !0;
});
y.handle("secure:get-data", async (t, e, r) => {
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
y.handle("secure:remove-doc-data", async (t, e) => {
  const r = w();
  return r[e] ? (delete r[e], T(r), !0) : !1;
});
y.handle("secure:remove-prefix", async (t, e) => {
  if (typeof e != "string" || !e) return 0;
  const r = w(), n = Object.keys(r).filter((o) => o.startsWith(e));
  for (const o of n) delete r[o];
  return n.length && T(r), n.length;
});
const be = { urls: ["https://server.confishare.io/*"] }, C = "__confishare_clock__", q = "lastServerTime";
let P = null;
function Pe() {
  try {
    if (!v.isEncryptionAvailable()) return null;
    const t = w()[C]?.[q];
    if (!t) return null;
    const e = Number(v.decryptString(Buffer.from(t, "base64")));
    return Number.isFinite(e) ? e : null;
  } catch {
    return null;
  }
}
function Ee(t) {
  const e = Date.parse(t);
  if (Number.isFinite(e) && !(P !== null && e <= P)) {
    P = e;
    try {
      if (!v.isEncryptionAvailable()) return;
      const r = w();
      r[C] || (r[C] = {}), r[C][q] = v.encryptString(String(e)).toString("base64"), T(r);
    } catch (r) {
      console.error("Failed to save server time:", r);
    }
  }
}
function Oe() {
  P = Pe(), W.defaultSession.webRequest.onHeadersReceived(be, (t, e) => {
    const r = t.responseHeaders ?? {}, n = Object.keys(r).find((i) => i.toLowerCase() === "date"), o = n ? r[n]?.[0] : void 0;
    o && Ee(o), e({});
  });
}
y.handle("clock:get-last-server-time", async () => P);
const X = p.requestSingleInstanceLock();
X || p.quit();
R(process.argv.slice(1));
function G() {
  l && (l.isMinimized() && l.restore(), l.show(), l.focus());
}
function N() {
  ge() && l && !l.webContents.isLoading() && l.webContents.send("files:available");
}
p.on("second-instance", (t, e) => {
  R(e.slice(1)), G(), N();
});
p.on("open-file", (t, e) => {
  t.preventDefault(), R([e]), p.isReady() && (l || k(), G(), N());
});
y.handle("files:take-pending", async () => we());
process.env.APP_ROOT = a.join(H, "..");
const E = process.env.VITE_DEV_SERVER_URL, Be = a.join(process.env.APP_ROOT, "dist-electron"), J = a.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = E ? a.join(process.env.APP_ROOT, "public") : J;
let l;
const _e = a.join(process.env.VITE_PUBLIC, "app-icon.png");
y.handle("window:set-content-protection", async (t, e) => {
  try {
    const r = $.fromWebContents(t.sender);
    return r ? (r.setContentProtection(!!e), !0) : !1;
  } catch (r) {
    return console.error("Failed to set content protection:", r), !1;
  }
});
function Ce(t) {
  const e = (t.control || t.meta) && ["Equal", "NumpadAdd", "Minus", "NumpadSubtract", "Digit0", "Numpad0"].includes(t.code), r = (t.control || t.meta) && t.code === "KeyP", n = (t.control || t.meta) && t.code === "KeyS", o = (p.isPackaged || !E) && (t.code === "F12" || (t.control || t.meta) && t.shift && t.code === "KeyI" || (t.control || t.meta) && t.alt && t.code === "KeyI");
  return e || r || n || o;
}
function k() {
  l = new $({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    backgroundColor: "#ffffff",
    show: !1,
    // Don't show the window until it's ready to avoid white screen
    icon: _e,
    webPreferences: {
      preload: a.join(H, "preload.js"),
      contextIsolation: !0,
      nodeIntegration: !1,
      sandbox: !0
    }
  }), l.setContentProtection(!1), l.webContents.setZoomFactor(1), l.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {
  }), l.webContents.on("zoom-changed", (t) => {
    t.preventDefault(), l?.webContents.setZoomFactor(1);
  }), l.webContents.on("before-input-event", (t, e) => {
    e.type === "keyDown" && Ce(e) && t.preventDefault();
  }), l.webContents.on("context-menu", (t) => {
    t.preventDefault();
  }), l.once("ready-to-show", () => {
    l?.show();
  }), l.webContents.on("did-finish-load", N), l.webContents.setWindowOpenHandler(({ url: t }) => ((t === "https://confishare.io/privacy-policy" || t === "https://confishare.io/terms-of-service") && Se.openExternal(t).catch((e) => {
    console.error("Failed to open legal page:", e);
  }), { action: "deny" })), l.webContents.on("will-navigate", (t) => {
    t.preventDefault();
  }), (p.isPackaged || !E) && l.webContents.on("devtools-opened", () => {
    l?.webContents.closeDevTools();
  }), E ? l.loadURL(E) : l.loadFile(a.join(J, "index.html"));
}
p.on("window-all-closed", () => {
  process.platform !== "darwin" && (p.quit(), l = null);
});
p.on("activate", () => {
  $.getAllWindows().length === 0 && k();
});
p.whenReady().then(() => {
  X && (W.defaultSession.on("will-download", (t) => {
    t.preventDefault();
  }), le(), Oe(), k());
});
p.on("will-quit", () => {
  try {
    me();
  } catch (t) {
    console.error("Failed to securely wipe active CDC sessions:", t);
  }
  try {
    const t = a.join(p.getPath("userData"), "temp_conversions");
    c.existsSync(t) && c.rmSync(t, { recursive: !0, force: !0 });
  } catch (t) {
    console.error("Failed to clean up temp conversions directory on quit:", t);
  }
});
export {
  Be as MAIN_DIST,
  J as RENDERER_DIST,
  E as VITE_DEV_SERVER_URL
};
//# sourceMappingURL=main.js.map
