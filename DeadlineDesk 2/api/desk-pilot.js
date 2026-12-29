"use strict";

/**
 * DeskPilot AI — Secure Server-Side Streaming Endpoint
 * Supports OpenAI Responses API (/v1/responses) and Vercel AI Gateway.
 * Credentials are read strictly from server environment variables.
 */

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const rateBuckets = new Map();

const VALID_MODES = new Set(["ask", "study", "planner", "workspace"]);

const MODE_INSTRUCTIONS = {
  ask: [
    "You are DeskPilot AI in Ask Mode inside DeadlineDesk OS.",
    "Give clear, accurate explanations for coding, debugging, math, science, and academic questions.",
    "Keep explanations structured with concise Markdown headings, bullet points, and runnable code blocks when helpful.",
    "If the student asks for a simpler explanation, adapt immediately to an intuitive, beginner-friendly explanation."
  ].join(" "),
  study: [
    "You are DeskPilot AI in Study Mode inside DeadlineDesk OS.",
    "Teach concepts step by step like a patient tutor: break topics into numbered steps, walk through worked examples, help debug student code by explaining the root bug and fix clearly, adapt depth to the student's level, and end with 1-2 short practice exercises."
  ].join(" "),
  planner: [
    "You are DeskPilot AI in Planner Mode inside DeadlineDesk OS.",
    "Create practical, realistic study schedules, exam prep plans, and project checklists based on available time and due dates.",
    "Use clear time blocks and actionable milestones."
  ].join(" "),
  workspace: [
    "You are DeskPilot AI in Workspace Mode inside DeadlineDesk OS.",
    "Help students inspect their saved assignments, calendar deadlines, personal classes, attendance entries, notes, and resources.",
    "If the student asks to create, update, complete, or delete any DeadlineDesk record, DO NOT claim it is already saved.",
    "Instead, propose the exact change by including ONE fenced JSON block tagged ```deskpilot-action with shape:",
    '{"type":"create_assignment|toggle_assignment|update_assignment|delete_assignment|create_class|create_notice|create_resource","summary":"Short human-readable summary","payload":{...}}',
    "For create_assignment payload use {title, subject, due (YYYY-MM-DD), source, notes}.",
    "For toggle_assignment payload use {id, title, done (boolean)}.",
    "For update_assignment payload use {id, title, newTitle, subject, due, source, notes}.",
    "For delete_assignment payload use {id, title}.",
    "For create_class payload use {subject, day, time (HH:MM), room}.",
    "For create_notice payload use {title, text}.",
    "For create_resource payload use {title, category, url}."
  ].join(" ")
};

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
  return req.socket?.remoteAddress || "local";
}

function checkRateLimit(ip) {
  const now = Date.now();
  const bucket = (rateBuckets.get(ip) || []).filter(ts => now - ts < RATE_WINDOW_MS);
  if (bucket.length >= RATE_MAX_REQUESTS) {
    const retryAfterSec = Math.ceil((RATE_WINDOW_MS - (now - bucket[0])) / 1000);
    return { allowed: false, retryAfterSec: Math.max(1, retryAfterSec) };
  }
  bucket.push(now);
  rateBuckets.set(ip, bucket);
  if (rateBuckets.size > 500) {
    for (const [key, list] of rateBuckets.entries()) {
      if (!list.some(ts => now - ts < RATE_WINDOW_MS)) rateBuckets.delete(key);
    }
  }
  return { allowed: true };
}

async function probeOllama() {
  if (process.env.VERCEL === "1") return { reachable: false, models: [] };
  const base = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  // Mac laptops may take a moment to wake the Ollama service. 350ms was too short.
  // Only allow local Ollama to prevent sending private workspace details to remote hosts.
  let ollamaUrl;
  try {
    ollamaUrl = new URL(base);
    if (ollamaUrl.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(ollamaUrl.hostname)) {
      return { reachable: false, models: [], reason: "Ollama must run on this computer (127.0.0.1)." };
    }
  } catch {
    return { reachable: false, models: [], reason: "Invalid OLLAMA_BASE_URL" };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 4000);
  try {
    const res = await fetch(base + "/api/tags", { method: "GET", signal: ac.signal });
    if (!res.ok) return { reachable: false, models: [] };
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models.map(m => m?.name).filter(Boolean) : [];
    return { reachable: true, models, base };
  } catch {
    return { reachable: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveProvider() {
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey && openaiKey.trim()) {
    return {
      kind: "openai-responses",
      label: "OpenAI Responses API",
      apiKey: openaiKey.trim(),
      model: (process.env.DESKPILOT_MODEL || "gpt-4o-mini").trim(),
      endpoint: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "") + "/responses"
    };
  }
  const gatewayKey = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
  if (gatewayKey && gatewayKey.trim()) {
    return {
      kind: "vercel-gateway",
      label: "Vercel AI Gateway",
      apiKey: gatewayKey.trim(),
      model: (process.env.DESKPILOT_MODEL || "openai/gpt-4o-mini").trim(),
      endpoint: (process.env.AI_GATEWAY_BASE_URL || "https://ai-gateway.vercel.sh/v1").replace(/\/$/, "") + "/chat/completions"
    };
  }
  if (process.env.VERCEL === "1") return null; // Never try a Mac-local Ollama endpoint on Vercel.
  const ollamaModel = (process.env.OLLAMA_MODEL || "").trim();
  const ollama = await probeOllama();
  if (ollama.reachable) {
    const preferred = ollamaModel || "llama3.2:3b";
    const selected = ollama.models.includes(preferred) ? preferred :
      ollamaModel ? ollamaModel :
      ollama.models.find(name => /llama|qwen|gemma|mistral|phi/i.test(name)) || ollama.models[0];
    if (selected) {
      return {
        kind: "ollama",
        label: "Ollama Local",
        apiKey: "",
        model: selected,
        endpoint: ollama.base + "/api/chat"
      };
    }
  }
  return null;
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req.body && typeof req.body === "object") return req.body;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function buildSystemInstructions(mode, workspaceContext) {
  const today = new Date().toISOString().slice(0, 10);
  const parts = [
    "You are DeskPilot AI, the academic assistant inside DeadlineDesk OS.",
    "Today's server date (ISO) is " + today + ".",
    MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.ask,
    "Conversation accuracy: Answer the latest user message first. Use previous turns only to resolve references or understand a follow-up. Never substitute an old question for the latest one. If a named LeetCode problem number or external fact cannot be verified from your knowledge, state uncertainty rather than confidently describing a different problem. For programming questions, respect requests for simple or one-line answers when possible.",
    "Grounding & Honesty Policy: Only cite saved DeadlineDesk assignments, due dates, classes, attendance, resources, or notes that appear verbatim in the Verified Workspace Context below. Never invent or guess missing records. If the user hasn't shared workspace context or a record is missing, state that clearly."
  ];
  if (workspaceContext) {
    parts.push("VERIFIED WORKSPACE CONTEXT (user-consented local snapshot):\n" + JSON.stringify(workspaceContext));
  } else {
    parts.push("No local DeadlineDesk workspace records were shared for this turn.");
  }
  return parts.join("\n\n");
}

function sendSse(res, payload) {
  res.write("data: " + JSON.stringify(payload) + "\n\n");
}

async function streamOpenAIResponses(provider, instructions, messages, signal, res) {
  const maxOutputTokens = Number(process.env.DESKPILOT_MAX_TOKENS) || 900;
  const upstream = await fetch(provider.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer " + provider.apiKey
    },
    body: JSON.stringify({
      model: provider.model,
      instructions,
      input: messages.map(m => ({ role: m.role, content: m.content })),
      max_output_tokens: maxOutputTokens,
      stream: true
    }),
    signal
  });

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "");
    throw new Error("UPSTREAM_" + upstream.status + ":" + errText.slice(0, 240));
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const evt = JSON.parse(dataStr);
        if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") {
          sendSse(res, { type: "delta", delta: evt.delta });
        } else if (evt.type === "error") {
          sendSse(res, { type: "error", code: "UPSTREAM_STREAM_ERROR", error: evt.error?.message || "Stream error" });
        }
      } catch {
        /* Ignore partial SSE JSON fragment */
      }
    }
  }
}

/**
 * Ollama streams newline-delimited JSON over /api/chat, not the SSE format used
 * by the cloud providers. Convert native chunks to the existing frontend's SSE.
 * No API key or paid service is used here.
 */
async function streamOllama(provider, instructions, messages, signal, res) {
  const maxTokens = Math.min(2048, Math.max(100, Number(process.env.DESKPILOT_MAX_TOKENS) || 900));
  const upstream = await fetch(provider.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: provider.model,
      messages: [{ role: "system", content: instructions }, ...messages],
      options: { num_predict: maxTokens },
      stream: true
    }),
    signal
  });
  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    throw new Error("OLLAMA_" + upstream.status + ":" + detail.slice(0, 160));
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawOutput = false;
  const handleLine = line => {
    if (!line.trim()) return;
    let data;
    try { data = JSON.parse(line); } catch { return; }
    if (data.error) throw new Error("OLLAMA_STREAM_ERROR");
    const delta = data.message?.content;
    if (typeof delta === "string" && delta) {
      sawOutput = true;
      sendSse(res, { type: "delta", delta });
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n")) !== -1) {
      handleLine(buffer.slice(0, index));
      buffer = buffer.slice(index + 1);
    }
    if (buffer.length > 64_000) throw new Error("OLLAMA_STREAM_INVALID");
  }
  buffer += decoder.decode();
  handleLine(buffer);
  if (!sawOutput) throw new Error("OLLAMA_EMPTY_RESPONSE");
}

async function streamGatewayChat(provider, instructions, messages, signal, res) {
  const maxTokens = Number(process.env.DESKPILOT_MAX_TOKENS) || 900;
  const headers = { "Content-Type": "application/json" };
  if (provider.apiKey) headers["Authorization"] = "Bearer " + provider.apiKey;
  const upstream = await fetch(provider.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: provider.model,
      messages: [{ role: "system", content: instructions }, ...messages],
      max_tokens: maxTokens,
      stream: true
    }),
    signal
  });

  if (!upstream.ok || !upstream.body) {
    const errText = await upstream.text().catch(() => "");
    throw new Error("UPSTREAM_" + upstream.status + ":" + errText.slice(0, 240));
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === "[DONE]") continue;
      try {
        const evt = JSON.parse(dataStr);
        const delta = evt.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta) {
          sendSse(res, { type: "delta", delta });
        }
      } catch {
        /* Ignore partial SSE fragment */
      }
    }
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    const provider = await resolveProvider();
    const ollama = await probeOllama();
    const ollamaReady = provider?.kind !== "ollama" ||
      (ollama.reachable && ollama.models.includes(provider.model));
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
      ok: true,
      configured: Boolean(provider) && ollamaReady,
      provider: provider && ollamaReady ? provider.label : null,
      model: provider && ollamaReady ? provider.model : null,
      ollamaReachable: ollama.reachable,
      ollamaModels: ollama.models.length,
      hint: !ollama.reachable && !provider ?
        (process.env.VERCEL === "1" ? "General AI chat requires a hosted model; the offline assignment assistant still works." : "Start the Ollama app, then run: ollama pull llama3.2:3b") :
        !ollamaReady ? "Ollama model is not installed. Run: ollama pull " + provider.model : null
    }));
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Method not allowed", code: "METHOD_NOT_ALLOWED" }));
    return;
  }

  const ip = getClientIp(req);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    res.statusCode = 429;
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
      error: "Too many requests. Please wait " + limit.retryAfterSec + "s and try again.",
      code: "RATE_LIMITED"
    }));
    return;
  }

  const provider = await resolveProvider();
  if (!provider) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({
      error: process.env.VERCEL === "1" ? "Hosted AI is not configured. Offline assignment lookup remains available." : "No AI provider configured. Set OPENAI_API_KEY or AI_GATEWAY_API_KEY in .env.local, or pull a free local Ollama model (e.g. ollama pull llama3.2:3b).",
      code: "NO_PROVIDER_CONFIGURED"
    }));
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    res.statusCode = err.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "Invalid request body.", code: err.message || "BAD_REQUEST" }));
    return;
  }

  const mode = VALID_MODES.has(body.mode) ? body.mode : "ask";
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages = rawMessages
    .slice(-20)
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 4000) }));

  if (!messages.length || messages[messages.length - 1].role !== "user") {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "At least one user message is required.", code: "INVALID_MESSAGES" }));
    return;
  }

  let workspaceContext = null;
  if (body.workspaceContext && typeof body.workspaceContext === "object") {
    const serialized = JSON.stringify(body.workspaceContext);
    if (serialized.length <= 16_000) workspaceContext = body.workspaceContext;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const abortController = new AbortController();
  // Node.js emits req.close after the POST body is read, *before* a model reply.
  // Only abort when the response connection really closes prematurely.
  res.on("close", () => { if (!res.writableEnded) abortController.abort(); });
  req.on("aborted", () => abortController.abort());

  try {
    const instructions = buildSystemInstructions(mode, workspaceContext);
    if (provider.kind === "openai-responses") {
      await streamOpenAIResponses(provider, instructions, messages, abortController.signal, res);
    } else if (provider.kind === "ollama") {
      await streamOllama(provider, instructions, messages, abortController.signal, res);
    } else {
      await streamGatewayChat(provider, instructions, messages, abortController.signal, res);
    }
    sendSse(res, { type: "done", provider: provider.label, model: provider.model });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      res.end();
      return;
    }
    const msg = String(err?.message || "");
    let detail = "Cloud model request failed. Check your API key, model name, or billing status.";
    if (provider.kind === "ollama") {
      detail = msg.startsWith("OLLAMA_404")
        ? "The Ollama model was not found. Run: ollama pull " + provider.model
        : "Local Ollama did not respond. Check that the Ollama app is running and the model is installed.";
    } else if (msg.startsWith("UPSTREAM_401") || msg.startsWith("UPSTREAM_403")) {
      detail = "Provider rejected the API key (401/403). Verify OPENAI_API_KEY or AI_GATEWAY_API_KEY in server environment variables.";
    } else if (msg.startsWith("UPSTREAM_429")) {
      detail = "Provider rate limit or quota/billing limit reached (429). Check your provider usage quota.";
    } else if (msg.startsWith("UPSTREAM_404")) {
      detail = "Configured model (" + provider.model + ") was not found (404). Update DESKPILOT_MODEL.";
    }
    sendSse(res, {
      type: "error",
      code: "UPSTREAM_FAILED",
      error: detail
    });
    res.end();
  }
};
