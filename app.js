"use strict";
/* Couple Missions — PWA de misiones para pareja.
   Mapa real: Leaflet + OpenStreetMap (+ OSRM para rutas por calles y
   Nominatim para buscar lugares). Cuenta/sincronización: Firebase Auth
   (Google) + Firestore, reutilizando el proyecto Firebase existente de
   Antonio (ver firebase-config.js y docs/ONLINE.md). Sin sesión, todo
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

/* ---------- Datos de ejemplo ---------- */
function seedState() {
  return {
    version: 1,
    profile: {
      me: "Antonio", partner: "Zuri", theme: "vice",
      partnerBirthday: "2027-04-01",
      roomCode: makeRoomCode(),
    },
    points: 120, xp: 120,
    missions: [
      { id: uid(), title: "Llevarle sus glorias favoritas", desc: "Sorpréndela con glorias de dulce de leche, sin que lo pida.",
        category: "Detalle", difficulty: 1, points: 40, budget: 80, deadline: plusDays(3),
        assignee: "me", status: "active", source: "manual", placeId: "", route: [], evidence: "", createdAt: Date.now() },
      { id: uid(), title: "Foto espontánea en el Paseo Santa Lucía", desc: "Caminen por el canal y tómense una foto juntos sin posar demasiado.",
        category: "Foto", difficulty: 1, points: 50, budget: 0, deadline: plusDays(6),
        assignee: "partner", status: "active", source: "manual", placeId: "place-santalucia",
        route: [{ lat: 25.6694, lng: -100.3096 }, { lat: 25.6725, lng: -100.2970 }, { lat: 25.6768, lng: -100.2855 }], evidence: "", createdAt: Date.now() },
      { id: uid(), title: "Chocolates sorpresa", desc: "Cómprale chocolates y déjalos donde los encuentre al despertar.",
        category: "Compras", difficulty: 1, points: 45, budget: 150, deadline: plusDays(4),
        assignee: "me", status: "active", source: "random", placeId: "", route: [], evidence: "", createdAt: Date.now() },
    ],
    places: [
      { id: "place-fundidora", name: "Parque Fundidora", note: "Paseo y fotos", lat: 25.6785, lng: -100.2837, emoji: "🏭" },
      { id: "place-santalucia", name: "Paseo Santa Lucía", note: "Caminar junto al canal", lat: 25.6725, lng: -100.2970, emoji: "🚤" },
      { id: "place-macroplaza", name: "Macroplaza", note: "Centro de Monterrey", lat: 25.6694, lng: -100.3096, emoji: "🏛️" },
      { id: "place-barrio", name: "Barrio Antiguo", note: "Cafés y callejones", lat: 25.6648, lng: -100.3068, emoji: "☕" },
      { id: "place-tolteca", name: "Tolteca, Guadalupe", note: "Cerca de casa", lat: 25.6675, lng: -100.2386, emoji: "🏠" },
    ],
    rewards: [
      { id: uid(), title: "🎬 Noche de película elegida por ti", cost: 150 },
      { id: uid(), title: "🍦 Helado para los dos", cost: 100 },
      { id: uid(), title: "💆 Masaje de 20 minutos", cost: 250 },
      { id: uid(), title: "🍽️ Cena sorpresa (la elige quien canjea)", cost: 500 },
      { id: uid(), title: "🧺 Día de picnic completo", cost: 800 },
    ],
    history: [],
    safeBlocks: [
      { id: uid(), label: "Trabajo", days: [1, 2, 3, 4, 5, 6], start: "07:00", end: "15:00" },
      { id: uid(), label: "Dormir", days: [0, 1, 2, 3, 4, 5, 6], start: "23:30", end: "06:30" },
    ],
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
function normalizeState(state) {
  const base = seedState();
  const s = (state && typeof state === "object") ? state : base;
  s.profile = Object.assign({}, base.profile, s.profile || {});
  for (const key of ["missions", "places", "rewards", "history", "safeBlocks"])
    if (!Array.isArray(s[key])) s[key] = base[key];
  if (!Number.isFinite(s.points)) s.points = 0;
  if (!Number.isFinite(s.xp)) s.xp = 0;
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
  save() { this.saveLocal(); Sync.push(); },
  replace(next) { this.state = normalizeState(next); this.save(); },
  reset() { this.state = seedState(); this.save(); },
};

/* Firebase Auth (Google) + Firestore.
   - Cuenta personal: listas/{uid} campo `juego` (merge; no toca los demás
     campos que usa la otra app de Antonio en esa colección).
   - Sala compartida (opcional): salas/{roomCode} campo `juego`. Si las
     reglas lo impiden (permission-denied), se avisa y se sigue solo con
     la cuenta personal.
   Sin sesión, todo queda en local. */
const Sync = {
  mode: "local", // local | connecting | cloud | error
  user: null,
  fb: null, // módulos cargados dinámicamente
  unsubPersonal: null,
  unsubRoom: null,
  pushTimer: null,
  lastPushedJSON: "",
  applyingRemote: false,
  roomEnabled: false,
  roomBlocked: false,
  statusMsg: "📴 Sin sesión: modo local en este dispositivo.",

  prefs() {
    try { return JSON.parse(localStorage.getItem(SYNC_PREFS_KEY)) || {}; }
    catch { return {}; }
  },
  savePrefs() {
    try {
      localStorage.setItem(SYNC_PREFS_KEY, JSON.stringify({ roomEnabled: this.roomEnabled }));
    } catch {}
  },
  setStatus(msg, mode) {
    this.statusMsg = msg;
    if (mode) this.mode = mode;
    const el = $("#cloudStatus");
    if (el) el.textContent = msg;
    const legacy = $("#syncStatus");
    if (legacy) legacy.textContent = msg;
  },
  stateForCloud() {
    const state = Store.state;
    let json = JSON.stringify(state);
    let stripped = false;
    if (json.length > 900000) { // límite de documento Firestore: 1 MiB
      const clone = JSON.parse(json);
      for (const m of clone.missions) if (m.evidence) m.evidence = "";
      for (const h of clone.history) if (h.evidence) h.evidence = "";
      json = JSON.stringify(clone);
      stripped = true;
    }
    return { data: JSON.parse(json), json, stripped };
  },
  async init() {
    this.roomEnabled = Boolean(this.prefs().roomEnabled);
    const toggle = $("#roomSyncToggle");
    if (toggle) toggle.checked = this.roomEnabled;
    if (!window.FIREBASE_CONFIG?.apiKey) {
      this.setStatus("📴 Firebase no configurado: modo local.", "local");
      return;
    }
    try {
      const base = "https://www.gstatic.com/firebasejs/10.12.5/";
      const [appMod, authMod, dbMod] = await Promise.all([
        import(base + "firebase-app.js"),
        import(base + "firebase-auth.js"),
        import(base + "firebase-firestore.js"),
      ]);
      const app = appMod.initializeApp(window.FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      const db = dbMod.getFirestore(app);
      this.fb = { appMod, authMod, dbMod, app, auth, db };
      try { await authMod.getRedirectResult(auth); } catch (e) { this.authError(e); }
      authMod.onAuthStateChanged(auth, (user) => this.onUser(user));
    } catch (e) {
      console.warn("Firebase no cargó", e);
      this.setStatus("⚠️ No se pudo cargar Firebase (¿sin internet?). Modo local por ahora.", "error");
    }
  },
  authError(e) {
    const code = e?.code || "";
    if (code === "auth/unauthorized-domain")
      this.setStatus("⚠️ Este dominio no está autorizado en Firebase Auth. Agrégalo en la consola de Firebase → Authentication → Settings → Authorized domains. Mientras tanto, modo local.", "error");
    else if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request")
      this.setStatus("Inicio de sesión cancelado. Sigues en modo local.", "local");
    else
      this.setStatus("⚠️ No se pudo iniciar sesión (" + (code || "error") + "). Sigues en modo local.", "error");
  },
  async signIn() {
    if (!this.fb) { toast("Firebase aún no carga; revisa tu conexión."); return; }
    const { authMod, auth } = this.fb;
    const provider = new authMod.GoogleAuthProvider();
    this.setStatus("🔐 Abriendo inicio de sesión con Google…", "connecting");
    try {
      await authMod.signInWithPopup(auth, provider);
    } catch (e) {
      const code = e?.code || "";
      if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment",
           "auth/web-storage-unsupported"].includes(code)) {
        try { await authMod.signInWithRedirect(auth, provider); }
        catch (e2) { this.authError(e2); }
      } else this.authError(e);
    }
  },
  async signOut() {
    if (!this.fb) return;
    this.stopListeners();
    await this.fb.authMod.signOut(this.fb.auth);
  },
  stopListeners() {
    if (this.unsubPersonal) { this.unsubPersonal(); this.unsubPersonal = null; }
    if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
  },
  onUser(user) {
    this.user = user;
    this.stopListeners();
    this.roomBlocked = false;
    renderAccount();
    if (!user) {
      this.setStatus("📴 Sin sesión: modo local en este dispositivo.", "local");
      return;
    }
    this.setStatus("☁️ Conectado como " + (user.email || user.displayName || "tu cuenta") + ". Sincronizando…", "connecting");
    this.listenPersonal();
    if (this.roomEnabled) this.listenRoom();
  },
  personalRef() {
    return this.fb.dbMod.doc(this.fb.db, "listas", this.user.uid);
  },
  roomRef() {
    return this.fb.dbMod.doc(this.fb.db, "salas", Store.state.profile.roomCode);
  },
  listenPersonal() {
    const { dbMod } = this.fb;
    if (this.unsubPersonal) this.unsubPersonal();
    let first = true;
    this.unsubPersonal = dbMod.onSnapshot(this.personalRef(), (snap) => {
      const juego = snap.exists() ? snap.data()?.juego : null;
      if (juego && !(this.roomEnabled && !this.roomBlocked)) {
        // Con sala compartida activa, la sala manda; la cuenta es respaldo.
        this.applyRemote(juego);
        this.setStatus("☁️ Sincronizado con tu cuenta de Google (PC y teléfono ven lo mismo).", "cloud");
      } else if (!juego && first) {
        // Primer inicio: subir el estado local a la nube.
        this.pushNow(true);
        this.setStatus("☁️ Tu progreso local se subió a tu cuenta de Google.", "cloud");
      }
      first = false;
    }, (e) => {
      console.warn("Firestore personal", e);
      this.setStatus("⚠️ No se pudo sincronizar tu cuenta (" + (e.code || "error") + "). Tus datos siguen guardados en este dispositivo.", "error");
    });
  },
  listenRoom() {
    if (!this.user || this.roomBlocked) return;
    const { dbMod } = this.fb;
    if (this.unsubRoom) this.unsubRoom();
    let first = true;
    this.unsubRoom = dbMod.onSnapshot(this.roomRef(), (snap) => {
      const juego = snap.exists() ? snap.data()?.juego : null;
      if (juego) {
        this.applyRemote(juego);
        this.setStatus("💘 Sala compartida activa (" + Store.state.profile.roomCode + "): tú y tu pareja ven lo mismo.", "cloud");
      } else if (first) {
        this.pushNow(true);
        this.setStatus("💘 Sala compartida creada (" + Store.state.profile.roomCode + "). Comparte el código con tu pareja.", "cloud");
      }
      first = false;
    }, (e) => {
      console.warn("Firestore sala", e);
      if (e.code === "permission-denied") {
        this.roomBlocked = true;
        this.listenPersonal(); // ahora sí aplicar el estado de la cuenta personal
        this.setStatus("⚠️ Las reglas de Firebase no permiten la sala compartida (salas/{código}). Sigues sincronizando tu cuenta personal; para la sala hay que ajustar las reglas (ver docs/ONLINE.md).", "cloud");
        toast("⚠️ Sala compartida bloqueada por reglas de Firebase; tu cuenta sí sincroniza.");
      } else {
        this.setStatus("⚠️ Error en la sala compartida (" + (e.code || "error") + "). Tu cuenta personal sigue sincronizando.", "cloud");
      }
    });
  },
  applyRemote(juego) {
    const json = JSON.stringify(juego);
    if (json === this.lastPushedJSON || json === JSON.stringify(Store.state)) return;
    this.applyingRemote = true;
    Store.state = normalizeState(juego);
    Store.saveLocal();
    this.lastPushedJSON = JSON.stringify(Store.state);
    renderAll();
    this.applyingRemote = false;
  },
  push() {
    if (!this.user || !this.fb || this.applyingRemote) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.pushNow(false), 800);
  },
  async pushNow(force) {
    if (!this.user || !this.fb) return;
    const { data, json, stripped } = this.stateForCloud();
    if (!force && json === this.lastPushedJSON) return;
    this.lastPushedJSON = json;
    const { dbMod } = this.fb;
    const payload = {
      juego: data,
      juegoActualizadoEn: dbMod.serverTimestamp(),
      juegoActualizadoPor: this.user.uid,
    };
    try {
      await dbMod.setDoc(this.personalRef(), payload, { merge: true });
      if (stripped)
        this.setStatus("☁️ Sincronizado. Ojo: las fotos de evidencia son muy pesadas para Firestore y no se subieron; quedan en este dispositivo.", "cloud");
    } catch (e) {
      console.warn("Firestore push personal", e);
      this.lastPushedJSON = "";
      this.setStatus("⚠️ No se pudo subir tu progreso (" + (e.code || "error") + "). Sigue guardado en este dispositivo.", "error");
      return;
    }
    if (this.roomEnabled && !this.roomBlocked) {
      try {
        await dbMod.setDoc(this.roomRef(), payload, { merge: true });
      } catch (e) {
        if (e.code === "permission-denied") {
          this.roomBlocked = true;
          this.setStatus("⚠️ Las reglas de Firebase no permiten escribir la sala compartida. Tu cuenta personal sí está sincronizada (ver docs/ONLINE.md para las reglas).", "cloud");
        } else console.warn("Firestore push sala", e);
      }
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
    if (enabled) { this.listenRoom(); } // si la sala ya tiene estado, se adopta; si no, se crea con el local
    else {
      if (this.unsubRoom) { this.unsubRoom(); this.unsubRoom = null; }
      this.setStatus("☁️ Sala compartida desactivada. Solo sincroniza tu cuenta personal.", "cloud");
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
  { title: "Cita corta sorpresa", desc: "Invítala a algo de 1 hora: helado, paseo, mirador. Tú organizas todo.",
    category: "Cita", difficulty: 2, points: 100, budget: 300, days: 5 },
  { title: "Compra algo que mencionó que quería", desc: "Recuerda algo que haya dicho que le gusta y consíguelo.",
    category: "Compras", difficulty: 2, points: 90, budget: 400, days: 5 },
  { title: "Foto en un lugar de la pareja", desc: "Ve a uno de sus lugares marcados en el mapa y tómense una foto ahí.",
    category: "Foto", difficulty: 2, points: 70, budget: 0, days: 4, usePlace: true },
  { title: "Desayuno sorpresa", desc: "Prepárale o llévale desayuno sin avisar.",
    category: "Comida", difficulty: 2, points: 80, budget: 200, days: 4 },
  { title: "Playlist para ella/él", desc: "Arma una playlist de 10 canciones que te recuerden a tu pareja y compártela.",
    category: "Detalle", difficulty: 1, points: 40, budget: 0, days: 3 },
  { title: "Misión épica: día completo planeado", desc: "Planea un día entero: comida, paseo y cierre bonito. Presupuesto libre pero con plan.",
    category: "Cita", difficulty: 5, points: 300, budget: 1000, days: 10 },
];
function birthdayTemplate(state) {
  const b = state.profile.partnerBirthday;
  if (!b) return null;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const bd = new Date(b + "T00:00:00");
  let next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate());
  if (next < now) next = new Date(now.getFullYear() + 1, bd.getMonth(), bd.getDate());
  const daysLeft = Math.round((next - now) / 86400000);
  if (daysLeft > 45) return null;
  return {
    title: `🎂 Cumpleaños de ${state.profile.partner} en ${daysLeft} días: regalo mínimo $1,000`,
    desc: "Compra el regalo de cumpleaños con presupuesto mínimo de $1,000 MXN. No lo dejes al último día.",
    category: "Cumpleaños", difficulty: 3, points: 250, budget: 1000,
    days: Math.max(daysLeft - 1, 1),
  };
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
function nameOf(state, who) { return who === "partner" ? state.profile.partner : state.profile.me; }
function placeById(state, id) { return state.places.find((p) => p.id === id); }

function renderHeader(state) {
  document.documentElement.dataset.theme = state.profile.theme;
  $$("[data-theme-btn]").forEach((b) =>
    b.classList.toggle("active", b.dataset.themeBtn === state.profile.theme));
  $("#coupleNames").textContent = `${state.profile.me} ♥ ${state.profile.partner}`;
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
  return `<article class="card">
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
}
function renderPlaces(state) {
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
  $("#meName").value = state.profile.me;
  $("#partnerName").value = state.profile.partner;
  $("#partnerBirthday").value = state.profile.partnerBirthday || "";
  $("#roomCode").textContent = state.profile.roomCode;
  $("#syncStatus").textContent = Sync.statusMsg;
  const toggle = $("#roomSyncToggle");
  if (toggle) toggle.checked = Sync.roomEnabled;
}
function renderAccount() {
  const user = Sync.user;
  $("#signedOutBox").classList.toggle("hidden", Boolean(user));
  $("#signedInBox").classList.toggle("hidden", !user);
  if (user) {
    $("#accountName").textContent = user.displayName || "Tu cuenta";
    $("#accountEmail").textContent = user.email || "";
    const photo = $("#accountPhoto");
    if (user.photoURL) { photo.src = user.photoURL; photo.classList.remove("hidden"); }
    else photo.classList.add("hidden");
  }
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
  Store.save(); renderAll();
  return mission;
}
function generateRandomMission() {
  const state = Store.state;
  const block = activeSafeBlock(state);
  if (block) { toast(`🛡️ Horario seguro (${block.label}): no se generan misiones ahorita.`); return; }
  const pool = [...RANDOM_TEMPLATES];
  const bday = birthdayTemplate(state);
  if (bday) pool.push(bday, bday); // más probabilidad cerca del cumpleaños
  const tpl = pool[Math.floor(Math.random() * pool.length)];
  const assignee = Math.random() < 0.5 ? "me" : "partner";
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
  $("#mfAssignee").innerHTML =
    `<option value="me">${esc(state.profile.me)}</option>
     <option value="partner">${esc(state.profile.partner)}</option>`;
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
    const state = Store.state;
    const data = {
      title: $("#mfTitle").value.trim(), desc: $("#mfDesc").value.trim(),
      category: $("#mfCategory").value, difficulty: Number($("#mfDifficulty").value),
      points: Math.max(1, Number($("#mfPoints").value) || 1),
      budget: Math.max(0, Number($("#mfBudget").value) || 0),
      deadline: $("#mfDeadline").value, assignee: $("#mfAssignee").value,
      placeId: $("#mfPlace").value,
    };
    const id = $("#mfId").value;
    if (id) {
      Object.assign(state.missions.find((m) => m.id === id), data);
      Store.save(); renderAll(); toast("✏️ Misión actualizada.");
    } else {
      addMission(state, data);
      const block = activeSafeBlock(state);
      toast(block ? `🎯 Misión creada (ojo: están en horario seguro: ${block.label}).` : "🎯 Misión creada.");
    }
    $("#missionDialog").close();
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
    if (!pendingPlacePoint) return;
    Store.state.places.push({
      id: uid(), name: $("#pfName").value.trim(), note: $("#pfNote").value.trim(),
      lat: pendingPlacePoint.lat, lng: pendingPlacePoint.lng, emoji: "💘",
    });
    pendingPlacePoint = null;
    Store.save(); renderAll(); toast("📍 Lugar guardado.");
    $("#placeDialog").close();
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
  $("#googleSignOutBtn").addEventListener("click", async () => {
    await Sync.signOut();
    toast("👋 Sesión cerrada. Tus datos quedan en este dispositivo.");
  });
  $("#roomSyncToggle").addEventListener("change", (e) => Sync.setRoomEnabled(e.target.checked));
  $("#joinRoomBtn").addEventListener("click", () => {
    const code = $("#joinRoomInput").value.trim().toUpperCase();
    if (!/^AMOR-[A-Z0-9]{6}$/.test(code)) { toast("Código inválido: debe ser AMOR-XXXXXX."); return; }
    Store.state.profile.roomCode = code;
    Store.saveLocal();
    renderSettings(Store.state);
    $("#roomSyncToggle").checked = true;
    Sync.setRoomEnabled(true);
    toast(Sync.user ? "💘 Uniéndote a la sala " + code + "…"
                    : "💘 Código guardado. Entra con Google para unirte a la sala.");
  });

  /* Recompensas */
  $("#newRewardBtn").addEventListener("click", () => $("#rewardDialog").showModal());
  $("#rewardForm").addEventListener("submit", (e) => {
    e.preventDefault();
    Store.state.rewards.push({ id: uid(), title: $("#rfTitle").value.trim(),
      cost: Math.max(1, Number($("#rfCost").value) || 1) });
    Store.save(); renderAll(); toast("🎁 Recompensa agregada.");
    $("#rewardDialog").close();
  });

  /* Pareja / ajustes */
  const profileChange = () => {
    const s = Store.state;
    s.profile.me = $("#meName").value.trim() || s.profile.me;
    s.profile.partner = $("#partnerName").value.trim() || s.profile.partner;
    s.profile.partnerBirthday = $("#partnerBirthday").value;
    Store.save(); renderAll();
  };
  ["meName", "partnerName", "partnerBirthday"].forEach((id) =>
    $("#" + id).addEventListener("change", profileChange));
  $("#copyRoomBtn").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(Store.state.profile.roomCode); toast("📋 Código copiado."); }
    catch { toast("Código: " + Store.state.profile.roomCode); }
  });
  $("#newRoomBtn").addEventListener("click", () => {
    Store.state.profile.roomCode = makeRoomCode();
    Store.saveLocal(); renderSettings(Store.state); toast("🔑 Nuevo código de sala.");
    if (Sync.roomEnabled && Sync.user) { Sync.roomBlocked = false; Sync.listenRoom(); }
    else Sync.push();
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
    if (confirm("¿Restablecer todo a los datos de ejemplo? Se pierde el progreso actual.")) {
      Store.reset(); renderAll(); toast("♻️ Datos restablecidos.");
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
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("sw.js").catch(() => {}));
}

/* ---------- Inicio ---------- */
Store.load();
wire();
renderAll();
renderAccount();
Sync.init();
setInterval(() => renderHeader(Store.state), 60000); // refresca horario seguro
