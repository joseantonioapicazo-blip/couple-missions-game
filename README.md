# 💘 Couple Missions

Aplicación web móvil instalable (PWA) de **misiones para pareja estilo videojuego**:
mapa con lugares y rutas, puntos y niveles, recompensas canjeables, evidencia
con foto, horario seguro y misiones aleatorias. En español, pensada para teléfono.

> ⚠️ **Estado honesto:** hoy funciona **100% en local** en cada teléfono
> (datos en `localStorage`, con exportación/importación en JSON).
> La sincronización automática entre los dos teléfonos **todavía no está activa**:
> falta conectar un backend (Firebase o Supabase). La arquitectura ya está
> preparada (código de sala + capa `Sync` en `app.js`); la guía está en
> [`docs/ONLINE.md`](docs/ONLINE.md). No está publicada en ningún servidor todavía.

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
- 🗺️ **Mapa** esquemático de Monterrey/Guadalupe (SVG propio, funciona sin
  internet): marca **lugares de la pareja** tocando el mapa y **traza la ruta**
  de una misión punto por punto. Cada lugar precargado tiene botón
  “Cómo llegar” a Google Maps. Es un mapa de juego, no de navegación.
- 🛡️ **Horario seguro**: configura días y horas (trabajo, dormir…); en ese
  horario la app **no genera misiones aleatorias** y lo muestra en pantalla.
- 👥 **Código de sala** para la futura sincronización + **exportar/importar**
  datos en JSON para compartir el progreso hoy mismo.
- 📲 **Instalable** como app (manifest + service worker): abre sin internet
  después de la primera carga.

Trae datos de ejemplo (misiones, lugares en Monterrey/Guadalupe, recompensas,
horario de trabajo) que se pueden editar o borrar.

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

## Publicarla (cuando quieras)

Este repo es local; todavía no está en GitHub. Cuando decidas publicarlo:

```bash
# 1) Crea un repo vacío en GitHub (p. ej. couple-missions-game) y luego:
git remote add origin https://github.com/<tu-usuario>/couple-missions-game.git
git push -u origin main
# 2) En GitHub: Settings → Pages → Branch: main / (root) → Save
# Queda en https://<tu-usuario>.github.io/couple-missions-game/
```

## Sincronización entre dos teléfonos

Ver [`docs/ONLINE.md`](docs/ONLINE.md): qué falta, opciones (Firebase /
Supabase), pasos y cuidados de seguridad. **No pegues claves privadas en el
código**; las claves públicas web de Firebase/Supabase van con reglas de
seguridad estrictas por sala.

## Estructura

```
index.html            interfaz (misiones, mapa, premios, pareja)
styles.css            4 temas con variables CSS
app.js                lógica + capa de datos (Store) + adaptador Sync
manifest.webmanifest  PWA instalable
sw.js                 service worker (offline)
icons/                icono SVG
docs/ONLINE.md        guía de sincronización real
```
