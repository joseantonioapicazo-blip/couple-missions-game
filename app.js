"use strict";
/* Couple Missions — PWA de misiones para pareja.
   Capa de datos separada (Store) para poder conectar sincronización real
   (Firebase/Supabase) sin reescribir la UI. Ver README.md y docs/ONLINE.md. */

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
        route: [{ x: 42, y: 40 }, { x: 52, y: 44 }, { x: 63, y: 42 }], evidence: "", createdAt: Date.now() },
      { id: uid(), title: "Chocolates sorpresa", desc: "Cómprale chocolates y déjalos donde los encuentre al despertar.",
        category: "Compras", difficulty: 1, points: 45, budget: 150, deadline: plusDays(4),
        assignee: "me", status: "active", source: "random", placeId: "", route: [], evidence: "", createdAt: Date.now() },
    ],
    places: [
      { id: "place-fundidora", name: "Parque Fundidora", note: "Paseo y fotos", x: 63, y: 38, lat: 25.678, lng: -100.284, emoji: "🏭" },
      { id: "place-santalucia", name: "Paseo Santa Lucía", note: "Caminar junto al canal", x: 52, y: 42, lat: 25.671, lng: -100.294, emoji: "🚤" },
      { id: "place-macroplaza", name: "Macroplaza", note: "Centro de Monterrey", x: 40, y: 36, lat: 25.669, lng: -100.309, emoji: "🏛️" },
      { id: "place-barrio", name: "Barrio Antiguo", note: "Cafés y callejones", x: 45, y: 40, lat: 25.665, lng: -100.305, emoji: "☕" },
      { id: "place-tolteca", name: "Tolteca, Guadalupe", note: "Cerca de casa", x: 82, y: 62, lat: 25.667, lng: -100.239, emoji: "🏠" },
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

/* ---------- Capa de datos / sincronización ---------- */
const STORAGE_KEY = "couple-missions-v1";
const Store = {
  state: null,
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this.state = raw ? JSON.parse(raw) : seedState();
    } catch { this.state = seedState(); }
    return this.state;
  },
  save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state)); }
    catch { toast("⚠️ No se pudo guardar (¿foto muy grande?)"); }
    Sync.push(this.state);
  },
  replace(next) { this.state = next; this.save(); },
  reset() { this.state = seedState(); this.save(); },
};
/* Adaptador de sincronización: hoy es local. Para online real entre dos
   teléfonos, implementa push/pull contra Firebase o Supabase usando
   profile.roomCode como sala. Guía paso a paso en docs/ONLINE.md. */
const Sync = {
  mode: "local",
  push(_state) { /* TODO(online): escribir en la sala remota */ },
  async pull() { return null; /* TODO(online): leer la sala remota */ },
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
      ${p.lat != null ? `<a class="btn small" target="_blank" rel="noopener"
        href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}">🧭 Cómo llegar</a>` : ""}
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
  $("#syncStatus").textContent = Sync.mode === "local"
    ? "📴 Modo local: los datos viven en este teléfono. Exporta/importa para compartir, o conecta un servidor (ver docs/ONLINE.md)."
    : "☁️ Sincronización activa.";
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

/* ---------- Mapa esquemático (SVG propio, funciona sin internet) ---------- */
const MAP_W = 400, MAP_H = 520;
function renderMap(state) {
  const placeLayer = $("#placeLayer");
  placeLayer.innerHTML = state.places.map((p) => {
    const cx = (p.x / 100) * MAP_W, cy = (p.y / 100) * MAP_H;
    return `<g class="pin" data-pin="${p.id}" transform="translate(${cx},${cy})">
      <circle r="13" cy="-6"></circle>
      <path d="M-8 2 L0 16 L8 2 Z" fill="var(--accent)"></path>
      <text y="-1">${esc(p.emoji || "📍")}</text>
      <text class="pin-label" y="30">${esc(p.name)}</text></g>`;
  }).join("");
  const mission = state.missions.find((m) => m.id === $("#routeMissionSelect").value);
  const route = mission?.route || [];
  const pts = route.map((pt) => `${(pt.x / 100) * MAP_W},${(pt.y / 100) * MAP_H}`).join(" ");
  $("#routeLayer").innerHTML =
    (route.length > 1 ? `<polyline class="route-line" points="${pts}"></polyline>` : "") +
    route.map((pt, i) => {
      const cx = (pt.x / 100) * MAP_W, cy = (pt.y / 100) * MAP_H;
      return `<circle class="route-dot" cx="${cx}" cy="${cy}" r="10"></circle>
              <text class="route-num" x="${cx}" y="${cy + 3.5}">${i + 1}</text>`;
    }).join("");
  const hints = {
    view: "Toca un pin para ver el lugar. Mapa esquemático, no para navegar.",
    place: "📍 Toca el mapa donde quieras marcar el lugar de la pareja.",
    route: mission ? `🧭 Toca el mapa para agregar puntos a la ruta de “${mission.title}”.`
                    : "🧭 Primero crea o elige una misión activa.",
  };
  $("#mapHint").textContent = hints[mapMode];
}
function mapPointFromEvent(evt) {
  const svg = $("#gameMap");
  const rect = svg.getBoundingClientRect();
  const x = ((evt.clientX - rect.left) / rect.width) * 100;
  const y = ((evt.clientY - rect.top) / rect.height) * 100;
  return { x: Math.round(Math.max(0, Math.min(100, x)) * 10) / 10,
           y: Math.round(Math.max(0, Math.min(100, y)) * 10) / 10 };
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
}

function wire() {
  $$(".tab").forEach((t) => t.addEventListener("click", () => switchView(t.dataset.view)));
  $$("[data-theme-btn]").forEach((b) => b.addEventListener("click", () => {
    Store.state.profile.theme = b.dataset.themeBtn;
    Store.save(); renderHeader(Store.state);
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
        switchView("map");
        $("#routeMissionSelect").value = id;
        renderMap(state);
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
    const pin = e.target.closest("[data-pin]");
    if (pin && mapMode === "view") {
      const p = placeById(state, pin.dataset.pin);
      if (p) toast(`${p.emoji || "📍"} ${p.name}${p.note ? " — " + p.note : ""}`);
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
  $("#gameMap").addEventListener("click", (e) => {
    const state = Store.state;
    if (mapMode === "place") {
      pendingPlacePoint = mapPointFromEvent(e);
      $("#pfName").value = ""; $("#pfNote").value = "";
      $("#placeDialog").showModal();
    } else if (mapMode === "route") {
      const mission = state.missions.find((m) => m.id === $("#routeMissionSelect").value);
      if (!mission) { toast("Primero elige una misión activa."); return; }
      mission.route = mission.route || [];
      mission.route.push(mapPointFromEvent(e));
      Store.save(); renderMap(state);
    }
  });
  $("#placeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendingPlacePoint) return;
    Store.state.places.push({
      id: uid(), name: $("#pfName").value.trim(), note: $("#pfNote").value.trim(),
      x: pendingPlacePoint.x, y: pendingPlacePoint.y, lat: null, lng: null, emoji: "💘",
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
    Store.save(); renderSettings(Store.state); toast("🔑 Nuevo código de sala.");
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
setInterval(() => renderHeader(Store.state), 60000); // refresca horario seguro
