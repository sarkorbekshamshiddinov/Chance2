"use strict";
/* Chance service worker: PWA shell + Web Push.
   Network-first so a new deploy is never hidden by a stale cache;
   cache is only an offline fallback. Push payloads are JSON
   {title, body, url, tag} sent by the send-push Edge Function. */
const CACHE = "chance-v32";
const SHELL = ["./", "./index.html", "./style.css?v=32", "./i18n.js?v=32",
  "./push-config.js?v=32", "./app.js?v=32", "./manifest.webmanifest",
  "./icon.svg"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(SHELL).catch(() => {}))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(fetch(req).then(res => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
    }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then(hit => hit || (req.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});

self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() || "" }; }
  const title = data.title || "chance.";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "icon.svg",
    badge: "icon.svg",
    tag: data.tag || "chance",
    renotify: !!data.tag,
    data: { url: data.url || "./" },
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./", self.registration.scope).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (client.url.startsWith(self.registration.scope) && "focus" in client) {
        if ("navigate" in client) client.navigate(target).catch(() => {});
        return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});
