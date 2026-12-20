// Service worker básico: solo muestra el aviso de "sin conexión".
// No guarda fichas ni otras páginas. Cambia la versión si cambia el aviso.
const CACHE = "sin-conexion-v1";
const AVISOS = { es: "/es/sin-conexion", ca: "/ca/sin-conexion" };

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(Object.values(AVISOS)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (evento) => {
  if (evento.request.mode !== "navigate") return;
  const idioma = new URL(evento.request.url).pathname.split("/")[1] === "ca" ? "ca" : "es";
  evento.respondWith(fetch(evento.request).catch(() => caches.match(AVISOS[idioma])));
});
