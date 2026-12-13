// normalize.js
//
// Canonical content schema (SHUSH conceptual framework: "canonical content normalization").
// Every piece of outbound content -- typed text, source code, an uploaded file or an image,
// from a supported site and any layer (UI / network / file gate) -- becomes the SAME payload shape.
// The background script and the model only ever see this shape.

const SHUSH_SCHEMA_VERSION = "1.0";

function estimateTokens(str) {
  return Math.ceil(String(str || "").length / 4);
}

// Text vs source code (dataset label "content modality")
function detectModality(text) {
  const t = String(text || "");
  if (/```/.test(t)) return "code";
  const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) return "text";
  const codeLine = /^(import |from \S+ import |def |class |function |const |let |var |public |private |protected |static |#include|package |using |return |if ?\(|for ?\(|while ?\(|<\?php|SELECT |INSERT |UPDATE |CREATE TABLE|\/\/|#!)|[{};]\s*$|=>|\w+\(.*\)\s*[;{:]?$/i;
  const hits = lines.filter((l) => codeLine.test(l)).length;
  return hits >= 3 && hits / lines.length >= 0.4 ? "code" : "text";
}

// displays in console devetools
function logNormalizedOutboundContent(payload) {
  console.group(`[SHUSH] Normalized outbound content (${payload.channel}/${payload.layer})`);
  console.log("schema:", payload.schema);
  console.log("id:", payload.id);
  console.log("timestamp:", payload.timestamp);
  console.log("source:", payload.source);
  console.log("channel:", payload.channel);
  console.log("modality:", payload.modality);
  console.log("layer:", payload.layer);
  console.log("text:", payload.text);
  console.log("image_b64:", payload.image_b64);
  console.log("filename:", payload.filename);
  console.log("mime:", payload.mime);
  console.log("size:", payload.size);
  console.log("dims:", payload.dims);
  console.log("truncated:", payload.truncated);
  console.log("length:", payload.length);
  console.log("tokens_est:", payload.tokens_est);
  console.log("destination_domain:", payload.destination_domain);
  console.groupEnd();
}

function normalizeOutboundContent({
  source, channel, text = "", modality, layer = "ui",
  filename = null, mime = null, size = null,
  image_b64 = null, dims = null, truncated = false,
}) {
  const body = String(text || "");
  const mod = modality || (image_b64 ? "image" : detectModality(body));
  return {
    schema: SHUSH_SCHEMA_VERSION,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    source: source,                      // hostname
    channel: channel,                    // "email" | "ai_prompt" | "other"
    modality: mod,                       // "text" | "code" | "image"
    layer: layer,                        // "ui" | "network" | "file"
    text: body,
    image_b64: image_b64,                // downscaled JPEG, base64 (images only)
    filename: filename,
    mime: mime,
    size: size,                          // original bytes (files)
    dims: dims,                          // {w, h} of the image sent to the model
    truncated: !!truncated,
    length: body.length,
    tokens_est: estimateTokens(body),    // "payload size" moderator
    destination_domain: window.location.hostname,
  };
}

// Used to measure schema conformance rate
// for diagnostic purposes only; not used in production
function isCanonical(p) {
  return !!p && p.schema === SHUSH_SCHEMA_VERSION && typeof p.id === "string" &&
    ["email", "ai_prompt", "other"].includes(p.channel) &&
    ["text", "code", "image"].includes(p.modality) &&
    (typeof p.text === "string") && (p.modality !== "image" || !!p.image_b64);
}
