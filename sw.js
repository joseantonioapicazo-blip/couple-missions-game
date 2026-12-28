/* Service worker: la app propia va NETWORK-FIRST para que las
   actualizaciones lleguen de inmediato (antes era cache-first y el
   teléfono podía quedarse con un app.js viejo, incluida la sincronización).
   La caché solo es respaldo sin internet. NO cachea tiles del mapa,
   APIs (Nominatim/OSRM) ni Firebase: eso siempre va a la red. */
const CACHE = "couple-missions-v4";
const ASSETS = [
  "./", "./index.html", "./styles.css", "./app.js", "./firebase-config.js",
  "./manifest.webmanifest", "./icons/icon.svg",
];
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((a) => new Request(a, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // tiles/APIs/Firebase/CDN: red directa
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request).then((hit) => hit || caches.match("./index.html")))
  );
});
