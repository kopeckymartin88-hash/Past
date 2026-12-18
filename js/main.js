import * as THREE from '../vendor/three.module.js';

// Verze souborů hry: index.html načítá main.js s `?v=<čas>` a stejná verze se přidá ke všem souborům hry,
// takže prohlížeč po aktualizaci nikdy nepoužije starou verzi z mezipaměti. (Knihovna three.js se nemění a cachuje se normálně.)
const V = new URL(import.meta.url).search;
const { createOtter, HEAD_BASE } = await import('./otter.js' + V);
const { createPart, snapshot, blend, restore, setEnv, buildItems } = await import('./parts.js' + V);
const { createSfx } = await import('./audio.js' + V);
const sfx = createSfx();
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => sfx.unlock());   // prohlížeč povolí zvuk až po kliknutí

const load = (n) => fetch(`data/${n}.json${V}`, { cache: 'no-store' }).then((r) => r.json());
const [config, skins, partDefs, worldData, hats] = await Promise.all([load('config'), load('skins'), load('parts'), load('worlds'), load('hats')]);
const worldFor = (level) => worldData.worlds[(level - 1) % worldData.worlds.length];   // každý level se odehrává jinde
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (u) => 1 - (1 - u) * (1 - u);

// ---------- stav a uložení ----------
const SAVE_KEY = 'vydry-save-v1';
let save = {}; try { save = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { /* bez uložení */ }
const state = {
  coins: save.coins || 0, owned: save.owned || ['classic'], hats: save.hats || [], uses: save.uses || {}, level: save.level || 1, craters: [],
  caught: 0, spawned: 0, status: 'idle', paused: false, timeScale: 1,
  nextSpawn: 0, otters: [], parts: [], firing: [], fx: [], tool: null,
};
sfx.muted = !!save.muted;
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ coins: state.coins, owned: state.owned, hats: state.hats, uses: state.uses, level: state.level, muted: sfx.muted })); } catch { /* ignore */ } };

// ---------- scéna ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
$('#game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe6ff); scene.fog = new THREE.Fog(0xbfe6ff, 40, 80);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);
const CAM_TARGET = new THREE.Vector3(0, 0.6, 1.5), CAM_OFFSET = new THREE.Vector3(0, 9, 14.5);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); camera.aspect = w / h;
  camera.position.copy(CAM_TARGET).addScaledVector(CAM_OFFSET, Math.max(1, 1.8 / camera.aspect));
  camera.lookAt(CAM_TARGET); camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const hemi = new THREE.HemisphereLight(0xffffff, 0x6a8f5a, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2cc, 1.5); sun.position.set(-8, 14, 10); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 14, bottom: -12 }); scene.add(sun);

const box = (w, h, d, color, x, y, z, o = {}, parent = scene) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
};
const P = config.path, pathLen = P.end - P.start + 2;
// ---------- svět levelu (data/worlds.json): země, pozadí, dráha, živé ploty, kulisy, světlo ----------
let envGroup = null;
function buildWorld(w) {
  if (envGroup) disposeObj(envGroup);
  const g = envGroup = new THREE.Group(); scene.add(g);
  scene.background = new THREE.Color(w.sky); scene.fog = new THREE.Fog(new THREE.Color(w.fog), 40, 80);
  hemi.color.set(w.light.sky); hemi.groundColor.set(w.light.ground); sun.color.set(w.light.sun); sun.intensity = w.light.intensity;
  box(70, 0.4, 24, w.ground, 0, -0.2, 5, {}, g);
  box(70, 0.3, 16, w.back, 0, -0.25, -15, { transparent: w.backOpacity < 1, opacity: w.backOpacity, ...(w.backEmissive ? { emissive: w.backEmissive } : {}) }, g);
  box(pathLen + 2, 0.06, P.halfWidth * 2 + 0.2, w.path, (P.start + P.end) / 2, 0.03, 0, {}, g);
  for (const z of [-P.halfWidth - 0.35, P.halfWidth + 0.35]) box(pathLen, 0.55, 0.4, w.hedge, (P.start + P.end) / 2, 0.27, z, {}, g);
  const sp = new THREE.Group(); sp.position.set(P.start - 1.1, 0, 0); buildItems(sp, worldData.props[w.spawn.prop]); g.add(sp);     // nora / trouba / cirkusový stan…
  const sg = label(w.spawn.sign, 2.2, 0.7, w.spawn.signColor); sg.position.set(P.start - 0.2, 2.3, 2.4); g.add(sg);
  const post = box(0.15, 2.2, 0.15, 0x7b5a3a, P.start - 0.2, 1.1, 2.3, {}, g);
  buildActors(w, g);
  for (const d of w.decor) {                                                        // kulisy: předměty z knihovny worldData.props
    const pg = new THREE.Group(); pg.position.set(d.at[0], d.at[1], d.at[2]); pg.scale.setScalar(d.s); buildItems(pg, worldData.props[d.prop]); g.add(pg);
  }
  return g;
}
function label(text, w, h, bg = '#c62828') {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.font = `bold ${Math.round(c.height * 0.55)}px Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}
const endSign = label('KONEC ►', 3, 0.8); endSign.position.set(P.end, 2.3, 2.4); scene.add(endSign);
box(0.15, 2.2, 0.15, 0x7b5a3a, P.end, 1.1, 2.4 - 0.1);
let startSign = null;                                                   // cedule u místa, odkud vydry vylézají (každý svět má vlastní)

// ---------- herci v pozadí: vydry v kostýmech žonglují, tančí, mávají… a jedna z nich občas prdne ----------
const ACTOR_ITEMS = {                                   // věci, které žongléři házejí
  cone: () => { const g = new THREE.Group(); buildItems(g, [{ shape: 'cone', color: '#ff6d00', pos: [0, 0.1, 0], size: [0.16, 0.38] }, { shape: 'torus', color: '#fafafa', pos: [0, 0.1, 0], size: [0.1, 0.025], rot: [90, 0, 0] }, { shape: 'box', color: '#ff6d00', pos: [0, -0.1, 0], size: [0.36, 0.04, 0.36] }]); return g; },
  ball: () => { const g = new THREE.Group(); buildItems(g, [{ shape: 'sphere', color: ['#e53935', '#1e88e5', '#fdd835'][Math.floor(Math.random() * 3)], pos: [0, 0, 0], size: [0.17] }]); return g; },
  plate: () => { const g = new THREE.Group(); buildItems(g, [{ shape: 'cylinder', color: '#fafafa', pos: [0, 0, 0], size: [0.24, 0.24, 0.04] }, { shape: 'torus', color: '#42a5f5', pos: [0, 0.02, 0], size: [0.2, 0.02], rot: [90, 0, 0] }]); return g; },
};
let actors = [];
function buildActors(w, group) {
  actors.forEach((a) => a.bubble?.remove()); actors = []; state.actors = actors;
  for (const d of w.crowd || []) {
    const sk = skins.find((s) => s.id === d.skin), hat = hats.find((h) => h.id === d.hat);
    const wrap = createOtter({ skin: d.skin, look: sk?.look, hat });
    const root = new THREE.Group(); root.add(wrap); root.position.set(d.at[0], 0, d.at[1]); root.scale.setScalar(1.05); root.rotation.y = -d.at[0] * 0.02; group.add(root);
    const a = { ...d, root, wrap, ud: wrap.userData, phase: Math.random() * 6, bubble: null, sayT: 0, jump: 0, nextFart: 4 + Math.random() * 5, things: [] };
    if (d.act === 'juggle') for (let i = 0; i < 3; i++) { const it = ACTOR_ITEMS[d.item || 'ball'](); it.scale.setScalar(1.1); root.add(it); a.things.push(it); }
    actors.push(a);
  }
}
function actorSay(a, text, secs = 1.8) {
  if (!a.bubble) { a.bubble = document.createElement('div'); a.bubble.className = 'bubble'; $('#overlay').appendChild(a.bubble); }
  a.bubble.textContent = text; a.sayT = secs; sfx.speak(text, { who: a.skin, actor: true });
}
function greenPuff(pos) {                                // zelenavý obláček
  for (let i = 0; i < 9; i++) {
    const mm = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? 0x9ccc65 : 0xc5e1a5, transparent: true }));
    mm.position.set(pos.x + (Math.random() - 0.5) * 0.3, pos.y + Math.random() * 0.3, pos.z); scene.add(mm);
    state.fx.push({ m: mm, v: new THREE.Vector3((Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 0.8, -0.8 - Math.random() * 1.2), life: 0 });
  }
}
function actorFart(a = actors.find((q) => q.farter)) {
  if (!a) return false;
  a.jump = 1; sfx.fart({ who: a.skin });
  greenPuff(a.root.position.clone().add(new THREE.Vector3(0.1, 0.7, -0.5)));
  actorSay(a, ['Prrrt! 💨', 'Prd! 💨', 'Bbbrrrt! 💨'][Math.floor(Math.random() * 3)], 2);
  const others = actors.filter((q) => q !== a); if (others.length) actorSay(others[Math.floor(Math.random() * others.length)], ['Fuj!', 'Ty prase!', 'Pfuj, to smrdí!'][Math.floor(Math.random() * 3)], 2.2);
  return true;
}
function updateActors(dt, t) {
  for (const a of actors) {
    const ud = a.ud, w = a.wrap, ph = t * 2 + a.phase, arms = ud.arms;
    ud.update(t); ud.setEyes(Math.sin(t * 0.7 + a.phase) > 0.97 ? 0.1 : 1);
    a.jump = Math.max(0, a.jump - dt * 2.2);
    let y = 0; w.rotation.z = 0; w.rotation.x = 0; ud.head.rotation.y = 0;
    if (a.act === 'juggle') {
      const T = 1.25, hx = 0.5, hy = 1.0;                                   // ruce žongléra (v souřadnicích herce)
      arms.forEach((r, i) => { r.rotation.x = -0.9 + Math.sin(t * 5 + i * Math.PI) * 0.25; r.rotation.y = (i ? 1 : -1) * 0.35; });
      a.things.forEach((it, i) => {
        const s = ((t / T) + i / 3) % 2, leg = Math.floor(s), u = s - leg, from = leg ? hx : -hx, to = leg ? -hx : hx;
        it.position.set(from + (to - from) * u, hy + 0.55 + 4 * 0.75 * u * (1 - u) + 0.1, 0.6); it.rotation.z = t * 6 + i; it.rotation.x = 0;
      });
      ud.head.rotation.y = Math.sin(t * 1.5) * 0.4; ud.setMouth(0.1 + 0.1 * Math.sin(t * 3)); y = Math.abs(Math.sin(t * 5)) * 0.04;
    } else if (a.act === 'dance') {
      w.rotation.z = Math.sin(ph * 2) * 0.18; y = Math.abs(Math.sin(ph * 2)) * 0.15; ud.setMouth(0.4 + 0.3 * Math.sin(ph * 2));
      arms.forEach((r, i) => { r.rotation.x = -0.4 + Math.sin(ph * 2 + i * Math.PI) * 0.5; r.rotation.y = (i ? 1 : -1) * (1.7 + 0.5 * Math.sin(ph * 2 + i)); });
      ud.head.rotation.y = Math.sin(ph * 1.5) * 0.5;
    } else if (a.act === 'wave') {
      arms[1].rotation.x = -0.3; arms[1].rotation.y = 1.9 + Math.sin(t * 8) * 0.45; arms[0].rotation.x = 0.1; arms[0].rotation.y = -0.3; ud.setMouth(0.25); w.rotation.z = Math.sin(t * 1.5) * 0.03;
    } else if (a.act === 'stir') {
      arms.forEach((r, i) => { r.rotation.x = -0.8 + Math.sin(t * 4 + i) * 0.3; r.rotation.y = (i ? 1 : -1) * (0.4 + Math.cos(t * 4 + i) * 0.3); });
      ud.head.rotation.x = 1.3; w.rotation.z = Math.sin(t * 4) * 0.04; ud.setMouth(0.1);
    }
    if (a.jump > 0) { y += Math.sin(a.jump * Math.PI) * 0.5; ud.setMouth(0.7); ud.head.rotation.y += Math.sin(t * 40) * 0.1; }   // prdnutí: vydra poskočí
    a.root.position.y = y;
    if (a.farter && state.status !== 'over' && (a.nextFart -= dt) <= 0) { actorFart(a); a.nextFart = 7 + Math.random() * 9; }       // občas si uprdne
    if (a.bubble) { if ((a.sayT -= dt) <= 0) { a.bubble.remove(); a.bubble = null; } else { const s = toScreen(a.root.position.clone().setY(2.8)); a.bubble.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`; } }
  }
}

// ---------- svět podle levelu: kulisy + vliv na pasti (data/worlds.json) ----------
let ENVMODS = { roll: 1, slide: 1, gravity: 1, lob: 1, fly: 1, blast: 1 };
const tintPart = (part) => {                                                       // díly se přizpůsobí prostředí (písek, led, žár…)
  const w = state.world; if (!w?.tint) return;
  const tc = new THREE.Color(w.tint);
  part.traverse((o) => { const mt = o.material; if (mt && mt.isMeshStandardMaterial && !mt.userData.tinted) { mt.color.lerp(tc, w.tintAmount); mt.userData.tinted = true; } });
};
function banner(html, ms = 5000) {
  const bn = $('#banner'); if (!bn) return;
  bn.innerHTML = html; bn.classList.add('show'); clearTimeout(banner.t); banner.t = setTimeout(() => bn.classList.remove('show'), ms);
}
// ---------- omezené použití pastí: každý druh jde použít jen `limit`×, pak se zamkne, dokud hráč nedosáhne dostatečného levelu ----------
const defOf = (id) => partDefs.find((d) => d.id === id);
const limitOf = (id) => defOf(id)?.limit ?? config.uses.limit;
const renewOf = (id) => defOf(id)?.renew ?? config.uses.renewLevels;
const usedOf = (id) => state.uses[id]?.n || 0;
const isSpent = (id) => usedOf(id) >= limitOf(id);
const unlockLevel = (id) => (state.uses[id]?.since ?? state.level) + renewOf(id);
function useUp(part) {                                       // past se spustila: jedno použití
  const id = part.userData.partId, rec = (state.uses[id] ||= { n: 0, since: null });
  rec.n++;
  if (rec.n >= limitOf(id)) { rec.since = state.level; part.userData.spent = true; banner(`⛔ <b>${defOf(id).name}</b> je vyčerpaná (${limitOf(id)}×)<br>Znovu ji budeš moct použít od levelu ${unlockLevel(id)}.`, 4500); }
  persist(); refreshTools();
}
function renewUses() {                                       // dostatečný level: limit vyprší a past je zase k dispozici
  const back = [];
  for (const [id, rec] of Object.entries(state.uses)) if (rec.n >= limitOf(id) && state.level >= unlockLevel(id)) { rec.n = 0; rec.since = null; back.push(defOf(id)?.name || id); }
  if (back.length) { banner(`🔓 Zase k dispozici: <b>${back.slice(0, 4).join(', ')}${back.length > 4 ? ' …' : ''}</b>`, 4500); persist(); }
  refreshTools();
}
function refreshTools() {
  document.querySelectorAll('.tool').forEach((b) => {
    const id = b.dataset.id, spent = isSpent(id), badge = b.querySelector('.uses');
    b.disabled = spent; b.classList.toggle('spent', spent);
    badge.textContent = spent ? `⛔ od lvl ${unlockLevel(id)}` : `${limitOf(id) - usedOf(id)}/${limitOf(id)}`;
    b.title = spent ? `Vyčerpáno – obnoví se od levelu ${unlockLevel(id)}` : defOf(id).desc;
  });
  if (state.tool && isSpent(state.tool)) setTool(state.tool);
}
function setWorld(w) {
  state.world = w; ENVMODS = { roll: 1, slide: 1, gravity: 1, lob: 1, fly: 1, blast: 1, ...w.mods }; setEnv(w.mods); buildWorld(w);
  const old = state.parts.map((p) => [p.userData.partId, p.position.x, p.position.z]);          // díly se postaví znovu, aby se řídily novým prostředím
  clearParts(); old.forEach(([id, x, z]) => placePart(id, x, z));
  banner(`<b>${w.icon} ${w.name}</b><br>${w.text}`);
  refreshHud();
}

// ---------- návnada: je už nachystaná na cestě ----------
const bait = createPart('bait'); bait.position.set(config.bait.x, 0, 0); scene.add(bait);

// ---------- vydry ----------
// Životy vydry rostou s každým levelem: base + (level − 1) · perLevel úderů do omdlení (data/config.json → life)
const lifeFor = (level) => config.life.base + (level - 1) * config.life.perLevel;
function spawnOtter(forceSkin, forceHat) {
  const skin = forceSkin || state.owned[Math.floor(Math.random() * state.owned.length)];
  const pool = [null, ...state.hats], hatId = forceHat !== undefined ? forceHat : pool[Math.floor(Math.random() * pool.length)];   // vydra může mít koupenou čepičku
  const wrap = createOtter({ skin, look: skins.find((s) => s.id === skin)?.look, hat: hats.find((h) => h.id === hatId) });
  const root = new THREE.Group(); root.add(wrap); root.rotation.y = Math.PI / 2; root.scale.setScalar(1.2);
  root.position.set(P.start, 0, 0); scene.add(root);
  const speed = Math.min(config.speed.max, config.speed.base + state.spawned * config.speed.step);
  state.spawned++;
  const o = { root, wrap, ud: wrap.userData, state: 'walk', t: 0, phase: Math.random() * 6, speed, skin, hat: hatId || null, bubble: null, triggered: false, stepped: new Set(), need: lifeFor(state.level), sharp: Math.random() < Math.min(config.notice.max, config.notice.chance + (state.level - 1) * config.notice.perLevel), noticed: false, guard: false, hits: 0, hitPlan: [], decideAt: 0, kick: 0, sayT: 0 };
  o.ud.setEyes(1); o.emerge = 0; state.otters.push(o);
  { o.emerge = 0.55; root.scale.setScalar(0.05); poof(new THREE.Vector3(P.start, 0, 0.3), state.world?.spawn?.fx); }   // vyleze z trouby / stanu / nory (podle světa)
  updateHint(); return o;
}
const setArms = (o, rx, ry) => o.ud.arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.x = rx(i); a.rotation.y = s * ry(i); });
function say(o, text) {
  if (!o.bubble) { o.bubble = document.createElement('div'); o.bubble.className = 'bubble'; $('#overlay').appendChild(o.bubble); }
  if (o.bubble.textContent !== text) sfx.speak(text, { who: o.skin });
  o.bubble.textContent = text;
}
// Vydra se na to, co letí, podívá dřív, než ji to trefí: otočí hlavu k věci (nebo ji zvedne, když to padá shora)
function lookAt(o, pt, mode, dur, say_) {
  o.lookPt = pt.clone(); o.lookMode = mode; o.lookDur = dur;
  if (say_) say(o, say_);
}
const lookModeFor = (partId) => { const c = partDefs.find((d) => d.id === partId)?.cat; return c === 'drop' || c === 'lob' || c === 'fly' ? 'up' : 'ground'; };
function lookPose(o, u) {                                  // u = 0..1 průběh pohledu
  const ud = o.ud, e = easeOut(Math.min(1, u * 2.2)), p = o.root.position, lp = o.lookPt || p;
  const yawTo = Math.atan2(-(lp.z - p.z), lp.x - p.x);                                  // vydra míří po +x; místní +x modelu = světové −z
  ud.head.rotation.y = THREE.MathUtils.clamp(yawTo, -1.1, 1.1) * e;
  ud.head.rotation.x = HEAD_BASE + (o.lookMode === 'up' ? -0.55 : o.lookMode === 'down' ? 0.35 : 0.1) * e;
  ud.setEyes(1); ud.setMouth(0.15 * e); o.wrap.rotation.z = Math.sin(o.t * 5) * 0.03; o.wrap.rotation.x = 0;
  o.ud.arms.forEach((a, i) => { a.rotation.x = 0.2 * e; a.rotation.y = (i ? 1 : -1) * (0.5 + 0.3 * e); });
}
function updateOtter(o, dt, time) {
  o.t += dt; const ud = o.ud, w = o.wrap, C = config;
  ud.update(time);
  if (o.state === 'walk') {
    ud.head.rotation.x = HEAD_BASE; ud.head.rotation.y = 0; w.rotation.x = 0; ud.setMouth(0); ud.setEyes(1);
    if (o.emerge > 0) { o.emerge = Math.max(0, o.emerge - dt); const u = 1 - o.emerge / 0.55; o.root.scale.setScalar(Math.max(0.05, 1.2 * easeOut(Math.min(1, u * 1.3)))); }
    if (o.sayT > 0 && (o.sayT -= dt) <= 0) { o.bubble?.remove(); o.bubble = null; }
    o.phase += dt * o.speed * 4.5; o.root.position.x += o.speed * dt;
    o.root.position.y = Math.abs(Math.sin(o.phase)) * 0.07; w.rotation.z = Math.sin(o.phase) * 0.07;
    setArms(o, (i) => Math.sin(o.phase + i * Math.PI) * 0.5, () => 0.15);
    const x = o.root.position.x, hole = state.craters[0];
    if (hole && !o.sawHole && Math.abs(o.root.position.z - hole.z) < hole.r && hole.x - hole.r - x < 1.2 && hole.x - x > 0) {   // díra před ní: nejdřív se podívá dolů
      o.sawHole = true; o.state = 'notice'; o.t = 0; lookAt(o, new THREE.Vector3(hole.x, 0, hole.z), 'down', config.look.holeTime, 'Hm? Co je to?'); sfx.gasp({ why: 'hole' }); return;
    }
    if (hole && Math.hypot(x - hole.x, o.root.position.z - hole.z) < hole.r - 0.15) { startFall(o, hole); return; }                // spadla do díry
    if (o.sharp && !o.noticed) {                                                                    // všímavá vydra zpozoruje past před sebou
      const ahead = state.parts.find((p) => p.position.x - x > 0 && p.position.x - x < config.notice.range);
      if (ahead) { o.noticed = true; o.guard = true; o.state = 'notice'; o.t = 0; lookAt(o, ahead.position, lookModeFor(ahead.userData.partId), config.notice.pause); sfx.gasp({ why: 'trap' }); o.stepped = new Set([...o.stepped, ...state.parts.filter((p) => p.userData.step)]); say(o, 'Hej! To je past!'); coinPopup(o.root.position, '❗', 'hit'); return; }
    }
    const x0 = x - o.speed * dt;                                                                    // nášlapná deska se hlídá po celé ušlé dráze (i při velkém skoku snímku)
    const plate = state.parts.find((p) => p.userData.step && !p.userData.busy && !o.stepped.has(p) && p.position.x > x0 - 0.3 && p.position.x < x + 0.3);   // nášlapná deska
    if (plate) stepOn(o, plate);
    else if (!o.triggered && x >= bait.position.x - 0.05) {                                         // návnada
      o.triggered = true;                                                                          // každá vydra přes ni jde jednou
      if (state.parts.some((p) => !p.userData.step && !p.userData.busy)) trigger(o);                                   // samotná návnada není past: bez dílů se nic nestane
    }
    else if (x >= P.end) gameOver();
  } else if (o.state === 'notice') {                      // všimla si pasti / díry: zastaví se, podívá se a pokračuje (obezřetně)
    o.root.position.y = 0; lookPose(o, o.t / o.lookDur);
    if (o.t >= o.lookDur) { ud.head.rotation.y = 0; o.state = 'walk'; o.t = 0; o.sayT = 1.2; }
  } else if (o.state === 'react') {                       // zastavená: křičí (past) nebo se zakymácí (deska)
    const t = o.t, scream = o.mode === 'scream', LOOK = o.look || 0;
    if (t < LOOK) { o.root.position.y = 0; lookPose(o, t / LOOK); return; }                  // nejdřív se podívá na to, co přilétá…
    if (!o.voiced) {                                                                         // …a pak se rozkřičí (i zvukově)
      o.voiced = true; ud.head.rotation.y = 0;
      say(o, scream ? ['AAAAÁ!', 'NÉÉÉÉ!', 'PANIKAAA!'][(state.spawned + o.phase | 0) % 3] : 'Au!');
      sfx.scream({ pitch: 0.9 + (o.phase % 1) * 0.35, dur: scream ? 1.0 : 0.4, otterT: +t.toFixed(2), mode: o.mode });
    }
    o.root.position.y = Math.abs(Math.sin(t * 13)) * (scream ? 0.12 : 0.05); w.rotation.z = Math.sin(t * 31) * (scream ? 0.1 : 0.04);
    ud.setMouth(scream ? 0.6 + 0.4 * Math.sin(t * 22) : 0.4); ud.setEyes(1);
    if (scream) setArms(o, (i) => Math.sin(t * 15 + i * 2) * 0.9, (i) => 1.7 + 1.1 * Math.sin(t * 19 + i * 1.7));
    else setArms(o, () => 0.3, (i) => 0.9 + 0.3 * Math.sin(t * 20 + i));
    ud.head.rotation.x = HEAD_BASE - 0.35 + Math.sin(t * 9) * 0.1;
    while (o.hitPlan.length && t >= o.hitPlan[0].t) {                       // úder dopadl na vydru
      const h = o.hitPlan.shift();
      if (o.guard && h.n > 0 && !h.blast) { o.guard = false; h.n -= 1; coinPopup(o.root.position, '🛡️ vykryla', 'hit'); }   // všímavá vydra první úder vykryje
      o.hits += h.n;
      if (h.hole) { blastHole(h.hole.x, h.hole.z); sfx.boom({ blast: !!h.blast }); }                           // granát vybuchl tam, kde leží: díra
      if (h.blast) { o.kick = 1; startFly(o, h.dir); return; }              // vydra v dosahu výbuchu odletí
      if (h.n > 0) { sfx.thud({ n: h.n }); o.kick = 1; coinPopup(o.root.position, `💥 ${Math.min(o.hits, o.need)}/${o.need}`, 'hit'); }
    }
    o.kick = Math.max(0, o.kick - dt * 2.5); w.rotation.x = Math.sin(t * 50) * 0.22 * o.kick;
    if (t >= o.decideAt) {
      ud.setMouth(0);
      if (o.hits >= o.need) { o.state = 'fake'; o.t = 0; say(o, 'Ach… omdlévám…'); }
      else { o.state = 'walk'; o.t = 0; o.sayT = 1.6; say(o, o.hits ? 'Au! To nic, jdu dál!' : 'Hm? Nic se nestalo…'); }   // málo úderů: vydra vydrží
    }
  } else if (o.state === 'fall') {                          // padá do díry: zmenšuje se a mizí pod zemí
    const u = Math.min(1, o.t / 0.9);
    o.root.position.y = -3.4 * u * u; w.scale.setScalar(1 - 0.7 * u); w.rotation.x = 1.6 * u; w.rotation.z = Math.sin(o.t * 12) * 0.15;
    ud.setMouth(1); ud.setEyes(1); setArms(o, () => Math.sin(o.t * 22) * 1.2, () => 2.2);
    if (u >= 1) { poof(new THREE.Vector3(o.fallX, 0, o.fallZ)); removeOtter(o); }
  } else if (o.state === 'fly') {                           // odhozená výbuchem: letí obloukem pryč z dráhy a přetáčí se
    o.vy -= 14 * dt; const r = o.root.position;
    r.x += o.vx * dt; r.z += o.vz * dt; r.y += o.vy * dt;
    w.rotation.z += o.spin * dt; w.rotation.x += 4 * dt; ud.setMouth(1); ud.setEyes(1);
    setArms(o, () => Math.sin(o.t * 25) * 1.2, () => 2.2);
    while (o.blasts.length && o.t >= o.blasts[0].t) { const b = o.blasts.shift(); blastHole(b.hole.x, b.hole.z); }   // každý další výbuch zvětší díru o 5 cm
    if (r.y <= 0 && o.vy < 0) { poof(r); removeOtter(o); }
  } else if (o.state === 'fake') {                          // předstírá omdlení… a kouká jedním okem
    const u = o.t / C.fakeFaint, d = easeOut(clamp(u / 0.3, 0, 1));
    o.root.position.y = 0; w.rotation.z = Math.sin(o.t * 6) * 0.08 * d; w.rotation.x = 0;
    ud.head.rotation.x = HEAD_BASE - 0.35 + 1.05 * d;
    setArms(o, () => 0.2 * d, () => 1.7 * (1 - d) + 0.15 * d);
    ud.setEyes(0.12, u > 0.5 && u < 0.8 ? 1 : 0.12);
    if (u >= 1) {
      o.state = 'faint'; o.t = 0; say(o, '*opravdu omdlela*');
      state.caught++; addCoins(C.reward); coinPopup(o.root.position, `+${C.reward} 🪙`); updateHint(); sfx.ping();
    }
  } else if (o.state === 'faint') {                         // opravdu omdlí ve stoje
    const u = o.t / C.faint;
    ud.setEyes(0.1); ud.head.rotation.x = HEAD_BASE + 0.75 + Math.sin(o.t * 3) * 0.05;
    w.rotation.z = Math.sin(o.t * 3.2) * (0.05 + 0.14 * u); w.rotation.x = Math.sin(o.t * 2.1) * 0.05;
    setArms(o, () => 0.05, () => 0.1);
    if (u >= 1) { poof(o.root.position); removeOtter(o); }
  }
  if (o.bubble) { const s = toScreen(o.root.position.clone().setY(3.3)); o.bubble.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`; }
}
// Kráter po výbuchu granátu: tmavá díra v cestě s hlínou kolem. Zůstane, dokud se kolo nespustí znovu.
const dirt = new THREE.MeshStandardMaterial({ color: 0x7a5a36, roughness: 1 });
function makeCrater(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const disc = (r, color, y, o = {}) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36), new THREE.MeshBasicMaterial({ color, ...o })); m.rotation.x = -Math.PI / 2; m.position.y = y; g.add(m); return m; };
  disc(1.55, 0x000000, 0.075, { transparent: true, opacity: 0.35, depthWrite: false });   // spálená zem kolem
  disc(0.95, 0x1b120a, 0.09); disc(0.62, 0x050302, 0.1);                                    // díra
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.14, 8, 32), dirt); rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; rim.scale.z = 0.7; g.add(rim);
  for (let i = 0; i < 9; i++) {                                                              // odlétlé hrudky hlíny
    const a = (i / 9) * Math.PI * 2 + Math.random(), r = 1.15 + Math.random() * 0.5, s = 0.07 + Math.random() * 0.1;
    const c = new THREE.Mesh(new THREE.BoxGeometry(s * 1.6, s, s * 1.3), dirt); c.position.set(Math.cos(a) * r, 0.1 + s / 2, Math.sin(a) * r * 0.7); c.rotation.y = a; g.add(c);
  }
  g.scale.setScalar(0.01); scene.add(g);
  const crater = { obj: g, x, z, n: 1, r: holeRadius(1), shown: 0 };
  state.craters.push(crater); return crater;
}
// Poloměr díry po n-tém výbuchu: startCm + (n−1)·growCm (1 jednotka scény = unitCm cm, data/config.json → crater)
const holeRadius = (n) => (config.crater.startCm + (n - 1) * config.crater.growCm) / config.crater.unitCm;
function blastHole(x, z) {                                   // první výbuch udělá díru, každý další ji zvětší o 5 cm
  const hole = state.craters[0];
  if (hole) { hole.n++; hole.r = holeRadius(hole.n); return hole; }
  return makeCrater(x, z);
}
function startFall(o, hole) {                               // vydra spadla do díry po výbuchu: je zastavená
  o.state = 'fall'; o.t = 0; o.hitPlan = []; o.fallX = o.root.position.x; o.fallZ = o.root.position.z;
  o.bubble?.remove(); o.bubble = null; say(o, 'ÁÁÁ… díra!'); sfx.fall(); sfx.scream({ pitch: 1.1, dur: 0.9, why: 'fall' });
  state.caught++; addCoins(config.reward); coinPopup(o.root.position, `🕳️ +${config.reward} 🪙`); updateHint();
}
function startFly(o, dir) {                                 // vydra, kterou odhodil výbuch, se počítá jako zastavená
  o.blasts = o.hitPlan.filter((h) => h.hole).map((h) => ({ t: h.t - o.t, hole: h.hole }));   // další granáty vybuchnou na svých místech, i když vydra už letí
  o.state = 'fly'; o.t = 0; o.hitPlan = []; o.bubble?.remove(); o.bubble = null; say(o, 'ÁÁÁÁÁ…!'); sfx.scream({ pitch: 1.25, dur: 1.4, why: 'fly' });
  o.vx = dir.x * 5 + (Math.random() - 0.5); o.vz = dir.z * 5 - 4.5; o.vy = 9.5; o.spin = (Math.random() < 0.5 ? -1 : 1) * 9;
  o.root.position.y = 0.01; o.wrap.rotation.set(0, 0, 0);
  state.caught++; addCoins(config.reward); coinPopup(o.root.position, `💥 +${config.reward} 🪙`); updateHint();
}
function removeOtter(o) {
  (o.blasts || []).splice(0).forEach((b) => blastHole(b.hole.x, b.hole.z));            // nedohrané výbuchy se projeví vždy
  scene.remove(o.root); o.bubble?.remove();
  o.root.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
  state.otters = state.otters.filter((x) => x !== o);
}
// kontext pro díl: kam míří (vydra) a jak daleko to má
function ctxFor(p, target) {
  const dx = target.x - p.position.x, dz = target.z - p.position.z, dist = Math.hypot(dx, dz);
  const blastR = partDefs.find((d) => d.id === p.userData.partId)?.radius;
  const dir = dist < 0.3 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(dx / dist, 0, dz / dist);
  const th = p.userData.face || 0, co = Math.cos(th), si = Math.sin(th), loc = (x, z) => [x * co - z * si, x * si + z * co];   // světové → místní (díl je otočený k návnadě)
  const [ldx, ldz] = loc(dx, dz), [lx, lz] = loc(dir.x, dir.z);
  return { target, dx, dz, dist, blastR: blastR && blastR * ENVMODS.blast, dir, ldx, ldz, ldir: new THREE.Vector3(lx, 0, lz) };
}
const hitsOf = (p) => partDefs.find((d) => d.id === p.userData.partId)?.hits ?? 1;
const isBlast = (p) => !!partDefs.find((d) => d.id === p.userData.partId)?.blast;     // výbuch odhodí vydru pryč (data/parts.json → blast)
function trigger(o) {                                       // vydra stoupla na návnadu: spustí se všechny díly (kromě nášlapné desky)
  o.state = 'react'; o.mode = 'scream'; o.t = 0; o.root.position.y = 0; o.voiced = false; o.look = config.look.time;
  const target = o.root.position.clone().setY(0), bp = bait.position;
  const fired = state.parts.filter((p) => !p.userData.step && !p.userData.busy && !p.userData.spent);               // pasti se nerozpadají, jen se po spuštění znovu natáhnou
  fired.forEach((p) => { p.userData.busy = true; useUp(p); });
  const entries = fired.map((p) => ({ obj: p, ctx: ctxFor(p, target), delay: o.look + Math.min(0.5, Math.hypot(bp.x - p.position.x, bp.z - p.position.z) * 0.05) }));
  o.hitPlan = entries.map((e) => {
    const t = e.delay + e.obj.userData.impact(e.ctx);
    if (!isBlast(e.obj)) return { t, n: hitsOf(e.obj) };
    const inRange = e.ctx.dist <= (e.ctx.blastR ?? 2.4);                    // výbuch je tam, kde leží granát; vydru odhodí jen v dosahu
    return { t, n: inRange ? hitsOf(e.obj) : 0, blast: inRange, dir: e.ctx.dir, hole: { x: e.obj.position.x, z: e.obj.position.z } };
  }).sort((a, b) => a.t - b.t);
  o.decideAt = Math.max(o.look + config.scream, ...o.hitPlan.map((h) => h.t + 0.35));
  const first = entries.reduce((a, e) => (a && a.t <= e.delay + e.obj.userData.impact(e.ctx) ? a : { t: e.delay + e.obj.userData.impact(e.ctx), obj: e.obj }), null);   // na co se podívá: na to, co dopadne první
  if (first) lookAt(o, first.obj.position, lookModeFor(first.obj.userData.partId), o.look);
  sfx.gasp({ why: 'trigger' });
  state.firing.push({ t: 0, baitDone: false, bait: true, parts: entries, rearmAt: Math.max(REARM_AT, ...o.hitPlan.map((h) => h.t)) + 0.8 });   // i pomalá past (voda, Měsíc, velká vzdálenost) dojede až k vydře
  updateHint(); refreshHud();
}
function stepOn(o, plate) {                                 // vydra šlápla na nášlapnou desku: kladivo, jeden úder
  o.stepped.add(plate); plate.userData.busy = true; useUp(plate);
  const ctx = ctxFor(plate, o.root.position.clone().setY(0));
  o.state = 'react'; o.mode = 'flinch'; o.t = 0; o.root.position.y = 0; o.voiced = false; o.look = config.look.stepTime;
  lookAt(o, plate.position, 'ground', o.look); sfx.gasp({ why: 'step' });
  const imp = o.look + plate.userData.impact(ctx);
  o.hitPlan = [{ t: imp, n: hitsOf(plate) }]; o.decideAt = imp + 0.45;
  state.firing.push({ t: 0, bait: false, parts: [{ obj: plate, ctx, delay: o.look }], rearmAt: Math.max(REARM_AT, imp) + 0.8 });
  updateHint();
}
function victory() {
  state.status = 'won'; $('#won-coins').textContent = state.caught * config.reward;
  $('#won-level').textContent = state.level; $('#won-next').textContent = lifeFor(state.level + 1);
  const nw = worldFor(state.level + 1); $('#won-world').textContent = `${nw.icon} ${nw.name}`;
  $('#won').classList.add('show'); updateHint();
}
function gameOver() {
  if (state.status !== 'running') return;
  state.status = 'over'; $('#over-caught').textContent = state.caught; $('#over-level').textContent = state.level;
  $('#over').classList.add('show'); updateHint();
}

// ---------- past ----------
const getBait = () => bait;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundPoint(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const hit = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, hit) ? hit : null;
}
function constrain(def, x, z) {
  if (def.fixed) return null;                                                          // návnada je pevná, nedá se pokládat
  if (def.step) return Math.abs(z) > P.halfWidth + 0.1 ? null : { x: clamp(x, P.start + 1.5, P.end - 1.5), z: 0 };   // nášlapný díl leží uprostřed cesty
  if (Math.abs(z) > FIELD.z || Math.abs(x) > FIELD.x) return null;                    // ostatní pasti mohou přilétnout odkudkoli na hřišti, i mimo pěšinku
  return { x, z };
}
const FIELD = { x: 15.5, z: 6.5 };
function addRange(part, def) {                       // kruh dosahu výbuchu: zelený = vydra u návnady je v dosahu, červený = past by nic nezasáhla
  const R = blastReach(def), ok = Math.hypot(part.position.x - bait.position.x, part.position.z - bait.position.z) <= R;
  let ring = part.userData.range;
  if (!ring) { ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; part.add(ring); part.userData.range = ring; }
  ring.scale.setScalar(R); ring.material.color.set(ok ? 0x66ff88 : 0xff5252); return ok;
}
const faceBait = (part) => part.userData.setFace(Math.atan2(-(bait.position.z - part.position.z), bait.position.x - part.position.x));   // vždy čelem k návnadě
function placePart(id, x, z) {
  const def = partDefs.find((p) => p.id === id); if (!def) return null;
  if (isSpent(id)) return null;                                                       // vyčerpaná past (limit použití)
  const pos = constrain(def, x, z); if (!pos) return null;
  const part = createPart(id, def); part.position.set(pos.x, 0, pos.z); faceBait(part); tintPart(part); if (def.blast) addRange(part, def); part.userData.snap = snapshot(part); scene.add(part); state.parts.push(part);
  updateHint(); return part;
}
function disposeObj(obj) { scene.remove(obj); obj.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
function removePart(p) { disposeObj(p); state.parts = state.parts.filter((x) => x !== p); updateHint(); }
function clearParts() { [...state.parts].forEach(removePart); }

// ---------- efekty ----------
const puffGeo = new THREE.SphereGeometry(0.18, 8, 6);
const POOF_COLORS = { dust: [0xffffff, 0xffd54f], steam: [0xffffff, 0xcfd8dc], confetti: [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047, 0xe91e63], snow: [0xffffff, 0xb3e5fc], bubbles: [0xb3e5fc, 0xe1f5fe] };
function poof(pos, kind = 'dust') {
  const cols = POOF_COLORS[kind] || POOF_COLORS.dust;
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length], transparent: true }));
    m.position.set(pos.x, 1 + Math.random() * 1.2, pos.z); scene.add(m);
    state.fx.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3), life: 0 });
  }
}
function toScreen(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight }; }
function coinPopup(pos, text, cls = '') {
  const el = document.createElement('div'); el.className = 'coin ' + cls; el.textContent = text;
  const s = toScreen(pos.clone().setY(3.4)); el.style.left = `${s.x}px`; el.style.top = `${s.y}px`;
  $('#overlay').appendChild(el); setTimeout(() => el.remove(), 1300);
}

// ---------- krok hry ----------
const REARM_AT = 3.0, REARM_TIME = 0.6;   // past se znovu natáhne nejdřív REARM_AT s po spuštění, ale vždy až po posledním dopadu (tr.rearmAt)
let time = 0;
function step(dt) {
  time += dt; updateActors(dt, time);
  if (state.status === 'running') {
    state.nextSpawn -= dt;
    if (state.nextSpawn <= 0 && state.spawned < config.otters) { spawnOtter(); state.nextSpawn = config.spawn.interval; }
    if (state.spawned >= config.otters && state.otters.length === 0) victory();   // všechny vydry zastaveny
  }
  if (state.status !== 'over') for (const o of [...state.otters]) updateOtter(o, dt, time);
  for (const tr of [...state.firing]) {
    tr.t += dt;
    if (tr.bait) { if (tr.t < 1.4) bait.userData.fire(tr.t); else if (!tr.baitDone) { bait.userData.reset(); tr.baitDone = true; } }
    if (tr.t <= tr.rearmAt) for (const p of tr.parts) { const t = tr.t - p.delay; if (t >= 0) p.obj.userData.fire(t, p.ctx); }
    else {                                     // past se znovu natáhne do výchozí polohy
      const u = clamp((tr.t - tr.rearmAt) / REARM_TIME, 0, 1);
      tr.from ||= tr.parts.map((p) => snapshot(p.obj));
      tr.parts.forEach((p, i) => {
        const snap = p.obj.userData.snap; if (!snap) return;
        if (u < 1) blend(snap, tr.from[i], u);
        else { restore(snap); delete p.obj.userData.base; p.obj.userData.busy = false; }
      });
      if (u >= 1) { state.firing = state.firing.filter((x) => x !== tr); tr.parts.forEach((p) => { if (p.obj.userData.spent) removePart(p.obj); }); }   // vyčerpaná past po posledním použití zmizí
    }
  }
  for (const c of state.craters) { c.shown += (c.r - c.shown) * Math.min(1, dt * 6); c.obj.scale.setScalar(Math.max(0.01, c.shown / 0.95)); }   // díra plynule roste
  for (const f of [...state.fx]) {
    f.life += dt; f.m.position.addScaledVector(f.v, dt); f.v.y -= 4 * dt;
    f.m.material.opacity = Math.max(0, 1 - f.life / 0.9); f.m.scale.setScalar(1 + f.life * 1.5);
    if (f.life > 0.9) { scene.remove(f.m); f.m.material.dispose(); state.fx = state.fx.filter((x) => x !== f); }
  }
}
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - last) / 1000) * state.timeScale; last = now;
  if (!state.paused) for (let r = dt; r > 1e-6; r -= 0.05) step(Math.min(0.05, r));
  renderer.render(scene, camera);
});

// ---------- UI ----------
function refreshHud() { if (state.world) $('#worldPill').textContent = `${state.world.icon} ${state.world.name}`; $('#level').textContent = state.level; $('#coins').textContent = state.coins; $('#caught').textContent = `${state.caught} / ${config.otters}`; }
function addCoins(n) { state.coins += n; persist(); refreshHud(); }
const blastReach = (def) => def.radius * ENVMODS.blast;
const inReach = (p) => { const d = defOf(p.userData.partId); return !d?.blast || Math.hypot(p.position.x - bait.position.x, p.position.z - bait.position.z) <= blastReach(d); };   // výbušnina zabere, jen když je vydra (u návnady) v dosahu
const hitsNow = () => state.parts.reduce((n, p) => n + (inReach(p) ? (defOf(p.userData.partId)?.hits ?? 1) : 0), 0);
function updateHint() {
  const h = $('#hint'); h.classList.remove('warn');
  const need = lifeFor(state.level), n = hitsNow(), tail = `Údery pasti: ${n} / ${need}`;
  if (state.status === 'over') h.textContent = 'Vydra prošla! Konec hry.';
  else if (state.status === 'won') h.textContent = 'Všechny vydry zastaveny!';
  else if (state.status === 'idle') h.textContent = `Samotná návnada není past – polož díly kamkoli na hřiště (nášlapné na cestu) a stiskni Start. Každý díl dá jeden úder, vydry v levelu ${state.level} omdlí až od ${need}. ${tail}`;
  else h.textContent = `Vydra ${Math.min(state.spawned + 1, config.otters)} z ${config.otters}. ${tail}`;
  if (state.status !== 'over' && state.status !== 'won' && n < need) h.classList.add('warn');
}
function setTool(id) {
  state.tool = state.tool === id ? null : id;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.id === state.tool));
  if (ghost) { disposeObj(ghost); ghost = null; }
  renderer.domElement.style.cursor = state.tool ? 'crosshair' : 'default';
}
let ghost = null;
const bar = $('#toolbar');
const CATS = [['drop', '⬇️ Padají'], ['roll', '⚪ Kutálí se'], ['slide', '🛷 Kloužou'], ['lob', '🏹 Obloukem'], ['fly', '🚀 Letí'], ['blast', '💥 Výbušniny'], ['step', '🪤 Nášlapné']];
const tabs = document.createElement('div'); tabs.id = 'tabs'; bar.before(tabs);
function showCat(cat) {
  tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.cat === cat));
  bar.querySelectorAll('.tool').forEach((t) => { t.style.display = t.dataset.cat === cat ? '' : 'none'; });
}
for (const [cat, label] of CATS) {
  const n = partDefs.filter((d) => !d.fixed && d.cat === cat).length; if (!n) continue;
  const t = document.createElement('button'); t.className = 'tab'; t.dataset.cat = cat; t.textContent = `${label} (${n})`; t.onclick = () => showCat(cat); tabs.appendChild(t);
}
for (const d of partDefs.filter((p) => !p.fixed)) {
  const b = document.createElement('button'); b.className = 'tool'; b.dataset.id = d.id; b.dataset.cat = d.cat; b.title = d.desc;
  b.innerHTML = `<span>${d.icon}</span>${d.name}<small class="uses"></small>`; b.onclick = () => setTool(d.id); bar.appendChild(b);
}
showCat('drop');
renewUses();
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!state.tool || state.paused) return;
  const p = groundPoint(e); const def = partDefs.find((d) => d.id === state.tool);
  const pos = p && constrain(def, p.x, p.z);
  if (!pos) { if (ghost) ghost.visible = false; renderer.domElement.style.cursor = 'not-allowed'; return; }
  renderer.domElement.style.cursor = 'crosshair';
  if (!ghost) {
    ghost = createPart(state.tool, def); tintPart(ghost);
    ghost.traverse((m) => { if (m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.5; m.castShadow = false; } });
    scene.add(ghost);
  }
  ghost.visible = true; ghost.position.set(pos.x, 0, pos.z); faceBait(ghost); if (def.blast) addRange(ghost, def);
});
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (state.paused || state.status === 'over') return;
  if (e.button === 2) {                                       // pravé tlačítko = smazat díl
    ray.setFromCamera(ndc.set(((e.clientX) / innerWidth) * 2 - 1, -((e.clientY) / innerHeight) * 2 + 1), camera);
    const hit = ray.intersectObjects(state.parts, true)[0]; if (!hit) return;
    let o = hit.object; while (o && !o.userData.partId) o = o.parent;
    if (o) removePart(o); return;
  }
  if (e.button !== 0 || !state.tool) return;
  const p = groundPoint(e); if (p) placePart(state.tool, p.x, p.z);
});
$('#start').onclick = () => { if (state.status !== 'idle') return; state.status = 'running'; state.nextSpawn = config.spawn.firstDelay; $('#start').style.display = 'none'; updateHint(); };
$('#clear').onclick = clearParts;
$('#again').onclick = restart;
$('#againWon').onclick = () => { state.level++; persist(); restart(); };      // další level: vydry vydrží o úder víc
function restart() {
  [...state.otters].forEach(removeOtter); clearParts();
  if (state.world !== worldFor(state.level)) setWorld(worldFor(state.level));                  // nový level = nové místo
  renewUses();
  state.firing.forEach((tr) => tr.parts.forEach((p) => disposeObj(p.obj))); state.firing = [];
  state.craters.forEach((c) => disposeObj(c.obj)); state.craters = [];
  state.caught = 0; state.spawned = 0; state.status = 'idle'; state.nextSpawn = 0;
  $('#over').classList.remove('show'); $('#won').classList.remove('show'); $('#start').style.display = ''; refreshHud(); updateHint();
}

// ---------- obchod ----------
const previews = {};
function renderPreviews() {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); r.setSize(180, 230);
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 180 / 230, 0.1, 50);
  s.add(new THREE.HemisphereLight(0xffffff, 0x886644, 1.2)); const l = new THREE.DirectionalLight(0xffffff, 1.4); l.position.set(3, 5, 6); s.add(l);
  cam.position.set(0, 1.9, 7.5); cam.lookAt(0, 1.3, 0);
  for (const sk of skins) {
    const o = createOtter({ skin: sk.id, look: sk.look }); o.rotation.y = 0.5; o.userData.update(1); s.add(o);
    r.render(s, cam); previews[sk.id] = r.domElement.toDataURL(); s.remove(o);
  }
  cam.position.set(0, 2.6, 4.2); cam.lookAt(0, 2.15, 0);                                  // čepičky: detail hlavy
  for (const h of hats) {
    const o = createOtter({ skin: 'classic', hat: h }); o.rotation.y = 0.5; o.userData.update(1); s.add(o);
    r.render(s, cam); previews['hat:' + h.id] = r.domElement.toDataURL(); s.remove(o);
  }
  r.dispose();
}
renderPreviews();
let shopTab = 'skins';
function renderShop() {
  $('#shop-coins').textContent = state.coins;
  $('#shopTabs').innerHTML = '';
  for (const [id, label] of [['skins', '🦦 Vzhledy'], ['hats', '🎩 Čepičky']]) {
    const t = document.createElement('button'); t.className = 'tab' + (shopTab === id ? ' on' : ''); t.dataset.shoptab = id; t.textContent = label;
    t.onclick = () => { shopTab = id; renderShop(); }; $('#shopTabs').appendChild(t);
  }
  $('#cards').innerHTML = '';
  const hatsTab = shopTab === 'hats', list = hatsTab ? hats : skins, ownedList = hatsTab ? state.hats : state.owned;
  for (const sk of list) {
    const owned = ownedList.includes(sk.id), can = state.coins >= sk.price;
    const c = document.createElement('div'); c.className = 'card' + (owned ? ' owned' : '');
    c.innerHTML = `<img src="${previews[(hatsTab ? 'hat:' : '') + sk.id]}" alt=""><b>${sk.name}</b><small>${sk.desc}</small>`;
    const b = document.createElement('button'); b.dataset[hatsTab ? 'hat' : 'skin'] = sk.id;
    b.textContent = owned ? 'Máš ✔' : `Koupit za ${sk.price} 🪙`; b.disabled = owned || !can;
    b.onclick = () => { if ((hatsTab ? buyHat : buy)(sk.id)) renderShop(); };
    c.appendChild(b); $('#cards').appendChild(c);
  }
}
function buyHat(id) {
  const h = hats.find((x) => x.id === id);
  if (!h || state.hats.includes(id) || state.coins < h.price) return false;
  state.coins -= h.price; state.hats.push(id); persist(); refreshHud(); return true;
}
function buy(id) {
  const sk = skins.find((s) => s.id === id);
  if (!sk || state.owned.includes(id) || state.coins < sk.price) return false;
  state.coins -= sk.price; state.owned.push(id); persist(); refreshHud(); return true;
}
const muteUi = () => { $('#mute').textContent = sfx.muted ? '🔇' : '🔊'; };
muteUi(); $('#mute').onclick = () => { sfx.muted = !sfx.muted; muteUi(); persist(); };
$('#shopBtn').onclick = () => { state.paused = true; renderShop(); $('#shop').classList.add('show'); };
$('#shopClose').onclick = () => { state.paused = false; last = performance.now(); $('#shop').classList.remove('show'); };

setWorld(worldFor(state.level)); updateHint();
// pro automatické testy
window.__game = {
  ctxFor, uses: () => state.uses, isSpent, renewUses, refreshTools, actors: () => actors, actorFart, hats, hatIds: hats.map((h) => h.id), buyHat, sfx, setWorld: (id) => setWorld(worldData.worlds.find((w) => w.id === id)), worlds: worldData.worlds, FIELD,
  skinCount: skins.length, partDefs, skinIds: skins.map((s) => s.id), state, config, bait, lifeFor, spawnOtter, placePart, getBait, buy, addCoins, restart, clearParts,
  worldToScreen: (x, y, z) => toScreen(new THREE.Vector3(x, y, z)),
};
window.__ready = true;
