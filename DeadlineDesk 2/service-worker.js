"use strict";
// Only caches static application assets. AI responses, API routes and local data are never cached.
const CACHE = "deadlinedesk-os-shell-v11-redesign";
const SHELL = ["/", "/index.html", "/styles.css", "/app.js", "/deskpilot.js", "/universe3d.js", "/os-upgrades.js", "/pdf-attachments.js", "/auth.js", "/campus-profile.js", "/manifest.webmanifest", "/icons/app-icon.svg", "/icons/app-icon-192.png", "/icons/app-icon-512.png"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k=>k.startsWith("deadlinedesk-os-shell-") && k!==CACHE).map(k=>caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || !SHELL.includes(url.pathname)) return;
  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const copy=response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy)).catch(()=>{});
    }
    return response;
  }).catch(() => caches.match(request)));
});
