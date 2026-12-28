// Configuración web de Firebase reutilizada del proyecto existente de Antonio
// (repo couple-missions-descarga). Es configuración pública de cliente;
// la seguridad depende de Firebase Auth + reglas de Firestore.
globalThis.FIREBASE_CONFIG = {
  "apiKey": "AIzaSyBJQw2qLvjgbwpVlxN6Wjr7bs4I0-PgNdE",
  "authDomain": "couple-missions-fef38.firebaseapp.com",
  "projectId": "couple-missions-fef38",
  "storageBucket": "couple-missions-fef38.firebasestorage.app",
  "messagingSenderId": "509248795694",
  "appId": "1:509248795694:web:270b5c0cf32dd55ffc1bbf"
};

// Clave PÚBLICA Web Push (VAPID) para notificaciones FCM.
// Genera el par en Firebase Console → Configuración del proyecto →
// Cloud Messaging → Certificados Web Push → Generar par de claves, y pega
// aquí la clave pública. Mientras esté vacía, las notificaciones quedan
// desactivadas (la app funciona igual). Ver docs/NOTIFICACIONES.md.
globalThis.VAPID_PUBLIC_KEY = "BOdSdlqwQAoOCx6tq5wfB2NqVlM8mAxiJV9RlSAoZ0xVCpj1siHiSBXY-MT0vrrlaaq9AZxck8x519nD7Al6wjw";
