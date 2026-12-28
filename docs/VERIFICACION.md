# Verificación de la primera versión (2026-12-24)

Sin navegador headless disponible en el entorno, la verificación fue:

- ✅ `node --check app.js` y `node --check sw.js`: sintaxis válida.
- ✅ `manifest.webmanifest`: JSON válido.
- ✅ Pruebas de lógica en Node (funciones puras extraídas de `app.js`):
  - datos de ejemplo: 3 misiones, 5 lugares, 5 recompensas;
  - código de sala con formato `AMOR-XXXXXX`;
  - horario seguro laboral bloquea lunes 10:00 y no bloquea domingo 10:00;
  - horario que cruza medianoche (dormir 23:30–06:30) bloquea 00:30;
  - plantilla de cumpleaños cercano: presupuesto $1,000 MXN, 250 puntos;
  - niveles: 0 XP = nivel 1, 100 XP = nivel 2.
- ✅ Todos los `id` usados desde JS existen en `index.html` (63 referencias).
- ✅ Servida con `python3 -m http.server`: `/`, `index.html`, `styles.css`,
  `app.js`, `manifest.webmanifest`, `sw.js` e iconos responden **200**.
- ⚠️ Pendiente de probar en un teléfono real: instalación PWA, cámara para
  evidencia, y cómo se ve cada tema. La instalación completa requiere HTTPS.

## Mapa real + Google/Firebase (2026-12-27)

- ✅ `node --check app.js`, `sw.js` y `firebase-config.js`.
- ✅ Pruebas de lógica: lugares semilla con lat/lng reales; migración de
  lugares viejos x/y → lat/lng aproximado; lugar sin coordenadas no rompe;
  ruta semilla vieja reemplazada por puntos reales; estado parcial/corrupto
  se normaliza; horario seguro y niveles sin cambios.
- ✅ Todos los `id` usados desde JS existen en `index.html`; Leaflet 1.9.4
  (unpkg) y `firebase-config.js` cargan antes de `app.js`.
- ✅ Servida localmente: todos los archivos responden 200.
- ⚠️ Pendiente en dispositivo real / ya publicada: que el mapa cargue tiles,
  GPS, búsqueda Nominatim, ruta OSRM, inicio de sesión con Google en el
  dominio de GitHub Pages, sincronización PC↔teléfono y sala compartida
  (depende de reglas de Firestore; ver `docs/ONLINE.md`).
