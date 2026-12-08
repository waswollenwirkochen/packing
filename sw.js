/* Service Worker: macht die Urlaubsplanung offline nutzbar.
   App-Dateien werden zwischengespeichert; Daten kommen verschlüsselt von GitHub
   (die API wird nie zwischengespeichert). Bei Änderungen an der App: VERSION erhöhen. */
const VERSION = "urlaub-v50";
const SHELL = ["./", "index.html", "css/style.css", "js/sync.js", "js/app.js", "js/urlaub.js", "js/karte.js", "js/wetter.js", "js/astro.js", "js/sky-data.js", "js/sterne.js", "js/erinnerung.js", "js/demo.js", "js/gipfel.js", "data/packliste.js", "data/rezepte.js", "manifest.webmanifest", "icons/icon-192.png", "img/bg/tongariro.svg", "img/bg/gomera.svg", "img/bg/seiland.svg", "img/bg/vancouver.svg", "img/bg/broughton.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname === "api.github.com") return; // Daten nie cachen
  const sameOrigin = url.origin === self.location.origin;
  const cdn = /fonts\.(googleapis|gstatic)\.com$|cdnjs\.cloudflare\.com$/.test(url.hostname);
  if (!sameOrigin && !cdn) return;
  if (sameOrigin) {
    // erst Netz (für Updates), sonst Cache
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
  } else {
    // Schriften & Excel-Bibliothek: Cache zuerst
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res;
    })));
  }
});

// ---------- Push-Erinnerungen (vom Worker „urlaub-push“) ----------
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Urlaubsplanung", {
    body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { url: d.url || "./#plan" }
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./#plan", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) return c.navigate(url).then((w) => (w || c).focus()).catch(() => c.focus());
    return self.clients.openWindow(url);
  }));
});
