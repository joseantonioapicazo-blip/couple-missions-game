# Notificaciones push y sincronización de sala — guía de activación

La sincronización de sala funciona con el código actual (ambos escuchan el
mismo documento `salas/{roomCode}` con `onSnapshot`). Las **notificaciones
con la app cerrada** necesitan 4 pasos tuyos en Firebase/GitHub; sin ellos
la app funciona igual, solo sin push.

## 1. Generar la clave VAPID (Web Push)

1. Firebase Console → tu proyecto (`couple-missions-fef38`) →
   ⚙️ Configuración del proyecto → pestaña **Cloud Messaging**.
2. En **Certificados Web Push** pulsa **Generar par de claves**.
3. Copia la **clave pública** y pégala en `firebase-config.js`:

   ```js
   globalThis.VAPID_PUBLIC_KEY = "PEGA_AQUI_LA_CLAVE_PUBLICA";
   ```

   Es pública, puede ir en el repo. La privada nunca sale de Firebase.

## 2. Plan Blaze (requerido para Cloud Functions)

Cloud Functions v2 exige el plan **Blaze** (pago por uso). Para dos personas
el uso es mínimo (unas cuantas invocaciones al día; el nivel gratuito de
Blaze cubre de sobra), pero Firebase pide una tarjeta.
Firebase Console → **Actualizar** (abajo a la izquierda) → Blaze.
Puedes poner una alerta de presupuesto de $1 USD para estar tranquilo.

## 3. Secreto en GitHub para desplegar

1. Firebase Console → ⚙️ Configuración del proyecto → **Cuentas de servicio**
   → **Generar nueva clave privada** (descarga un JSON).
2. GitHub → repo `couple-missions-game` → Settings → Secrets and variables →
   Actions → **New repository secret**:
   - Nombre: `FIREBASE_SERVICE_ACCOUNT`
   - Valor: el contenido completo del JSON descargado.
3. Borra el JSON de tu computadora o guárdalo en un lugar seguro.
   **Nunca** lo subas al repositorio (ya está en `.gitignore`).

## 4. Desplegar backend y reglas

Opción A (GitHub Actions): pestaña **Actions** del repo →
"Desplegar backend Firebase" → **Run workflow**. También corre solo cuando
cambian `functions/**` o `firestore.rules` en `main`.

Opción B (tu PC): `npm i -g firebase-tools`, `firebase login`,
`cd functions && npm install`, y desde la raíz:
`firebase deploy --only functions,firestore:rules --project couple-missions-fef38`

Ojo: desplegar `firestore.rules` reemplaza las reglas actuales del proyecto.
Las nuevas mantienen `listas/{uid}` solo para el dueño (tu otra app sigue
funcionando) y restringen `salas/` a miembros. Si tu otra app usa alguna
colección distinta a `listas/`, avísame antes de desplegar.

## 5. Probar en dos dispositivos

1. Publica la app (GitHub Pages) con la clave VAPID pegada.
2. En ambos teléfonos/PC: entra con Google, activa la **sala compartida**
   con el mismo código `AMOR-XXXXXX` y pulsa **🔔 Activar notificaciones**
   (acepta el permiso del navegador).
3. Cierra la app en un dispositivo y crea/completa una misión en el otro:
   debe llegar la notificación al dispositivo cerrado, y **no** al autor.
4. Si no llega: revisa `salas/{codigo}/notificaciones` en Firestore
   (estado del envío) y los logs en Firebase Console → Functions.

## Límites reales

- **Android/Chrome:** funciona con la app cerrada si el permiso está dado.
- **iPhone:** solo si la app está **instalada en pantalla de inicio**
  (iOS 16.4+) y con permiso concedido; en Safari sin instalar no hay push.
- Si el usuario bloquea el permiso o el navegador mata el service worker,
  no hay notificación: la sincronización al abrir la app sigue funcionando.
- Las fotos de evidencia siguen viajando dentro del estado (data URL) con
  límite de peso; migrarlas a Firebase Storage queda como mejora futura
  (`storage.rules` ya está preparado, denegando todo por ahora).
