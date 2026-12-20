// Service worker básico: solo muestra el aviso de "sin conexión".
// No guarda fichas ni otras páginas. Cambia la versión si cambia el aviso.
const CACHE = "offline-v1";
const OFFLINE_PAGES = { es: "/es/offline", ca: "/ca/offline" };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(Object.values(OFFLINE_PAGES)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  const locale = new URL(event.request.url).pathname.split("/")[1] === "ca" ? "ca" : "es";
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_PAGES[locale])));
});
