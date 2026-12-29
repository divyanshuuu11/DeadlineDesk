"use strict";
// Safe, read-only local diagnostics. Does not request API keys or terminate processes.
const http = require("node:http");

async function getJson(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const data = await response.json();
    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    return { ok: false, error: err.code || err.name || "Connection failed" };
  }
}

async function main() {
  console.log("\nDeskPilot Local AI — Connection Check\n");
  const ollama = await getJson("http://127.0.0.1:11434/api/tags");
  if (!ollama.ok) {
    console.log("✗ Ollama service: not responding on port 11434");
    console.log("  Open the Ollama application on your Mac. If needed, run: ollama serve");
  } else {
    const models = (ollama.data.models || []).map(model => model.name);
    console.log("✓ Ollama service: running on port 11434");
    console.log("  Installed models: " + (models.join(", ") || "none"));
    if (models.includes("llama3.2:3b")) {
      console.log("✓ llama3.2:3b: installed");
    } else {
      console.log("✗ llama3.2:3b not listed. Run: ollama pull llama3.2:3b");
    }
  }

  const app = await getJson("http://127.0.0.1:8123/api/desk-pilot");
  if (!app.ok) {
    console.log("✗ DeadlineDesk server: not responding on port 8123");
    console.log("  From the updated project folder, run: npm start");
  } else {
    console.log("✓ DeadlineDesk server: running on port 8123");
    if (app.data.configured && app.data.provider === "Ollama Local") {
      console.log("✓ DeskPilot: connected to local Ollama model " + app.data.model);
    } else if (app.data.configured) {
      console.log("! DeskPilot currently uses " + app.data.provider + " (not local Ollama)");
      console.log("  To use Ollama, remove any configured cloud API keys from your private local environment.");
    } else {
      console.log("✗ DeskPilot is not connected to a real AI model.");
      if (app.data.hint) console.log("  Hint: " + app.data.hint);
      if (ollama.ok && (ollama.data.models || []).length) {
        console.log("  You may still be running the OLD server. Stop it in its Terminal (Ctrl+C), then run npm start from this updated folder.");
      }
    }
  }
  console.log("\nMac website: http://127.0.0.1:8123/");
  console.log("Note: your public Vercel site cannot access the model on this Mac.\n");
}
main().catch(err => { console.error("Diagnostic failed:", err.message); process.exitCode = 1; });
