/* Service worker de Couple Missions.
   1) Caché NETWORK-FIRST de la app propia: las actualizaciones llegan de
      inmediato; la caché solo es respaldo sin internet. NO cachea tiles
      del mapa, APIs (Nominatim/OSRM) ni Firebase.
   2) Firebase Cloud Messaging en segundo plano (SDK compat): muestra la
      notificación cuando la app está cerrada y al tocarla abre/enfoca la app.
      Si el CDN de Firebase no carga, el SW sigue funcionando como caché. */
const CACHE = "couple-missions-v9";
const ASSETS = [
  "./", "./index.html", "./styles.css", "./app.js", "./firebase-config.js",
  "./manifest.webmanifest", "./icons/icon.svg",
];

try {
  importScripts(
    "https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js",
    "./firebase-config.js"
  );
  if (self.FIREBASE_CONFIG && self.firebase?.messaging) {
    firebase.initializeApp(self.FIREBASE_CONFIG);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage((payload) => {
      const title = payload.notification?.title || payload.data?.title || "💘 Couple Missions";
      const body = payload.notification?.body || payload.data?.body || "Tu pareja hizo algo en la sala.";
      const url = payload.fcmOptions?.link || payload.data?.url || "./";
      self.registration.showNotification(title, {
        body,
        icon: "./icons/icon.svg",
        badge: "./icons/icon.svg",
        tag: payload.data?.eventId || "couple-missions",
        data: { url, missionId: payload.data?.missionId || "" },
      });
    });
  }
} catch (e) {
  console.warn("FCM no disponible en el service worker", e);
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || "./", self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.registration.scope) && "focus" in client) {
          if ("navigate" in client) client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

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
  if (url.origin !== self.location.origin) return;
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
