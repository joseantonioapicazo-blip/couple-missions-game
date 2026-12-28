"use strict";
/* Couple Missions — PWA de misiones para pareja.
   Mapa real: Leaflet + OpenStreetMap (+ OSRM para rutas por calles y
   Nominatim para buscar lugares). Cuenta/sincronización: Firebase Auth
   (Google) + Firestore, reutilizando el proyecto Firebase existente
   (ver firebase-config.js y docs/ONLINE.md). Sin sesión, todo
   funciona en local con localStorage. */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => "$" + Number(n || 0).toLocaleString("es-MX") + " MXN";
const todayISO = () => new Date().toISOString().slice(0, 10);
const plusDays = (d) => { const t = new Date(); t.setDate(t.getDate() + d); return t.toISOString().slice(0, 10); };
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/* Identidad estable de ESTE dispositivo/navegador: sirve para detectar el
   eco de las propias escrituras y desempatar conflictos simultáneos. */
const CLIENT_ID = (() => {
  try {
    let id = localStorage.getItem("couple-missions-client-id");
    if (!id) { id = uid() + uid(); localStorage.setItem("couple-missions-client-id", id); }
    return id;
  } catch { return uid() + uid(); }
})();


/* ---------- Identidad desde la cuenta / miembros de la sala ---------- */
function firstName(full) {
  const clean = String(full || "").trim();
  return clean ? clean.split(/\s+/)[0] : "";
}
function roomMembers() {
  return (typeof Sync !== "undefined" && Sync.members) || {};
}
function myMember() {
  const user = (typeof Sync !== "undefined" && Sync.user) || null;
  return user ? (roomMembers()[user.uid] || null) : null;
}
function partnerMember() {
  const user = (typeof Sync !== "undefined" && Sync.user) || null;
  const entries = Object.entries(roomMembers())
    .filter(([uid]) => !user || uid !== user.uid)
    .sort((a, b) => (Number(a[1]?.joinedAt) || 0) - (Number(b[1]?.joinedAt) || 0));
  return entries.length ? { uid: entries[0][0], ...entries[0][1] } : null;
}
function myName() {
  const user = (typeof Sync !== "undefined" && Sync.user) || null;
  return firstName(user?.displayName || myMember()?.name ||
    (user?.email ? user.email.split("@")[0] : "")) || "Tu nombre";
}
function partnerName() {
  return firstName(partnerMember()?.name) || "";
}
function myBirthday() {
  return Store.state?.profile?.myBirthday || myMember()?.birthday || "";
}
function partnerBirthday() {
  return partnerMember()?.birthday || Store.state?.profile?.partnerBirthday || "";
}

/* ---------- Estado inicial genérico (sin datos personales) ---------- */
function seedState() {
  return {
    version: 3,
    updatedAt: Date.now(),
    profile: {
      theme: "vice",
      myBirthday: "",
      partnerBirthday: "",
      roomCode: makeRoomCode(),
    },
    points: 0, xp: 0,
    missions: [],
    places: [],
    rewards: [],
    history: [],
    lastEvent: null,
    updatedBy: "",
    updatedByUid: "",
    safeBlocks: [],
  };
}
function makeRoomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return "AMOR-" + code;
}

/* ---------- Migración / normalización de datos ---------- */
const KNOWN_PLACES = {
  "place-fundidora": { lat: 25.6785, lng: -100.2837 },
  "place-santalucia": { lat: 25.6725, lng: -100.2970 },
  "place-macroplaza": { lat: 25.6694, lng: -100.3096 },
  "place-barrio": { lat: 25.6648, lng: -100.3068 },
  "place-tolteca": { lat: 25.6675, lng: -100.2386 },
};
/* Convierte coordenadas viejas del mapa esquemático (x/y en %) a lat/lng
   aproximados dentro de Monterrey/Guadalupe, para no perder lugares/rutas. */
function xyToLatLng(pt) {
  return {
    lat: Math.round((25.75 - (Number(pt.y) / 100) * 0.15) * 1e6) / 1e6,
    lng: Math.round((-100.38 + (Number(pt.x) / 100) * 0.23) * 1e6) / 1e6,
  };
}
function hasLatLng(pt) {
  return pt && Number.isFinite(Number(pt.lat)) && Number.isFinite(Number(pt.lng)) &&
    pt.lat !== null && pt.lng !== null && pt.lat !== "" && pt.lng !== "";
}
const SEED_ROUTE_XY = JSON.stringify([{ x: 42, y: 40 }, { x: 52, y: 44 }, { x: 63, y: 42 }]);

/* Migración v3: la semilla vieja traía nombres/cumpleaños/progreso de
   ejemplo. Se detecta por huellas (hash) sin reintroducir esos datos en
   el código. Regla:
   - Semilla intacta (perfil de ejemplo + 120/120 + 3 misiones activas sin
     evidencia + los 5 lugares semilla + 5 recompensas + historial vacío):
     se limpia a estado vacío, conservando tema y código de sala.
   - Estado ya tocado por el usuario: NO se borra progreso; solo se quitan
     el nombre/cumpleaños si siguen siendo exactamente los de la semilla, y
     asignaciones viejas por nombre se mapean a "me"/"partner". */
const LEGACY_SEED_HASHES = { me: 334406617, partner: 2088573457 };
function legacyHash(value) {
  let h = 5381;
  for (const ch of String(value || "").trim().toLowerCase())
    h = (((h << 5) + h) ^ ch.charCodeAt(0)) >>> 0;
  return h;
}
function isLegacySeedProfile(profile) {
  return legacyHash(profile?.me) === LEGACY_SEED_HASHES.me &&
         legacyHash(profile?.partner) === LEGACY_SEED_HASHES.partner;
}
function isUntouchedLegacySeed(state) {
  if (!state || typeof state !== "object" || Number(state.version) >= 3) return false;
  const seedPlaceIds = ["place-fundidora", "place-santalucia", "place-macroplaza",
                        "place-barrio", "place-tolteca"];
  return isLegacySeedProfile(state.profile) &&
    state.profile.partnerBirthday === "2027-04-01" &&
    state.points === 120 && state.xp === 120 &&
    Array.isArray(state.missions) && state.missions.length === 3 &&
    state.missions.every((m) => m.status === "active" && !m.evidence) &&
    Array.isArray(state.places) && state.places.length === 5 &&
    seedPlaceIds.every((id) => state.places.some((pl) => pl.id === id)) &&
    Array.isArray(state.rewards) && state.rewards.length === 5 &&
    Array.isArray(state.history) && state.history.length === 0;
}
/* Huellas de títulos de ejemplo de la semilla vieja (misiones y
   recompensas). Se limpian aunque el estado ya no coincida con la huella
   exacta de "semilla intacta" (p. ej. puntos ya en 0 o versión subida),
   pero solo si siguen sin tocar: misión activa sin evidencia. El progreso
   real (completadas, con evidencia, historial) nunca se borra. */
const LEGACY_SEED_MISSION_HASHES = new Set([4277735383, 3063839930, 116403545]);
const LEGACY_SEED_REWARD_HASHES = new Set([3460828175, 2958427384, 1850545661, 2808866766, 321685615]);
const LEGACY_SEED_PLACE_IDS = new Set(["place-fundidora", "place-santalucia",
  "place-macroplaza", "place-barrio", "place-tolteca"]);
function stripLegacySeedItems(state) {
  let removed = 0;
  if (Array.isArray(state.missions)) {
    const before = state.missions.length;
    state.missions = state.missions.filter((m) =>
      !(LEGACY_SEED_MISSION_HASHES.has(legacyHash(m.title)) &&
        m.status === "active" && !m.evidence));
    removed += before - state.missions.length;
  }
  if (Array.isArray(state.places)) {
    const before = state.places.length;
    state.places = state.places.filter((pl) => !LEGACY_SEED_PLACE_IDS.has(pl.id));
    removed += before - state.places.length;
  }
  if (Array.isArray(state.rewards)) {
    const before = state.rewards.length;
    state.rewards = state.rewards.filter((r) => !LEGACY_SEED_REWARD_HASHES.has(legacyHash(r.title)));
    removed += before - state.rewards.length;
  }
  if (Array.isArray(state.safeBlocks)) {
    const before = state.safeBlocks.length;
    state.safeBlocks = state.safeBlocks.filter((b) => !(
      (b.label === "Trabajo" && b.start === "07:00" && b.end === "15:00") ||
      (b.label === "Dormir" && b.start === "23:30" && b.end === "06:30")));
    removed += before - state.safeBlocks.length;
  }
  // Puntos/XP de ejemplo solo se resetean si no hay progreso real detrás.
  const noRealProgress = (!Array.isArray(state.history) || state.history.length === 0) &&
    (!Array.isArray(state.missions) || state.missions.length === 0);
  if (removed > 0 && noRealProgress && state.points === 120 && state.xp === 120) {
    state.points = 0; state.xp = 0;
  }
  return removed;
}
function migrateLegacyState(state) {
  if (!state || typeof state !== "object") return state;
  if (isUntouchedLegacySeed(state)) {
    const clean = seedState();
    clean.profile.theme = state.profile.theme || clean.profile.theme;
    clean.profile.roomCode = state.profile.roomCode || clean.profile.roomCode;
    clean.updatedAt = Number(state.updatedAt) || clean.updatedAt;
    return clean;
  }
  const profile = state.profile || {};
  const seedProfile = isLegacySeedProfile(profile);
  if (Array.isArray(state.missions)) {
    for (const m of state.missions) {
      const h = legacyHash(m.assignee);
      if (h === LEGACY_SEED_HASHES.me) m.assignee = "me";
      else if (h === LEGACY_SEED_HASHES.partner) m.assignee = "partner";
      else if (profile.me && m.assignee === profile.me) m.assignee = "me";
      else if (profile.partner && m.assignee === profile.partner) m.assignee = "partner";
    }
  }
  // Los campos heredados de nombre nunca deben mandar sobre la cuenta:
  // se borran siempre (la identidad sale de Google/miembros de la sala).
  delete profile.me;
  delete profile.partner;
  if (seedProfile && profile.partnerBirthday === "2027-04-01") profile.partnerBirthday = "";
  stripLegacySeedItems(state);
  state.profile = profile;
  state.version = 3;
  return state;
}
function normalizeState(state) {
  state = migrateLegacyState(state);
  const base = seedState();
  const s = (state && typeof state === "object") ? state : base;
  s.profile = Object.assign({}, base.profile, s.profile || {});
  if (typeof s.profile.myBirthday !== "string") s.profile.myBirthday = "";
  if (typeof s.profile.partnerBirthday !== "string") s.profile.partnerBirthday = "";
  for (const key of ["missions", "places", "rewards", "history", "safeBlocks"])
    if (!Array.isArray(s[key])) s[key] = base[key];
  if (!Number.isFinite(s.points)) s.points = 0;
  if (!Number.isFinite(s.xp)) s.xp = 0;
  s.updatedAt = Number.isFinite(Number(s.updatedAt)) ? Number(s.updatedAt) : 0;
  if (!s.lastEvent || typeof s.lastEvent !== "object") s.lastEvent = null;
  if (typeof s.updatedBy !== "string") s.updatedBy = "";
  if (typeof s.updatedByUid !== "string") s.updatedByUid = "";
  for (const place of s.places) {
    if (KNOWN_PLACES[place.id]) Object.assign(place, KNOWN_PLACES[place.id]);
    else if (!hasLatLng(place) && Number.isFinite(Number(place.x)) && Number.isFinite(Number(place.y)))
      Object.assign(place, xyToLatLng(place));
    else if (!hasLatLng(place)) { place.lat = null; place.lng = null; }
    else { place.lat = Number(place.lat); place.lng = Number(place.lng); }
  }
  for (const mission of s.missions) {
    if (!Array.isArray(mission.route)) mission.route = [];
    if (JSON.stringify(mission.route) === SEED_ROUTE_XY)
      mission.route = [{ lat: 25.6694, lng: -100.3096 }, { lat: 25.6725, lng: -100.2970 },
                       { lat: 25.6768, lng: -100.2855 }];
    else
      mission.route = mission.route
        .map((pt) => hasLatLng(pt) ? { lat: Number(pt.lat), lng: Number(pt.lng) }
                    : (Number.isFinite(Number(pt?.x)) ? xyToLatLng(pt) : null))
        .filter(Boolean);
  }
  return s;
}

/* ---------- Capa de datos / sincronización ---------- */
const STORAGE_KEY = "couple-missions-v1";
const SYNC_PREFS_KEY = "couple-missions-sync-prefs";
const Store = {
  state: null,
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this.state = normalizeState(raw ? JSON.parse(raw) : seedState());
    } catch { this.state = seedState(); }
    return this.state;
  },
  saveLocal() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); }
    catch { toast("⚠️ No se pudo guardar en este dispositivo (¿foto muy grande?)"); }
  },
  save() {
    this.state.updatedAt = Date.now();
    this.state.updatedBy = CLIENT_ID;
    this.state.updatedByUid = (typeof Sync !== "undefined" && Sync.user) ? Sync.user.uid : (this.state.updatedByUid || "");
    this.saveLocal();
    Sync.push();
  },
  replace(next) { this.state = normalizeState(next); this.save(); },
  reset() { this.state = seedState(); this.save(); },
};

/* Registra el autor de cada acción importante. Viaja dentro del estado
   (lastEvent) y el backend (Cloud Functions) lo usa para notificar SOLO
   al otro integrante de la pareja, nunca al autor. */
function recordEvent(type, summary, missionId) {
  Store.state.lastEvent = {
    id: uid() + Date.now().toString(36),
    type,
    byUid: (typeof Sync !== "undefined" && Sync.user) ? Sync.user.uid : "",
    byName: (typeof Sync !== "undefined" && Sync.user && Sync.user.displayName) || myName(),
    byClient: CLIENT_ID,
    at: Date.now(),
    summary: String(summary || ""),
    missionId: missionId || "",
  };
}

/* Firebase Auth (Google) + Firestore.
   - Cuenta personal: listas/{uid} campo `juego` (merge; no toca los demás
     campos que usa la otra app en esa colección).
   - Sala compartida (opcional): salas/{roomCode} campo `juego`. Si las
     reglas lo impiden (permission-denied), se avisa con el código exacto y
     se sigue solo con la cuenta personal.
   - Conflictos: gana el estado con `updatedAt` más reciente. El eco de la
     propia escritura se detecta con JSON canónico (claves ordenadas), para
     que la normalización no revierta ediciones locales hechas mientras la
     escritura viajaba (ese era un bug: la nube siempre pisaba lo local).
   Sin sesión, todo queda en local. */

/* JSON estable: mismas claves -> mismo texto, sin importar el orden. */
function canonicalJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  return "{" + Object.keys(value).sort()
    .map((k) => JSON.stringify(k) + ":" + canonicalJSON(value[k])).join(",") + "}";
}
/* Decide qué hacer con un estado remoto frente al local.
   Devuelve "apply" (gana la nube), "push" (gana lo local) o "same". */
function stripLocalOnly(state) {
  const clone = JSON.parse(JSON.stringify(state));
  if (clone.profile) delete clone.profile.myBirthday; // es de cada cuenta, no de la sala
  return clone;
}
function syncDecision(localState, remoteState, localDirty) {
  const localJSON = canonicalJSON(normalizeState(stripLocalOnly(localState)));
  const remoteJSON = canonicalJSON(normalizeState(stripLocalOnly(remoteState)));
  if (localJSON === remoteJSON) return "same";
  const localAt = Number(localState?.updatedAt) || 0;
  const remoteAt = Number(remoteState?.updatedAt) || 0;
  if (remoteAt > localAt) return "apply";
  if (localAt > remoteAt) return "push";
  // Empate de timestamp (cambios simultáneos): desempate determinista por
  // clientId (updatedBy). Ambos dispositivos calculan el mismo ganador,
  // así convergen sin revertirse mutuamente en bucle.
  const localBy = String(localState?.updatedBy || "");
  const remoteBy = String(remoteState?.updatedBy || "");
  if (remoteBy !== localBy) return remoteBy > localBy ? "apply" : "push";
  return localDirty ? "push" : "apply";
}

/* Normaliza un código de sala pegado/escrito: quita espacios, pasa a
   mayúsculas y acepta "AMORXXXXXX" sin guion. Devuelve "" si no es válido. */
function normalizeRoomCode(input) {
  const compact = String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = compact.match(/^AMOR([A-Z0-9]{6})$/);
  return m ? "AMOR-" + m[1] : "";
}
/* Presencia: online si el heartbeat (lastSeenAt) es de hace <90 s. */
const PRESENCE_ONLINE_MS = 90000;
function memberPresence(member, now = Date.now()) {
  const lastSeenAt = Number(member?.lastSeenAt) || 0;
  const agoMs = lastSeenAt ? Math.max(0, now - lastSeenAt) : null;
  return { lastSeenAt, agoMs, online: agoMs !== null && agoMs < PRESENCE_ONLINE_MS };
}
function formatAgo(agoMs) {
  if (agoMs === null || agoMs === undefined) return "sin registro de conexión";
  const sec = Math.round(agoMs / 1000);
  if (sec < 60) return "hace " + sec + " s";
  const min = Math.round(sec / 60);
  if (min < 60) return "hace " + min + " min";
  const hours = Math.round(min / 60);
  if (hours < 24) return "hace " + hours + " h";
  return "hace " + Math.round(hours / 24) + " días";
}
/* Resumen comprobable de la sala para el panel de presencia. */
function presenceSummary(members, myUid, now = Date.now()) {
  const entries = Object.entries(members || {});
  const me = myUid ? entries.find(([uid]) => uid === myUid) : null;
  const partners = entries.filter(([uid]) => uid !== myUid)
    .sort((a, b) => (Number(a[1]?.joinedAt) || 0) - (Number(b[1]?.joinedAt) || 0));
  const partner = partners[0] || null;
  return {
    memberCount: entries.length,
    meRegistered: Boolean(me),
    meOnline: me ? memberPresence(me[1], now).online : false,
    partnerUid: partner ? partner[0] : "",
    partnerName: partner ? (firstName(partner[1]?.name) || partner[1]?.email || "Tu pareja") : "",
    partnerOnline: partner ? memberPresence(partner[1], now).online : false,
    partnerAgoMs: partner ? memberPresence(partner[1], now).agoMs : null,
    bothOnline: Boolean(me && partner &&
      memberPresence(me[1], now).online && memberPresence(partner[1], now).online),
  };
}
/* Miembros sin lastSeenAt: para saber si cambió la identidad (render
   completo) o solo el heartbeat (solo panel de presencia). */
function membersIdentity(members) {
  const out = {};
  for (const [uid, m] of Object.entries(members || {})) {
    const { lastSeenAt, ...rest } = m || {};
    out[uid] = rest;
  }
  return out;
}

const Sync = {
  mode: "local", // local | connecting | saving | cloud | error
  user: null,
  fb: null,
  initPromise: null,
  unsubPersonal: null,
  unsubRoom: null,
  pushTimer: null,
  pushing: false,
  pushQueued: false,
  dirty: false,          // cambios locales aún no confirmados en la nube
  lastPushedJSON: "",    // canónico de la última escritura confirmada
  lastSavedAt: null,
  applyingRemote: false,
  roomEnabled: false,
  roomBlocked: false,
  roomCodeListening: "",
  adoptNextRoomState: false, // al unirse a sala ajena: adoptar, no pisar
  memberRegisteredFor: "",
  members: {},
  listenToken: 0,
  authSettled: false,     // false hasta el primer onAuthStateChanged definitivo
  intentionalSignOut: false,
  joining: false,         // unión a sala en curso: no empujar estado aún
  lastRoomSnapshotAt: null,
  lastRoomFromCache: false,
  lastCheckMsg: "",
  presenceTimer: null,
  presenceTickTimer: null,
  pendingJoinCode: "",
  statusMsg: "📴 Sin sesión: modo local en este dispositivo.",

  prefs() {
    try { return JSON.parse(localStorage.getItem(SYNC_PREFS_KEY)) || {}; }
    catch { return {}; }
  },
  savePrefs() {
    try {
      localStorage.setItem(SYNC_PREFS_KEY, JSON.stringify({
        roomEnabled: this.roomEnabled,
        pendingJoinCode: this.pendingJoinCode || "",
      }));
    } catch {}
  },
  setStatus(msg, mode) {
    this.statusMsg = msg;
    if (mode) this.mode = mode;
    const el = $("#cloudStatus");
    if (el) el.textContent = msg;
    const legacy = $("#syncStatus");
    if (legacy) legacy.textContent = msg;
    const badge = $("#syncBadge");
    if (badge) {
      const icons = { local: "📴 Local", connecting: "🔐 Conectando…",
        saving: "⏳ Guardando…", cloud: "☁️ Sincronizado", error: "⚠️ Sync con error" };
      badge.textContent = icons[this.mode] || icons.local;
      badge.dataset.mode = this.mode;
      badge.title = msg;
    }
    const btn = $("#syncNowBtn");
    if (btn) btn.disabled = !this.user || this.pushing;
  },
  savedMsg(extra) {
    const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    return "☁️ Guardado en tu cuenta ✓ " + hora + (extra ? " " + extra : "");
  },
  errorMsg(context, e) {
    const code = e?.code || "error-desconocido";
    let hint = "";
    if (code === "permission-denied" || code === "firestore/permission-denied")
      hint = " Las reglas de Firestore no permiten este acceso; revisa docs/ONLINE.md.";
    else if (code === "auth/unauthorized-domain")
      hint = " Agrega joseantonioapicazo-blip.github.io en Firebase Console → Authentication → Settings → Authorized domains.";
    else if (code === "unavailable" || code === "firestore/unavailable" ||
             code === "auth/network-request-failed")
      hint = " Parece falta de conexión; se reintentará al volver internet.";
    return "⚠️ " + context + " (código: " + code + ")." + hint +
      " Tus datos siguen guardados en este dispositivo.";
  },
  stateForCloud() {
    let json = JSON.stringify(stripLocalOnly(Store.state));
    let stripped = false;
    if (json.length > 900000) { // límite de documento Firestore: 1 MiB
      const clone = JSON.parse(json);
      for (const m of clone.missions) if (m.evidence) m.evidence = "";
      for (const h of clone.history) if (h.evidence) h.evidence = "";
      json = JSON.stringify(clone);
      stripped = true;
    }
    const data = JSON.parse(json);
    return { data, canonical: canonicalJSON(normalizeState(JSON.parse(json))), stripped };
  },
  init() {
    if (this.initPromise) return this.initPromise;
    this.roomEnabled = Boolean(this.prefs().roomEnabled);
    this.pendingJoinCode = normalizeRoomCode(this.prefs().pendingJoinCode || "");
    if (this.pendingJoinCode) this.roomEnabled = true;
    this.setStatus("🔐 Restaurando sesión…", "connecting");
    renderAccount();
    const toggle = $("#roomSyncToggle");
    if (toggle) toggle.checked = this.roomEnabled;
    window.addEventListener("online", () => {
      if (this.user && (this.dirty || this.mode === "error")) this.pushNow(true);
      this.heartbeat();
    });
    window.addEventListener("offline", () => {
      if (this.user) this.setStatus("📴 Sin internet: los cambios quedan en este dispositivo y se subirán al volver la conexión.", "error");
    });
    const flush = () => { if (this.user && this.dirty) this.pushNow(true); };
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
      else { this.heartbeat(); renderPresence(); }
    });
    window.addEventListener("pagehide", flush);
    if (!window.FIREBASE_CONFIG?.apiKey) {
      this.setStatus("📴 Firebase no configurado: modo local.", "local");
      this.initPromise = Promise.resolve(false);
      return this.initPromise;
    }
    this.initPromise = (async () => {
      try {
        const base = "https://www.gstatic.com/firebasejs/10.12.5/";
        const [appMod, authMod, dbMod] = await Promise.all([
          import(base + "firebase-app.js"),
          import(base + "firebase-auth.js"),
          import(base + "firebase-firestore.js"),
        ]);
        const app = appMod.initializeApp(window.FIREBASE_CONFIG);
        /* Persistencia ANTES de crear Auth: IndexedDB (la que Firebase usa
           por defecto) con respaldo localStorage. Antes se llamaba
           setPersistence(browserLocalPersistence) en cada carga después de
           getAuth, lo que podía dejar la sesión guardada en un almacén y
           buscarla en otro al actualizar. initializeAuth fija la cadena de
           persistencia desde el arranque y no se vuelve a tocar. */
        let auth;
        try {
          auth = authMod.initializeAuth(app, {
            persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
          });
        } catch { auth = authMod.getAuth(app); }
        let db;
        try {
          // Caché persistente: las escrituras sin internet se encolan en el
          // dispositivo y suben solas al volver la conexión.
          db = dbMod.initializeFirestore(app, {
            localCache: dbMod.persistentLocalCache({
              tabManager: dbMod.persistentMultipleTabManager(),
            }),
          });
        } catch { db = dbMod.getFirestore(app); }
        this.fb = { appMod, authMod, dbMod, app, auth, db };
        // Escuchar ANTES de resolver el redirect: el primer evento de
        // onAuthStateChanged ya es definitivo (Firebase espera a restaurar
        // la sesión persistida); hasta entonces la UI dice "Restaurando
        // sesión…" y no se limpia nada.
        authMod.onAuthStateChanged(auth, (user) => this.onUser(user));
        try { await authMod.getRedirectResult(auth); }
        catch (e) { this.setStatus(this.errorMsg("No se pudo completar el inicio de sesión con Google", e), "error"); }
        return true;
      } catch (e) {
        console.warn("Firebase no cargó", e);
        this.authSettled = true;
        renderAccount();
        this.setStatus(this.errorMsg("No se pudo cargar Firebase", e), "error");
        return false;
      }
    })();
    return this.initPromise;
  },
  async signIn() {
    const btn = $("#googleSignInBtn");
    if (btn) btn.disabled = true;
    try {
      const ready = await this.init();
      if (!ready || !this.fb) { toast("Firebase aún no carga; revisa tu conexión e inténtalo otra vez."); return; }
      const { authMod, auth } = this.fb;
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      this.setStatus("🔐 Abriendo inicio de sesión con Google…", "connecting");
      /* Popup primero SIEMPRE, también en la PWA instalada: con
         authDomain en firebaseapp.com y la app en github.io,
         signInWithRedirect pierde la sesión por el almacenamiento
         particionado de terceros de Chrome (el resultado del redirect
         queda en otro origen). El redirect queda solo como último
         recurso si el popup está bloqueado. */
      try {
        await authMod.signInWithPopup(auth, provider);
      } catch (e) {
        const code = e?.code || "";
        if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment",
             "auth/web-storage-unsupported", "auth/internal-error"].includes(code)) {
          this.setStatus("🔐 El popup no funcionó; redirigiendo a Google…", "connecting");
          await authMod.signInWithRedirect(auth, provider);
        } else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
          this.setStatus("Inicio de sesión cancelado. Sigues en modo local.", "local");
        } else {
          this.setStatus(this.errorMsg("No se pudo iniciar sesión con Google", e), "error");
        }
      }
    } catch (e) {
      this.setStatus(this.errorMsg("No se pudo iniciar sesión con Google", e), "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  },
  async signOut() {
    if (!this.fb) return;
    this.intentionalSignOut = true;
    if (this.dirty) await this.pushNow(true);
    this.stopListeners();
    await this.fb.authMod.signOut(this.fb.auth);
  },
  stopListeners() {
    if (this.unsubPersonal) { this.unsubPersonal(); this.unsubPersonal = null; }
    if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
    this.roomCodeListening = "";
    this.memberRegisteredFor = "";
    this.members = {};
    this.lastRoomSnapshotAt = null;
    this.stopPresence();
    this.listenToken++;
  },
  onUser(user) {
    const firstEvent = !this.authSettled;
    this.authSettled = true;
    const sameUser = Boolean(user && this.user && user.uid === this.user.uid);
    this.user = user;
    if (!sameUser) { this.stopListeners(); this.roomBlocked = false; this.lastPushedJSON = ""; }
    renderAccount();
    renderAll();
    if (!user) {
      // Null definitivo (tras restaurar) o cierre intencional: modo local.
      // Nunca se borra código de sala ni miembros por un null transitorio:
      // este evento solo llega cuando Firebase ya resolvió la sesión.
      this.setStatus(this.intentionalSignOut
        ? "📴 Sesión cerrada: modo local en este dispositivo."
        : "📴 Sin sesión: modo local en este dispositivo.", "local");
      this.intentionalSignOut = false;
      renderPresence();
      return;
    }
    this.intentionalSignOut = false;
    if (typeof Notifications !== "undefined") Notifications.refreshToken();
    if (sameUser && this.unsubPersonal) { renderPresence(); return; }
    this.setStatus("☁️ Conectado como " + (user.email || user.displayName || "tu cuenta") + ". Sincronizando…", "connecting");
    this.listenPersonal();
    if (this.pendingJoinCode) {
      const code = this.pendingJoinCode;
      this.pendingJoinCode = "";
      this.savePrefs();
      this.joinRoom(code);
    } else if (this.roomEnabled) {
      this.connectRoom(Store.state.profile.roomCode, { adopt: false });
    }
    renderPresence();
  },
  personalRef() {
    return this.fb.dbMod.doc(this.fb.db, "listas", this.user.uid);
  },
  roomRef() {
    return this.fb.dbMod.doc(this.fb.db, "salas", Store.state.profile.roomCode);
  },
  handleRemote(juego, source) {
    if (!juego || typeof juego !== "object") return;
    // Eco propio: este mismo dispositivo escribió ese estado; no reaplicar.
    if (juego.updatedBy === CLIENT_ID &&
        (Number(juego.updatedAt) || 0) <= (Number(Store.state.updatedAt) || 0)) {
      this.dirty = false;
      return;
    }
    const decision = syncDecision(Store.state, juego, this.dirty);
    if (decision === "same") {
      this.dirty = false;
      this.lastPushedJSON = canonicalJSON(normalizeState(stripLocalOnly(juego)));
      this.setStatus(this.savedMsg(source === "room" ? "(sala compartida)" : ""), "cloud");
      return;
    }
    if (decision === "push") { this.pushNow(true); return; }
    this.applyRemote(juego);
    this.setStatus("☁️ Sincronizado: se aplicó la versión más reciente de " +
      (source === "room" ? "la sala compartida." : "tu cuenta."), "cloud");
  },
  listenPersonal() {
    const { dbMod } = this.fb;
    if (this.unsubPersonal) this.unsubPersonal();
    this.unsubPersonal = dbMod.onSnapshot(this.personalRef(), (snap) => {
      if (snap.metadata.hasPendingWrites) return; // eco de escritura propia en curso
      const juego = snap.exists() ? snap.data()?.juego : null;
      if (this.roomEnabled && !this.roomBlocked) return; // la sala manda
      if (!juego) { this.pushNow(true); return; } // primer inicio: subir local
      this.handleRemote(juego, "personal");
    }, (e) => {
      console.warn("Firestore personal", e);
      this.setStatus(this.errorMsg("No se pudo leer tu cuenta en Firestore (listas/" + this.user.uid + ")", e), "error");
    });
  },
  memberPayload() {
    const existing = this.members?.[this.user.uid] || {};
    return {
      name: this.user.displayName || existing.name || "",
      email: this.user.email || existing.email || "",
      photoURL: this.user.photoURL || existing.photoURL || "",
      birthday: Store.state.profile.myBirthday || existing.birthday || "",
      joinedAt: Number(existing.joinedAt) || Date.now(),
      lastSeenAt: Date.now(),
    };
  },
  async registerMember(code, force) {
    if (!this.user || !this.fb) return;
    if (!force && this.memberRegisteredFor === code + ":" + this.user.uid) return;
    const { dbMod } = this.fb;
    const ref = dbMod.doc(this.fb.db, "salas", code);
    await dbMod.setDoc(ref, {
      members: { [this.user.uid]: this.memberPayload() },
    }, { merge: true });
    this.memberRegisteredFor = code + ":" + this.user.uid;
  },
  async refreshMemberProfile() {
    if (!this.user || !this.fb || !this.roomEnabled || this.roomBlocked) return;
    try { await this.registerMember(Store.state.profile.roomCode, true); }
    catch (e) { console.warn("No se pudo actualizar el miembro de la sala", e); }
  },
  /* Flujo determinista de conexión a sala (unirse o reconectar):
     1) registrar SOLO membresía (members) y esperar confirmación — las
        reglas isSelfJoin rechazan cualquier otro campo;
     2) leer el documento una vez: si hay estado y venimos de unirnos,
        adoptarlo; si no hay estado, sembrar el local;
     3) escuchar con onSnapshot y arrancar heartbeat de presencia.
     Nunca se escribe `juego` antes de ser miembro: esa era la carrera que
     dejaba la sala en permission-denied y bloqueada (roomBlocked). */
  async connectRoom(code, { adopt = false } = {}) {
    code = normalizeRoomCode(code) || code;
    if (!this.user || !this.fb) return false;
    if (this.joining) return false;
    if (this.unsubRoom && this.roomCodeListening === code && !adopt) return true;
    const { dbMod } = this.fb;
    this.joining = true;
    this.roomBlocked = false;
    if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
    const token = ++this.listenToken;
    this.setStatus("💘 " + (adopt ? "Uniéndote a la sala " : "Conectando con la sala ") + code + "…", "connecting");
    renderPresence();
    try {
      await this.registerMember(code, true); // solo members, confirmado
      if (token !== this.listenToken || !this.user) return false;
      const ref = dbMod.doc(this.fb.db, "salas", code);
      let snap;
      try { snap = await dbMod.getDocFromServer(ref); }
      catch { snap = await dbMod.getDoc(ref); }
      if (token !== this.listenToken || !this.user) return false;
      this.lastRoomSnapshotAt = Date.now();
      this.lastRoomFromCache = Boolean(snap.metadata?.fromCache);
      this.members = snap.exists() ? (snap.data()?.members || {}) : {};
      const juego = snap.exists() ? snap.data()?.juego : null;
      this.roomCodeListening = code;
      this.listenRoomSnapshots(code, token);
      this.startPresence();
      const summary = presenceSummary(this.members, this.user.uid);
      if (juego && adopt) {
        this.applyRemote(juego);
        this.setStatus("💘 Te uniste a la sala " + code + ". Miembros: " +
          Object.values(this.members).map((m) => firstName(m.name) || m.email || "sin nombre").join(" y ") + ".", "cloud");
        toast("💘 Ya estás en la sala de tu pareja.");
      } else if (juego) {
        this.handleRemote(juego, "room");
      } else {
        // Sala sin estado: o es nueva (tuya) o el código no era el de tu
        // pareja. Se siembra el estado local y se avisa con claridad.
        this.dirty = true;
        await this.pushNow(true);
        this.setStatus(adopt
          ? "⚠️ La sala " + code + " estaba vacía: se creó nueva con tu progreso. Si tu pareja ya tenía sala, revisa que el código sea exactamente el suyo."
          : "💘 Sala compartida lista (" + code + "). Comparte el código con tu pareja.", "cloud");
        if (adopt) toast("⚠️ Esa sala estaba vacía; revisa el código de tu pareja.");
      }
      if (!summary.partnerUid && !adopt)
        this.lastCheckMsg = "⏳ Aún eres el único miembro registrado en esta sala.";
      renderAll();
      return true;
    } catch (e) {
      if (token !== this.listenToken) return false;
      this.roomCodeListening = "";
      this.memberRegisteredFor = "";
      const msg = this.errorMsg("No se pudo unir a la sala " + code, e);
      this.setStatus(msg, "error");
      this.lastCheckMsg = msg;
      toast("⚠️ No se pudo unir a la sala (código: " + (e.code || "error") + ").");
      renderPresence();
      return false;
    } finally {
      this.joining = false;
      renderPresence();
    }
  },
  async joinRoom(codeRaw) {
    const code = normalizeRoomCode(codeRaw);
    if (!code) { toast("Código inválido: debe ser AMOR-XXXXXX."); return false; }
    Store.state.profile.roomCode = code;
    Store.saveLocal(); // sin Store.save(): nada de empujar estado antes de ser miembro
    this.roomEnabled = true;
    this.roomBlocked = false;
    this.members = {};
    this.memberRegisteredFor = "";
    const toggle = $("#roomSyncToggle");
    if (toggle) toggle.checked = true;
    if (!this.user) {
      this.pendingJoinCode = code;
      this.savePrefs();
      this.setStatus("💘 Código guardado. Entra con Google y te unirás a la sala " + code + " automáticamente.", "local");
      toast("💘 Código guardado. Entra con Google para unirte.");
      renderAll();
      return false;
    }
    this.pendingJoinCode = "";
    this.savePrefs();
    renderAll();
    return this.connectRoom(code, { adopt: true });
  },
  listenRoomSnapshots(code, token) {
    const { dbMod } = this.fb;
    if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
    this.unsubRoom = dbMod.onSnapshot(dbMod.doc(this.fb.db, "salas", code), (snap) => {
      if (token !== this.listenToken) return;
      this.lastRoomSnapshotAt = Date.now();
      this.lastRoomFromCache = Boolean(snap.metadata?.fromCache);
      const members = snap.exists() ? (snap.data()?.members || {}) : {};
      const identityChanged =
        canonicalJSON(membersIdentity(members)) !== canonicalJSON(membersIdentity(this.members));
      this.members = members;
      if (identityChanged) renderAll(); else renderPresence();
      if (snap.metadata.hasPendingWrites) return; // eco propio en curso
      const juego = snap.exists() ? snap.data()?.juego : null;
      if (!juego) return; // connectRoom ya sembró o sembrará
      this.handleRemote(juego, "room");
    }, (e) => {
      if (token !== this.listenToken) return;
      console.warn("Firestore sala", e);
      this.roomCodeListening = "";
      this.stopPresence();
      this.setStatus(this.errorMsg("Error en la sala compartida (salas/" + code + ")", e), "error");
      renderPresence();
    });
  },
  /* Compatibilidad: llamadas viejas a listenRoom conectan la sala actual. */
  async listenRoom() {
    return this.connectRoom(Store.state.profile.roomCode, { adopt: this.adoptNextRoomState });
  },
  /* ---------- Presencia (heartbeat) ---------- */
  startPresence() {
    this.stopPresence();
    this.heartbeat();
    this.presenceTimer = setInterval(() => this.heartbeat(), 30000);
    this.presenceTickTimer = setInterval(() => renderPresence(), 15000);
  },
  stopPresence() {
    if (this.presenceTimer) { clearInterval(this.presenceTimer); this.presenceTimer = null; }
    if (this.presenceTickTimer) { clearInterval(this.presenceTickTimer); this.presenceTickTimer = null; }
  },
  async heartbeat() {
    if (!this.user || !this.fb || !this.roomEnabled || this.joining) return;
    const code = Store.state.profile.roomCode;
    if (this.memberRegisteredFor !== code + ":" + this.user.uid) return;
    if (document.visibilityState === "hidden") return;
    try {
      // Solo lastSeenAt propio, con merge: no toca juego ni a la pareja,
      // no dispara reescritura de estado ni render completo del otro lado.
      await this.fb.dbMod.setDoc(this.fb.dbMod.doc(this.fb.db, "salas", code), {
        members: { [this.user.uid]: { lastSeenAt: Date.now() } },
      }, { merge: true });
      if (this.members[this.user.uid])
        this.members[this.user.uid] = { ...this.members[this.user.uid], lastSeenAt: Date.now() };
      renderPresence();
    } catch (e) { console.warn("Heartbeat de presencia", e); }
  },
  async checkConnection() {
    if (!this.user) { toast("Primero entra con Google."); return; }
    if (!this.roomEnabled) { toast("Activa la sala compartida primero."); return; }
    const code = Store.state.profile.roomCode;
    const btn = $("#checkConnectionBtn");
    if (btn) btn.disabled = true;
    try {
      if (!this.unsubRoom || this.roomCodeListening !== code) {
        const ok = await this.connectRoom(code, { adopt: false });
        if (!ok) return;
      }
      const { dbMod } = this.fb;
      const snap = await dbMod.getDocFromServer(dbMod.doc(this.fb.db, "salas", code));
      this.lastRoomSnapshotAt = Date.now();
      this.lastRoomFromCache = false;
      this.members = snap.exists() ? (snap.data()?.members || {}) : {};
      await this.heartbeat();
      const summary = presenceSummary(this.members, this.user.uid);
      const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      this.lastCheckMsg = !summary.meRegistered
        ? "⚠️ Comprobado " + hora + ": tu cuenta NO aparece como miembro de la sala " + code + "."
        : !summary.partnerUid
          ? "⏳ Comprobado " + hora + ": estás en la sala " + code + ", pero tu pareja aún no se une (eres el único miembro)."
          : summary.partnerOnline
            ? "✅ Comprobado " + hora + ": tú y " + summary.partnerName + " están conectados a la misma sala (" + code + ")."
            : "⚠️ Comprobado " + hora + ": " + summary.partnerName + " sí está en la sala, pero no en línea (visto " + formatAgo(summary.partnerAgoMs) + ").";
      renderAll();
      toast(this.lastCheckMsg);
    } catch (e) {
      this.lastCheckMsg = this.errorMsg("No se pudo comprobar la conexión con la sala " + code, e);
      this.setStatus(this.lastCheckMsg, "error");
      renderPresence();
    } finally {
      if (btn) btn.disabled = false;
    }
  },
  applyRemote(juego) {
    // Conserva fotos locales si la nube las omitió por peso.
    const localEvidence = new Map();
    for (const m of Store.state.missions) if (m.evidence) localEvidence.set("m:" + m.id, m.evidence);
    for (const h of Store.state.history) if (h.evidence) localEvidence.set("h:" + h.id, h.evidence);
    const next = normalizeState(JSON.parse(JSON.stringify(juego)));
    next.profile.myBirthday = Store.state.profile.myBirthday || "";
    // El código de sala es de ESTE dispositivo/sesión: el estado remoto no
    // debe cambiarlo (eso sacaba a cada quien a una sala distinta).
    if (Store.state.profile.roomCode) next.profile.roomCode = Store.state.profile.roomCode;
    for (const m of next.missions) if (!m.evidence && localEvidence.has("m:" + m.id)) m.evidence = localEvidence.get("m:" + m.id);
    for (const h of next.history) if (!h.evidence && localEvidence.has("h:" + h.id)) h.evidence = localEvidence.get("h:" + h.id);
    this.applyingRemote = true;
    Store.state = next;
    Store.saveLocal();
    this.dirty = false;
    this.lastPushedJSON = canonicalJSON(normalizeState(stripLocalOnly(juego)));
    // Render completo sin robar el foco ni perder lo que se esté escribiendo
    // en ajustes (los diálogos abiertos no se re-renderizan).
    const active = document.activeElement;
    const focusId = active && active.id && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) ? active.id : "";
    const focusValue = focusId ? active.value : null;
    const selStart = focusId && typeof active.selectionStart === "number" ? active.selectionStart : null;
    renderAll();
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el && document.activeElement !== el) {
        if (focusValue !== null && el.value !== focusValue && el.closest("#view-settings")) el.value = focusValue;
        el.focus({ preventScroll: true });
        if (selStart !== null && el.setSelectionRange) { try { el.setSelectionRange(selStart, selStart); } catch {} }
      }
    }
    this.applyingRemote = false;
  },
  push() {
    this.dirty = true;
    if (!this.user || !this.fb || this.applyingRemote) return;
    this.setStatus("⏳ Guardando en tu cuenta…", "saving");
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.pushNow(false), 600);
  },
  async pushNow(force) {
    if (!this.user || !this.fb || this.joining) return;
    if (this.pushing) { this.pushQueued = true; return; }
    const { data, canonical, stripped } = this.stateForCloud();
    if (!force && !this.dirty && canonical === this.lastPushedJSON) return;
    if (!force && canonical === this.lastPushedJSON) { this.dirty = false; return; }
    this.pushing = true;
    this.setStatus("⏳ Guardando en tu cuenta…", "saving");
    const { dbMod } = this.fb;
    const useRoom = this.roomEnabled && !this.roomBlocked;
    if (useRoom && this.memberRegisteredFor !== Store.state.profile.roomCode + ":" + this.user.uid) {
      /* PRIMERO membresía sola y confirmada; escribir juego+members en un
         solo merge como no-miembro lo rechazan las reglas isSelfJoin
         (permission-denied) y la sala quedaba bloqueada. */
      try {
        await this.registerMember(Store.state.profile.roomCode, true);
      } catch (e) {
        this.dirty = true;
        this.setStatus(this.errorMsg("No se pudo registrar tu membresía en la sala; tu progreso sigue en este dispositivo", e), "error");
        return;
      }
    }
    const payload = {
      juego: data,
      juegoActualizadoEn: dbMod.serverTimestamp(),
      juegoActualizadoPor: this.user.uid,
      juegoActualizadoPorCliente: CLIENT_ID,
    };
    try {
      await dbMod.setDoc(useRoom ? this.roomRef() : this.personalRef(), payload, { merge: true });
      if (useRoom) {
        this.roomCodeListening = Store.state.profile.roomCode;
        this.memberRegisteredFor = Store.state.profile.roomCode + ":" + this.user.uid;
      }
      this.lastPushedJSON = canonical;
      this.lastSavedAt = Date.now();
      const nowCanonical = this.stateForCloud().canonical;
      this.dirty = nowCanonical !== canonical;
      this.setStatus(this.savedMsg((useRoom ? "(sala compartida)" : "") + (stripped
        ? " Ojo: las fotos de evidencia pesaban demasiado para Firestore y no se subieron; quedan en este dispositivo." : "")),
        "cloud");
    } catch (e) {
      console.warn("Firestore push", e);
      this.dirty = true;
      this.pushing = false;
      if (useRoom && (e.code || "").includes("permission-denied")) {
        // Sin bloqueo permanente: se olvida el registro para reintentar
        // membresía en el próximo guardado/comprobación.
        this.memberRegisteredFor = "";
        this.setStatus(this.errorMsg("Las reglas de Firebase no permitieron escribir la sala; se guardará en tu cuenta personal y se reintentará la sala", e), "error");
        this.roomBlocked = true;
        this.pushNow(true); // respaldo: cuenta personal
        this.roomBlocked = false;
      } else {
        this.setStatus(this.errorMsg("No se pudo subir tu progreso", e), "error");
      }
      return;
    }
    this.pushing = false;
    if (this.pushQueued || this.dirty) {
      this.pushQueued = false;
      this.pushNow(true);
    }
  },
  setRoomEnabled(enabled) {
    this.roomEnabled = enabled;
    this.roomBlocked = false;
    this.savePrefs();
    if (!this.user) {
      this.setStatus(enabled
        ? "💘 Sala compartida activada: entrará en vigor al iniciar sesión con Google."
        : "📴 Sin sesión: modo local en este dispositivo.", "local");
      return;
    }
    if (enabled) this.connectRoom(Store.state.profile.roomCode, { adopt: false });
    else {
      this.stopPresence();
      if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
      this.roomCodeListening = "";
      this.memberRegisteredFor = "";
      this.members = {};
      this.adoptNextRoomState = false;
      renderAll();
      this.listenPersonal();
      this.dirty = true;
      this.pushNow(true); // al salir, el estado actual queda en tu cuenta personal
      this.setStatus("☁️ Sala compartida desactivada. Solo sincroniza tu cuenta personal.", "cloud");
      if (typeof Notifications !== "undefined") Notifications.refreshToken();
    }
  },
};

/* ---------- Plantillas de misiones aleatorias ---------- */
const RANDOM_TEMPLATES = [
  { title: "Llévale un detalle sin motivo", desc: "Algo chiquito que le guste, hoy mismo, sin esperar una fecha especial.",
    category: "Detalle", difficulty: 1, points: 40, budget: 100, days: 2 },
  { title: "Foto espontánea juntos", desc: "Tómense una foto en este momento, donde estén, y súbela como evidencia.",
    category: "Foto", difficulty: 1, points: 30, budget: 0, days: 1 },
  { title: "Envíale flores", desc: "Flores a su casa o trabajo. Que lleguen de sorpresa.",
    category: "Flores", difficulty: 2, points: 90, budget: 350, days: 3 },
  { title: "Cómprale chocolates", desc: "Sus favoritos. Si no sabes cuáles, pregúntale disimuladamente.",
    category: "Compras", difficulty: 1, points: 45, budget: 150, days: 3 },
  { title: "Prepárale su bebida favorita", desc: "Té, café o lo que más le guste, servido bonito. Ojo con la cafeína si no le cae bien.",
    category: "Comida", difficulty: 1, points: 35, budget: 60, days: 2 },
  { title: "Nota escrita a mano", desc: "Déjale una nota donde la encuentre: espejo, mochila, lonchera…",
    category: "Detalle", difficulty: 1, points: 35, budget: 0, days: 2 },
  { title: "Cita corta sorpresa", desc: "Invítale a algo de 1 hora: helado, paseo, mirador. Tú organizas todo.",
    category: "Cita", difficulty: 2, points: 100, budget: 300, days: 5 },
  { title: "Compra algo que mencionó que quería", desc: "Recuerda algo que haya dicho que le gusta y consíguelo.",
    category: "Compras", difficulty: 2, points: 90, budget: 400, days: 5 },
  { title: "Foto en un lugar de la pareja", desc: "Ve a uno de sus lugares marcados en el mapa y tómense una foto ahí.",
    category: "Foto", difficulty: 2, points: 70, budget: 0, days: 4, usePlace: true },
  { title: "Desayuno sorpresa", desc: "Prepárale o llévale desayuno sin avisar.",
    category: "Comida", difficulty: 2, points: 80, budget: 200, days: 4 },
  { title: "Playlist para tu pareja", desc: "Arma una playlist de 10 canciones que te recuerden a tu pareja y compártela.",
    category: "Detalle", difficulty: 1, points: 40, budget: 0, days: 3 },
  { title: "Misión épica: día completo planeado", desc: "Planea un día entero: comida, paseo y cierre bonito. Presupuesto libre pero con plan.",
    category: "Cita", difficulty: 5, points: 300, budget: 1000, days: 10 },
];
function birthdayTemplateFor(dateStr, name, assignee) {
  if (!dateStr || !name) return null;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const bd = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(bd.getTime())) return null;
  let next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate());
  if (next < now) next = new Date(now.getFullYear() + 1, bd.getMonth(), bd.getDate());
  const daysLeft = Math.round((next - now) / 86400000);
  if (daysLeft > 45) return null;
  return {
    title: `🎂 Cumpleaños de ${name} en ${daysLeft} días: regalo mínimo $1,000`,
    desc: "Compra el regalo de cumpleaños con presupuesto mínimo de $1,000 MXN. No lo dejes al último día.",
    category: "Cumpleaños", difficulty: 3, points: 250, budget: 1000,
    days: Math.max(daysLeft - 1, 1), assignee,
  };
}
function birthdayTemplates(state) {
  return [
    birthdayTemplateFor(partnerBirthday(), partnerName(), "me"),
    birthdayTemplateFor(myBirthday(), myName() === "Tu nombre" ? "" : myName(), "partner"),
  ].filter(Boolean);
}

/* ---------- Horario seguro ---------- */
function minutesOf(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
function activeSafeBlock(state, when = new Date()) {
  const day = when.getDay();
  const mins = when.getHours() * 60 + when.getMinutes();
  for (const block of state.safeBlocks) {
    const start = minutesOf(block.start), end = minutesOf(block.end);
    if (start <= end) {
      if (block.days.includes(day) && mins >= start && mins < end) return block;
    } else { // cruza medianoche
      const prevDay = (day + 6) % 7;
      if ((block.days.includes(day) && mins >= start) ||
          (block.days.includes(prevDay) && mins < end)) return block;
    }
  }
  return null;
}

/* ---------- Niveles ---------- */
function levelInfo(xp) {
  let level = 1, need = 100, acc = 0;
  while (xp >= acc + need) { acc += need; level++; need = Math.round(need * 1.4); }
  return { level, into: xp - acc, need };
}

/* ---------- UI: estado general ---------- */
let missionFilter = "active";
let mapMode = "view";
let pendingPlacePoint = null;
let evidenceMissionId = null;

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => t.classList.add("hidden"), 3200);
}
function nameOf(state, who) {
  if (who === "partner") return partnerName() || "Tu pareja";
  if (who === "both") return "Ambos";
  if (who === "me") return myName();
  return String(who || myName()); // asignación heredada con nombre propio del usuario
}
function placeById(state, id) { return state.places.find((p) => p.id === id); }

function renderHeader(state) {
  document.documentElement.dataset.theme = state.profile.theme;
  $("[data-theme-btn]").forEach((b) =>
    b.classList.toggle("active", b.dataset.themeBtn === state.profile.theme));
  const themeNames = { vice: "GTA · URBAN LIFE", cyber: "CYBERPUNK", blocks: "MINECRAFT", fantasy: "FANTASÍA" };
  const themeLabel = $("#themeCurrentLabel");
  if (themeLabel) themeLabel.textContent = "INTERFAZ ACTUAL: " + (themeNames[state.profile.theme] || "PERSONALIZADA");
  $("#coupleNames").textContent = partnerName()
    ? `${myName()} ♥ ${partnerName()}`
    : `${myName()} ♥ Esperando a tu pareja…`;
  const info = levelInfo(state.xp);
  $("#levelValue").textContent = info.level;
  $("#xpText").textContent = `${info.into}/${info.need}`;
  $("#xpFill").style.width = Math.min(100, (info.into / info.need) * 100) + "%";
  $("#pointsValue").textContent = state.points;
  $("#rewardPoints").textContent = state.points;
  const block = activeSafeBlock(state);
  const banner = $("#safeBanner");
  if (block) {
    banner.classList.add("blocked");
    banner.textContent = `🛡️ Horario seguro activo: ${block.label} (${block.start}–${block.end}). No se generan misiones aleatorias ahorita.`;
  } else {
    banner.classList.remove("blocked");
    banner.textContent = "✅ Fuera de horario seguro: pueden llegar misiones.";
  }
  $("#randomMissionBtn").disabled = Boolean(block);
  $("#randomMissionBtn").textContent = block ? "🛡️ En horario seguro" : "🎲 Misión aleatoria";
}

const STATUS_LABEL = { active: "🎯 Activa", pending: "⏳ Por aprobar", done: "✅ Completada" };
const RARITY = { 1: ["Común", "common"], 2: ["Rara", "rare"], 3: ["Épica", "epic"], 5: ["Legendaria", "legendary"] };
function missionCard(state, m) {
  const place = placeById(state, m.placeId);
  const overdue = m.status === "active" && m.deadline && m.deadline < todayISO();
  const actions = [];
  if (m.status === "active") {
    actions.push(`<button class="btn primary" data-act="complete" data-id="${m.id}">📸 Completar con foto</button>`);
    actions.push(`<button class="btn small" data-act="edit" data-id="${m.id}">✏️ Editar</button>`);
  }
  if (m.status === "pending") {
    actions.push(`<button class="btn primary" data-act="approve" data-id="${m.id}">✅ Aprobar (+${m.points} ⭐)</button>`);
    actions.push(`<button class="btn small danger" data-act="reject" data-id="${m.id}">↩️ Rechazar</button>`);
  }
  if (m.route && m.route.length > 1)
    actions.push(`<button class="btn small" data-act="showroute" data-id="${m.id}">🧭 Ver ruta</button>`);
  actions.push(`<button class="btn small danger" data-act="delete" data-id="${m.id}">🗑️</button>`);
  const [rarityLabel, rarityClass] = RARITY[m.difficulty] || RARITY[1];
  return `<article class="card mission-card rarity-${rarityClass} status-${m.status}">
    <div class="mission-top"><span class="rarity-tag">${rarityLabel}</span><span class="mission-points">+${m.points} ⭐</span></div>
    <h3>${esc(m.title)}</h3>
    ${m.desc ? `<p>${esc(m.desc)}</p>` : ""}
    <div class="badges">
      <span class="badge status-${m.status}">${STATUS_LABEL[m.status]}</span>
      <span class="badge points">⭐ ${m.points} pts</span>
      <span class="badge">${"⭐".repeat(m.difficulty)}</span>
      <span class="badge">${esc(m.category)}</span>
      <span class="badge">Para: ${esc(nameOf(state, m.assignee))}</span>
      ${m.budget ? `<span class="badge">💰 ${money(m.budget)}</span>` : ""}
      ${m.deadline ? `<span class="badge">${overdue ? "⚠️ Venció" : "📅"} ${esc(m.deadline)}</span>` : ""}
      ${place ? `<span class="badge">📍 ${esc(place.name)}</span>` : ""}
      ${m.source === "random" ? `<span class="badge">🎲 Aleatoria</span>` : ""}
    </div>
    ${m.evidence ? `<img class="evidence" src="${m.evidence}" alt="Foto de evidencia de ${esc(m.title)}">` : ""}
    <div class="card-actions">${actions.join("")}</div>
  </article>`;
}
function renderMissions(state) {
  const list = state.missions.filter((m) =>
    missionFilter === "all" ? true : m.status === missionFilter);
  $("#missionList").innerHTML = list.map((m) => missionCard(state, m)).join("");
  $("#missionEmpty").classList.toggle("hidden", list.length > 0);
  const sel = $("#routeMissionSelect");
  const current = sel.value;
  sel.innerHTML = state.missions.filter((m) => m.status !== "done")
    .map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join("") ||
    `<option value="">(sin misiones activas)</option>`;
  if ([...sel.options].some((o) => o.value === current)) sel.value = current;
}
function renderRewards(state) {
  $("#rewardList").innerHTML = state.rewards.map((r) => `<article class="card">
    <h3>${esc(r.title)}</h3>
    <div class="badges"><span class="badge points">⭐ ${r.cost} pts</span></div>
    <div class="card-actions">
      <button class="btn primary" data-reward="${r.id}" ${state.points < r.cost ? "disabled" : ""}>
        ${state.points < r.cost ? `Te faltan ${r.cost - state.points} ⭐` : "🎁 Canjear"}</button>
      <button class="btn small danger" data-reward-delete="${r.id}">🗑️</button>
    </div></article>`).join("");
  const items = [...state.history].sort((a, b) => b.at - a.at);
  $("#historyList").innerHTML = items.map((h) => `<article class="card">
    <h3>${esc(h.title)}</h3>
    <p class="muted">${new Date(h.at).toLocaleString("es-MX")} · ${esc(h.detail || "")}</p>
    ${h.evidence ? `<img class="evidence" src="${h.evidence}" alt="Evidencia">` : ""}
  </article>`).join("");
  $("#historyEmpty").classList.toggle("hidden", items.length > 0);
  const rewardEmpty = $("#rewardEmpty");
  if (rewardEmpty) rewardEmpty.classList.toggle("hidden", state.rewards.length > 0);
}
function renderPlaces(state) {
  const placeEmpty = $("#placeEmpty");
  if (placeEmpty) placeEmpty.classList.toggle("hidden", state.places.length > 0);
  $("#placeList").innerHTML = state.places.map((p) => `<article class="card">
    <h3>${esc(p.emoji || "📍")} ${esc(p.name)}</h3>
    ${p.note ? `<p>${esc(p.note)}</p>` : ""}
    <div class="card-actions">
      ${hasLatLng(p) ? `<button class="btn small" data-place-focus="${p.id}">🗺️ Ver en mapa</button>
      <a class="btn small" target="_blank" rel="noopener"
        href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">🧭 Cómo llegar</a>` : ""}
      <button class="btn small danger" data-place-delete="${p.id}">🗑️ Borrar</button>
    </div></article>`).join("");
}
function renderSafe(state) {
  $("#safeList").innerHTML = state.safeBlocks.map((b) => `<article class="card">
    <h3>🛡️ ${esc(b.label)}</h3>
    <p class="muted">${b.days.map((d) => DAY_NAMES[d]).join(" · ")} — ${esc(b.start)} a ${esc(b.end)}</p>
    <div class="card-actions"><button class="btn small danger" data-safe-delete="${b.id}">🗑️ Borrar</button></div>
  </article>`).join("") || `<p class="empty">Sin horarios seguros configurados.</p>`;
}
function renderSettings(state) {
  const focused = document.activeElement?.id;
  if (focused !== "meName") $("#meName").value = Sync.user ? myName() : "";
  if (focused !== "partnerName") $("#partnerName").value = partnerName();
  if (focused !== "myBirthday") $("#myBirthday").value = myBirthday();
  if (focused !== "partnerBirthday") $("#partnerBirthday").value = partnerBirthday();
  $("#roomCode").textContent = state.profile.roomCode;
  $("#syncStatus").textContent = Sync.statusMsg;
  const toggle = $("#roomSyncToggle");
  if (toggle) toggle.checked = Sync.roomEnabled;
  renderPresence();
}
function renderAccount() {
  const user = Sync.user;
  const restoring = !Sync.authSettled;
  const restoringBox = $("#authRestoringBox");
  if (restoringBox) restoringBox.classList.toggle("hidden", !restoring);
  $("#signedOutBox").classList.toggle("hidden", restoring || Boolean(user));
  $("#signedInBox").classList.toggle("hidden", restoring || !user);
  if (user) {
    $("#accountName").textContent = user.displayName || "Tu cuenta";
    $("#accountEmail").textContent = user.email || "";
    const photo = $("#accountPhoto");
    if (user.photoURL) { photo.src = user.photoURL; photo.classList.remove("hidden"); }
    else photo.classList.add("hidden");
  }
}
function renderPresence() {
  const panel = $("#roomPresence");
  if (!panel) return;
  const summaryEl = $("#presenceSummary");
  const listEl = $("#presenceList");
  const metaEl = $("#presenceMeta");
  const btn = $("#checkConnectionBtn");
  const code = Store.state?.profile?.roomCode || "—";
  if (btn) btn.disabled = !Sync.user || !Sync.roomEnabled || Sync.joining;
  if (!Sync.authSettled) {
    summaryEl.textContent = "🔐 Restaurando sesión…";
    listEl.innerHTML = ""; metaEl.textContent = "";
    return;
  }
  if (!Sync.user) {
    summaryEl.textContent = "📴 Sin sesión: entra con Google para comprobar si ambos están en la sala " + code + ".";
    listEl.innerHTML = ""; metaEl.textContent = Sync.lastCheckMsg || "";
    return;
  }
  if (!Sync.roomEnabled) {
    summaryEl.textContent = "☁️ Sesión activa (" + (Sync.user.email || "") + "), pero la sala compartida está desactivada. Actívala o únete con el código de tu pareja.";
    listEl.innerHTML = ""; metaEl.textContent = Sync.lastCheckMsg || "";
    return;
  }
  const now = Date.now();
  const summary = presenceSummary(Sync.members, Sync.user.uid, now);
  const listening = Boolean(Sync.unsubRoom && Sync.roomCodeListening === code);
  summaryEl.textContent = Sync.joining
    ? "⏳ Conectando con la sala " + code + "…"
    : summary.bothOnline
      ? "✅ Tú conectado · ✅ " + summary.partnerName + " conectada/o — ambos en la sala " + code + "."
      : !summary.partnerUid
        ? "✅ Tú conectado a la sala " + code + " · ⏳ Esperando a tu pareja: aún no se une a esta sala."
        : "✅ Tú conectado · ⚠️ " + summary.partnerName + " se unió pero no está en línea (visto " + formatAgo(summary.partnerAgoMs) + ").";
  const entries = Object.entries(Sync.members)
    .sort((a, b) => (Number(a[1]?.joinedAt) || 0) - (Number(b[1]?.joinedAt) || 0));
  listEl.innerHTML = entries.map(([uid, m]) => {
    const pres = memberPresence(m, now);
    const isMe = uid === Sync.user.uid;
    const name = firstName(m.name) || m.email || "Sin nombre";
    return `<li class="presence-member">
      ${m.photoURL ? `<img class="presence-photo" src="${esc(m.photoURL)}" alt="">` : `<span class="presence-photo presence-initial">${esc(name.slice(0, 1).toUpperCase())}</span>`}
      <span class="presence-name">${esc(name)}${isMe ? " (tú)" : ""}</span>
      <span class="presence-state ${pres.online ? "online" : "offline"}">${pres.online ? "🟢 En línea" : "⚪ Visto " + formatAgo(pres.agoMs)}</span>
    </li>`;
  }).join("") || `<li class="muted">Nadie registrado todavía en esta sala.</li>`;
  const snapHora = Sync.lastRoomSnapshotAt
    ? new Date(Sync.lastRoomSnapshotAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "—";
  metaEl.textContent =
    "Sala " + code + " · Escucha en vivo: " + (listening ? "activa" : "inactiva") +
    " · Última actualización recibida: " + snapHora +
    (Sync.lastRoomFromCache ? " (desde caché)" : "") +
    (Sync.lastCheckMsg ? " · " + Sync.lastCheckMsg : "");
}
function renderAll() {
  const state = Store.state;
  renderHeader(state);
  renderMissions(state);
  renderMap(state);
  renderPlaces(state);
  renderRewards(state);
  renderSafe(state);
  renderSettings(state);
}

/* ---------- Mapa real: Leaflet + OpenStreetMap ---------- */
let leafletMap = null;
let placeLayerGroup = null;
let routeLayerGroup = null;
let myLocationMarker = null;
let searchMarker = null;
let routeRequestToken = 0;
const MTY_CENTER = [25.672, -100.28];

function ensureMap() {
  if (leafletMap) return leafletMap;
  if (typeof L === "undefined") {
    $("#mapHint").textContent = "⚠️ El mapa necesita internet para cargar Leaflet/OpenStreetMap.";
    return null;
  }
  leafletMap = L.map("gameMap", { zoomControl: true }).setView(MTY_CENTER, 12);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(leafletMap);
  placeLayerGroup = L.layerGroup().addTo(leafletMap);
  routeLayerGroup = L.layerGroup().addTo(leafletMap);
  leafletMap.on("click", (e) => {
    const state = Store.state;
    const point = { lat: Math.round(e.latlng.lat * 1e6) / 1e6,
                    lng: Math.round(e.latlng.lng * 1e6) / 1e6 };
    if (mapMode === "place") {
      pendingPlacePoint = point;
      $("#pfLat").value = String(point.lat);
      $("#pfLng").value = String(point.lng);
      $("#pfName").value = ""; $("#pfNote").value = "";
      $("#placeDialog").showModal();
    } else if (mapMode === "route") {
      const mission = state.missions.find((m) => m.id === $("#routeMissionSelect").value);
      if (!mission) { toast("Primero elige una misión activa."); return; }
      mission.route = mission.route || [];
      mission.route.push(point);
      Store.save(); renderMap(state);
    }
  });
  return leafletMap;
}
function pinIcon(emoji) {
  return L.divIcon({
    className: "cm-pin-wrap",
    html: `<div class="cm-pin"><span>${esc(emoji || "📍")}</span></div>`,
    iconSize: [34, 34], iconAnchor: [17, 32], popupAnchor: [0, -30],
  });
}
function routeWaypointIcon(n) {
  return L.divIcon({
    className: "cm-pin-wrap",
    html: `<div class="cm-waypoint">${n}</div>`,
    iconSize: [26, 26], iconAnchor: [13, 13],
  });
}
async function drawRoute(route) {
  const token = ++routeRequestToken;
  routeLayerGroup.clearLayers();
  const info = $("#routeInfo");
  if (!route.length) { info.textContent = ""; return; }
  route.forEach((pt, i) =>
    L.marker([pt.lat, pt.lng], { icon: routeWaypointIcon(i + 1) }).addTo(routeLayerGroup));
  if (route.length < 2) { info.textContent = "🧭 Agrega otro punto para trazar la ruta."; return; }
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--gold").trim() || "#ffd166";
  const straight = () => {
    if (token !== routeRequestToken) return;
    L.polyline(route.map((pt) => [pt.lat, pt.lng]),
      { color: accent, weight: 4, dashArray: "8 8", opacity: 0.9 }).addTo(routeLayerGroup);
    info.textContent = "🧭 Ruta en línea recta (no se pudo calcular por calles).";
  };
  try {
    const coords = route.map((pt) => `${pt.lng},${pt.lat}`).join(";");
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
    if (!res.ok) throw new Error("osrm " + res.status);
    const data = await res.json();
    const found = data.routes?.[0];
    if (!found?.geometry?.coordinates?.length) throw new Error("sin ruta");
    if (token !== routeRequestToken) return;
    L.polyline(found.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      { color: accent, weight: 5, opacity: 0.95 }).addTo(routeLayerGroup);
    const km = (found.distance / 1000).toFixed(1);
    const min = Math.max(1, Math.round(found.duration / 60));
    info.textContent = `🧭 Ruta por calles: ${km} km · ~${min} min en auto (OSRM/OpenStreetMap).`;
  } catch { straight(); }
}
function renderMap(state) {
  const mission = state.missions.find((m) => m.id === $("#routeMissionSelect")?.value);
  const hints = {
    view: "👀 Toca un pin para ver el lugar. Busca lugares o usa tu ubicación.",
    place: "📍 Toca el mapa en el punto exacto del lugar de la pareja.",
    route: mission ? `🧭 Toca el mapa para agregar puntos a la ruta de “${mission.title}”.`
                    : "🧭 Primero crea o elige una misión activa.",
  };
  $("#mapHint").textContent = hints[mapMode];
  if (!leafletMap) return; // se inicializa al abrir la vista Mapa
  placeLayerGroup.clearLayers();
  for (const place of state.places) {
    if (!hasLatLng(place)) continue;
    const marker = L.marker([place.lat, place.lng], { icon: pinIcon(place.emoji) })
      .bindPopup(`<strong>${esc(place.emoji || "📍")} ${esc(place.name)}</strong>` +
        (place.note ? `<br>${esc(place.note)}` : "") +
        `<br><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}">🧭 Cómo llegar</a>`);
    marker.addTo(placeLayerGroup);
  }
  drawRoute(mission?.route || []);
}
function focusPlace(place) {
  switchView("map");
  const map = ensureMap();
  if (!map || !hasLatLng(place)) return;
  setTimeout(() => {
    map.invalidateSize();
    map.setView([place.lat, place.lng], Math.max(map.getZoom(), 15));
    renderMap(Store.state);
  }, 60);
}
async function searchPlaces(query) {
  const resultsBox = $("#searchResults");
  resultsBox.innerHTML = `<p class="muted">Buscando “${esc(query)}”…</p>`;
  try {
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=mx&q=" +
      encodeURIComponent(query + ", Monterrey, Nuevo León");
    const res = await fetch(url, { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("nominatim " + res.status);
    const results = await res.json();
    if (!results.length) {
      resultsBox.innerHTML = `<p class="muted">Sin resultados para “${esc(query)}”. Prueba con otro nombre.</p>`;
      return;
    }
    resultsBox.innerHTML = results.map((r, i) => `<article class="card">
      <h3>📍 ${esc(r.display_name.split(",").slice(0, 2).join(","))}</h3>
      <p class="muted">${esc(r.display_name)}</p>
      <div class="card-actions">
        <button class="btn small" data-search-focus="${i}">🗺️ Ver</button>
        <button class="btn small primary" data-search-save="${i}">💘 Guardar como lugar</button>
      </div></article>`).join("");
    resultsBox._results = results;
  } catch {
    resultsBox.innerHTML = `<p class="muted">⚠️ No se pudo buscar (¿sin internet?).</p>`;
  }
}
function locateMe() {
  const map = ensureMap();
  if (!map) return;
  if (!navigator.geolocation) { toast("Este dispositivo no comparte ubicación."); return; }
  toast("📍 Buscando tu ubicación…");
  navigator.geolocation.getCurrentPosition((pos) => {
    const { latitude: lat, longitude: lng, accuracy } = pos.coords;
    if (myLocationMarker) myLocationMarker.remove();
    myLocationMarker = L.layerGroup([
      L.circle([lat, lng], { radius: accuracy || 30, color: "#00e5ff", weight: 1, fillOpacity: 0.15 }),
      L.marker([lat, lng], { icon: pinIcon("🧍") }).bindPopup("Estás aquí"),
    ]).addTo(map);
    map.setView([lat, lng], Math.max(map.getZoom(), 15));
    myLocationMarker.eachLayer((l) => { if (l.openPopup) l.openPopup(); });
  }, () => toast("⚠️ No se pudo obtener tu ubicación. Revisa el permiso del navegador."),
  { enableHighAccuracy: true, timeout: 10000 });
}

/* ---------- Acciones de misiones ---------- */
function addMission(state, data) {
  const mission = Object.assign({
    id: uid(), status: "active", source: "manual", route: [], evidence: "",
    createdAt: Date.now(), placeId: "", budget: 0, deadline: "",
  }, data);
  state.missions.unshift(mission);
  recordEvent(mission.source === "random" ? "mission_random" : "mission_created",
    `Nueva misión: ${mission.title}`, mission.id);
  Store.save(); renderAll();
  return mission;
}
function generateRandomMission() {
  const state = Store.state;
  const block = activeSafeBlock(state);
  if (block) { toast(`🛡️ Horario seguro (${block.label}): no se generan misiones ahorita.`); return; }
  const pool = [...RANDOM_TEMPLATES];
  for (const bday of birthdayTemplates(state)) pool.push(bday, bday);
  const tpl = pool[Math.floor(Math.random() * pool.length)];
  const assignee = tpl.assignee || (Math.random() < 0.5 ? "me" : "partner");
  let placeId = "";
  if (tpl.usePlace && state.places.length)
    placeId = state.places[Math.floor(Math.random() * state.places.length)].id;
  const mission = addMission(state, {
    title: tpl.title, desc: tpl.desc, category: tpl.category,
    difficulty: tpl.difficulty, points: tpl.points, budget: tpl.budget,
    deadline: plusDays(tpl.days), assignee, source: "random", placeId,
  });
  toast(`🎲 Nueva misión para ${nameOf(state, assignee)}: ${mission.title}`);
}
function completeWithEvidence(missionId, file) {
  const state = Store.state;
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission || !file) return;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const max = 900;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    mission.evidence = canvas.toDataURL("image/jpeg", 0.8);
    mission.status = "pending";
    recordEvent("evidence_uploaded", `Evidencia subida para: ${mission.title}`, mission.id);
    Store.save(); renderAll();
    toast("📸 Evidencia enviada. Falta que tu pareja la apruebe.");
  };
  img.onerror = () => toast("⚠️ No se pudo leer la foto.");
  img.src = url;
}
function approveMission(missionId) {
  const state = Store.state;
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission || mission.status !== "pending") return;
  const before = levelInfo(state.xp).level;
  mission.status = "done";
  mission.completedAt = Date.now();
  state.points += mission.points;
  state.xp += mission.points;
  recordEvent("mission_approved", `Misión aprobada: ${mission.title} (+${mission.points} ⭐)`, mission.id);
  state.history.unshift({
    id: uid(), at: Date.now(), title: `✅ ${mission.title}`,
    detail: `${nameOf(state, mission.assignee)} ganó ${mission.points} ⭐`,
    evidence: mission.evidence,
  });
  Store.save(); renderAll();
  const after = levelInfo(state.xp).level;
  toast(after > before ? `🎉 ¡Nivel ${after}! +${mission.points} ⭐` : `✅ Misión aprobada: +${mission.points} ⭐`);
}
function rejectMission(missionId) {
  const state = Store.state;
  const mission = state.missions.find((m) => m.id === missionId);
  if (!mission) return;
  mission.status = "active";
  mission.evidence = "";
  recordEvent("mission_rejected", `Evidencia rechazada: ${mission.title}`, mission.id);
  Store.save(); renderAll();
  toast("↩️ Evidencia rechazada; la misión sigue activa.");
}

/* ---------- Formularios ---------- */
function openMissionDialog(mission) {
  const state = Store.state;
  $("#missionDialogTitle").textContent = mission ? "Editar misión" : "Nueva misión";
  $("#mfId").value = mission?.id || "";
  $("#mfTitle").value = mission?.title || "";
  $("#mfDesc").value = mission?.desc || "";
  $("#mfCategory").value = mission?.category || "Detalle";
  $("#mfDifficulty").value = String(mission?.difficulty || 1);
  $("#mfPoints").value = mission?.points || 50;
  $("#mfBudget").value = mission?.budget || 0;
  $("#mfDeadline").value = mission?.deadline || plusDays(3);
  const legacyAssignee = mission?.assignee &&
    !["me", "partner", "both"].includes(mission.assignee) ? mission.assignee : "";
  $("#mfAssignee").innerHTML =
    `<option value="me">${esc(myName())} (yo)</option>
     <option value="partner">${esc(partnerName() || "Tu pareja")}</option>
     <option value="both">Ambos</option>` +
    (legacyAssignee ? `<option value="${esc(legacyAssignee)}">${esc(legacyAssignee)}</option>` : "");
  $("#mfAssignee").value = mission?.assignee || "partner";
  $("#mfPlace").innerHTML = `<option value="">Sin lugar</option>` +
    state.places.map((p) => `<option value="${p.id}">${esc(p.emoji || "📍")} ${esc(p.name)}</option>`).join("");
  $("#mfPlace").value = mission?.placeId || "";
  $("#missionDialog").showModal();
}
function switchView(name) {
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (name === "map") {
    const map = ensureMap();
    if (map) setTimeout(() => { map.invalidateSize(); renderMap(Store.state); }, 60);
  }
}

function wire() {
  $$(".tab").forEach((t) => t.addEventListener("click", () => switchView(t.dataset.view)));
  $$("[data-theme-btn]").forEach((b) => b.addEventListener("click", () => {
    Store.state.profile.theme = b.dataset.themeBtn;
    Store.save(); renderHeader(Store.state); if (leafletMap) renderMap(Store.state);
  }));
  $$("#missionFilters .chip").forEach((c) => c.addEventListener("click", () => {
    missionFilter = c.dataset.filter;
    $$("#missionFilters .chip").forEach((x) => x.classList.toggle("active", x === c));
    renderMissions(Store.state);
  }));
  $("#randomMissionBtn").addEventListener("click", generateRandomMission);
  $("#newMissionBtn").addEventListener("click", () => openMissionDialog(null));
  $("#missionForm").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const state = Store.state;
      const data = {
        title: $("#mfTitle").value.trim(), desc: $("#mfDesc").value.trim(),
        category: $("#mfCategory").value, difficulty: Number($("#mfDifficulty").value),
        points: Math.max(1, Number($("#mfPoints").value) || 1),
        budget: Math.max(0, Number($("#mfBudget").value) || 0),
        deadline: $("#mfDeadline").value, assignee: $("#mfAssignee").value,
        placeId: $("#mfPlace").value,
      };
      if (!data.title) { toast("Escribe un título para la misión."); $("#mfTitle").focus(); return; }
      const id = $("#mfId").value;
      if (id) {
        const existing = state.missions.find((m) => m.id === id);
        if (!existing) { toast("No se encontró la misión que intentas editar."); return; }
        Object.assign(existing, data);
        recordEvent("mission_edited", `Misión editada: ${data.title}`, existing.id);
        Store.save(); renderAll(); toast("✏️ Misión actualizada.");
      } else {
        addMission(state, data);
        const block = activeSafeBlock(state);
        toast(block ? `🎯 Misión creada (ojo: están en horario seguro: ${block.label}).` : "🎯 Misión creada.");
      }
      $("#missionDialog").close();
    } catch (error) {
      console.error("Error al guardar misión:", error);
      toast("⚠️ No se pudo guardar la misión. Revisa el almacenamiento del dispositivo.");
    }
  });

  document.addEventListener("click", (e) => {
    const state = Store.state;
    const actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      const { act, id } = actBtn.dataset;
      const mission = state.missions.find((m) => m.id === id);
      if (act === "complete") { evidenceMissionId = id; $("#evidenceInput").click(); }
      if (act === "approve") approveMission(id);
      if (act === "reject") rejectMission(id);
      if (act === "edit" && mission) openMissionDialog(mission);
      if (act === "delete" && mission && confirm(`¿Borrar la misión “${mission.title}”?`)) {
        recordEvent("mission_deleted", `Misión borrada: ${mission.title}`, id);
        state.missions = state.missions.filter((m) => m.id !== id);
        Store.save(); renderAll(); toast("🗑️ Misión borrada.");
      }
      if (act === "showroute") {
        $("#routeMissionSelect").value = id;
        switchView("map");
        renderMap(state);
        const route = mission?.route || [];
        if (leafletMap && route.length)
          leafletMap.fitBounds(route.map((pt) => [pt.lat, pt.lng]), { padding: [30, 30] });
      }
      return;
    }
    const rewardBtn = e.target.closest("[data-reward]");
    if (rewardBtn) {
      const reward = state.rewards.find((r) => r.id === rewardBtn.dataset.reward);
      if (reward && state.points >= reward.cost && confirm(`¿Canjear “${reward.title}” por ${reward.cost} ⭐?`)) {
        state.points -= reward.cost;
        recordEvent("reward_redeemed", `Recompensa canjeada: ${reward.title} (-${reward.cost} ⭐)`);
        state.history.unshift({ id: uid(), at: Date.now(),
          title: `🎁 Canje: ${reward.title}`, detail: `-${reward.cost} ⭐`, evidence: "" });
        Store.save(); renderAll(); toast("🎁 ¡Recompensa canjeada!");
      }
      return;
    }
    const rewardDel = e.target.closest("[data-reward-delete]");
    if (rewardDel) {
      state.rewards = state.rewards.filter((r) => r.id !== rewardDel.dataset.rewardDelete);
      Store.save(); renderAll(); return;
    }
    const placeDel = e.target.closest("[data-place-delete]");
    if (placeDel) {
      state.places = state.places.filter((p) => p.id !== placeDel.dataset.placeDelete);
      Store.save(); renderAll(); toast("🗑️ Lugar borrado."); return;
    }
    const safeDel = e.target.closest("[data-safe-delete]");
    if (safeDel) {
      state.safeBlocks = state.safeBlocks.filter((b) => b.id !== safeDel.dataset.safeDelete);
      Store.save(); renderAll(); return;
    }
    const placeFocus = e.target.closest("[data-place-focus]");
    if (placeFocus) {
      const place = placeById(state, placeFocus.dataset.placeFocus);
      if (place) focusPlace(place);
      return;
    }
    const searchBtn = e.target.closest("[data-search-focus],[data-search-save]");
    if (searchBtn) {
      const results = $("#searchResults")._results || [];
      const idx = Number(searchBtn.dataset.searchFocus ?? searchBtn.dataset.searchSave);
      const r = results[idx];
      if (!r) return;
      const point = { lat: Number(r.lat), lng: Number(r.lon) };
      const map = ensureMap();
      if (map) {
        if (searchMarker) searchMarker.remove();
        searchMarker = L.marker([point.lat, point.lng], { icon: pinIcon("🔎") })
          .addTo(map).bindPopup(esc(r.display_name.split(",").slice(0, 2).join(","))).openPopup();
        map.setView([point.lat, point.lng], 16);
      }
      if (searchBtn.dataset.searchSave !== undefined) {
        pendingPlacePoint = point;
        $("#pfLat").value = String(point.lat);
        $("#pfLng").value = String(point.lng);
        $("#pfName").value = r.display_name.split(",")[0];
        $("#pfNote").value = "";
        $("#placeDialog").showModal();
      }
    }
  });

  $("#evidenceInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file && evidenceMissionId) completeWithEvidence(evidenceMissionId, file);
    e.target.value = "";
    evidenceMissionId = null;
  });

  /* Mapa */
  $$(".mode-btn").forEach((b) => b.addEventListener("click", () => {
    mapMode = b.dataset.mapMode;
    $$(".mode-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderMap(Store.state);
  }));
  $("#routeMissionSelect").addEventListener("change", () => renderMap(Store.state));
  $("#placeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const name = $("#pfName").value.trim();
      const lat = Number($("#pfLat").value);
      const lng = Number($("#pfLng").value);
      if (!name) { toast("Escribe un nombre para el lugar."); $("#pfName").focus(); return; }
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || $("#pfLat").value === "" || $("#pfLng").value === "") {
        toast("Primero selecciona un punto en el mapa o guarda un resultado de búsqueda.");
        return;
      }
      Store.state.places.push({ id: uid(), name, note: $("#pfNote").value.trim(), lat, lng, emoji: "💘" });
      recordEvent("place_added", `Nuevo lugar: ${name}`);
      pendingPlacePoint = null;
      $("#pfLat").value = ""; $("#pfLng").value = "";
      Store.save(); renderAll(); toast("📍 Lugar guardado correctamente.");
      $("#placeDialog").close();
    } catch (error) {
      console.error("Error al guardar lugar:", error);
      toast("⚠️ No se pudo guardar el lugar. Revisa el almacenamiento del dispositivo.");
    }
  });
  $("#undoRouteBtn").addEventListener("click", () => {
    const mission = Store.state.missions.find((m) => m.id === $("#routeMissionSelect").value);
    if (mission?.route?.length) { mission.route.pop(); Store.save(); renderMap(Store.state); }
  });
  $("#clearRouteBtn").addEventListener("click", () => {
    const mission = Store.state.missions.find((m) => m.id === $("#routeMissionSelect").value);
    if (mission) { mission.route = []; Store.save(); renderMap(Store.state); toast("🧭 Ruta borrada."); }
  });

  $("#placeSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("#placeSearchInput").value.trim();
    if (q) searchPlaces(q);
  });
  $("#locateBtn").addEventListener("click", locateMe);

  /* Cuenta Google / sala compartida */
  $("#googleSignInBtn").addEventListener("click", () => Sync.signIn());
  $("#syncNowBtn").addEventListener("click", async () => {
    if (!Sync.user) { toast("Primero entra con Google."); return; }
    Sync.dirty = true;
    await Sync.pushNow(true);
    toast(Sync.mode === "cloud" ? "☁️ Sincronizado." : "⚠️ Revisa el estado de sincronización.");
  });
  $("#googleSignOutBtn").addEventListener("click", async () => {
    await Sync.signOut();
    toast("👋 Sesión cerrada. Tus datos quedan en este dispositivo.");
  });
  $("#roomSyncToggle").addEventListener("change", (e) => Sync.setRoomEnabled(e.target.checked));
  const notifBtn = $("#enableNotificationsBtn");
  if (notifBtn) notifBtn.addEventListener("click", () => Notifications.enable());
  $("#joinRoomBtn").addEventListener("click", async () => {
    const btn = $("#joinRoomBtn");
    btn.disabled = true;
    try { await Sync.joinRoom($("#joinRoomInput").value); }
    finally { btn.disabled = false; }
  });
  const checkBtn = $("#checkConnectionBtn");
  if (checkBtn) checkBtn.addEventListener("click", () => Sync.checkConnection());

  /* Recompensas */
  $("#newRewardBtn").addEventListener("click", () => $("#rewardDialog").showModal());
  $("#rewardForm").addEventListener("submit", (e) => {
    e.preventDefault();
    Store.state.rewards.push({ id: uid(), title: $("#rfTitle").value.trim(),
      cost: Math.max(1, Number($("#rfCost").value) || 1) });
    recordEvent("reward_created", `Nueva recompensa: ${$("#rfTitle").value.trim()}`);
    Store.save(); renderAll(); toast("🎁 Recompensa agregada.");
    $("#rewardDialog").close();
  });

  /* Pareja / ajustes */
  $("#myBirthday").addEventListener("change", () => {
    Store.state.profile.myBirthday = $("#myBirthday").value;
    Store.save(); renderAll();
    Sync.refreshMemberProfile();
  });
  $("#copyRoomBtn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(Store.state.profile.roomCode); toast("📋 Código copiado."); }
    catch { toast("Código: " + Store.state.profile.roomCode); }
  });
  $("#newRoomBtn").addEventListener("click", () => {
    Store.state.profile.roomCode = makeRoomCode();
    Sync.adoptNextRoomState = false;
    Sync.memberRegisteredFor = "";
    Sync.members = {};
    Store.saveLocal(); renderAll(); toast("🔑 Nuevo código de sala.");
    if (Sync.roomEnabled && Sync.user) {
      Sync.roomBlocked = false;
      Sync.members = {};
      Sync.memberRegisteredFor = "";
      if (Sync.unsubRoom) { Sync.unsubRoom(); Sync.unsubRoom = null; }
      Sync.roomCodeListening = "";
      Sync.connectRoom(Store.state.profile.roomCode, { adopt: false });
    }
  });
  $("#exportBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(Store.state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "couple-missions-datos.json";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("⬇️ Datos exportados. Pásale el archivo a tu pareja.");
  });
  $("#importInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.profile || !Array.isArray(data.missions)) throw new Error("formato");
      Store.replace(data);
      renderAll();
      toast("⬆️ Datos importados.");
    } catch { toast("⚠️ Ese archivo no es un respaldo válido."); }
    e.target.value = "";
  });
  $("#resetBtn").addEventListener("click", () => {
    if (confirm("¿Restablecer todo y empezar de cero? Se pierde el progreso actual.")) {
      Store.reset(); renderAll(); toast("♻️ App restablecida, lista para empezar de cero.");
    }
  });

  /* Horario seguro */
  const daysWrap = $("#safeDays");
  daysWrap.innerHTML = DAY_NAMES.map((name, i) =>
    `<button type="button" class="day-chip${i >= 1 && i <= 5 ? " active" : ""}" data-day="${i}">${name}</button>`).join("");
  daysWrap.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-day]");
    if (chip) chip.classList.toggle("active");
  });
  $("#safeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const days = $$("#safeDays .day-chip.active").map((c) => Number(c.dataset.day));
    if (!days.length) { toast("Elige al menos un día."); return; }
    Store.state.safeBlocks.push({
      id: uid(), label: $("#safeLabel").value.trim() || "Horario seguro",
      days, start: $("#safeStart").value, end: $("#safeEnd").value,
    });
    Store.save(); renderAll(); toast("🛡️ Horario seguro agregado.");
    e.target.reset();
  });

  $$("[data-close]").forEach((b) => b.addEventListener("click", () =>
    b.closest("dialog").close()));
}

/* ---------- Notificaciones push (FCM) ----------
   Requiere: clave pública VAPID en firebase-config.js (window.VAPID_PUBLIC_KEY),
   permiso del navegador y backend desplegado (functions/) que envíe el push.
   Sin clave o sin permiso, la app funciona igual, solo sin notificaciones. */
const Notifications = {
  messaging: null,
  token: "",
  supported() {
    return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
  },
  status(msg) { const el = $("#notifStatus"); if (el) el.textContent = msg; },
  initStatus() {
    if (!this.supported()) {
      this.status("🔕 Este navegador no soporta notificaciones push. En iPhone hay que instalar la app en la pantalla de inicio (iOS 16.4+).");
      return;
    }
    if (!window.VAPID_PUBLIC_KEY) {
      this.status("🔕 Notificaciones aún no configuradas: falta pegar la clave pública VAPID en firebase-config.js (ver docs/NOTIFICACIONES.md).");
      return;
    }
    if (Notification.permission === "granted")
      this.status("🔔 Notificaciones activadas en este dispositivo.");
    else if (Notification.permission === "denied")
      this.status("🔕 Permiso de notificaciones bloqueado en el navegador. Actívalo en los ajustes del sitio para recibir avisos.");
    else
      this.status("🔔 Activa las notificaciones para enterarte de misiones nuevas aunque la app esté cerrada.");
  },
  async tokenHash(token) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
  },
  async getMessaging() {
    if (this.messaging) return this.messaging;
    const ready = await Sync.init();
Notifications.initStatus();
    if (!ready || !Sync.fb) throw new Error("Firebase no cargó");
    const msgMod = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging.js");
    if (!(await msgMod.isSupported())) throw new Error("messaging-no-soportado");
    this.messaging = msgMod.getMessaging(Sync.fb.app);
    msgMod.onMessage(this.messaging, (payload) => {
      const title = payload.notification?.title || payload.data?.title || "💘 Couple Missions";
      const body = payload.notification?.body || payload.data?.body || "";
      toast(title + (body ? " — " + body : ""));
    });
    return this.messaging;
  },
  async saveToken(token) {
    if (!Sync.user || !Sync.fb || !token) return;
    const { dbMod } = Sync.fb;
    const id = await this.tokenHash(token);
    await dbMod.setDoc(
      dbMod.doc(Sync.fb.db, "usuarios", Sync.user.uid, "tokens", id),
      { token, uid: Sync.user.uid, platform: navigator.userAgent.slice(0, 180),
        roomCode: Sync.roomEnabled ? Store.state.profile.roomCode : "",
        clientId: CLIENT_ID, updatedAt: dbMod.serverTimestamp() },
      { merge: true });
  },
  async fetchAndSaveToken() {
    const messaging = await this.getMessaging();
    const msgMod = await import("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging.js");
    const registration = await navigator.serviceWorker.ready;
    const token = await msgMod.getToken(messaging, {
      vapidKey: window.VAPID_PUBLIC_KEY, serviceWorkerRegistration: registration,
    });
    if (!token) throw new Error("sin-token");
    this.token = token;
    await this.saveToken(token);
    return token;
  },
  /* Con permiso ya concedido: refresca/guarda el token sin pedir nada. */
  async refreshToken() {
    try {
      if (!this.supported() || !window.VAPID_PUBLIC_KEY) { this.initStatus(); return; }
      if (Notification.permission !== "granted" || !Sync.user) { this.initStatus(); return; }
      await this.fetchAndSaveToken();
      this.status("🔔 Notificaciones activadas en este dispositivo.");
    } catch (e) {
      console.warn("FCM refresh", e);
      this.status("⚠️ No se pudo registrar este dispositivo para notificaciones (" + (e.code || e.message || "error") + ").");
    }
  },
  /* Solo desde gesto del usuario (botón). */
  async enable() {
    const btn = $("#enableNotificationsBtn");
    if (btn) btn.disabled = true;
    try {
      if (!this.supported()) {
        this.status("🔕 Este navegador no soporta notificaciones push. En iPhone instala la app en pantalla de inicio (iOS 16.4+).");
        return;
      }
      if (!window.VAPID_PUBLIC_KEY) {
        this.status("🔕 Falta la clave pública VAPID en firebase-config.js. Genera el par en Firebase Console → Cloud Messaging → Web Push certificates (docs/NOTIFICACIONES.md).");
        toast("🔕 Falta configurar la clave VAPID.");
        return;
      }
      if (!Sync.user) {
        this.status("🔐 Primero entra con Google: el token se guarda ligado a tu cuenta y tu sala.");
        toast("🔐 Primero entra con Google.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        this.status("🔕 Permiso no concedido. Puedes activarlo después en los ajustes del sitio en tu navegador.");
        return;
      }
      await this.fetchAndSaveToken();
      this.status("🔔 ¡Listo! Este dispositivo recibirá notificaciones de tu pareja.");
      toast("🔔 Notificaciones activadas.");
    } catch (e) {
      console.warn("FCM enable", e);
      this.status("⚠️ No se pudieron activar las notificaciones (" + (e.code || e.message || "error") + "). Revisa docs/NOTIFICACIONES.md.");
    } finally { if (btn) btn.disabled = false; }
  },
};

/* ---------- PWA ---------- */
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  $("#installBtn").classList.remove("hidden");
});
$("#installBtn").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  $("#installBtn").classList.add("hidden");
});
if ("serviceWorker" in navigator) {
  let reloadingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloadingForUpdate) return;
    reloadingForUpdate = true;
    window.location.reload(); // llega la versión nueva sin quedarse en la vieja
  });
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("sw.js")
      .then((reg) => reg.update())
      .catch(() => {}));
}

/* ---------- Inicio ---------- */
Store.load();
wire();
renderAll();
renderAccount();
Sync.init();
setInterval(() => renderHeader(Store.state), 60000); // refresca horario seguro
