"use strict";

/*
 * Public Supabase browser configuration. Never send service-role credentials,
 * sb_secret_ keys, Google OAuth client secrets, or Supabase management tokens.
 */
module.exports = function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Allow", "GET");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const url = (process.env.SUPABASE_URL || "").trim();
  const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  let safeUrl = false;
  try {
    const parsed = new URL(url);
    safeUrl = parsed.protocol === "https:" && parsed.hostname.length > 3 &&
      !parsed.username && !parsed.password && !parsed.search && !parsed.hash &&
      (!parsed.pathname || parsed.pathname === "/");
  } catch { /* invalid config, handled below */ }
  // Only expose the modern explicitly publishable key. Do not fall back to
  // SUPABASE_SERVICE_ROLE_KEY or secret keys under any circumstances.
  const configured = Boolean(safeUrl && /^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(publishableKey));
  const publicConfig = configured ? { url, publishableKey } : null;
  res.statusCode = 200;
  res.end(JSON.stringify({ configured, ...(publicConfig ? { supabase: publicConfig } : {}) }));
};
