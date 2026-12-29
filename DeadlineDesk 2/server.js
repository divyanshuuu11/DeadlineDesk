"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const deskPilotHandler = require("./api/desk-pilot");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8123;
const HOST = process.env.HOST || "127.0.0.1";

function loadLocalEnv() {
  for (const name of [".env.local", ".env"]) {
    const full = path.join(ROOT, name);
    if (!fs.existsSync(full)) continue;
    const lines = fs.readFileSync(full, "utf8").split(/\r?\n/);
    for (const line of lines) {
      let trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (trimmed.startsWith("export ")) trimmed = trimmed.slice(7).trim();
      const idx = trimmed.indexOf("=");
      if (idx <= 0) continue;
      const key = trimmed.slice(0, idx).trim();
      let val = trimmed.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  }
}

loadLocalEnv();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (urlPath === "/api/supabase-config") {
    require("./api/supabase-config")(req, res);
    return;
  }

  if (urlPath === "/api/desk-pilot") {
    deskPilotHandler(req, res);
    return;
  }

  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const resolved = path.resolve(ROOT, rel);
  if (!resolved.startsWith(ROOT + path.sep) && resolved !== path.join(ROOT, "index.html")) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }

  if (
    rel.startsWith(".env") ||
    rel.startsWith(".git") ||
    rel.startsWith("api/") ||
    rel === "server.js" ||
    rel === "auth.js.map" ||
    rel === "package.json" ||
    rel === "vercel.json"
  ) {
    res.statusCode = 404;
    res.end("Not found");
    return;
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    res.end(data);
  });
});

server.on("error", err => {
  if (err.code === "EADDRINUSE") {
    console.error("DeadlineDesk is already running on port " + PORT + ". Stop the old server with Ctrl+C before starting the updated version.");
    console.error("Find the process: lsof -nP -iTCP:" + PORT + " -sTCP:LISTEN");
    process.exitCode = 1;
  } else {
    console.error("Unable to start DeadlineDesk:", err.message);
    process.exitCode = 1;
  }
});
server.listen(PORT, HOST, () => {
  console.log("DeadlineDesk OS local server listening on http://" + HOST + ":" + PORT + "/");
  console.log("DeskPilot will detect Ollama on 127.0.0.1:11434, if the Ollama app is running.");
});
