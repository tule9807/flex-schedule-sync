"use strict";
const base = new URL("./", self.location.href);
const prefix = "lich-gon-shell:" + base.pathname + ":";
const cacheName = prefix + "0.6.0";
const files = [
  "index.html",
  "app/core.js",
  "app/connect.js",
  "app/importers.js",
  "app/presets.js",
  "app/ai.js",
  "app/ui.js",
  "app/web-helper.js",
  "app/style.css",
  "app/assets/icon.svg",
  "app/assets/spectral-medium.ttf",
].map((file) => new URL(file, base).href);
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(files);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const entry =
    url.origin === base.origin &&
    [base.pathname, new URL("index.html", base).pathname].includes(
      url.pathname,
    );
  if ((entry && e.request.mode === "navigate") || files.includes(url.href)) {
    e.respondWith(
      fetch(e.request)
        .then(async (res) => {
          if (res.ok) {
            const cache = await caches.open(cacheName);
            cache.put(
              files.includes(url.href) ? url.href : files[0],
              res.clone(),
            );
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(cacheName);
          return (
            (await cache.match(
              files.includes(url.href) ? url.href : files[0],
            )) || Response.error()
          );
        }),
    );
  }
});
