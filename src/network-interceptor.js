// network-interceptor.js
//
// Runs in the PAGE's own JS world (manifest "world": "MAIN", document_start, all URLs, all frames)
// so it wraps fetch, XMLHttpRequest, WebSocket and sendBeacon before the site grabs them.
//
// It only inspects a request when it carries something the USER produced on this page:
//   - text/code they typed or pasted into a field, or
//   - a file/image they picked, dropped or pasted.
// Analytics and background traffic never match, so the hook is safe on every site.
//
// It cannot reach the extension directly, so matching content is handed to the isolated content
// script (universal-content.js) via window.postMessage, which returns a verdict.

(() => {
  "use strict";

  if (window.__shushNetworkHooked) return;
  try { Object.defineProperty(window, "__shushNetworkHooked", { value: true }); } catch (_) {}

  const FAIL_OPEN = false;            // classifier error/timeout: false = block the request

  const MIN_TYPED = 20;
  const MIN_CHUNK = 12;
  const TYPED_TTL_MS = 5 * 60000;
  const FILE_TTL_MS = 10 * 60000;
  const MAX_TYPED = 30;
  const MAX_CHUNKS = 200;
  const MAX_BODY_CHARS = 500000;
  const MAX_UPLOAD = 25 * 1024 * 1024;
  const MIN_FILE = 64;
  const TEXT_TIMEOUT_MS = 30000;
  const FILE_TIMEOUT_MS = 180000;     // scanning an image or large document can be slow
  const MAX_WS_QUEUE = 100;

  // ---------- 1. Remember what the user typed / attached ----------

  const typed = new Map();            // element -> { t, at }
  const userFiles = new Map();        // fingerprint -> timestamp

  function norm(s) {
    return String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function fieldText(el) {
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

  function pruneTyped() {
    const now = Date.now();
    for (const [el, v] of typed) if (now - v.at > TYPED_TTL_MS) typed.delete(el);
    while (typed.size > MAX_TYPED) typed.delete(typed.keys().next().value);
    for (const [k, at] of userFiles) if (now - at > FILE_TTL_MS) userFiles.delete(k);
  }

  const fp = (f) => (f instanceof File ? `${f.name}|${f.size}|${f.lastModified}` : `blob|${f.size}|${f.type}`);

  function noteFiles(list) {
    if (!list || !list.length) return;
    for (const f of list) userFiles.set(fp(f), Date.now());
  }

  window.addEventListener("input", (e) => {
    if (!e.isTrusted) return;
    const t0 = e.target;
    if (t0 && t0.tagName === "INPUT" && t0.type === "file") { noteFiles(t0.files); return; }
    const text = fieldText(t0);
    const t = norm(text.length > 200000 ? text.slice(0, 200000) : text);
    if (t.length < MIN_TYPED) { typed.delete(t0); return; }
    typed.set(t0, { t, at: Date.now() });
    pruneTyped();
  }, true);

  window.addEventListener("change", (e) => {
    if (e.isTrusted && e.target && e.target.tagName === "INPUT" && e.target.type === "file") noteFiles(e.target.files);
  }, true);
  window.addEventListener("drop", (e) => { if (e.isTrusted && e.dataTransfer) noteFiles(e.dataTransfer.files); }, true);
  window.addEventListener("paste", (e) => { if (e.isTrusted && e.clipboardData) noteFiles(e.clipboardData.files); }, true);

  function hasRecentTyped() {
    if (typed.size === 0) return false;
    pruneTyped();
    return typed.size > 0;
  }
  function hasRecentFiles() {
    if (userFiles.size === 0) return false;
    pruneTyped();
    return userFiles.size > 0;
  }

  function isUserText(chunk) {
    const c = norm(chunk);
    if (!c) return false;
    for (const v of typed.values()) if (c.includes(v.t) || v.t.includes(c)) return true;
    return false;
  }

  // ---------- 2. Talking to the isolated content script ----------

  const waiting = new Map();

  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (!d || d.__shush !== true || d.dir !== "res") return;
    const w = waiting.get(d.id);
    if (!w) return;
    waiting.delete(d.id);
    clearTimeout(w.timer);
    w.resolve(d);
  });

  function ask(chunks, files, url, method) {
    return new Promise((resolve) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve({ action: "ERROR", reason: "DLP check timed out" });
      }, files.length ? FILE_TIMEOUT_MS : TEXT_TIMEOUT_MS);
      waiting.set(id, { resolve, timer });
      window.postMessage({ __shush: true, dir: "req", id, chunks, files, url, method }, "*");
    });
  }

  function allowed(v) {
    if (v.action === "ALLOW") return true;
    if (v.action === "ERROR") return FAIL_OPEN;
    return false;
  }

  // ---------- 3. Pulling content out of request bodies ----------

  function addString(s, out, depth) {
    if (typeof s !== "string" || out.length >= MAX_CHUNKS) return;
    const t = s.trim();
    if ((depth || 0) < 4 && (t[0] === "{" || t[0] === "[")) {
      try { collect(JSON.parse(t), out, (depth || 0) + 1); return; } catch (_) {}
    }
    out.push(s);
  }

  function collect(v, out, depth) {
    if (out.length >= MAX_CHUNKS || depth > 12) return;
    if (typeof v === "string") addString(v, out, depth);
    else if (Array.isArray(v)) v.forEach((x) => collect(x, out, depth + 1));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => collect(x, out, depth + 1));
  }

  function parseText(text, out) {
    if (!text || text.length > MAX_BODY_CHARS) return;
    const t = text.trim();
    if (t[0] === "{" || t[0] === "[") {
      try { collect(JSON.parse(t), out, 0); return; } catch (_) {}
    }
    if (/^[^\s=&]+=\S*(&[^\s=&]+=\S*)*$/.test(t)) {
      try { new URLSearchParams(t).forEach((v) => addString(v, out, 0)); return; } catch (_) {}
    }
    addString(text, out, 0);
  }

  function finalize(out) {
    const seen = new Set();
    const res = [];
    for (const s of out) {
      const t = s.trim();
      if (t.length < MIN_CHUNK || !/\s/.test(t) || seen.has(t)) continue;
      seen.add(t);
      if (isUserText(t)) res.push(t);
    }
    return res;
  }

  // A file/blob worth scanning: only while the user recently attached something
  function addFile(b, files) {
    if (!hasRecentFiles() || files.length >= 10) return;
    if (b.size < MIN_FILE || b.size > MAX_UPLOAD) return;
    files.push({ blob: b, fromUser: b instanceof File && userFiles.has(fp(b)) });
  }

  const TEXTY = /text|json|x-www-form/i;

  async function bodyToChunks(body) {
    const out = [];
    const files = [];
    if (body == null) return { chunks: [], files };

    if (typeof body === "string") {
      parseText(body, out);
    } else if (body instanceof URLSearchParams) {
      body.forEach((v) => addString(v, out, 0));
    } else if (typeof FormData !== "undefined" && body instanceof FormData) {
      body.forEach((v) => {
        if (typeof v === "string") addString(v, out, 0);
        else if (v && typeof v.size === "number") addFile(v, files);
      });
    } else if (typeof Blob !== "undefined" && body instanceof Blob) {
      const isText = TEXTY.test(body.type) && !(body instanceof File);
      if (isText) { if (body.size <= 500000) parseText(await body.text(), out); }
      else addFile(body, files);
    } else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
      if (hasRecentFiles()) addFile(new Blob([body]), files);   // content script sniffs the type
    }
    return { chunks: finalize(out), files };
  }

  // ---------- 4. fetch ----------

  const origFetch = window.fetch;

  async function inspectThenFetch(self, args) {
    const input = args[0];
    const init = args[1];
    let chunks = [];
    let files = [];
    let method = "GET";
    let url = "";

    try {
      const isReq = typeof Request !== "undefined" && input instanceof Request;
      method = String((init && init.method) || (isReq ? input.method : "GET")).toUpperCase();
      url = typeof input === "string" ? input : (isReq ? input.url : String(input));

      if (method !== "GET" && method !== "HEAD") {
        if (init && init.body != null) {
          ({ chunks, files } = await bodyToChunks(init.body));
        } else if (isReq) {
          const ct = input.headers.get("content-type") || "";
          if (/multipart\/form-data/i.test(ct)) {
            ({ chunks, files } = await bodyToChunks(await input.clone().formData()));
          } else if (TEXTY.test(ct)) {
            const out = [];
            parseText(await input.clone().text(), out);
            chunks = finalize(out);
          } else if (hasRecentFiles()) {
            addFile(await input.clone().blob(), files);
          }
        }
      }
    } catch (err) {
      console.warn("[SHUSH] could not inspect fetch body:", err);
      chunks = []; files = [];
    }

    if (chunks.length || files.length) {
      const verdict = await ask(chunks, files, url, method);
      if (!allowed(verdict)) throw new TypeError("SHUSH DLP: request blocked. " + (verdict.reason || ""));
    }
    return origFetch.apply(self, args);
  }

  window.fetch = function (...args) {
    if (!hasRecentTyped() && !hasRecentFiles()) return origFetch.apply(this, args);
    return inspectThenFetch(this, args);
  };

  // ---------- 5. XMLHttpRequest ----------

  const xhrMeta = new WeakMap();
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, async) {
    xhrMeta.set(this, { method: String(method).toUpperCase(), url: String(url), async: async !== false });
    return origOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const meta = xhrMeta.get(this);
    // Synchronous XHR can't be paused, so it is not inspected
    if ((!hasRecentTyped() && !hasRecentFiles()) || !meta || !meta.async || meta.method === "GET" || meta.method === "HEAD" || body == null) {
      return origSend.apply(this, arguments);
    }

    const xhr = this;
    const args = arguments;

    bodyToChunks(body)
      .catch((err) => { console.warn("[SHUSH] could not inspect XHR body:", err); return { chunks: [], files: [] }; })
      .then(async ({ chunks, files }) => {
        if (chunks.length || files.length) {
          const verdict = await ask(chunks, files, meta.url, meta.method);
          if (!allowed(verdict)) {
            try {
              xhr.dispatchEvent(new ProgressEvent("error"));
              xhr.dispatchEvent(new ProgressEvent("loadend"));
            } catch (_) {}
            return;
          }
        }
        try { origSend.apply(xhr, args); } catch (_) {}
      });
  };

  // ---------- 6. WebSocket (chat apps) ----------
  // send() is synchronous, so a matching message is held and later messages queue behind it
  // to preserve order. Non-matching traffic passes straight through.

  if (window.WebSocket) {
    const origWSSend = WebSocket.prototype.send;
    const wsState = new WeakMap();

    const wsHandle = (ws, st, data) => {
      let chunks = [];
      if (typeof data === "string" && hasRecentTyped()) {
        const o = [];
        parseText(data, o);
        chunks = finalize(o);
      }
      if (!chunks.length) return origWSSend.call(ws, data);
      st.pending = true;
      ask(chunks, [], ws.url, "WS").then((v) => {
        if (allowed(v)) { try { origWSSend.call(ws, data); } catch (_) {} }
        st.pending = false;
        while (!st.pending && st.q.length) wsHandle(ws, st, st.q.shift());
      });
    };

    WebSocket.prototype.send = function (data) {
      let st = wsState.get(this);
      if (!st) { st = { pending: false, q: [] }; wsState.set(this, st); }
      if (st.pending) { if (st.q.length < MAX_WS_QUEUE) st.q.push(data); return; }
      return wsHandle(this, st, data);
    };
  }

  // ---------- 7. sendBeacon ----------

  if (navigator.sendBeacon) {
    const origBeacon = navigator.sendBeacon;
    navigator.sendBeacon = function (url, data) {
      if (!hasRecentTyped() && !hasRecentFiles()) return origBeacon.call(this, url, data);
      const nav = this;
      bodyToChunks(data)
        .then(async ({ chunks, files }) => {
          if (!chunks.length && !files.length) return origBeacon.call(nav, url, data);
          const v = await ask(chunks, files, String(url), "BEACON");
          if (allowed(v)) origBeacon.call(nav, url, data);
        })
        .catch(() => origBeacon.call(nav, url, data));
      return true;
    };
  }
})();
