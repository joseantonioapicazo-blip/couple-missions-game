# Sincronización online entre dos teléfonos

## Estado actual (honesto)

La app funciona **solo en local**: cada teléfono guarda sus datos en
`localStorage`. Hoy la forma de compartir es **Exportar datos** (JSON) en la
pestaña *Pareja* y que la otra persona lo **importe**. No hay servidor, no hay
cuentas y no hay sincronización automática todavía.

Lo que ya está preparado en el código:

- **Código de sala** (`profile.roomCode`, p. ej. `AMOR-XXXXXX`) visible y
  copiable en la pestaña *Pareja*: será la llave de la sala compartida.
- **Capa de datos separada** (`Store` en `app.js`): toda la UI lee/escribe ahí.
- **Adaptador `Sync`** con `push(state)` / `pull()` como puntos de conexión.

## Qué falta para online real

1. Un proyecto en **Firebase** (Firestore) o **Supabase** (Postgres + Realtime).
2. Implementar `Sync.push` / `Sync.pull` contra ese backend, guardando el
   estado por sala: `rooms/{roomCode}`.
3. Escuchar cambios en tiempo real y llamar `renderAll()` al recibirlos.
4. Resolver conflictos simples: gana el último cambio (`updatedAt` por misión)
   o guardar el estado completo con marca de tiempo.
5. Fotos de evidencia: hoy van como data URL dentro del JSON (pesado para
   sincronizar). En online conviene subirlas a Firebase Storage / Supabase
   Storage y guardar solo la URL.

## Opción A: Firebase (Firestore)

1. Crea un proyecto en https://console.firebase.google.com y una app web.
2. Activa **Firestore** y **Authentication** (anónima basta para empezar).
3. Reglas mínimas: solo quien conoce el código de sala y está autenticado
   puede leer/escribir esa sala. Ejemplo orientativo (ajústalo y pruébalo):

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /rooms/{code} {
         allow read, write: if request.auth != null && code.size() >= 11;
       }
     }
   }
   ```

4. La `apiKey` web de Firebase **no es secreta**, pero sin reglas estrictas
   cualquiera puede abusar de tu proyecto. Nunca subas claves de cuenta de
   servicio (service account) al repo.
5. En `app.js`, implementa `Sync.push` con `setDoc(doc(db, "rooms", code), state)`
   y `Sync.pull` + `onSnapshot` para tiempo real.

## Opción B: Supabase

1. Crea un proyecto en https://supabase.com y una tabla `rooms`
   (`code text primary key, state jsonb, updated_at timestamptz`).
2. Activa **Row Level Security** y políticas por código de sala.
3. Usa la `anon key` en el cliente (es pública por diseño) **solo** con RLS
   bien configurado; la `service_role key` jamás va en el cliente ni en el repo.
4. `Sync.push` = `upsert` en `rooms`; tiempo real con canales de Supabase.

## Seguridad

- El código de sala es la llave: compártelo solo con tu pareja y genera uno
  nuevo si se filtra.
- No reutilices claves de otros proyectos/repos.
- Las fotos de evidencia son privadas: en online, guárdalas en almacenamiento
  con acceso restringido a la sala.
