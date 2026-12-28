# 💘 Couple Missions

Aplicación web móvil instalable (PWA) de **misiones para pareja estilo videojuego**:
mapa con lugares y rutas, puntos y niveles, recompensas canjeables, evidencia
con foto, horario seguro y misiones aleatorias. En español, pensada para teléfono.

> **Estado:** publicada en GitHub Pages:
> https://joseantonioapicazo-blip.github.io/couple-missions-game/
> Con **inicio de sesión con Google** (Firebase Auth + Firestore, reutilizando
> el proyecto Firebase existente) la misma cuenta se ve en PC y teléfono.
> Sin sesión funciona 100% en local (`localStorage` + exportar/importar JSON).
> La **sala compartida** con la pareja es opcional y depende de las reglas de
> Firestore: si las reglas la bloquean, la app avisa y sigue con la cuenta
> personal. Detalle y reglas sugeridas en [`docs/ONLINE.md`](docs/ONLINE.md).

## Funciones

- 🎨 **4 temas visuales** (CSS/SVG propios, sin assets con copyright):
  Vice Neón 🌴, Cyberpunk 🤖, Bloques ⛏️ y Fantasía 🗡️.
- 🎯 **Misiones manuales** para tu pareja: categoría, dificultad, puntos,
  presupuesto en MXN, fecha límite, lugar y persona asignada.
- 🎲 **Misiones aleatorias** generadas por la app: detalles, flores,
  chocolates, foto espontánea, cita sorpresa… y si el cumpleaños de tu pareja
  está a menos de 45 días, puede salir la misión de **regalo mínimo $1,000 MXN**.
- 📸 **Evidencia con foto**: al completar, tomas/subes foto (cámara del
  teléfono); tu pareja la **aprueba o rechaza**; al aprobar se suman puntos.
- ⭐ **Puntos, XP y niveles**, con **recompensas canjeables** e historial
  (incluye las fotos de evidencia).
- 🗺️ **Mapa real** (Leaflet + OpenStreetMap, necesita internet para los
  tiles): pines de lugares con coordenadas reales, tocar para **agregar
  lugares**, **trazar la ruta** de una misión con ruta por calles (OSRM, con
  respaldo en línea recta), **buscador de lugares** (Nominatim), botón de
  **mi ubicación** (GPS) y “Cómo llegar” a Google Maps con coordenadas.
  Atribución © OpenStreetMap visible en el mapa.
- 🛡️ **Horario seguro**: configura días y horas (trabajo, dormir…); en ese
  horario la app **no genera misiones aleatorias** y lo muestra en pantalla.
- ☁️ **Entrar con Google**: tu progreso se guarda en Firestore
  (`listas/{tu-uid}`, campo `juego`, con merge) y se escucha en tiempo real,
  así PC y teléfono ven lo mismo. Al primer inicio se sube tu progreso local
  si la nube está vacía.
- 👥 **Sala compartida** opcional por código `AMOR-XXXXXX`
  (`salas/{código}`) para jugar con tu pareja en el mismo estado; requiere
  que las reglas de Firestore lo permitan (ver `docs/ONLINE.md`).
- ⬇️ **Exportar/importar** datos en JSON como respaldo manual.
- 📲 **Instalable** como app (manifest + service worker): abre sin internet
  después de la primera carga.

Empieza vacío, sin datos personales predefinidos: nombres y foto salen de
las cuentas de Google que entren a la sala, y cada quien pone su cumpleaños
en Ajustes.

## Cómo probarla

Necesita servirse por HTTP (el service worker no corre desde `file://`):

```bash
cd couple-missions-game
python3 -m http.server 8000
# abre http://localhost:8000
```

Para probarla en el teléfono en la misma red Wi-Fi:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# en el teléfono abre http://<IP-de-tu-compu>:8000
```

## Cómo instalarla en el teléfono

La instalación completa (icono en pantalla de inicio + modo app) requiere
**HTTPS**. Opciones gratuitas: GitHub Pages, Netlify o Vercel (ver abajo).
Ya publicada:

- **Android/Chrome:** abre la página → menú ⋮ → *Instalar app* (o el botón
  “📲 Instalar” dentro de la app).
- **iPhone/Safari:** abre la página → Compartir → *Agregar a pantalla de inicio*.

## Publicarla

Ya está publicada desde el repo `couple-missions-game` en GitHub Pages
(rama `main`, carpeta raíz). Para actualizar: sube los cambios a `main` y
Pages se redespliega solo. El service worker usa caché versionada
(`couple-missions-v2`): al cambiar archivos de la app, sube el número de
versión en `sw.js` para que los teléfonos tomen la versión nueva.

## Sincronización

Ver [`docs/ONLINE.md`](docs/ONLINE.md): cómo quedó Firebase (cuenta personal
+ sala compartida), reglas de Firestore sugeridas, dominio autorizado para
Google Sign-In y límites (fotos de evidencia vs. tamaño de documento).
La configuración web de Firebase en `firebase-config.js` es pública por
diseño; la seguridad la dan Auth + reglas. Nunca subas claves de cuenta de
servicio (service account).

## Estructura

```
index.html            interfaz (misiones, mapa, premios, pareja/cuenta)
styles.css            4 temas con variables CSS + pines del mapa
app.js                lógica, mapa Leaflet/OSM/OSRM/Nominatim, Firebase Auth+Firestore
firebase-config.js    configuración web pública del proyecto Firebase existente
manifest.webmanifest  PWA instalable
sw.js                 service worker (offline; no cachea tiles ni APIs)
icons/                icono SVG
docs/ONLINE.md        sincronización: reglas Firestore y límites
```
