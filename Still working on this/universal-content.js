// universal-content.js -- SHUSH content script (isolated world, every site, every frame)
//
// Layers:
//   1. UI layer      Send button / Enter / form submit  -> classify typed text or code first
//   2. File gate     file picker, drag-and-drop, pasted images -> read + classify BEFORE the site sees them
//   3. Network layer relays what network-interceptor.js (page world) catches in fetch/XHR/WebSocket/beacon
//   4. Typing-time   pre-classifies while the user types so Send is usually instant

// ---------- Enforcement config ----------
// UI layer and file gate always block on a BLOCK verdict.
// Network layer, per channel: "block" = stop the request, "warn" = let it through with a warning.
const NETWORK_ENFORCEMENT = { email: "block", ai_prompt: "block", other: "warn" };
// Files that cannot be read (scanned PDF, unknown binary): block on sensitive channels, warn elsewhere
const UNREADABLE_ENFORCEMENT = { email: "block", ai_prompt: "block", other: "warn" };
const MIN_UI_CHARS = 8;   // ignore trivial inputs (search boxes etc.)

const pendingSends = new Map();

// ---------- Approvals (so the same content is never classified twice) ----------

const approvedTexts = [];
const approvedFiles = new Map(); // fingerprint -> time
const APPROVAL_TTL_MS = 120000;

function normForCompare(str) {
  return String(str || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function rememberApproved(text) {
  const t = normForCompare(text);
  if (!t) return;
  const now = Date.now();
  approvedTexts.push({ t, at: now });
  while (approvedTexts.length > 20 || (approvedTexts[0] && now - approvedTexts[0].at > APPROVAL_TTL_MS)) approvedTexts.shift();
}

function isCovered(chunk) {
  const c = normForCompare(chunk);
  if (!c) return true;
  const now = Date.now();
  return approvedTexts.some((a) => now - a.at < APPROVAL_TTL_MS && a.t.includes(c));
}

function rememberFile(f) {
  approvedFiles.set(fileFingerprint(f), Date.now());
  if (approvedFiles.size > 50) approvedFiles.delete(approvedFiles.keys().next().value);
}
function fileApproved(f) {
  const t = approvedFiles.get(fileFingerprint(f));
  return !!t && Date.now() - t < 10 * 60000;
}

// ---------- Field tracking ----------

let lastEditable = null;
const isTypingEl = (el) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
document.addEventListener("focusin", (e) => { if (isTypingEl(e.target)) lastEditable = e.target; }, true);

const recentFields = new Map();
const RECENT_TTL_MS = 10 * 60000;
const MAX_RECENT = 15;

function readField(el) {
  if (!el) return "";
  if (el.tagName === "INPUT") {
    if (/password|hidden|file|checkbox|radio|submit|button|range|color/i.test(el.type || "")) return "";
    return el.value || "";
  }
  if (el.tagName === "TEXTAREA") return el.value || "";
  if (el.isContentEditable) {
    let root = el;
    while (root.parentElement && root.parentElement.isContentEditable) root = root.parentElement;
    return root.innerText || root.textContent || "";
  }
  return "";
}

document.addEventListener("input", (e) => {
  if (!e.isTrusted || !isTypingEl(e.target)) return;
  recentFields.delete(e.target);
  recentFields.set(e.target, Date.now());
  const now = Date.now();
  for (const [el, at] of recentFields) if (!el.isConnected || now - at > RECENT_TTL_MS) recentFields.delete(el);
  while (recentFields.size > MAX_RECENT) recentFields.delete(recentFields.keys().next().value);
}, true);

function recentFieldTexts() {
  const out = [];
  for (const el of recentFields.keys()) {
    if (!el.isConnected || !el.getClientRects().length) continue;
    const t = readField(el).trim();
    if (t) out.push(t);
  }
  return out;
}

function nearEditedField(btn) {
  const fields = [...recentFields.keys(), lastEditable].filter((f) => f && f.isConnected);
  let node = btn;
  for (let i = 0; i < 8 && node; i++, node = node.parentElement) {
    if (fields.some((f) => node.contains(f))) return true;
  }
  return false;
}

// ---------- Channel ----------

const CHANNEL_HOSTS = {
  email: ["mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com", "mail.yahoo.com",
    "mail.proton.me", "proton.me", "mail.zoho.com", "mail.aol.com", "mail.icloud.com", "fastmail.com", "app.hey.com",
    "mail.ru", "mail.naver.com"],
  ai_prompt: ["chatgpt.com", "chat.openai.com", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "perplexity.ai",
    "grok.com", "x.ai", "chat.deepseek.com", "deepseek.com", "poe.com", "chat.mistral.ai", "huggingface.co",
    "meta.ai", "you.com", "character.ai", "notebooklm.google.com", "aistudio.google.com", "kimi.com", "qwen.ai",
    "chat.qwen.ai", "phind.com", "duck.ai", "labs.google"],
};

function getChannel(hostname) {
  const h = hostname.toLowerCase();
  for (const [ch, list] of Object.entries(CHANNEL_HOSTS)) {
    if (list.some((d) => h === d || h.endsWith("." + d))) return ch;
  }
  return "other";
}

// ---------- UI: banner + toast ----------

function escapeHTML(str) {
  return String(str).replace(/[&<>'"]/g, (tag) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[tag] || tag));
}

function showBlockBanner(verdict) {
  let container = document.getElementById("shush-dlp-overlay-host");
  if (!container) {
    container = document.createElement("div");
    container.id = "shush-dlp-overlay-host";
    container.style.cssText = "position:fixed!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;";
    (document.documentElement || document.body).appendChild(container);
  }
  const shadow = container.shadowRoot || container.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .shush-banner { position:fixed!important; top:24px!important; right:24px!important; z-index:2147483647!important; width:380px!important;
        background-color:#1f2937!important; color:#fff!important; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif!important;
        border-left:6px solid #ef4444!important; border-radius:8px!important; box-shadow:0 10px 25px -5px rgba(0,0,0,.5)!important;
        padding:16px!important; box-sizing:border-box!important; pointer-events:auto!important; }
      .shush-title { font-weight:700; font-size:14px; color:#f87171; margin-bottom:4px; }
      .shush-reason { font-size:13px; color:#d1d5db; margin:8px 0 12px 0; line-height:1.4; }
      .shush-close-btn { background:#374151; color:#f3f4f6; border:none; padding:6px 12px; border-radius:4px; font-size:12px; font-weight:600; cursor:pointer; }
      .shush-close-btn:hover { background:#4b5563; }
    </style>
    <div class="shush-banner">
      <div class="shush-title">${escapeHTML(verdict.title || "⛔ Data Loss Prevention Block")}</div>
      <p class="shush-reason">${escapeHTML(verdict.reason || "Sensitive information detected in outbound content.")}</p>
      <div style="display:flex; justify-content:flex-end;"><button class="shush-close-btn" id="shush-dismiss">Dismiss</button></div>
    </div>`;
  shadow.getElementById("shush-dismiss").onclick = () => container.remove();
}

// Small "scanning…" indicator shown while a file or image is being read and classified
function showToast(msg) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed!important;bottom:24px!important;right:24px!important;z-index:2147483647!important;pointer-events:none!important;";
  const sh = host.attachShadow({ mode: "closed" });
  sh.innerHTML = `<div style="background:#1f2937;color:#e5e7eb;font:13px -apple-system,Segoe UI,Roboto,sans-serif;padding:10px 14px;border-radius:8px;border-left:4px solid #60a5fa;box-shadow:0 6px 18px rgba(0,0,0,.4);max-width:320px;">🛡️ ${escapeHTML(msg)}</div>`;
  (document.documentElement || document.body).appendChild(host);
  return () => host.remove();
}

// ---------- Messaging ----------

function sendBG(normalized) {
  return new Promise((resolve) => {
    const fail = (why) => resolve({ action: "BLOCK", failed: true, reason: why + " -- blocked as a precaution" });
    try {
      chrome.runtime.sendMessage(normalized, (r) => {
        if (chrome.runtime.lastError || !r || !r.verdict) return fail("Classifier unavailable");
        resolve(r.verdict);
      });
    } catch (_) {
      fail("Extension context lost (reload the page)");
    }
  });
}

const baseInfo = () => ({ source: window.location.hostname, channel: getChannel(window.location.hostname) });

// ---------- Text reading ----------

const FIELD_SELECTOR = 'input[type="text"], input:not([type]), textarea, [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"]';

function visibleFields(root) {
  return Array.from(root.querySelectorAll(FIELD_SELECTOR)).filter((el) => el.getClientRects().length > 0);
}

function collectFieldText(root) {
  const parts = [];
  visibleFields(root).forEach((el) => {
    const raw = (el.value !== undefined && el.tagName !== "DIV") ? el.value : (el.innerText || el.textContent || "");
    const t = (raw || "").trim();
    if (t && !parts.includes(t)) parts.push(t);
  });
  return parts;
}

function findComposerRoot(el) {
  let node = el;
  for (let i = 0; i < 15 && node && node.parentElement; i++, node = node.parentElement) {
    if (node === document.body || node === document.documentElement) break;
    if (visibleFields(node).length >= 2 && collectFieldText(node).length > 0) return node;
  }
  return null;
}

function getActiveInputText(target) {
  const focused = document.activeElement;
  const recent = (lastEditable && lastEditable.isConnected) ? lastEditable : null;
  const usable = (n) => n && n.nodeType === 1 && n !== document.body && n !== document.documentElement;

  const parts = [];
  const add = (t) => {
    const x = (t || "").trim();
    if (x && !parts.some((p) => p.includes(x))) parts.push(x);
  };

  for (const a of [target, focused, recent].filter(usable)) {
    const root = findComposerRoot(a);
    if (root) collectFieldText(root).forEach(add);
  }
  recentFieldTexts().forEach(add);
  if (parts.length > 0) return parts.join("\n");

  const el = isTypingEl(focused) ? focused : recent;
  if (!el) return null;
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value?.trim() || null;
  const editable = el.closest ? el.closest('[contenteditable="true"]') : null;
  return editable ? ((editable.innerText || editable.textContent || "").trim() || null) : null;
}

// ---------- 1. UI layer: send button / Enter ----------

function interceptAndPause(event, eventType) {
  if (event.__shush_allowed) return;

  if (eventType === "keydown") {
    const isEnter = event.key === "Enter" || event.keyCode === 13;
    const isShortcut = event.ctrlKey || event.metaKey;
    if (!isEnter) return;

    const activeEl = document.activeElement;
    const isInputTarget = activeEl && (
      activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.isContentEditable ||
      activeEl.getAttribute("contenteditable") === "true" || activeEl.closest('[contenteditable="true"]')
    );
    const hasRecentField = isShortcut && lastEditable && lastEditable.isConnected;
    if (!isInputTarget && !hasRecentField) return;
    if (event.shiftKey && !isShortcut) return;
  }

  if (eventType === "click" || eventType === "pointerdown") {
    const target = event.target;
    if (!target || !target.closest) return;

    const matchesSend = target.closest(
      'button[type="submit"], input[type="submit"], [data-testid*="send" i], [aria-label*="Send" i], [title*="Send" i]'
    );
    const btn = target.closest('button, [role="button"]');
    const label = btn ? (btn.getAttribute("aria-label") || btn.title || "") : "";
    const inComposer = !!(btn && nearEditedField(btn) && !/attach|add|upload|file|plus|menu|model|voice|dictat|mic|search|tool/i.test(label));
    if (!matchesSend && !inComposer) return;
  }

  const targetElement = document.activeElement || event.target;
  const text = getActiveInputText(event.target);
  if (!text || text.length < MIN_UI_CHARS) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  const normalized = normalizeOutboundContent({ ...baseInfo(), text, layer: "ui" });

  pendingSends.set(normalized.id, {
    type: eventType,
    text,
    target: (eventType === "keydown") ? targetElement : event.target,
    eventInit: {
      bubbles: true, cancelable: true, view: window,
      key: event.key, code: event.code, keyCode: event.keyCode, which: event.which,
      ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey,
    },
  });

  const toast = showToast("Checking before sending…");
  sendBG(normalized).then((verdict) => { toast(); handleVerdict(normalized.id, verdict); });
}

function handleVerdict(id, verdict) {
  const pending = pendingSends.get(id);
  if (pending) pendingSends.delete(id);
  if (verdict && verdict.action === "BLOCK") {
    showBlockBanner(verdict);
  } else if (pending) {
    rememberApproved(pending.text);
    resumeSend(pending);
  }
}

function resumeSend(pending) {
  if (!pending || !pending.target || !pending.target.isConnected) return;
  let ev;
  if (pending.type === "click" || pending.type === "pointerdown") ev = new MouseEvent(pending.type, pending.eventInit);
  else if (pending.type === "keydown") ev = new KeyboardEvent("keydown", pending.eventInit);
  if (ev) {
    ev.__shush_allowed = true;
    pending.target.dispatchEvent(ev);
  }
}

// ---------- Form submit fallback (classic pages with no JS send handler) ----------

const allowedForms = new WeakSet();

window.addEventListener("submit", (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || allowedForms.has(form) || e.__shush_allowed) return;
  const parts = collectFieldText(form);
  const text = parts.join("\n");
  if (text.length < MIN_UI_CHARS || parts.every(isCovered)) return;

  e.preventDefault();
  e.stopImmediatePropagation();
  const submitter = e.submitter || undefined;
  const toast = showToast("Checking before sending…");
  sendBG(normalizeOutboundContent({ ...baseInfo(), text, layer: "ui" })).then((v) => {
    toast();
    if (v.action === "BLOCK") return showBlockBanner(v);
    rememberApproved(text);
    allowedForms.add(form);
    try { form.requestSubmit(submitter); } catch (_) { form.submit(); }
    setTimeout(() => allowedForms.delete(form), 3000);
  });
}, true);

// ---------- 2. File gate: pick / drop / paste ----------

// Reads + classifies each file. Resolves { ok: true } or { ok: false, verdict }.
async function scanFiles(files, layer, fromUser = true) {
  const info = baseInfo();
  for (const f of files) {
    if (fileApproved(f)) continue;
    const done = showToast(`Scanning ${f.name || "file"}…`);
    try {
      const r = await readFileForDLP(f);
      if (r.skip) { rememberFile(f); continue; }

      if (r.unreadable) {
        if (!fromUser) continue; // unattributable binary on the network: don't break the site
        const mode = UNREADABLE_ENFORCEMENT[info.channel] || UNREADABLE_ENFORCEMENT.other;
        if (mode === "block") {
          return { ok: false, verdict: { reason: `${f.name || "File"}: ${r.reason} -- not scanned, blocked as a precaution` } };
        }
        showBlockBanner({ title: "⚠️ File not scanned", reason: `${f.name || "File"}: ${r.reason}.` });
        rememberFile(f);
        continue;
      }

      const n = normalizeOutboundContent({
        ...info, layer, text: r.text, modality: r.modality, filename: f.name || null,
        mime: r.mime, size: f.size, image_b64: r.image_b64 || null, dims: r.dims || null, truncated: r.truncated,
      });
      const v = await sendBG(n);
      if (v.action === "BLOCK") {
        v.reason = `${f.name || "File"}: ${v.reason}`;
        return { ok: false, verdict: v };
      }
      rememberFile(f);
      if (r.text) rememberApproved(r.text.slice(0, 20000));
    } finally {
      done();
    }
  }
  return { ok: true };
}

function makeDT(files) {
  const dt = new DataTransfer();
  files.forEach((f) => dt.items.add(f));
  return dt;
}

// File <input>: scan at selection time. Both "input" and "change" are held, then replayed.
const fileInputBusy = new WeakMap();

function onFileInput(e) {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.type !== "file" || e.__shush_allowed || !el.files || !el.files.length) return;
  const files = Array.from(el.files);
  if (files.every(fileApproved)) return;

  e.stopImmediatePropagation();
  e.stopPropagation();
  if (fileInputBusy.get(el)) return;       // the second event of the same selection
  fileInputBusy.set(el, true);

  scanFiles(files, "file").then((res) => {
    fileInputBusy.delete(el);
    if (!res.ok) {
      try { el.value = ""; } catch (_) {}
      return showBlockBanner(res.verdict);
    }
    try { el.files = makeDT(files).files; } catch (_) {}
    for (const type of ["input", "change"]) {
      const ev = new Event(type, { bubbles: true, cancelable: false });
      ev.__shush_allowed = true;
      el.dispatchEvent(ev);
    }
  });
}
window.addEventListener("change", onFileInput, true);
window.addEventListener("input", onFileInput, true);

// Drag-and-drop onto the page (chat composers, upload zones)
window.addEventListener("drop", (e) => {
  if (e.__shush_allowed || !e.dataTransfer || !e.dataTransfer.files.length) return;
  if (e.target instanceof HTMLInputElement && e.target.type === "file") return; // covered by onFileInput
  const files = Array.from(e.dataTransfer.files);
  if (files.every(fileApproved)) return;

  e.preventDefault();
  e.stopImmediatePropagation();
  const target = e.target, init = { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY };

  scanFiles(files, "file").then((res) => {
    if (!res.ok) return showBlockBanner(res.verdict);
    if (!target.isConnected) return;
    const ev = new DragEvent("drop", { bubbles: true, cancelable: true, view: window, dataTransfer: makeDT(files), ...init });
    ev.__shush_allowed = true;
    target.dispatchEvent(ev);
  });
}, true);

// Pasted images / files
window.addEventListener("paste", (e) => {
  if (e.__shush_allowed || !e.clipboardData || !e.clipboardData.files.length) return;
  const files = Array.from(e.clipboardData.files);
  if (files.every(fileApproved)) return;

  e.preventDefault();
  e.stopImmediatePropagation();
  const target = e.target;
  const cb = e.clipboardData;
  const dt = makeDT(files);
  for (const t of ["text/plain", "text/html"]) { const d = cb.getData(t); if (d) dt.setData(t, d); }

  scanFiles(files, "file").then((res) => {
    if (!res.ok) return showBlockBanner(res.verdict);
    if (!target.isConnected) return;
    const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
    ev.__shush_allowed = true;
    target.dispatchEvent(ev);
  });
}, true);

// ---------- 3. Network layer relay ----------

function replyNetwork(id, action, reason) {
  window.postMessage({ __shush: true, dir: "res", id, action, reason }, "*");
}

async function handleNetworkRequest(d) {
  const info = baseInfo();
  const mode = NETWORK_ENFORCEMENT[info.channel] || NETWORK_ENFORCEMENT.other;

  const unchecked = (why) => {
    showBlockBanner({ title: "⚠️ DLP check unavailable", reason: why });
    replyNetwork(d.id, "ERROR", why);
  };

  // Decide what to do with a non-ALLOW verdict; returns true if the request must stop
  const enforce = (v) => {
    if (v.failed) { unchecked(v.reason || "Classifier error -- this request was not checked."); return true; }
    if (mode === "warn") {
      showBlockBanner({ title: "⚠️ DLP warning (request was sent)", reason: v.reason });
      return false;
    }
    showBlockBanner(v);
    replyNetwork(d.id, "BLOCK", v.reason);
    return true;
  };

  try {
    // Text / code the user typed
    const text = (d.chunks || [])
      .filter((c) => typeof c === "string" && !isCovered(c))
      .map((c) => c.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
      .filter(Boolean).join("\n").slice(0, 20000);

    if (text) {
      console.log("[SHUSH] network text captured:", d.method, d.url, JSON.stringify(text.slice(0, 200)));
      const v = await sendBG(normalizeOutboundContent({ ...info, text, layer: "network" }));
      if (v.action === "ALLOW") rememberApproved(text);
      else if (enforce(v)) return;
    }

    // Files / images in the request body
    for (const item of (d.files || [])) {
      const blob = item && item.blob;
      if (!blob || fileApproved(blob)) continue;
      const file = blob instanceof File ? blob : new File([blob], "upload", { type: blob.type });
      const res = await scanFiles([file], "network", !!item.fromUser);
      if (!res.ok) {
        if (res.verdict.failed) return unchecked(res.verdict.reason);
        if (enforce(res.verdict)) return;
      }
    }
    replyNetwork(d.id, "ALLOW", "Verified");
  } catch (err) {
    console.error("[SHUSH] network relay error:", err);
    unchecked("Extension context lost -- reload the page. This request was not checked.");
  }
}

window.addEventListener("message", (e) => {
  if (e.source !== window) return;
  const d = e.data;
  if (!d || d.__shush !== true || d.dir !== "req" || typeof d.id !== "string" || !Array.isArray(d.chunks)) return;
  handleNetworkRequest(d);
});

// ---------- Wiring + 4. typing-time prefetch ----------

document.addEventListener("keydown", (e) => interceptAndPause(e, "keydown"), true);
document.addEventListener("click", (e) => interceptAndPause(e, "click"), true);

let typingTimer;
document.addEventListener("input", (e) => {
  if (!e.isTrusted || (e.target && e.target.type === "file")) return;
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    const text = getActiveInputText(document.activeElement);
    if (!text || text.length < 10) return;
    const n = normalizeOutboundContent({ ...baseInfo(), text, layer: "ui" });
    n.prefetch = true;
    try {
      chrome.runtime.sendMessage(n, (resp) => {
        void chrome.runtime.lastError;
        if (resp && resp.verdict && resp.verdict.action === "ALLOW") rememberApproved(text);
      });
    } catch (_) {}
  }, 1200);
}, true);
