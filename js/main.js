import * as THREE from '../vendor/three.module.js';
import { createOtter, HEAD_BASE } from './otter.js';
import { createPart } from './parts.js';

const load = (n) => fetch(`data/${n}.json`).then((r) => r.json());
const [config, skins, partDefs] = await Promise.all([load('config'), load('skins'), load('parts')]);
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (u) => 1 - (1 - u) * (1 - u);

// ---------- stav a uložení ----------
const SAVE_KEY = 'vydry-save-v1';
let save = {}; try { save = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); } catch { /* bez uložení */ }
const state = {
  coins: save.coins || 0, owned: save.owned || ['classic'],
  caught: 0, spawned: 0, status: 'idle', paused: false, timeScale: 1,
  nextSpawn: 0, otters: [], parts: [], firing: [], fx: [], tool: null,
};
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ coins: state.coins, owned: state.owned })); } catch { /* ignore */ } };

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

scene.add(new THREE.HemisphereLight(0xffffff, 0x6a8f5a, 0.9));
const sun = new THREE.DirectionalLight(0xfff2cc, 1.5); sun.position.set(-8, 14, 10); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 14, bottom: -12 }); scene.add(sun);

const box = (w, h, d, color, x, y, z, o = {}) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
};
box(70, 0.4, 24, 0x5fae57, 0, -0.2, 5);                                                   // tráva
box(70, 0.3, 16, 0x3b8fd0, 0, -0.25, -15, { transparent: true, opacity: 0.88 });            // řeka vzadu
const P = config.path, pathLen = P.end - P.start + 2;
box(pathLen + 2, 0.06, P.halfWidth * 2 + 0.2, 0xc9a66b, (P.start + P.end) / 2, 0.03, 0);   // dráha
for (const z of [-P.halfWidth - 0.35, P.halfWidth + 0.35]) box(pathLen, 0.55, 0.4, 0x3f8f3a, (P.start + P.end) / 2, 0.27, z); // živé ploty
box(0.3, 0.03, P.halfWidth * 2, 0xe53935, P.end, 0.07, 0);                                 // cílová čára
function label(text, w, h, bg = '#c62828') {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff'; x.font = `bold ${Math.round(c.height * 0.55)}px Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}
const endSign = label('KONEC ►', 3, 0.8); endSign.position.set(P.end, 2.3, 2.4); scene.add(endSign);
box(0.15, 2.2, 0.15, 0x7b5a3a, P.end, 1.1, 2.4 - 0.1);
const startSign = label('NORA', 2.2, 0.7, '#5d4037'); startSign.position.set(P.start - 0.2, 2.3, 2.4); scene.add(startSign);
box(0.15, 2.2, 0.15, 0x7b5a3a, P.start - 0.2, 1.1, 2.3);
const burrow = new THREE.Mesh(new THREE.SphereGeometry(1.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4e342e }));
burrow.position.set(P.start - 1.1, 0, 0); burrow.scale.set(1, 0.9, 1.2); scene.add(burrow);
for (const [x, z, s] of [[-13, -5, 1], [13, -4.5, 1.2], [-6, -5.5, 0.9], [6, -6, 1]]) {   // stromy
  box(0.5, 3 * s, 0.5, 0x7b5a3a, x, 1.5 * s, z);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.7 * s, 16, 12), new THREE.MeshStandardMaterial({ color: 0x4e9c4a })); crown.position.set(x, 3.8 * s, z); crown.castShadow = true; scene.add(crown);
}

// ---------- vydry ----------
function spawnOtter() {
  const skin = state.owned[Math.floor(Math.random() * state.owned.length)];
  const wrap = createOtter({ skin });
  const root = new THREE.Group(); root.add(wrap); root.rotation.y = Math.PI / 2; root.scale.setScalar(1.2);
  root.position.set(P.start, 0, 0); scene.add(root);
  const speed = Math.min(config.speed.max, config.speed.base + state.spawned * config.speed.step);
  state.spawned++;
  const o = { root, wrap, ud: wrap.userData, state: 'walk', t: 0, phase: Math.random() * 6, speed, skin, bubble: null };
  o.ud.setEyes(1); state.otters.push(o); updateHint(); return o;
}
const setArms = (o, rx, ry) => o.ud.arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.x = rx(i); a.rotation.y = s * ry(i); });
function say(o, text) {
  if (!o.bubble) { o.bubble = document.createElement('div'); o.bubble.className = 'bubble'; $('#overlay').appendChild(o.bubble); }
  o.bubble.textContent = text;
}
function updateOtter(o, dt, time) {
  o.t += dt; const ud = o.ud, w = o.wrap, C = config;
  ud.update(time);
  if (o.state === 'walk') {
    o.phase += dt * o.speed * 4.5; o.root.position.x += o.speed * dt;
    o.root.position.y = Math.abs(Math.sin(o.phase)) * 0.07; w.rotation.z = Math.sin(o.phase) * 0.07;
    setArms(o, (i) => Math.sin(o.phase + i * Math.PI) * 0.5, () => 0.15);
    const bait = getBait();
    if (bait && o.root.position.x >= bait.position.x - 0.05) trigger(o);
    else if (o.root.position.x >= P.end) gameOver();
  } else if (o.state === 'scream') {                       // 1 s stojí, křičí a mává rukama
    const t = o.t; o.root.position.y = Math.abs(Math.sin(t * 13)) * 0.12; w.rotation.z = Math.sin(t * 31) * 0.1;
    ud.setMouth(0.6 + 0.4 * Math.sin(t * 22)); ud.setEyes(1);
    setArms(o, (i) => Math.sin(t * 15 + i * 2) * 0.9, (i) => 1.7 + 1.1 * Math.sin(t * 19 + i * 1.7));
    ud.head.rotation.x = HEAD_BASE - 0.35 + Math.sin(t * 9) * 0.1;
    if (o.t >= C.scream) { o.state = 'fake'; o.t = 0; ud.setMouth(0); say(o, 'Ach… omdlévám…'); }
  } else if (o.state === 'fake') {                          // předstírá omdlení… a kouká jedním okem
    const u = o.t / C.fakeFaint, d = easeOut(clamp(u / 0.3, 0, 1));
    o.root.position.y = 0; w.rotation.z = Math.sin(o.t * 6) * 0.08 * d;
    ud.head.rotation.x = HEAD_BASE - 0.35 + 1.05 * d;
    setArms(o, () => 0.2 * d, () => 1.7 * (1 - d) + 0.15 * d);
    ud.setEyes(u > 0.5 && u < 0.8 ? 0.12 : 0.12, u > 0.5 && u < 0.8 ? 1 : 0.12);
    if (u >= 1) { o.state = 'faint'; o.t = 0; say(o, '*opravdu omdlela*'); }
  } else if (o.state === 'faint') {                         // opravdu omdlí ve stoje
    const u = o.t / C.faint;
    ud.setEyes(0.1); ud.head.rotation.x = HEAD_BASE + 0.75 + Math.sin(o.t * 3) * 0.05;
    w.rotation.z = Math.sin(o.t * 3.2) * (0.05 + 0.14 * u); w.rotation.x = Math.sin(o.t * 2.1) * 0.05;
    setArms(o, () => 0.05, () => 0.1);
    if (u >= 1) { poof(o.root.position); removeOtter(o); }
  }
  if (o.bubble) { const s = toScreen(o.root.position.clone().setY(3.3)); o.bubble.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`; }
}
function removeOtter(o) {
  scene.remove(o.root); o.bubble?.remove();
  o.root.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
  state.otters = state.otters.filter((x) => x !== o);
}
function trigger(o) {                                       // vydra stoupla na spouštěč
  o.state = 'scream'; o.t = 0; o.root.position.y = 0; say(o, ['AAAAÁ!', 'NÉÉÉÉ!', 'PANIKAAA!'][state.caught % 3]);
  state.caught++; addCoins(config.reward); coinPopup(o.root.position, `+${config.reward} 🪙`);
  const bait = getBait(), bp = bait.position.clone(), parts = state.parts.splice(0);   // past je jednorázová
  state.firing.push({
    t: 0,
    parts: parts.map((p) => {
      const d = new THREE.Vector3(bp.x - p.position.x, 0, bp.z - p.position.z);
      return { obj: p, delay: p === bait ? 0 : Math.min(0.6, d.length() * 0.06), dir: d.length() < 0.3 ? new THREE.Vector3(1, 0, 0) : d.normalize() };
    }),
  });
  updateHint(); refreshHud();
}
function victory() {
  state.status = 'won'; $('#won-coins').textContent = state.caught * config.reward;
  $('#won').classList.add('show'); updateHint();
}
function gameOver() {
  if (state.status !== 'running') return;
  state.status = 'over'; $('#over-caught').textContent = state.caught;
  $('#over').classList.add('show'); updateHint();
}

// ---------- past ----------
const getBait = () => state.parts.find((p) => p.userData.partId === 'bait');
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundPoint(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const hit = new THREE.Vector3();
  return ray.ray.intersectPlane(plane, hit) ? hit : null;
}
function constrain(def, x, z) {
  if (def.onPath) return { x: clamp(x, P.start + 1.2, P.end - 1), z: 0 };            // návnada leží na cestě
  if (Math.abs(z) < P.halfWidth + 1.0 || z > 11 || z < -6.5 || Math.abs(x) > 14) return null; // díly mimo dráhu, volně
  return { x, z };
}
function placePart(id, x, z) {
  const def = partDefs.find((p) => p.id === id); if (!def) return null;
  const pos = constrain(def, x, z); if (!pos) return null;
  if (def.limit) for (const old of state.parts.filter((p) => p.userData.partId === id).slice(0, Math.max(0, state.parts.filter((p) => p.userData.partId === id).length - def.limit + 1))) removePart(old);
  const part = createPart(id); part.position.set(pos.x, 0, pos.z); scene.add(part); state.parts.push(part);
  updateHint(); return part;
}
function disposeObj(obj) { scene.remove(obj); obj.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
function removePart(p) { disposeObj(p); state.parts = state.parts.filter((x) => x !== p); updateHint(); }
function clearParts() { [...state.parts].forEach(removePart); }

// ---------- efekty ----------
const puffGeo = new THREE.SphereGeometry(0.18, 8, 6);
function poof(pos) {
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: i % 3 ? 0xffffff : 0xffd54f, transparent: true }));
    m.position.set(pos.x, 1 + Math.random() * 1.2, pos.z); scene.add(m);
    state.fx.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3), life: 0 });
  }
}
function toScreen(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight }; }
function coinPopup(pos, text) {
  const el = document.createElement('div'); el.className = 'coin'; el.textContent = text;
  const s = toScreen(pos.clone().setY(3.4)); el.style.left = `${s.x}px`; el.style.top = `${s.y}px`;
  $('#overlay').appendChild(el); setTimeout(() => el.remove(), 1300);
}

// ---------- krok hry ----------
let time = 0;
function step(dt) {
  time += dt;
  if (state.status === 'running') {
    state.nextSpawn -= dt;
    if (state.nextSpawn <= 0 && state.spawned < config.otters) { spawnOtter(); state.nextSpawn = config.spawn.interval; }
    if (state.spawned >= config.otters && state.otters.length === 0) victory();   // všechny vydry zastaveny
  }
  if (state.status !== 'over') for (const o of [...state.otters]) updateOtter(o, dt, time);
  for (const tr of [...state.firing]) {
    tr.t += dt;
    for (const p of tr.parts) { const t = tr.t - p.delay; if (t >= 0) p.obj.userData.fire(t, { dir: p.dir }); }
    if (tr.t > 2.4) for (const p of tr.parts) p.obj.scale.setScalar(Math.max(0.001, 1 - (tr.t - 2.4) / 0.3));
    if (tr.t > 2.7) { tr.parts.forEach((p) => disposeObj(p.obj)); state.firing = state.firing.filter((x) => x !== tr); }
  }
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
function refreshHud() { $('#coins').textContent = state.coins; $('#caught').textContent = `${state.caught} / ${config.otters}`; }
function addCoins(n) { state.coins += n; persist(); refreshHud(); }
function updateHint() {
  const h = $('#hint'); h.classList.remove('warn');
  if (state.status === 'over') h.textContent = 'Vydra prošla! Konec hry.';
  else if (state.status === 'won') h.textContent = 'Všechny vydry zastaveny!';
  else if (state.status === 'idle') h.textContent = getBait() ? 'Past je nastražená. Přidej libovolné díly kamkoli a stiskni Start.' : 'Vyber „Návnada“ a klikni na cestu. Pak můžeš přidat další díly kamkoli mimo cestu.';
  else if (!getBait()) { h.textContent = '⚠ Past není nastražená – postav návnadu na cestu!'; h.classList.add('warn'); }
  else h.textContent = `Past je nastražená. Vydra ${Math.min(state.spawned + 1, config.otters)} z ${config.otters} je na cestě.`;
}
function setTool(id) {
  state.tool = state.tool === id ? null : id;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('on', b.dataset.id === state.tool));
  if (ghost) { disposeObj(ghost); ghost = null; }
  renderer.domElement.style.cursor = state.tool ? 'crosshair' : 'default';
}
let ghost = null;
const bar = $('#toolbar');
for (const d of partDefs) {
  const b = document.createElement('button'); b.className = 'tool'; b.dataset.id = d.id; b.title = d.desc;
  b.innerHTML = `<span>${d.icon}</span>${d.name}`; b.onclick = () => setTool(d.id); bar.appendChild(b);
}
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!state.tool || state.paused) return;
  const p = groundPoint(e); const def = partDefs.find((d) => d.id === state.tool);
  const pos = p && constrain(def, p.x, p.z);
  if (!pos) { if (ghost) ghost.visible = false; renderer.domElement.style.cursor = 'not-allowed'; return; }
  renderer.domElement.style.cursor = 'crosshair';
  if (!ghost) {
    ghost = createPart(state.tool);
    ghost.traverse((m) => { if (m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.5; m.castShadow = false; } });
    scene.add(ghost);
  }
  ghost.visible = true; ghost.position.set(pos.x, 0, pos.z);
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
$('#again').onclick = restart; $('#againWon').onclick = restart;
function restart() {
  [...state.otters].forEach(removeOtter); clearParts();
  state.firing.forEach((tr) => tr.parts.forEach((p) => disposeObj(p.obj))); state.firing = [];
  state.caught = 0; state.spawned = 0; state.status = 'idle'; state.nextSpawn = 0;
  $('#over').classList.remove('show'); $('#won').classList.remove('show'); $('#start').style.display = ''; refreshHud(); updateHint();
}

// ---------- obchod ----------
const previews = {};
function renderPreviews() {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); r.setSize(180, 230);
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 180 / 230, 0.1, 50);
  cam.position.set(0, 1.9, 7.5); cam.lookAt(0, 1.3, 0);
  s.add(new THREE.HemisphereLight(0xffffff, 0x886644, 1.2)); const l = new THREE.DirectionalLight(0xffffff, 1.4); l.position.set(3, 5, 6); s.add(l);
  for (const sk of skins) {
    const o = createOtter({ skin: sk.id }); o.rotation.y = 0.5; o.userData.update(1); s.add(o);
    r.render(s, cam); previews[sk.id] = r.domElement.toDataURL(); s.remove(o);
  }
  r.dispose();
}
renderPreviews();
function renderShop() {
  $('#shop-coins').textContent = state.coins;
  $('#cards').innerHTML = '';
  for (const sk of skins) {
    const owned = state.owned.includes(sk.id), can = state.coins >= sk.price;
    const c = document.createElement('div'); c.className = 'card' + (owned ? ' owned' : '');
    c.innerHTML = `<img src="${previews[sk.id]}" alt=""><b>${sk.name}</b><small>${sk.desc}</small>`;
    const b = document.createElement('button'); b.dataset.skin = sk.id;
    b.textContent = owned ? 'Máš ✔' : `Koupit za ${sk.price} 🪙`; b.disabled = owned || !can;
    b.onclick = () => { if (buy(sk.id)) renderShop(); };
    c.appendChild(b); $('#cards').appendChild(c);
  }
}
function buy(id) {
  const sk = skins.find((s) => s.id === id);
  if (!sk || state.owned.includes(id) || state.coins < sk.price) return false;
  state.coins -= sk.price; state.owned.push(id); persist(); refreshHud(); return true;
}
$('#shopBtn').onclick = () => { state.paused = true; renderShop(); $('#shop').classList.add('show'); };
$('#shopClose').onclick = () => { state.paused = false; last = performance.now(); $('#shop').classList.remove('show'); };

refreshHud(); updateHint();
// pro automatické testy
window.__game = {
  state, config, spawnOtter, placePart, getBait, buy, addCoins, restart,
  worldToScreen: (x, y, z) => toScreen(new THREE.Vector3(x, y, z)),
};
window.__ready = true;
