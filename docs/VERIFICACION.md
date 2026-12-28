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

## Sync robusta + filtro de mapa + diseño v3 (2026-12-28)

- ✅ `node --check` en `app.js`, `sw.js`, `firebase-config.js`.
- ✅ Pruebas de lógica de sincronización: JSON canónico insensible al orden
  de claves; gana `updatedAt` más reciente en ambos sentidos; mismo
  contenido = sin acción; empate con cambios locales = empujar; estado
  viejo sin `updatedAt` no pisa ediciones locales nuevas.
- ✅ 78 ids usados desde JS existen en `index.html`; filtros de mapa
  definidos para los 4 temas (solo `.leaflet-tile-pane`).
- ✅ Servida localmente: archivos principales responden 200.
- ⚠️ Pendiente con sesión real ya publicada: entrar con Google en PC y
  teléfono, editar en uno y ver el cambio en el otro, indicador
  “Guardado en tu cuenta ✓ HH:MM”, sala compartida y legibilidad del
  filtro de cada tema sobre el mapa real.

## Sin datos personales predefinidos (2026-12-28)

- Estado inicial vacío: 0 puntos/XP, sin misiones, lugares, recompensas ni
  horarios seguros de ejemplo; estados vacíos en Misiones, Mapa,
  Recompensas e Historial.
- Identidad desde la cuenta: nombre/foto/correo de Google; encabezado con
  los miembros reales de la sala (`members` en Firestore) o
  “Esperando a tu pareja…” si aún no hay pareja. Asignación de misiones
  dinámica: yo / pareja / ambos, con nombres reales.
- Cumpleaños: cada usuario pone el suyo en Ajustes (se guarda en su
  miembro de la sala; no viaja en el estado compartido); el de la pareja
  se lee de su miembro. La misión aleatoria de cumpleaños solo usa fechas
  puestas por los usuarios y se asigna a la otra persona.
- **Regla de migración:** si el estado guardado es la semilla vieja intacta
  (perfil de ejemplo + 120 puntos/XP + 3 misiones activas sin evidencia +
  los 5 lugares semilla + 5 recompensas + historial vacío), se limpia a
  estado vacío conservando tema y código de sala. Si el usuario ya tocó
  algo, no se borra progreso: solo se quitan nombre/cumpleaños si siguen
  siendo exactamente los de la semilla, y las asignaciones viejas por
  nombre se mapean a `me`/`partner` (otros nombres heredados se conservan
  como etiqueta propia del usuario).

## Sesión, presencia y unión a sala (2026-12-28)

- **Sesión al actualizar:** persistencia fijada con `initializeAuth`
  (IndexedDB + localStorage) antes de cualquier operación; popup de Google
  como vía principal también en PWA instalada (el redirect perdía la
  sesión por almacenamiento particionado entre `firebaseapp.com` y
  `github.io`); estado "Restaurando sesión…" hasta el primer
  `onAuthStateChanged`, sin mostrar logout ni limpiar sala con null
  transitorio.
- **Unión a sala determinista:** registrar solo `members` → confirmar →
  leer documento → adoptar estado → `onSnapshot`. Se eliminó la carrera
  que escribía `juego+members` como no-miembro (`permission-denied` por
  `isSelfJoin`) y dejaba la sala bloqueada; `pushNow` ahora asegura
  membresía antes de escribir `juego` y no bloquea la sala para siempre.
  Código normalizado (espacios/minúsculas/sin guion) y unión pendiente si
  aún no hay sesión (se completa al entrar con Google).
- **Presencia:** heartbeat `lastSeenAt` cada ~30 s y al volver a primer
  plano; panel "Estado de la sala" con miembros, online/visto hace X,
  escucha activa y último snapshot; botón "Comprobar conexión" con
  lectura desde servidor. Reglas: cada miembro solo toca su propio
  registro en `members` (hay que republicar `firestore.rules`; el
  heartbeat también funciona con las reglas anteriores).
- **Migración de semilla más robusta:** además de la huella exacta, se
  limpian misiones/recompensas de ejemplo por huella de título (solo
  activas sin evidencia), lugares semilla por id y horarios seguros de
  ejemplo, aunque puntos/versión ya difieran; campos heredados de nombre
  se borran siempre. Progreso real (historial, completadas, evidencia) no
  se toca.
