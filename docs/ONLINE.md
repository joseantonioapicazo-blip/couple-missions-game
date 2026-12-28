# Sincronización online (Firebase)

## Cómo quedó implementado

- **Inicio de sesión con Google** (Firebase Auth, `signInWithPopup` con
  respaldo `signInWithRedirect` si el popup está bloqueado), reutilizando el
  proyecto Firebase que ya existía para la otra app
  (`firebase-config.js`, configuración web pública).
- **Cuenta personal (PC + teléfono):** el estado del juego se guarda en
  Firestore en `listas/{uid}`, campo `juego`, con `merge: true` para no tocar
  los demás campos que la otra app usa en esa colección. La app escucha con
  `onSnapshot`, así un cambio en la PC aparece en el teléfono y viceversa.
  Al primer inicio de sesión, si no hay `juego` en la nube, se sube el
  progreso local. Si hay en ambos lados, gana el estado con `updatedAt`
  más reciente (cada cambio local sella su hora); el eco de la propia
  escritura se ignora comparando JSON canónico, y los cambios hechos
  mientras una escritura viaja no se pierden: se re-empujan.
- **Robustez (v3):** caché persistente de Firestore (escrituras sin
  internet se encolan y suben al volver la conexión), reintento en el
  evento `online`, empuje al ocultar/cerrar la app (`pagehide`), botón
  “Sincronizar ahora”, indicador en el HUD (Local / Guardando… /
  Sincronizado / error) y mensajes con el **código de error exacto**
  (`permission-denied`, `auth/unauthorized-domain`, etc.) para
  diagnosticar sin adivinar. El service worker v3 es network-first para
  la app propia, para que el teléfono no se quede con un `app.js` viejo.
- **Sala compartida (opcional):** en la pestaña *Pareja* se puede activar
  “Compartir con mi pareja usando el código de sala” o unirse con el código
  `AMOR-XXXXXX` de la pareja. El estado compartido vive en
  `salas/{roomCode}`, campo `juego`, también con `onSnapshot`.
  **Esto depende de las reglas de Firestore:** si las reglas actuales solo
  permiten `listas/{uid}`, la sala dará `permission-denied`; la app lo detecta,
  avisa en pantalla y sigue sincronizando la cuenta personal. No se afirma
  que la sala funcione hasta probarla con las reglas de abajo.
- **Sin sesión:** todo funciona en local (`localStorage`), igual que antes,
  con exportar/importar JSON como respaldo.
- **Sesión persistente (arreglo 2026-12-28):** la persistencia se fija al
  crear Auth con `initializeAuth` (IndexedDB + respaldo localStorage) y no
  se vuelve a tocar en cada carga. Antes se llamaba
  `setPersistence(browserLocalPersistence)` después de `getAuth` en cada
  arranque. Además, en la PWA instalada se forzaba `signInWithRedirect`:
  con `authDomain` en `firebaseapp.com` y la app en `github.io`, Chrome
  particiona el almacenamiento de terceros y el resultado del redirect se
  pierde (parece que "se cierra sesión al actualizar"). Ahora el popup es
  la vía principal siempre y el redirect solo es último recurso. Mientras
  Firebase restaura la sesión, la UI dice "Restaurando sesión…" y no
  muestra logout ni limpia sala/miembros.
- **Unirse a la sala (flujo determinista):** normalizar código → registrar
  SOLO `members` y esperar confirmación → leer el documento → adoptar su
  estado → escuchar con `onSnapshot`. Antes, un guardado podía escribir
  `juego+members` en un solo merge como no-miembro; las reglas
  `isSelfJoin` lo rechazan (`permission-denied`) y la sala quedaba
  bloqueada. El código de sala local ya no lo sobrescribe el estado remoto.
- **Presencia:** panel "Estado de la sala" en Ajustes con miembros
  registrados, heartbeat `members.{uid}.lastSeenAt` cada ~30 s (solo ese
  campo, con merge; no reescribe el estado ni dispara render completo),
  online si el heartbeat es de hace <90 s, hora del último snapshot y
  botón "Comprobar conexión" que lee el documento desde el servidor y
  dice si ambos están en la misma sala.

## Reglas de Firestore (las del repo)

Las reglas vigentes son las de `firestore.rules` en la raíz del repo.
Hay que **publicarlas en Firebase Console → Firestore → Reglas** (o con
`firebase deploy --only firestore:rules`) cada vez que cambien; el código
de la app no las aplica solo.

```
rules_version = '2';
// Reglas de Couple Missions.
// - listas/{uid}: cuenta personal (compatibilidad con la otra app).
// - salas/{roomCode}: solo miembros leen/escriben; cada quien solo toca su
//   propio registro en members (heartbeat lastSeenAt incluido); unirse solo puede agregar
//   el propio uid a `members` (nada más). Crear la sala exige incluirse.
// - usuarios/{uid}/tokens: solo el dueño gestiona sus tokens FCM.
// - notificaciones: las escribe el backend (Admin SDK, salta reglas);
//   los miembros pueden leer el registro de su sala.
// Todo lo demás: denegado.
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() {
      return request.auth != null;
    }
    function isOwner(uid) {
      return signedIn() && request.auth.uid == uid;
    }
    function membersOf(data) {
      return data.get('members', {});
    }
    function isMember(data) {
      return signedIn() && request.auth.uid in membersOf(data);
    }
    // Unirse a una sala existente: el único cambio permitido es agregar
    // el propio uid a `members` sin tocar juego ni a los demás miembros.
    function isSelfJoin() {
      return signedIn()
        && !(request.auth.uid in membersOf(resource.data))
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['members'])
        && request.resource.data.members.diff(membersOf(resource.data))
             .affectedKeys().hasOnly([request.auth.uid]);
    }
    // Un miembro solo puede tocar SU propio registro en members (incluido
    // el heartbeat lastSeenAt); nunca el de su pareja. Escribir `juego`
    // sin tocar members también pasa (diff vacío).
    function onlyOwnMemberChanged() {
      return signedIn()
        && request.resource.data.get('members', {})
             .diff(membersOf(resource.data))
             .affectedKeys().hasOnly([request.auth.uid]);
    }
    // Salas viejas sin campo members: permitir adoptarlas agregándose
    // (y de paso registrar membresía) sin cambiar el estado del juego.
    function isLegacyAdopt() {
      return signedIn()
        && !('members' in resource.data)
        && request.resource.data.diff(resource.data).affectedKeys()
             .hasOnly(['members', 'juego', 'juegoActualizadoEn', 'juegoActualizadoPor', 'juegoActualizadoPorCliente'])
        && request.auth.uid in membersOf(request.resource.data);
    }

    match /listas/{uid} {
      allow read, write: if isOwner(uid);
    }

    match /usuarios/{uid}/tokens/{tokenId} {
      allow read, write: if isOwner(uid);
    }

    match /salas/{roomCode} {
      allow get: if isMember(resource.data)
        || (signedIn() && !('members' in resource.data));
      allow list: if false;
      allow create: if signedIn()
        && request.auth.uid in membersOf(request.resource.data);
      allow update: if (isMember(resource.data) && onlyOwnMemberChanged()) || isSelfJoin() || isLegacyAdopt();
      allow delete: if false;

      match /notificaciones/{eventId} {
        allow read: if isMember(get(/databases/$(database)/documents/salas/$(roomCode)).data);
        allow write: if false; // solo backend (Admin SDK)
      }
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

Ojo: antes de pegar reglas nuevas, revisa las actuales para no romper la
otra app que ya usa `listas/`.

## Dominio autorizado para Google Sign-In

Firebase Auth solo acepta inicios de sesión desde dominios autorizados
(Consola → Authentication → Settings → Authorized domains).
`joseantonioapicazo-blip.github.io` probablemente ya está autorizado porque
la otra app usa Google Sign-In desde GitHub Pages; si al entrar
sale `auth/unauthorized-domain`, hay que agregar ese dominio ahí. La app
muestra ese aviso en pantalla si pasa.

## Límites conocidos

- **Fotos de evidencia:** van como data URL dentro del estado. Un documento
  de Firestore admite máximo 1 MiB; si el estado pasa de ~900 KB, la app
  sincroniza todo **sin las fotos** (quedan en el dispositivo) y lo avisa.
  La solución de fondo sería subirlas a Firebase Storage y guardar la URL.
- **Conflictos:** gana el estado completo con `updatedAt` más reciente,
  no hay fusión misión por misión. Para una pareja jugando no debería
  importar; evita editar en dos dispositivos al mismo segundo. Ojo: si un
  dispositivo tiene la hora muy desfasada, su `updatedAt` puede ganar o
  perder injustamente.
- **Diagnóstico rápido si no sincroniza:** mira el indicador del HUD y el
  texto en Pareja → Cuenta. `permission-denied` = reglas de Firestore
  (pega las de arriba). `auth/unauthorized-domain` = falta autorizar
  `joseantonioapicazo-blip.github.io` en Authentication → Settings.
  Si dice “Guardado en tu cuenta ✓ HH:MM” en un dispositivo y el otro no
  lo refleja, recarga el otro (puede traer la versión vieja en caché) y
  confirma que ambos entraron con la misma cuenta de Google.
- **Mapa:** Leaflet + tiles de OpenStreetMap, rutas por calles con el OSRM
  público y búsqueda con Nominatim; todo eso requiere internet y no se
  cachea en el service worker (solo se cachea la app).
