// file-reader.js
//
// Turns any user-selected / uploaded / pasted file into something the local model can judge:
//   text & code files        -> text
//   docx / xlsx / pptx / odf -> extracted text (built-in zip reader, no libraries)
//   pdf                      -> best-effort text extraction (see note in readPdf)
//   png/jpg/webp/gif/bmp     -> downscaled JPEG (base64) for the vision-capable model
//   audio / video            -> skipped (outside SHUSH's text / code / image scope)
//   anything else            -> reported as "unreadable" so the caller can fail closed
//
// Payload-size control (framework moderator): images are capped to IMG_MAX_SIDE px and
// extracted text to MAX_CHARS; the background chunks it to fit the model's context window.

const FR = {
  MAX_BINARY: 25 * 1024 * 1024,
  MAX_TEXT_READ: 2 * 1024 * 1024,
  MAX_CHARS: 200000,
  IMG_MAX_SIDE: 1280,
  IMG_QUALITY: 0.85,
  MAX_INFLATED: 40 * 1024 * 1024,
};

const FR_CODE_EXT = new Set(("js jsx ts tsx mjs cjs py java c h cpp hpp cc cs go rb php sh bash zsh ps1 bat cmd swift kt kts rs " +
  "scala lua r pl sql css scss less vue svelte dart m mm gradle tf yaml yml toml ini cfg conf env properties dockerfile " +
  "ipynb svg").split(" "));
const FR_TEXT_EXT = new Set("txt md markdown csv tsv json jsonl xml html htm log rtf tex srt vcf ics eml".split(" "));
const FR_IMG_EXT = new Set("png jpg jpeg webp gif bmp".split(" "));
const FR_MEDIA_EXT = new Set("mp3 wav ogg m4a flac aac mp4 mov avi mkv webm m4v".split(" "));
const FR_ZIPDOC_EXT = new Set("docx xlsx pptx odt ods odp".split(" "));

function frExt(name) {
  const base = String(name || "").split(/[\\/]/).pop();
  if (/^\.[a-z0-9_.-]+$/i.test(base)) return base.slice(1).toLowerCase(); // ".env"
  const m = /\.([a-z0-9]+)$/i.exec(base);
  return m ? m[1].toLowerCase() : "";
}

function frSniff(b) {
  const s4 = String.fromCharCode(b[0] || 0, b[1] || 0, b[2] || 0, b[3] || 0);
  if (b[0] === 0x89 && s4.slice(1) === "PNG") return "image";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image";
  if (s4 === "GIF8") return "image";
  if (s4 === "RIFF" && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP") return "image";
  if (b[0] === 0x42 && b[1] === 0x4d && b[5] === 0 && b[6] === 0) return "image";
  if (s4 === "%PDF") return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5)) return "zip";
  return null;
}

function frLooksLikeText(bytes) {
  let bad = 0;
  const n = Math.min(bytes.length, 4096);
  if (!n) return false;
  for (let i = 0; i < n; i++) {
    const c = bytes[i];
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  return bad / n < 0.05;
}

async function frDetect(file) {
  const ext = frExt(file.name);
  const mime = (file.type || "").toLowerCase();
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const sn = frSniff(head);
  if (sn === "image" && ext !== "svg") return { kind: "image", ext };
  if (sn === "pdf") return { kind: "pdf", ext };
  if (sn === "zip") return { kind: "zip", ext };
  if (FR_MEDIA_EXT.has(ext) || /^(audio|video)\//.test(mime)) return { kind: "media", ext };
  if (FR_IMG_EXT.has(ext) || (/^image\//.test(mime) && ext !== "svg" && mime !== "image/svg+xml")) return { kind: "image", ext };
  if (FR_CODE_EXT.has(ext) || mime === "image/svg+xml") return { kind: "code", ext };
  if (FR_TEXT_EXT.has(ext) || /^text\//.test(mime) || /json|xml|javascript|x-sh|yaml/.test(mime)) return { kind: "text", ext };
  if (frLooksLikeText(head)) return { kind: "text", ext };
  return { kind: "unknown", ext };
}

// ---------- zip (docx / xlsx / pptx / odf) ----------

async function frInflate(u8, fmt) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream(fmt));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function frZip(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    entries.set(dec.decode(buf.subarray(p + 46, p + 46 + nlen)), { method, csize, usize, lho });
    p += 46 + nlen + elen + clen;
  }
  async function read(name) {
    const e = entries.get(name);
    if (!e || e.usize > FR.MAX_INFLATED) return null;
    const start = e.lho + 30 + dv.getUint16(e.lho + 26, true) + dv.getUint16(e.lho + 28, true);
    const data = buf.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method === 8) return frInflate(data, "deflate-raw");
    return null;
  }
  async function readText(name) {
    const b = await read(name);
    return b ? new TextDecoder().decode(b) : "";
  }
  return { names: [...entries.keys()], readText };
}

function frUnxml(s) {
  return s.replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
}

const frNum = (n) => parseInt((/(\d+)\.xml$/.exec(n) || [0, 0])[1], 10);

async function frReadZipDoc(file, ext) {
  const z = await frZip(file);
  const has = (re) => z.names.filter((n) => re.test(n));
  const parts = [];

  if (ext === "docx" || has(/^word\/document\.xml$/).length) {
    for (const n of [...has(/^word\/document\.xml$/), ...has(/^word\/(header|footer|footnotes|endnotes)\d*\.xml$/)]) {
      const x = await z.readText(n);
      parts.push(frUnxml(x.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n")));
    }
  } else if (ext === "pptx" || has(/^ppt\/slides\/slide\d+\.xml$/).length) {
    for (const n of has(/^ppt\/(slides|notesSlides)\/\w+\d+\.xml$/).sort((a, b) => frNum(a) - frNum(b))) {
      const x = await z.readText(n);
      parts.push(frUnxml(x.replace(/<\/a:p>/g, "\n")));
    }
  } else if (ext === "xlsx" || has(/^xl\/workbook\.xml$/).length) {
    const dp = new DOMParser();
    const shared = [];
    const ss = await z.readText("xl/sharedStrings.xml");
    if (ss) dp.parseFromString(ss, "application/xml").querySelectorAll("si").forEach((si) => shared.push(si.textContent));
    for (const n of has(/^xl\/worksheets\/sheet\d+\.xml$/).sort((a, b) => frNum(a) - frNum(b))) {
      const doc = dp.parseFromString(await z.readText(n), "application/xml");
      const rows = [];
      doc.querySelectorAll("row").forEach((row) => {
        const cells = [];
        row.querySelectorAll("c").forEach((c) => {
          const t = c.getAttribute("t");
          const v = c.querySelector("v");
          if (t === "s" && v) cells.push(shared[+v.textContent] || "");
          else if (t === "inlineStr") cells.push(c.textContent);
          else if (v) cells.push(v.textContent);
        });
        if (cells.length) rows.push(cells.join("\t"));
      });
      parts.push(rows.join("\n"));
    }
  } else if (has(/^content\.xml$/).length) {
    const x = await z.readText("content.xml");
    parts.push(frUnxml(x.replace(/<\/text:p>/g, "\n").replace(/<\/table:table-row>/g, "\n").replace(/<\/table:table-cell>/g, "\t")));
  } else {
    return null;
  }
  return parts.join("\n").trim();
}

// ---------- pdf ----------
// Best-effort and dependency-free: inflates FlateDecode streams and pulls literal text strings
// out of Tj/TJ operators. PDFs with custom font encodings and scanned PDFs yield little or no
// text; those are reported as unreadable so the caller can fail closed.

// ASCII85 decoder (reportlab and some other generators wrap Flate streams in it)
function frA85(u8) {
  let str = "";
  for (let i = 0; i < u8.length; i++) str += String.fromCharCode(u8[i]);
  str = str.replace(/\s+/g, "").replace(/^<~/, "");
  const end = str.indexOf("~>");
  if (end >= 0) str = str.slice(0, end);
  const out = [];
  let group = [];
  for (const ch of str) {
    if (ch === "z" && !group.length) { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) {
      let v = 0;
      for (const g of group) v = v * 85 + g;
      out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
      group = [];
    }
  }
  if (group.length > 1) {
    const n = group.length;
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const g of group) v = v * 85 + g;
    const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...b.slice(0, n - 1));
  }
  return new Uint8Array(out);
}

async function frReadPdf(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const raw = new TextDecoder("latin1").decode(bytes);
  const out = [];
  const re = /<<([^>]*?)>>\s*stream\r?\n/g;
  let m, n = 0, total = 0;
  while ((m = re.exec(raw)) && n < 3000 && total < FR.MAX_CHARS) {
    const start = re.lastIndex;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    n++;
    // Stream length: trust /Length when it is a direct number, else strip the EOL before "endstream"
    const lm = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(m[1]);
    let stop = end;
    if (lm && start + +lm[1] <= end) stop = start + +lm[1];
    else while (stop > start && (bytes[stop - 1] === 10 || bytes[stop - 1] === 13)) stop--;
    let data = bytes.subarray(start, stop);
    try {
      const fm = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(m[1]);
      const filters = fm ? (fm[1].match(/\/\w+/g) || []) : [];
      if (/\/Subtype\s*\/Image/.test(m[1])) continue;
      for (const flt of filters) {
        if (flt === "/ASCII85Decode" || flt === "/A85") data = frA85(data);
        else if (flt === "/FlateDecode" || flt === "/Fl") data = await frInflate(data, "deflate");
        else throw new Error("unsupported filter");
      }
    } catch (_) { continue; }
    const s = new TextDecoder("latin1").decode(data);
    if (!/\b(Tj|TJ)\b/.test(s)) continue;
    const lit = (x) => x.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", b: "", f: "" }[c] ?? c))
      .replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
    for (const t of s.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]])*)\]\s*TJ|T\*|\bET\b/g)) {
      if (t[1] !== undefined) out.push(lit(t[1]));
      else if (t[2] !== undefined) out.push([...t[2].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map((x) => lit(x[1])).join(""));
      else out.push("\n");
    }
    total = out.length * 20;
  }
  return out.join(" ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
}

// ---------- images ----------

async function frPrepareImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, FR.IMG_MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: FR.IMG_QUALITY });
  const b64 = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  return { image_b64: b64, dims: { w, h } };
}

// ---------- main entry ----------
// Returns one of:
//   { skip: true }                                        out of scope, nothing to classify
//   { unreadable: true, reason }                          could not be inspected
//   { modality, text, image_b64?, dims?, truncated, mime } ready for normalizeOutboundContent

async function readFileForDLP(file) {
  try {
    const { kind, ext } = await frDetect(file);
    const mime = file.type || "";
    if (kind === "media") return { skip: true };

    if (kind === "image") {
      if (file.size > FR.MAX_BINARY) return { unreadable: true, reason: "image too large to scan" };
      const img = await frPrepareImage(file);
      return { modality: "image", text: "", ...img, truncated: false, mime };
    }

    if (kind === "text" || kind === "code") {
      const truncated = file.size > FR.MAX_TEXT_READ;
      let text = await file.slice(0, FR.MAX_TEXT_READ).text();
      if (text.length > FR.MAX_CHARS) { text = text.slice(0, FR.MAX_CHARS); }
      if (!text.trim()) return { skip: true };
      return { modality: kind === "code" ? "code" : (detectModality(text) === "code" ? "code" : "text"), text, truncated: truncated || false, mime };
    }

    if (kind === "zip" || kind === "pdf") {
      if (file.size > FR.MAX_BINARY) return { unreadable: true, reason: "file too large to scan" };
      let text = null;
      if (kind === "pdf") {
        text = await frReadPdf(file);
        if (text.replace(/\s/g, "").length < 20) {
          return { unreadable: true, reason: "no extractable text in PDF (scanned or custom-encoded)" };
        }
      } else {
        text = await frReadZipDoc(file, ext);
        if (text === null) return { unreadable: true, reason: "unsupported archive type" };
        if (!text.trim()) return { skip: true };
      }
      const truncated = text.length > FR.MAX_CHARS;
      return { modality: "text", text: text.slice(0, FR.MAX_CHARS), truncated, mime };
    }

    return { unreadable: true, reason: "unsupported file type" };
  } catch (err) {
    console.warn("[SHUSH] file read failed:", err);
    return { unreadable: true, reason: "file could not be read" };
  }
}

// Same fingerprint the page-world hook uses, so approvals match across layers
function fileFingerprint(f) {
  return f instanceof File ? `${f.name}|${f.size}|${f.lastModified}` : `blob|${f.size}|${f.type}`;
}
