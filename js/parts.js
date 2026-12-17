import * as THREE from '../vendor/three.module.js';

// Díly pasti. Každý díl má:
//   userData.fire(t, ctx)  – animace t sekund po spuštění (opravdový pohyb: pád se zrychlením, kutálení, oblouk…)
//   userData.impact(ctx)   – za kolik sekund po spuštění díl DOPADNE na vydru (v tu chvíli se počítá úder)
//   userData.step          – nášlapná deska: spouští se sama šlápnutím, ne návnadou
// ctx = { target (poloha vydry), dx, dz, dist (vzdálenost dílu od vydry), dir (směr k vydře ve světě), ldx, ldz, ldir (totéž v otočeném souřadném systému dílu) }
// Poloha dílu nikdy nerozhoduje o tom, jestli past funguje – jen za jak dlouho úder dorazí.
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const mk = (geo, m, x, y, z, parent) => {
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const baseOf = (g) => (g.userData.base ||= g.position.clone());
// Prostředí (svět levelu, data/worlds.json → mods): násobí rychlost kutálení/klouzání, tíhu, délku oblouků, rychlost letu a dosah výbuchů.
// Dílům se předává při stavbě (main.js po změně světa díly postaví znovu).
export const ENV = { roll: 1, slide: 1, gravity: 1, lob: 1, fly: 1, blast: 1 };
export function setEnv(mods = {}) { Object.assign(ENV, { roll: 1, slide: 1, gravity: 1, lob: 1, fly: 1, blast: 1 }, mods); }
const GRAV = () => 14 * ENV.gravity;   // „tíha“ ve hře (jednotek/s²)
const wood = () => mat(0x7b5a3a);

function gallows(g, h) {               // sloupky po stranách cesty a trám přes ni – vydra projde pod ním
  for (const z of [-0.75, 0.75]) mk(new THREE.BoxGeometry(0.16, h, 0.16), wood(), 0, h / 2, z, g);
  mk(new THREE.BoxGeometry(0.16, 0.16, 1.66), wood(), 0, h, 0, g);
}

export const BUILDERS = {
  bait() {
    const g = new THREE.Group();
    const plate = mk(new THREE.CylinderGeometry(0.55, 0.6, 0.1, 24), mat(0x6d4c41, { emissive: 0x331a00 }), 0, 0.05, 0, g);
    const ring = mk(new THREE.TorusGeometry(0.58, 0.04, 8, 32), mat(0xffb300, { emissive: 0x553300 }), 0, 0.1, 0, g);
    ring.rotation.x = Math.PI / 2;
    const fish = new THREE.Group(); fish.position.y = 0.32; g.add(fish);
    const fm = mat(0x90a4ae, { metalness: 0.25 });
    mk(new THREE.SphereGeometry(0.26, 16, 12), fm, 0, 0, 0, fish).scale.set(1.8, 0.8, 0.7);
    mk(new THREE.ConeGeometry(0.16, 0.3, 4), fm, 0.55, 0, 0, fish).rotation.z = -Math.PI / 2;
    mk(new THREE.SphereGeometry(0.04, 8, 6), mat(0x111111), -0.3, 0.08, 0.14, fish);
    g.userData.fire = (t) => {
      plate.position.y = 0.05 - 0.04 * clamp01(t * 8);
      fish.position.y = 0.32 + Math.abs(Math.sin(t * 9)) * 0.3 * Math.max(0, 1 - t * 0.9);
      fish.rotation.z = Math.sin(t * 14) * 0.3;
    };
    g.userData.reset = () => { plate.position.y = 0.05; fish.position.y = 0.32; fish.rotation.z = 0; };   // návnada je zase nachystaná
    return g;
  },

  // Kotva: lano praskne, kotva padá se zrychlením (y = H − ½·g·t²), dopadne, odskočí a po zemi se rozběhne rázová vlna k vydře.
  anvil() {
    const g = new THREE.Group();
    gallows(g, 3);
    const rope = mk(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), mat(0x444444), 0, 2.55, 0, g);
    const H = 2.0, Tf = Math.sqrt((2 * H) / GRAV()), SPEED = 7;
    const a = new THREE.Group(); a.position.y = H; a.rotation.y = Math.PI / 2; g.add(a);
    const iron = mat(0x607d8b, { metalness: 0.6, roughness: 0.4 });
    mk(new THREE.BoxGeometry(0.9, 0.3, 0.5), iron, 0, 0.15, 0, a);
    mk(new THREE.BoxGeometry(1.1, 0.26, 0.6), iron, 0, 0.43, 0, a);
    mk(new THREE.ConeGeometry(0.2, 0.5, 8), iron, 0.75, 0.43, 0, a).rotation.z = -Math.PI / 2;
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    wave.rotation.x = -Math.PI / 2; wave.position.y = 0.06; wave.visible = false; g.add(wave);
    g.userData.impact = (c) => Tf + c.dist / SPEED;
    g.userData.probe = () => a.position.y;               // pro testy: výška kotvy
    g.userData.fire = (t, c) => {
      rope.visible = t < 0.08;
      if (t < Tf) { a.position.y = H - 0.5 * GRAV() * t * t; a.rotation.z = Math.sin(t * 18) * 0.06 * (1 - t / Tf); }
      else {
        const tb = t - Tf, k = Math.exp(-tb * 12);
        a.position.y = Math.abs(Math.sin(tb * 11)) * 0.3 * Math.exp(-tb * 5.5); a.rotation.z = 0;
        a.scale.set(1 + 0.15 * k, 1 - 0.22 * k, 1);
        const r = SPEED * tb, R = c.dist + 1.2;
        wave.visible = r < R; wave.scale.setScalar(Math.max(0.01, r)); wave.material.opacity = Math.max(0, 0.85 * (1 - r / R));
      }
    };
    return g;
  },

  // Koule: rozjede se k vydře se zrychlením, narazí do ní a odskočí.
  ball() {
    const g = new THREE.Group();
    const b = new THREE.Group(); b.position.y = 0.45; g.add(b);
    mk(new THREE.SphereGeometry(0.45, 24, 16), mat(0xe53935), 0, 0, 0, b);
    mk(new THREE.TorusGeometry(0.45, 0.06, 8, 32), mat(0xffffff), 0, 0, 0, b);
    const A = 7 * ENV.roll, stop = (c) => Math.max(c.dist - 0.8, 0.01);
    g.userData.impact = (c) => Math.sqrt((2 * stop(c)) / A);
    g.userData.fire = (t, c) => {
      const base = baseOf(g), S = stop(c), T = Math.sqrt((2 * S) / A), d = c.dir, ld = c.ldir;
      const s = t < T ? 0.5 * A * t * t : S - 0.5 * (1 - Math.exp(-(t - T) * 5));            // po nárazu odskočí zpět
      g.position.set(base.x + d.x * s, base.y, base.z + d.z * s);
      b.position.y = 0.45 + (t > T ? Math.abs(Math.sin((t - T) * 10)) * 0.4 * Math.exp(-(t - T) * 5) : 0);
      b.quaternion.setFromAxisAngle(new THREE.Vector3(ld.z, 0, -ld.x), s / 0.45);
    };
    return g;
  },

  // Pružina: stlačí se, svrchní deska vystřelí obloukem k vydře a trefí ji.
  spring() {
    const g = new THREE.Group();
    mk(new THREE.CylinderGeometry(0.5, 0.55, 0.12, 20), mat(0x546e7a), 0, 0.06, 0, g);
    const coil = new THREE.Group(); g.add(coil);
    for (let i = 0; i < 6; i++) { const r = mk(new THREE.TorusGeometry(0.28, 0.05, 8, 20), mat(0xff7043), 0, 0.2 + i * 0.1, 0, coil); r.rotation.x = Math.PI / 2; }
    const top = new THREE.Group(); top.position.y = 0.9; g.add(top);
    mk(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), mat(0xfdd835), 0, 0, 0, top);
    mk(new THREE.OctahedronGeometry(0.22), mat(0xffee58), 0, 0.25, 0, top);
    const Tw = 0.3, flight = (c) => (0.55 + 0.04 * c.dist) * ENV.lob;
    g.userData.impact = (c) => Tw + flight(c);
    g.userData.fire = (t, c) => {
      if (t < Tw) { coil.scale.y = 1 - 0.35 * Math.sin((t / Tw) * Math.PI / 2); top.position.y = 0.9 - 0.3 * Math.sin((t / Tw) * Math.PI / 2) * 0.35; return; }
      const tf = t - Tw, F = flight(c), u = clamp01(tf / F);
      coil.scale.y = 1 + 0.5 * Math.exp(-tf * 6) * Math.cos(tf * 25);
      top.rotation.y = tf * 9;
      if (u < 1) top.position.set(c.ldx * u, 0.9 + 0.9 * u + 12 * u * (1 - u) * 0.25 * 3, c.ldz * u);
      else { const tb = tf - F; top.position.set(c.ldx, Math.max(0.15, 1.8 - 6 * tb * tb), c.ldz); }   // po zásahu spadne
    };
    return g;
  },

  // Sud: převrátí se na bok a rozkutálí se k vydře.
  barrel() {
    const g = new THREE.Group();
    const b = new THREE.Group(); b.position.y = 0.45; g.add(b);
    mk(new THREE.CylinderGeometry(0.38, 0.38, 0.9, 20), mat(0x8d6e63), 0, 0, 0, b);
    for (const y of [-0.28, 0.28]) { const t = mk(new THREE.TorusGeometry(0.385, 0.03, 6, 24), mat(0x37474f), 0, y, 0, b); t.rotation.x = Math.PI / 2; }
    const A = 5 * ENV.roll, TIP = 0.4, stop = (c) => Math.max(c.dist - 0.8, 0.01);
    g.userData.impact = (c) => TIP + Math.sqrt((2 * stop(c)) / A);
    g.userData.fire = (t, c) => {
      const base = baseOf(g), S = stop(c), T = Math.sqrt((2 * S) / A), d = c.dir, ld = c.ldir;
      const tr = Math.max(0, t - TIP), s = tr < T ? 0.5 * A * tr * tr : S - 0.3 * (1 - Math.exp(-(tr - T) * 5));
      g.position.set(base.x + d.x * s, base.y, base.z + d.z * s);
      const tip = new THREE.Quaternion().setFromAxisAngle(ld, (Math.PI / 2) * easeOut(clamp01(t / TIP)));
      const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(ld.z, 0, -ld.x), s / 0.38);
      b.quaternion.copy(roll).multiply(tip);
      b.position.y = 0.45 - 0.07 * clamp01(t / TIP);
    };
    return g;
  },

  // Granát: leží tam, kam ho hráč položí. Po spuštění vyhodí čep, chvíli syčí (bliká) a vybuchne PŘESNĚ NA SVÉM MÍSTĚ.
  // Díra vznikne tam, kde ležel; vydru odhodí jen tehdy, když stojí v dosahu výbuchu (ctx.blastR, data/parts.json → radius).
  grenade() {
    const g = new THREE.Group(), FUSE = 0.7;
    const b = new THREE.Group(); b.position.y = 0.28; g.add(b);
    const green = mat(0x3e6b2e, { emissive: 0x000000 });
    mk(new THREE.SphereGeometry(0.26, 16, 12), green, 0, 0, 0, b).scale.set(1, 1.2, 1);
    for (const y of [-0.12, 0.02, 0.16]) { const r = mk(new THREE.TorusGeometry(0.255, 0.018, 6, 20), mat(0x24401b), 0, y, 0, b); r.rotation.x = Math.PI / 2; }
    mk(new THREE.CylinderGeometry(0.09, 0.11, 0.1, 10), mat(0x9e9e9e, { metalness: 0.6 }), 0, 0.37, 0, b);
    mk(new THREE.BoxGeometry(0.05, 0.03, 0.26), mat(0x9e9e9e, { metalness: 0.6 }), 0.1, 0.4, 0, b);
    const pin = new THREE.Group(); g.add(pin);
    mk(new THREE.TorusGeometry(0.08, 0.015, 6, 14), mat(0xffc107), 0, 0, 0, pin);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff9800, transparent: true, opacity: 0, depthWrite: false }));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0, depthWrite: false }));
    const blast = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    blast.rotation.x = -Math.PI / 2; blast.position.y = 0.06;
    fire.position.y = 0.9; core.position.y = 0.9;
    for (const o of [fire, core, blast]) { o.visible = false; g.add(o); }
    g.userData.impact = () => FUSE;
    g.userData.fire = (t, c) => {
      pin.visible = t < 0.6; pin.position.set(0.4 * t, 0.7 + 2.2 * Math.sin(clamp01(t / 0.6) * Math.PI), 0); pin.rotation.z = t * 9;
      const tb = t - FUSE;
      if (tb < 0) {
        b.position.y = 0.28 + Math.abs(Math.sin(t * 9)) * 0.05; b.rotation.z = Math.sin(t * 30) * 0.08;
        green.emissive.setHex(t > 0.1 && Math.floor(t * 14) % 2 ? 0xff1100 : 0x000000);       // syčí a bliká
      } else {
        b.visible = false;
        const e = easeOut(clamp01(tb / 0.3)), fade = Math.max(0, 1 - tb / 0.6);
        fire.visible = core.visible = blast.visible = fade > 0;
        fire.scale.setScalar(Math.max(0.01, 2.0 * e)); fire.material.opacity = 0.85 * fade;
        core.scale.setScalar(Math.max(0.01, 1.6 * e)); core.material.opacity = fade;
        blast.scale.setScalar(Math.max(0.01, (c.blastR || 2.4) * e)); blast.material.opacity = 0.8 * fade;   // rázová vlna do dosahu výbuchu
      }
    };
    return g;
  },

  // Nášlapná deska: spouští se sama, když na ni vydra stoupne. Zahoupne kladivem a vydru kopne.
  plate() {
    const g = new THREE.Group();
    const board = mk(new THREE.BoxGeometry(1.0, 0.1, 0.9), mat(0xa1887f), 0, 0.05, 0, g);
    for (const x of [-0.25, 0, 0.25]) mk(new THREE.BoxGeometry(0.03, 0.02, 0.9), mat(0x5d4037), x, 0.11, 0, g);
    mk(new THREE.BoxGeometry(0.25, 0.6, 0.25), wood(), 0, 0.3, 1.0, g);                        // sloupek s kladivem u okraje cesty
    const pivot = new THREE.Group(); pivot.position.set(0, 0.45, 1.0); pivot.rotation.x = 1.3; g.add(pivot);
    mk(new THREE.BoxGeometry(0.12, 0.12, 1.2), wood(), 0, 0, -0.6, pivot);
    mk(new THREE.BoxGeometry(0.4, 0.34, 0.34), mat(0x546e7a, { metalness: 0.4 }), 0, 0, -1.25, pivot);
    g.userData.step = true;
    g.userData.impact = () => 0.18;
    g.userData.fire = (t) => {
      board.position.y = 0.05 - 0.04 * clamp01(t * 10);
      pivot.rotation.x = t < 0.18 ? 1.3 * (1 - (t / 0.18) ** 2) : Math.abs(Math.sin((t - 0.18) * 9)) * 0.5 * Math.exp(-(t - 0.18) * 5);
    };
    return g;
  },

  // Záchytná síť: sbalená na trámu, po spuštění se rozvine a spadne na vydru.
  net() {
    const g = new THREE.Group();
    gallows(g, 2.8);
    const bundle = mk(new THREE.BoxGeometry(0.3, 0.12, 1.5), mat(0xeeeeee), 0, 2.72, 0, g);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.9 }));
    dome.position.y = 2.7; dome.visible = false; g.add(dome);
    const T0 = 0.2, flight = (c) => 0.6 + 0.03 * c.dist;
    g.userData.impact = (c) => T0 + flight(c);
    g.userData.fire = (t, c) => {
      bundle.visible = t < T0; dome.visible = t >= T0;
      const F = flight(c), u = clamp01((t - T0) / F), s = 0.25 + 0.75 * easeOut(u), land = Math.max(0, t - T0 - F);
      dome.position.set(c.ldx * u, 2.7 * (1 - u) + 1.4 * Math.sin(u * Math.PI), c.ldz * u);
      dome.scale.set(s * (1 + 0.06 * Math.sin(land * 14) * Math.exp(-land * 4)), 2.0 * s, s);
      dome.rotation.y = t * 2;
    };
    return g;
  },
};


// ---------- Díly z dat (data/parts.json: kind + params + items) ----------
// Díl je popsán daty: `items` (tvary: sphere[r] cone[r,h] cylinder[rTop,rBot,h] box[w,h,d] torus[R,tube]), `base` (pevné části) a `params`.
// Druhy pohybu (kind): drop (padá a rázová vlna), roll (kutálí/klouže po zemi), lob (letí obloukem), fly (letí rovně),
// blast (vybuchne na místě), step (nášlapný: pop / snap / swing). Poloha dílu nikdy nerozhoduje, jestli past funguje.
export { build as buildItems };
const hex = (c) => parseInt(c.replace('#', ''), 16);
const SHAPES = {
  sphere: (z) => new THREE.SphereGeometry(z[0], 16, 12), cone: (z) => new THREE.ConeGeometry(z[0], z[1], 14),
  cylinder: (z) => new THREE.CylinderGeometry(z[0], z[1], z[2], 18), box: (z) => new THREE.BoxGeometry(z[0], z[1], z[2]),
  torus: (z) => new THREE.TorusGeometry(z[0], z[1], 8, 24),
};
function build(parent, list = []) {                      // vrací materiály (kvůli blikání výbušnin)
  const mats = [];
  for (const it of list) {
    const m = new THREE.MeshStandardMaterial({ color: hex(it.color), roughness: it.metal ? 0.3 : 0.7, metalness: it.metal ? 0.8 : 0,
      emissive: it.emissive ? hex(it.emissive) : 0x000000, transparent: it.opacity != null, opacity: it.opacity ?? 1 });
    mats.push(m);
    for (const sgn of it.mirror ? [1, -1] : [1]) {
      const mesh = mk(SHAPES[it.shape](it.size), m, 0, 0, 0, parent);
      const p = it.pos || [0, 0, 0], r = (it.rot || [0, 0, 0]).map((d) => d * Math.PI / 180);
      mesh.position.set(p[0], p[1], p[2] * sgn); mesh.rotation.set(r[0] * sgn, r[1] * sgn, r[2]);
      if (it.scale) mesh.scale.set(...it.scale);
    }
  }
  return mats;
}
const waveRing = (g, color = 0xffffff) => {
  const w = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  w.rotation.x = -Math.PI / 2; w.position.y = 0.06; w.visible = false; g.add(w); return w;
};
const yaw = (d) => Math.atan2(-d.z, d.x);                // předmět míří po ose +x → natočit k vydře

const KINDS = {
  drop(d) {
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    const H = p.height ?? 2, Tf = Math.sqrt((2 * H) / GRAV()), SPEED = p.wave ?? 7;
    let rope = null;
    if (p.gallows) { gallows(g, H + 1); rope = mk(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), mat(0x444444), 0, H + 0.6, 0, g); }
    const a = new THREE.Group(); a.position.y = H; g.add(a); build(a, d.items);
    if (!p.gallows) {                                    // padá z nebe: v klidu je vidět jen značka dopadu
      a.visible = false;
      const mark = mk(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 24), mat(0x37474f, { transparent: true, opacity: 0.55 }), 0, 0.01, 0, g);
      mark.castShadow = false; mk(new THREE.TorusGeometry(0.25, 0.03, 6, 20), mat(0xffb300), 0, 0.03, 0, g).rotation.x = Math.PI / 2;
    }
    const wave = waveRing(g, p.waveColor ? hex(p.waveColor) : 0xffffff);
    g.userData.impact = (c) => Tf + c.dist / SPEED;
    g.userData.fire = (t, c) => {
      if (rope) rope.visible = t < 0.08;
      if (!p.gallows) a.visible = true;
      if (t < Tf) { a.position.y = H - 0.5 * GRAV() * t * t; a.rotation.z = Math.sin(t * 18) * 0.05 * (1 - t / Tf); return; }
      const tb = t - Tf, k = Math.exp(-tb * 12);
      a.position.y = Math.abs(Math.sin(tb * 11)) * 0.25 * Math.exp(-tb * 5.5); a.rotation.z = 0; a.scale.set(1 + 0.15 * k, 1 - 0.22 * k, 1);
      const r = SPEED * tb, R = c.dist + 1.2;
      wave.visible = r < R; wave.scale.setScalar(Math.max(0.01, r)); wave.material.opacity = Math.max(0, 0.85 * (1 - r / R));
    };
    return g;
  },

  roll(d) {                                              // kutálí se (spin) nebo klouže (spin:false, orient:true) k vydře a po nárazu odskočí
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    const r = p.r ?? 0.45, A = (p.accel ?? 7) * (p.spin === false ? ENV.slide : ENV.roll), reach = p.reach ?? 0.8, spin = p.spin !== false;
    const b = new THREE.Group(); b.position.y = r; g.add(b); build(b, d.items);
    const stop = (c) => Math.max(c.dist - reach, 0.01);
    g.userData.impact = (c) => Math.sqrt((2 * stop(c)) / A);
    g.userData.fire = (t, c) => {
      const base = baseOf(g), S = stop(c), T = Math.sqrt((2 * S) / A), dd = c.dir, ld = c.ldir;
      const s = t < T ? 0.5 * A * t * t : S - 0.5 * (1 - Math.exp(-(t - T) * 5));
      g.position.set(base.x + dd.x * s, base.y, base.z + dd.z * s);
      b.position.y = r + (t > T ? Math.abs(Math.sin((t - T) * 10)) * 0.35 * Math.exp(-(t - T) * 5) : 0);
      const q = new THREE.Quaternion();
      if (spin) q.setFromAxisAngle(new THREE.Vector3(ld.z, 0, -ld.x), s / r);
      if (p.orient) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw(ld)));
      b.quaternion.copy(q);
    };
    return g;
  },

  lob(d) {                                               // odmrští se a letí obloukem k vydře
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    const y0 = p.y0 ?? 0.7, arc = (p.arc ?? 1.2) * ENV.lob, Tw = p.windup ?? 0.3, rest = p.rest ?? 0.2, flight = (c) => ((p.flight ?? 0.55) + 0.04 * c.dist) * ENV.lob;
    const top = new THREE.Group(); top.position.y = y0; g.add(top); build(top, d.items);
    g.userData.impact = (c) => Tw + flight(c);
    g.userData.fire = (t, c) => {
      if (t < Tw) { const k = Math.sin((t / Tw) * Math.PI / 2); top.scale.y = 1 - 0.2 * k; top.position.y = y0 - 0.08 * k; return; }
      top.scale.set(1, 1, 1);
      const tf = t - Tw, F = flight(c), u = clamp01(tf / F);
      if (u < 1) { top.position.set(c.ldx * u, y0 * (1 - u) + 0.9 * u + arc * 4 * u * (1 - u), c.ldz * u); top.rotation.set(tf * (p.spin ?? 6), tf * (p.spin ?? 6) * 0.5, 0); }
      else {
        const tb = tf - F; top.position.set(c.ldx, Math.max(rest, 0.9 - 6 * tb * tb), c.ldz); top.rotation.set(0, 0, 0);
        if (p.splat) top.scale.set(1.35, 0.45, 1.35);
      }
    };
    return g;
  },

  fly(d) {                                               // letí rovně nízko nad zemí (předmět míří po +x), po zásahu spadne
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    const h = p.h ?? 0.9, V = (p.speed ?? 12) * ENV.fly, T0 = p.windup ?? 0.25, reach = p.reach ?? 0.6;
    const b = new THREE.Group(); b.position.y = h; g.add(b); const inner = new THREE.Group(); b.add(inner); build(inner, d.items);
    const stop = (c) => Math.max(c.dist - reach, 0.01);
    g.userData.impact = (c) => T0 + stop(c) / V;
    g.userData.fire = (t, c) => {
      const S = stop(c), T = S / V, dd = c.ldir; b.rotation.y = yaw(dd);
      if (t < T0) { b.position.set(0, h, 0); inner.position.x = -0.12 * Math.sin((t / T0) * Math.PI / 2); return; }
      const tf = t - T0, s = Math.min(S, V * tf), u = S ? s / S : 1;
      b.position.set(dd.x * s, h * (1 - u) + 0.9 * u, dd.z * s); inner.position.x = 0;
      if (p.spin) inner.rotation.y = tf * p.spin;
      if (tf > T) { const tb = tf - T; b.position.y = Math.max(0.1, 0.9 - 6 * tb * tb); b.rotation.z = -Math.min(1.2, tb * 4); }
    };
    return g;
  },

  blast(d) {                                             // vybuchne na svém místě (jako granát): díra + odhození v dosahu d.radius
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    const FUSE = p.fuse ?? 0.7, R = d.radius ?? 2.4, y0 = p.y0 ?? 0.3, col = p.color ? hex(p.color) : 0xff9800;
    const b = new THREE.Group(); b.position.y = y0; g.add(b); const mats = build(b, d.items);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false }));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0, depthWrite: false }));
    const blast = waveRing(g); fire.position.y = core.position.y = 0.9;
    for (const o of [fire, core]) { o.visible = false; g.add(o); }
    g.userData.impact = () => FUSE;
    g.userData.fire = (t, c) => {
      const tb = t - FUSE;
      if (tb < 0) { b.position.y = y0 + Math.abs(Math.sin(t * 9)) * 0.04; b.rotation.z = Math.sin(t * 30) * 0.06; mats.forEach((m) => m.emissive.setHex(t > 0.1 && Math.floor(t * 14) % 2 ? 0xff1100 : 0x000000)); return; }
      b.visible = false;
      const e = easeOut(clamp01(tb / 0.3)), fade = Math.max(0, 1 - tb / 0.6), sc = (c.blastR || R) * 0.8;
      fire.visible = core.visible = fade > 0; blast.visible = fade > 0;
      fire.scale.setScalar(Math.max(0.01, sc * e)); fire.material.opacity = 0.85 * fade;
      core.scale.setScalar(Math.max(0.01, sc * 0.8 * e)); core.material.opacity = fade;
      blast.scale.setScalar(Math.max(0.01, (c.blastR || R) * e)); blast.material.opacity = 0.8 * fade;
    };
    return g;
  },

  step(d) {                                              // nášlapný díl: spustí se sám, když na něj vydra stoupne (mech: pop | snap | swing)
    const p = d.params || {}, g = new THREE.Group(); build(g, d.base);
    g.userData.step = true;
    const T = p.impact ?? 0.15;
    if (p.mech === 'pop') {                              // vyskočí ze země
      const up = new THREE.Group(); up.position.y = -(p.rise ?? 0.8); g.add(up); build(up, d.items);
      g.userData.impact = () => T;
      g.userData.fire = (t) => { const k = t < T ? easeOut(t / T) : 1 - clamp01((t - (p.hold ?? 0.55)) / 0.4); up.position.y = -(p.rise ?? 0.8) * (1 - k); up.rotation.z = (p.wobble ?? 0) * Math.sin(t * 14) * Math.exp(-t * 2.5) * (t > T ? 1 : 0); };   // šašek se po vyskočení houpá
    } else if (p.mech === 'snap') {                      // dvě čelisti se sklapnou (druhá je zrcadlově obrácená)
      const gap = p.gap ?? 0.4, open = p.open ?? 1.3;
      const A = new THREE.Group(); A.position.z = gap; g.add(A); build(A, d.items);
      const B = new THREE.Group(); B.position.z = -gap; B.scale.z = -1; g.add(B); build(B, d.items);
      A.rotation.x = open; B.rotation.x = -open;
      g.userData.impact = () => T;
      g.userData.fire = (t) => { const k = t < T ? 1 - easeOut(t / T) : Math.abs(Math.sin((t - T) * 12)) * 0.1 * Math.exp(-(t - T) * 5); A.rotation.x = open * k; B.rotation.x = -open * k; };
    } else {                                             // swing: rameno (hrábě) se překlopí kolem čepu
      const arm = new THREE.Group(); arm.position.set(...(p.pivot || [0, 0.05, 0])); g.add(arm); build(arm, d.items);
      const ang = (p.angle ?? 80) * Math.PI / 180;
      g.userData.impact = () => T;
      g.userData.fire = (t) => { arm.rotation.z = t < T ? ang * easeOut(t / T) ** 2 : ang * (1 + 0.08 * Math.sin((t - T) * 14) * Math.exp(-(t - T) * 4)); };
    }
    return g;
  },
};

export function createPart(id, def) {
  const g = BUILDERS[id] ? BUILDERS[id]() : KINDS[def.kind](def);
  g.userData.partId = id;
  // Pasti se vždy otáčí čelem k návnadě: obsah dílu leží v otočné skupině `face`, samotný díl (g) se jen posouvá po zemi.
  const face = new THREE.Group(); [...g.children].forEach((ch) => face.add(ch)); g.add(face);
  g.userData.face = 0;
  g.userData.setFace = (yawAngle) => { face.rotation.y = yawAngle; g.userData.face = yawAngle; };
  return g;
}

// Pasti se nerozpadají: po spuštění se vrátí do výchozí polohy. Snímek stavu všech částí dílu + plynulý návrat.
export function snapshot(root) {
  const list = [];
  root.traverse((o) => list.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible, op: o.material && !Array.isArray(o.material) ? o.material.opacity : undefined }));
  return list;
}
export function blend(to, from, u) {          // z aktuálního stavu (from) plynule do výchozího (to)
  to.forEach((t, i) => { t.o.position.lerpVectors(from[i].p, t.p, u); t.o.quaternion.slerpQuaternions(from[i].q, t.q, u); t.o.scale.lerpVectors(from[i].s, t.s, u); });
}
export function restore(to) {
  to.forEach((t) => { t.o.position.copy(t.p); t.o.quaternion.copy(t.q); t.o.scale.copy(t.s); t.o.visible = t.v; if (t.op !== undefined) t.o.material.opacity = t.op; });
}
