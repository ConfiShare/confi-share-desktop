import * as Q from "electron";
import { app as g, safeStorage as k } from "electron";
import { fileURLToPath as Y } from "node:url";
import i from "node:path";
import a from "node:fs";
import C from "node:crypto";
import { execFile as M } from "node:child_process";
import { spawn as ee } from "child_process";
function te(t, e) {
  try {
    const r = typeof t == "string" ? JSON.parse(t) : t;
    if (typeof r != "object" || r === null)
      throw new Error("Invalid wrappedKey structure");
    const n = r, o = typeof n.iv == "string" ? n.iv : n.wrappedIv, c = typeof n.tag == "string" ? n.tag : n.authTag, f = typeof n.wrapped == "string" ? n.wrapped : typeof n.ciphertext == "string" ? n.ciphertext : n.encryptedKey;
    if (typeof o != "string" || typeof c != "string" || typeof f != "string")
      throw new Error("Invalid wrappedKey fields");
    const s = Buffer.from(o, "base64"), d = Buffer.from(c, "base64"), p = Buffer.from(f, "base64"), u = C.createDecipheriv("aes-256-gcm", e, s);
    return u.setAuthTag(d), Buffer.concat([u.update(p), u.final()]);
  } catch (r) {
    const n = r instanceof Error ? r.message : "Unknown unwrap error";
    throw console.error("unwrapKeyWithPass failed:", n), r;
  }
}
function z(t, e, r, n) {
  try {
    const o = C.createDecipheriv("aes-256-gcm", e, r);
    return o.setAuthTag(n), Buffer.concat([o.update(t), o.final()]);
  } catch (o) {
    const c = o instanceof Error ? o.message : "Unknown decrypt error";
    throw console.error("aesGcmDecrypt failed:", c), o;
  }
}
async function H(t, e) {
  if (typeof t != "object" || t === null)
    throw new Error("Invalid container format");
  const r = t, n = r.meta;
  if (typeof n != "object" || n === null)
    throw new Error("Invalid container metadata");
  const o = n, c = r.payload;
  if (typeof c != "string")
    throw new Error("Invalid container payload");
  if (typeof o.iv != "string" || typeof o.tag != "string")
    throw new Error("Invalid container crypto metadata");
  const f = C.createHash("sha256").update(e).digest("hex"), s = typeof o.salt == "string" ? o.salt : String(o.salt ?? ""), d = Buffer.from(s, "base64"), p = Buffer.from(s, "base64url"), u = [
    { name: "Raw PassKey + String Salt", p: e, s },
    { name: "Raw PassKey + Base64 Salt", p: e, s: d },
    { name: "Raw PassKey + Base64url Salt", p: e, s: p },
    { name: "Hashed PassKey + String Salt", p: f, s },
    { name: "Hashed PassKey + Base64 Salt", p: f, s: d },
    { name: "Hashed PassKey + Base64url Salt", p: f, s: p }
  ];
  let l = null;
  for (const x of u)
    try {
      const v = C.pbkdf2Sync(x.p, x.s, 1e5, 32, "sha256"), b = te(o.wrappedKey, v), $ = Buffer.from(o.iv, "base64"), P = Buffer.from(o.tag, "base64"), S = Buffer.from(c, "base64"), Z = z(S, b, $, P);
      return console.log(`Successfully decrypted using ${x.name}`), {
        decryptedPayload: Z.toString("utf8"),
        contentKey: b.toString("base64")
      };
    } catch (v) {
      const b = v instanceof Error ? v.message : "Unknown variation error";
      console.error(`${x.name} failed:`, b), l = v;
    }
  const h = l instanceof Error ? l.message : "Unknown decryption error";
  throw new Error(`Decryption failed: All variations failed. Last error: ${h}`);
}
async function re(t, e) {
  if (typeof t != "object" || t === null)
    throw new Error("Invalid container format");
  const r = t, n = r.meta;
  if (typeof n != "object" || n === null)
    throw new Error("Invalid container metadata");
  const o = n, c = r.payload;
  if (typeof c != "string")
    throw new Error("Invalid container payload");
  if (typeof o.iv != "string" || typeof o.tag != "string")
    throw new Error("Invalid container crypto metadata");
  const f = Buffer.from(e, "base64"), s = Buffer.from(o.iv, "base64"), d = Buffer.from(o.tag, "base64"), p = Buffer.from(c, "base64");
  return z(p, f, s, d).toString("utf8");
}
function _() {
  return process.mas === !0;
}
const ne = "MAS_OFFICE_CONVERSION_UNAVAILABLE", oe = "Office-to-PDF conversion is unavailable in the Mac App Store build. This build previews DOCX, XLSX, PPTX, ODT, ODS, ODP, CSV, TSV, TXT, RTF, PDF, and image files in-app. Legacy .doc and .ppt files are not supported in the App Store build; .xls uses the built-in preview.";
function A() {
  return new Error(`${ne}: ${oe}`);
}
const D = i.join(g.getPath("userData"), "temp_conversions");
let K = Promise.resolve(), E = null;
function se() {
  if (_())
    throw A();
  if (E) return E;
  const t = process.platform, e = [], r = t === "win32" ? "soffice.exe" : "soffice", n = i.join("libreoffice", "program", r), o = process.env.APP_ROOT ? i.resolve(process.env.APP_ROOT) : process.cwd();
  if (e.push(i.join(g.getAppPath(), "resources", n)), e.push(i.join(i.dirname(g.getAppPath()), "resources", n)), e.push(i.join(o, "resources", n)), e.push(i.join(process.resourcesPath, n)), e.push(i.join(process.cwd(), "resources", n)), e.push(i.join(process.cwd(), "..", "resources", n)), t === "win32") {
    const c = process.env.PROGRAMFILES || "C:\\Program Files", f = process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
    e.push(
      i.join(c, "LibreOffice", "program", r),
      i.join(f, "LibreOffice", "program", r)
    );
  } else t === "darwin" ? e.push("/Applications/LibreOffice.app/Contents/MacOS/soffice") : e.push(
    "/usr/bin/soffice",
    "/usr/bin/libreoffice",
    "/usr/local/bin/soffice",
    "/usr/bin/soffice.bin"
  );
  for (const c of e)
    if (a.existsSync(c))
      return E = c, console.log(`[LibreOffice] Detected soffice executable at: ${c}`), c;
  return E = r, console.log("[LibreOffice] soffice executable not found in standard paths; falling back to global PATH lookup."), E;
}
function ce(t, e, r) {
  const n = (f) => {
    if (!f) return null;
    const s = i.extname(f).toLowerCase();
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
      const p = n(r);
      if (p) return p;
      const u = t.toString("utf8");
      return u.includes("word/") ? { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } : u.includes("xl/") ? { ext: ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } : u.includes("ppt/") ? { ext: ".pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" } : u.includes("vnd.oasis.opendocument.text") ? { ext: ".odt", mime: "application/vnd.oasis.opendocument.text" } : u.includes("vnd.oasis.opendocument.spreadsheet") ? { ext: ".ods", mime: "application/vnd.oasis.opendocument.spreadsheet" } : u.includes("vnd.oasis.opendocument.presentation") ? { ext: ".odp", mime: "application/vnd.oasis.opendocument.presentation" } : { ext: ".docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    }
    if (t.toString("hex", 0, 8).toUpperCase() === "D0CF11E0A1B11AE1") {
      if (e) {
        if (e.includes("msword") || e.includes("word")) return { ext: ".doc", mime: e };
        if (e.includes("excel") || e.includes("sheet")) return { ext: ".xls", mime: e };
        if (e.includes("powerpoint") || e.includes("presentation")) return { ext: ".ppt", mime: e };
      }
      const p = n(r);
      return p && [".doc", ".xls", ".ppt"].includes(p.ext) ? p : { ext: ".doc", mime: "application/msword" };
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
  const c = n(r);
  return c || { ext: ".txt", mime: "text/plain" };
}
function ie() {
  try {
    a.existsSync(D) && a.rmSync(D, { recursive: !0, force: !0 }), a.mkdirSync(D, { recursive: !0 });
  } catch (t) {
    console.error("[LibreOffice] Failed to initialise conversions temp directory:", t);
  }
}
function ae(t, e, r = 3e4) {
  return new Promise((n, o) => {
    const c = M(t, e, (s, d, p) => {
      if (f && clearTimeout(f), s)
        return console.error("[LibreOffice] soffice execution error:", s), console.error("[LibreOffice] stderr:", p), console.log("[LibreOffice] stdout:", d), o(new Error(`LibreOffice conversion failed: ${s.message}`));
      n();
    }), f = setTimeout(() => {
      console.warn(`[LibreOffice] Conversion timed out after ${r / 1e3}s. Killing soffice...`), c.kill("SIGKILL"), o(new Error("LibreOffice conversion timed out. Please try again."));
    }, r);
  });
}
function fe(t, e, r, n) {
  const o = K.then(async () => {
    const c = ce(e, r, n);
    if (console.log(`[LibreOffice] Detected format for docId ${t}: ${c.ext} (${c.mime})`), c.ext === ".pdf")
      return e;
    if (_())
      throw A();
    const f = Math.random().toString(36).substring(2, 10), s = i.join(D, `${t}_${f}`), d = i.join(s, `input${c.ext}`), p = i.join(s, "input.pdf");
    try {
      a.mkdirSync(s, { recursive: !0 }), a.writeFileSync(d, e);
      const u = se(), l = i.join(s, "profile"), h = [
        "--headless",
        `-env:UserInstallation=file:///${l.replace(/\\/g, "/")}`,
        "--convert-to",
        "pdf",
        d,
        "--outdir",
        s
      ];
      if (console.log(`[LibreOffice] Starting conversion for docId ${t} using userProfileDir: ${l}`), await ae(u, h), !a.existsSync(p))
        throw new Error("LibreOffice finished converting but no PDF output was found.");
      const x = a.readFileSync(p);
      return console.log(`[LibreOffice] Successfully converted docId ${t} to PDF, size: ${x.length} bytes.`), x;
    } finally {
      try {
        if (a.existsSync(d)) {
          const u = a.statSync(d).size, l = Buffer.alloc(u);
          a.writeFileSync(d, l);
        }
        if (a.existsSync(p)) {
          const u = a.statSync(p).size, l = Buffer.alloc(u);
          a.writeFileSync(p, l);
        }
      } catch (u) {
        console.warn("[LibreOffice] Failed to safely overwrite temporary files during shredding:", u);
      }
      try {
        a.existsSync(s) && (a.rmSync(s, { recursive: !0, force: !0 }), console.log(`[LibreOffice] Safely destroyed temporary session directory: ${s}`));
      } catch (u) {
        console.error(`[LibreOffice] Error deleting temporary session directory ${s}:`, u);
      }
    }
  });
  return K = o.catch((c) => {
    console.error("[LibreOffice] Conversion queue item failed:", c);
  }), o;
}
const de = i.join(g.getPath("temp"), "confi-share"), j = /* @__PURE__ */ new Set();
function ue() {
  if (_())
    throw A();
  const e = process.platform === "win32" ? "soffice.exe" : "soffice", r = i.join("libreoffice", "program", e), n = i.join(g.getAppPath(), "resources", r);
  if (a.existsSync(n)) return n;
  const o = i.join(process.resourcesPath, r);
  if (a.existsSync(o)) return o;
  const c = i.join(process.cwd(), "resources", r);
  if (a.existsSync(c)) return c;
  throw new Error(`Bundled LibreOffice binary not found. Expected at one of:
${o}
${n}
${c}
Please ensure the LibreOffice binaries are placed in the 'resources/libreoffice/program' directory of the project.`);
}
function I(t, e) {
  try {
    if (!k.isEncryptionAvailable())
      return null;
    const r = i.join(g.getPath("userData"), "secure_metadata.json");
    if (!a.existsSync(r)) return null;
    const o = JSON.parse(a.readFileSync(r, "utf-8"))[t]?.[e];
    return o ? k.decryptString(Buffer.from(o, "base64")) : null;
  } catch (r) {
    return console.error(`[documentProcessor] Failed to decrypt ${e} for ${t}:`, r), null;
  }
}
const W = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "bmp",
  "webp",
  "svg",
  "tif",
  "tiff",
  "ico",
  "avif"
]);
function L(t) {
  if (!t) return "unknown";
  const e = i.extname(t).toLowerCase();
  return e === ".pdf" ? "pdf" : e === ".docx" ? "docx" : e === ".doc" ? "doc" : e === ".xlsx" ? "xlsx" : e === ".xls" ? "xls" : e === ".pptx" ? "pptx" : e === ".ppt" ? "ppt" : e === ".rtf" ? "rtf" : e === ".txt" || e === ".csv" ? "txt" : e === ".odt" ? "odt" : e === ".ods" ? "ods" : e === ".odp" ? "odp" : e === ".png" ? "png" : e === ".jpg" ? "jpg" : e === ".jpeg" ? "jpeg" : e === ".gif" ? "gif" : e === ".bmp" ? "bmp" : e === ".webp" ? "webp" : e === ".svg" ? "svg" : e === ".tif" ? "tif" : e === ".tiff" ? "tiff" : e === ".ico" ? "ico" : e === ".avif" ? "avif" : "unknown";
}
function pe(t, e, r) {
  if (t.length >= 4) {
    const o = t.toString("hex", 0, 4).toUpperCase();
    if (o === "25504446") return "pdf";
    if (o === "89504E47") return "png";
    if (o === "47494638") return "gif";
    if (t.toString("hex", 0, 2).toUpperCase() === "424D") return "bmp";
    if (t[0] === 255 && t[1] === 216) return "jpg";
    if (t.toString("ascii", 0, 4) === "RIFF" && t.toString("ascii", 8, 12) === "WEBP")
      return "webp";
    const c = t.toString("hex", 0, 4).toUpperCase();
    if (c === "49492A00" || c === "4D4D002A") return "tiff";
    if (t.toString("hex", 0, 4).toUpperCase() === "00000100") return "ico";
    if (t.toString("utf8", 0, 5) === "{\\rtf") return "rtf";
    if (o === "504B0304") {
      if (e) {
        if (e.includes("word") || e.includes("docx")) return "docx";
        if (e.includes("sheet") || e.includes("xlsx") || e.includes("excel")) return "xlsx";
        if (e.includes("presentation") || e.includes("pptx") || e.includes("powerpoint")) return "pptx";
        if (e.includes("vnd.oasis.opendocument.text")) return "odt";
        if (e.includes("vnd.oasis.opendocument.spreadsheet")) return "ods";
        if (e.includes("vnd.oasis.opendocument.presentation")) return "odp";
      }
      const f = L(r);
      if (f !== "unknown") return f;
      const s = t.toString("utf8");
      return s.includes("word/") ? "docx" : s.includes("xl/") ? "xlsx" : s.includes("ppt/") ? "pptx" : s.includes("vnd.oasis.opendocument.text") ? "odt" : s.includes("vnd.oasis.opendocument.spreadsheet") ? "ods" : s.includes("vnd.oasis.opendocument.presentation") ? "odp" : "docx";
    }
    if (t.toString("hex", 0, 8).toUpperCase() === "D0CF11E0A1B11AE1") {
      if (e) {
        if (e.includes("msword") || e.includes("word")) return "doc";
        if (e.includes("excel") || e.includes("sheet")) return "xls";
        if (e.includes("powerpoint") || e.includes("presentation")) return "ppt";
      }
      const f = L(r);
      return f === "doc" || f === "xls" || f === "ppt" ? f : "doc";
    }
  }
  if (t.toString("utf8", 0, 512).trim().toLowerCase().startsWith("<svg")) return "svg";
  if (e) {
    if (e === "application/pdf") return "pdf";
    if (e.startsWith("image/")) {
      if (e.includes("png")) return "png";
      if (e.includes("jpeg") || e.includes("jpg")) return "jpeg";
      if (e.includes("gif")) return "gif";
      if (e.includes("bmp")) return "bmp";
      if (e.includes("webp")) return "webp";
      if (e.includes("svg")) return "svg";
      if (e.includes("tiff")) return "tiff";
      if (e.includes("icon")) return "ico";
      if (e.includes("avif")) return "avif";
    }
    if (e.includes("word") || e.includes("docx")) return "docx";
    if (e.includes("sheet") || e.includes("xlsx") || e.includes("excel")) return "xlsx";
    if (e.includes("presentation") || e.includes("pptx") || e.includes("powerpoint")) return "pptx";
    if (e.includes("rtf")) return "rtf";
    if (e.includes("text/plain") || e.includes("csv")) return "txt";
    if (e.includes("vnd.oasis.opendocument.text")) return "odt";
    if (e.includes("vnd.oasis.opendocument.spreadsheet")) return "ods";
    if (e.includes("vnd.oasis.opendocument.presentation")) return "odp";
  }
  return L(r);
}
function le() {
  const t = C.randomUUID(), e = i.join(de, `session-${t}`);
  return a.mkdirSync(e, { recursive: !0 }), j.add(e), e;
}
function U(t) {
  try {
    if (a.existsSync(t)) {
      const e = a.readdirSync(t);
      for (const r of e) {
        const n = i.join(t, r);
        if (a.statSync(n).isFile())
          try {
            const o = a.statSync(n).size;
            a.writeFileSync(n, Buffer.alloc(o));
          } catch (o) {
            console.warn(`[documentProcessor] Could not zero file ${r}:`, o);
          }
      }
      a.rmSync(t, { recursive: !0, force: !0 }), console.log(`[documentProcessor] Safely destroyed temp session directory: ${t}`);
    }
  } catch (e) {
    console.error(`[documentProcessor] Error during session cleanup for ${t}:`, e);
  }
  j.delete(t);
}
function me() {
  console.log(`[documentProcessor] Performing final secure cleanup of ${j.size} active sessions...`);
  for (const t of j)
    U(t);
}
function ye(t, e) {
  return new Promise((r, n) => {
    const o = ue();
    if (console.log(`[documentProcessor] Starting LibreOffice conversion with path: ${o}`), !a.existsSync(o))
      return console.error(`[documentProcessor] Bundled LibreOffice binary not found at: ${o}`), n(new Error("Bundled LibreOffice binary not found. Please ensure it is placed in the resources folder."));
    const c = i.join(e, "profile"), f = ee(o, [
      "--headless",
      `-env:UserInstallation=file:///${c.replace(/\\/g, "/")}`,
      "--convert-to",
      "pdf",
      t,
      "--outdir",
      e
    ]);
    let s = "";
    f.stderr?.on("data", (d) => {
      s += d.toString();
    }), f.on("error", (d) => {
      console.error("[documentProcessor] LibreOffice process spawn error:", d), n(new Error(`LibreOffice conversion failed to spawn: ${d.message}`));
    }), f.on("close", (d) => {
      if (d !== 0)
        return console.error(`[documentProcessor] Soffice process exited with code ${d}. Stderr: ${s}`), n(new Error(`Conversion failed with exit code ${d}.`));
      const u = `${i.parse(t).name}.pdf`, l = i.join(e, u);
      if (!a.existsSync(l))
        return n(new Error("LibreOffice exited successfully, but no output PDF file was found."));
      console.log(`[documentProcessor] Office file converted successfully: ${l}`), r(l);
    });
  });
}
async function xe(t, e) {
  if (console.log(`[documentProcessor] Opening protected file: ${t}`), !a.existsSync(t))
    throw new Error(`File does not exist: ${t}`);
  const r = a.readFileSync(t, "utf8"), n = JSON.parse(r), o = i.parse(t).name;
  let c = e;
  if (!c) {
    const S = I(o, "realDocId") || o;
    c = I(S, "passKey") || I(o, "passKey") || void 0;
  }
  if (!c)
    throw new Error("Access code required to decrypt this document.");
  const f = await H(n, c), d = JSON.parse(f.decryptedPayload).file;
  if (!d)
    throw new Error("Invalid document payload structure.");
  const p = Buffer.from(d, "base64"), u = n.meta?.mime, l = n.meta?.name || i.basename(t), h = pe(p, u, l);
  if (console.log(`[documentProcessor] Detected type: ${h}`), _() && h !== "pdf" && !W.has(h))
    throw A();
  const x = le(), v = i.extname(l).replace(".", "").toLowerCase(), $ = (h === "unknown" ? v || "bin" : h).replace(/[^a-z0-9]/g, "") || "bin", P = i.join(x, `source.${$}`);
  if (a.writeFileSync(P, p), h === "pdf" || W.has(h))
    return { pdfPath: P, sessionDir: x };
  try {
    return { pdfPath: await ye(P, x), sessionDir: x };
  } catch (S) {
    throw U(x), S;
  }
}
const { app: w, BrowserWindow: N, ipcMain: y, safeStorage: F, session: he, shell: we } = Q, J = i.dirname(Y(import.meta.url)), T = i.join(w.getPath("userData"), "secure_metadata.json"), R = i.join(w.getPath("userData"), "documents.json"), B = i.join(w.getPath("userData"), "stored_docs");
a.existsSync(B) || a.mkdirSync(B, { recursive: !0 });
function V() {
  if (!a.existsSync(T)) return {};
  try {
    return JSON.parse(a.readFileSync(T, "utf-8"));
  } catch {
    return {};
  }
}
function G(t) {
  a.writeFileSync(T, JSON.stringify(t, null, 2));
}
y.handle("docs:save-list", async (t, e) => {
  try {
    return a.writeFileSync(R, JSON.stringify(e, null, 2)), !0;
  } catch (r) {
    return console.error("Failed to save document list:", r), !1;
  }
});
y.handle("docs:load-list", async () => {
  try {
    if (!a.existsSync(R)) return [];
    const t = a.readFileSync(R, "utf-8");
    return JSON.parse(t);
  } catch (t) {
    return console.error("Failed to load document list:", t), [];
  }
});
y.handle("docs:save-file-locally", async (t, e, r, n) => {
  try {
    const o = i.extname(r), c = i.join(B, `${e}${o}`);
    return a.writeFileSync(c, Buffer.from(n)), c;
  } catch (o) {
    throw console.error("Failed to save file locally:", o), o;
  }
});
y.handle("docs:delete-local-file", async (t, e) => {
  try {
    if (typeof e != "string" || !e) return !1;
    const r = i.resolve(e), n = i.resolve(B) + i.sep;
    return r.startsWith(n) ? (a.existsSync(r) && a.unlinkSync(r), !0) : !1;
  } catch (r) {
    return console.error("Failed to delete local file:", r), !1;
  }
});
y.handle("docs:read-local-file", async (t, e) => {
  try {
    if (!a.existsSync(e)) throw new Error("File not found");
    return a.readFileSync(e);
  } catch (r) {
    throw console.error("Failed to read local file:", r), r;
  }
});
y.handle("drm:decrypt-cdc", async (t, e, r) => {
  try {
    return await H(e, r);
  } catch (n) {
    throw console.error("Decryption failed:", n), new Error(`Decryption failed: ${n.message}`);
  }
});
y.handle("drm:decrypt-payload", async (t, e, r) => {
  try {
    return await re(e, r);
  } catch (n) {
    throw console.error("Payload decryption failed:", n), new Error(`Payload decryption failed: ${n.message}`);
  }
});
y.handle("drm:convert-office-to-pdf", async (t, e, r, n, o) => {
  try {
    const c = Buffer.from(r, "base64");
    return await fe(e, c, o, n);
  } catch (c) {
    throw console.error("Office document conversion IPC failed:", c), new Error(`Office document conversion IPC failed: ${c.message}`);
  }
});
y.handle("open-cdc-file", async (t, e, r) => {
  try {
    return await xe(e, r);
  } catch (n) {
    throw console.error("Secure CDC document viewer pipeline failed:", n), new Error(n.message || "Secure CDC document viewer pipeline failed.");
  }
});
y.handle("close-cdc-session", async (t, e) => {
  try {
    return U(e), !0;
  } catch (r) {
    return console.error("Failed to close secure session:", r), !1;
  }
});
y.handle("secure:set-data", async (t, e, r, n) => {
  if (!F.isEncryptionAvailable())
    throw new Error("Safe storage is not available on this system");
  const o = F.encryptString(n), c = V();
  return c[e] || (c[e] = {}), c[e][r] = o.toString("base64"), G(c), !0;
});
y.handle("secure:get-data", async (t, e, r) => {
  if (!F.isEncryptionAvailable())
    throw new Error("Safe storage is not available on this system");
  const o = V()[e]?.[r];
  if (!o) return null;
  try {
    return F.decryptString(Buffer.from(o, "base64"));
  } catch (c) {
    return console.error(`Failed to decrypt ${r} for ${e}:`, c), null;
  }
});
y.handle("secure:remove-doc-data", async (t, e) => {
  const r = V();
  return r[e] ? (delete r[e], G(r), !0) : !1;
});
process.env.APP_ROOT = i.join(J, "..");
const O = process.env.VITE_DEV_SERVER_URL, je = i.join(process.env.APP_ROOT, "dist-electron"), X = i.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = O ? i.join(process.env.APP_ROOT, "public") : X;
let m;
const ve = i.join(process.env.VITE_PUBLIC, "app-icon.png");
y.handle("window:set-content-protection", async (t, e) => {
  try {
    const r = N.fromWebContents(t.sender);
    return r ? (r.setContentProtection(!!e), !0) : !1;
  } catch (r) {
    return console.error("Failed to set content protection:", r), !1;
  }
});
function Se(t) {
  const e = (t.control || t.meta) && ["Equal", "NumpadAdd", "Minus", "NumpadSubtract", "Digit0", "Numpad0"].includes(t.code), r = (t.control || t.meta) && t.code === "KeyP", n = (t.control || t.meta) && t.code === "KeyS", o = (w.isPackaged || !O) && (t.code === "F12" || (t.control || t.meta) && t.shift && t.code === "KeyI" || (t.control || t.meta) && t.alt && t.code === "KeyI");
  return e || r || n || o;
}
function q() {
  m = new N({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: "hiddenInset",
    backgroundColor: "#ffffff",
    show: !1,
    // Don't show the window until it's ready to avoid white screen
    icon: ve,
    webPreferences: {
      preload: i.join(J, "preload.js"),
      contextIsolation: !0,
      nodeIntegration: !1,
      sandbox: !0
    }
  }), m.setContentProtection(!1), m.webContents.setZoomFactor(1), m.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {
  }), m.webContents.on("zoom-changed", (t) => {
    t.preventDefault(), m?.webContents.setZoomFactor(1);
  }), m.webContents.on("before-input-event", (t, e) => {
    e.type === "keyDown" && Se(e) && t.preventDefault();
  }), m.webContents.on("context-menu", (t) => {
    t.preventDefault();
  }), m.once("ready-to-show", () => {
    m?.show();
  }), m.webContents.setWindowOpenHandler(({ url: t }) => ((t === "https://confishare.io/privacy-policy" || t === "https://confishare.io/terms-of-service") && we.openExternal(t).catch((e) => {
    console.error("Failed to open legal page:", e);
  }), { action: "deny" })), m.webContents.on("will-navigate", (t) => {
    t.preventDefault();
  }), (w.isPackaged || !O) && m.webContents.on("devtools-opened", () => {
    m?.webContents.closeDevTools();
  }), O ? m.loadURL(O) : m.loadFile(i.join(X, "index.html"));
}
w.on("window-all-closed", () => {
  process.platform !== "darwin" && (w.quit(), m = null);
});
w.on("activate", () => {
  N.getAllWindows().length === 0 && q();
});
w.whenReady().then(() => {
  he.defaultSession.on("will-download", (t) => {
    t.preventDefault();
  }), ie(), q();
});
w.on("will-quit", () => {
  try {
    me();
  } catch (t) {
    console.error("Failed to securely wipe active CDC sessions:", t);
  }
  try {
    const t = i.join(w.getPath("userData"), "temp_conversions");
    a.existsSync(t) && a.rmSync(t, { recursive: !0, force: !0 });
  } catch (t) {
    console.error("Failed to clean up temp conversions directory on quit:", t);
  }
});
export {
  je as MAIN_DIST,
  X as RENDERER_DIST,
  O as VITE_DEV_SERVER_URL
};
//# sourceMappingURL=main.js.map
