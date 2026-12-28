# Sincronización online (Firebase)

## Cómo quedó implementado

- **Inicio de sesión con Google** (Firebase Auth, `signInWithPopup` con
  respaldo `signInWithRedirect` si el popup está bloqueado), reutilizando el
  proyecto Firebase que ya existía para la otra app de Antonio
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

## Reglas de Firestore sugeridas

Para que la cuenta personal sea privada y la sala compartida funcione:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Cuenta personal: solo el dueño (incluye la otra app que usa listas/)
    match /listas/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    // Sala compartida: cualquier usuario autenticado que conoce el código.
    // El código AMOR-XXXXXX es la llave: compártelo solo con tu pareja.
    match /salas/{code} {
      allow read, write: if request.auth != null && code.matches('AMOR-[A-Z0-9]{6}');
    }
  }
}
```

Ojo: antes de pegar reglas nuevas, revisa las actuales para no romper la
otra app que ya usa `listas/`. Si las reglas actuales son más abiertas,
endurecerlas a lo de arriba es lo recomendable.

## Dominio autorizado para Google Sign-In

Firebase Auth solo acepta inicios de sesión desde dominios autorizados
(Consola → Authentication → Settings → Authorized domains).
`joseantonioapicazo-blip.github.io` probablemente ya está autorizado porque
la otra app de Antonio usa Google Sign-In desde GitHub Pages; si al entrar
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
