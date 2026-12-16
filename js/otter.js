import * as THREE from '../vendor/three.module.js';

// 3D vydra stojící na zadních nohách, se světle modrou cyklistickou helmou.
// Vzhled (skin) se přidává doplňky: viz data/skins.json.
export const HELMET_COLOR = 0x8fd3ff;
export const HEAD_BASE = 1.15; // základní náklon hlavy (vydra stojí vzpřímeně)

export function createOtter({ skin = 'classic', look = null, hat = null } = {}) {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd9b48a, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
  const helmet = new THREE.MeshStandardMaterial({ color: HELMET_COLOR, roughness: 0.35, metalness: 0.1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const add = (mesh, x, y, z, parent = g) => { mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };

  // tělo
  const body = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 8, 16), fur), 0, 0.62, 0);
  body.rotation.x = Math.PI / 2 - 0.25;
  const bel = add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), belly), 0, 0.5, 0.18);
  bel.scale.set(1, 0.9, 1.5);
  const tail = add(new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.3, 12), fur), 0, 0.3, -1.45);
  tail.rotation.x = -Math.PI / 2 + 0.1;

  // zadní nohy nesou vydru
  for (const x of [-0.26, 0.26]) {
    const hind = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.35, 6, 10), fur), x, 0.4, -0.62);
    hind.rotation.x = Math.PI / 2;
    const foot = add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), fur), x, 0.4, -1.05);
    foot.scale.set(1, 0.6, 1.5);
  }
  // přední „ruce“ na kloubu (rameni), aby jimi šlo mávat
  const arms = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.36, 0.28, 0.66); g.add(pivot);
    const arm = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 6, 10), fur), 0, 0, -0.22, pivot);
    arm.rotation.x = Math.PI / 2;
    arms.push(pivot);
  }

  // hlava
  const head = new THREE.Group(); head.position.set(0, 1.05, 0.85); g.add(head);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 18), fur), 0, 0, 0, head);
  const snout = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), belly), 0, -0.1, 0.33, head);
  snout.scale.set(1.2, 0.85, 1);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), dark), 0, -0.02, 0.52, head);
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x5a0f1a, roughness: 0.6 });
  const mouth = add(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mouthMat), 0, -0.2, 0.4, head);
  mouth.scale.set(0.001, 0.001, 0.001);
  const eyes = [], eyeLights = [];
  for (const s of [-1, 1]) {
    eyes.push(add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), dark), s * 0.17, 0.08, 0.34, head));
    eyeLights.push(add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), white), s * 0.18, 0.1, 0.4, head));
    add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), fur), s * 0.3, 0.3, -0.05, head); // uši
    for (const dy of [-0.03, 0.03]) {
      const w = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.32, 4), white), s * 0.3, -0.08 + dy, 0.42, head);
      w.rotation.z = Math.PI / 2 + s * dy * 3;
    }
  }

  // ---- helma jako na kolo: protáhlá skořepina, kšilt, větrací otvory, popruhy ----
  const helm = new THREE.Group(); helm.position.set(0, 0.15, -0.05); head.add(helm);
  const R = { x: 0.44, y: 0.42, z: 0.62 }, C = new THREE.Vector3(0, 0, -0.08);
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.6 });
  const shell = add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.5), helmet), C.x, C.y, C.z, helm);
  shell.scale.set(R.x, R.y, R.z);
  const rim = add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48), white), C.x, C.y, C.z, helm);
  rim.rotation.x = Math.PI / 2; rim.scale.set(R.x, R.z, 0.7);
  const rear = add(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.38, 24, 1, true), helmet), 0, 0.1, -0.72, helm);
  rear.rotation.x = -Math.PI / 2; rear.scale.set(1, 1, 0.55);
  const visor = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), helmet), 0, 0.08, 0.5, helm);
  visor.scale.set(0.26, 0.025, 0.15); visor.rotation.x = 0.3;
  const patch = (x, z, w, l, mat = ventMat) => {
    const dx = (x - C.x) / R.x, dz = (z - C.z) / R.z, t = 1 - dx * dx - dz * dz;
    if (t <= 0.02) return;
    const y = C.y + R.y * Math.sqrt(t);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
    m.position.set(x, y + 0.004, z); m.scale.set(w, 0.012, l);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / R.x, (y - C.y) / (R.y * R.y), dz / R.z).normalize());
    helm.add(m);
  };
  for (const x of [-0.2, 0, 0.2]) for (const z of [0.34, 0.1, -0.14, -0.38]) patch(x, z, x === 0 ? 0.05 : 0.042, 0.075);
  for (const x of [-0.1, 0.1]) for (const z of [0.34, 0.1, -0.14, -0.38]) patch(x, z, 0.012, 0.09, white);
  const dial = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), white), 0, 0.02, -0.7, helm);
  dial.rotation.x = Math.PI / 2;
  const link = (p1, p2, r = 0.016) => {
    const d = new THREE.Vector3().subVectors(p2, p1), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), dark);
    m.position.copy(p1).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); head.add(m);
  };
  const buckle = new THREE.Vector3(0, -0.3, 0.3);
  for (const s2 of [-1, 1]) {
    link(new THREE.Vector3(s2 * 0.4, 0.12, 0.05), new THREE.Vector3(s2 * 0.34, -0.12, 0.15));
    link(new THREE.Vector3(s2 * 0.34, -0.12, 0.15), buckle);
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), white), buckle.x, buckle.y, buckle.z, head);

  // ---- vzhledy (data/skins.json) ----
  const ud = { arms, head, mouth, eyes, eyeLights, update: () => {} };
  const bodyFrame = new THREE.Group(); bodyFrame.position.set(0, 0.62, 0); bodyFrame.rotation.x = Math.PI / 2 - 0.25; g.add(bodyFrame);
  const coat = (color) => {
    const c = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.47, 0.92, 8, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.8 })), 0, 0, 0, bodyFrame);
    return c;
  };
  if (skin === 'scientist') {
    coat(0xf4f4f4);
    for (const y of [-0.3, 0, 0.3]) add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0x607d8b })), 0, -0.48, y, bodyFrame);
    const glass = new THREE.MeshStandardMaterial({ color: 0x66ff99, transparent: true, opacity: 0.55, roughness: 0.1 });
    for (const s of [-1, 1]) {
      add(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.025, 8, 20), dark), s * 0.17, 0.09, 0.41, head);
      add(new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), glass), s * 0.17, 0.09, 0.41, head);
      for (let i = 0; i < 4; i++) {            // rozcuchané bílé vlasy pod helmou
        const t = add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), white), s * 0.43, 0.08 + (i % 2) * 0.1, -0.2 + i * 0.12, head);
        t.rotation.z = -s * (Math.PI / 2 - 0.3 + i * 0.12);
      }
    }
    add(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 24), dark), 0, 0.09, 0.0, head).rotation.x = Math.PI / 2;
  } else if (skin === 'beekeeper') {
    const c = coat(0xf2c500);
    for (const y of [-0.45, -0.15, 0.15, 0.45]) {
      const t = add(new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.05, 8, 24), dark), 0, y, 0, bodyFrame);
      t.rotation.x = Math.PI / 2;
    }
    const veil = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide }));
    veil.position.set(0, 0.1, 0); head.add(veil);
    const bee = new THREE.Group();
    add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffcc00 })), 0, 0, 0, bee).scale.set(1.4, 1, 1);
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })), 0, 0.06, s * 0.05, bee).scale.set(1, 0.2, 1.4);
    head.add(bee);
    ud.update = (t) => { bee.position.set(Math.cos(t * 3) * 0.8, 0.25 + Math.sin(t * 5) * 0.1, Math.sin(t * 3) * 0.8); };
  } else if (skin === 'chef') {
    coat(0xfafafa);
    for (const y of [-0.25, 0.05, 0.35]) add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc62828 })), 0, -0.48, y, bodyFrame);
    const hat = new THREE.Group(); hat.position.set(0, 0.5, -0.08); head.add(hat);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.28, 20), white), 0, 0.14, 0, hat);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), white), 0, 0.38, 0, hat).scale.set(1, 0.8, 1);
    for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.12, 4, 8), dark), s * 0.1, -0.04, 0.5, head).rotation.z = Math.PI / 2 + s * 0.3;
  }

  const ring = (r, y, color, tube = 0.05) => { const t = add(new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.6 })), 0, y, 0, bodyFrame); t.rotation.x = Math.PI / 2; return t; };
  const stdMat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
  if (skin === 'pirate') {
    coat(0x263238);
    for (const y of [-0.5, -0.25, 0, 0.25, 0.5]) ring(0.475, y, 0xffffff, 0.035);                 // pruhované tričko
    ring(0.48, -0.62, 0xb71c1c, 0.06);                                                           // rudá šerpa
    add(new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), dark), -0.17, 0.09, 0.415, head);      // páska přes levé oko
    const strap = add(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.014, 6, 24), dark), 0, 0.09, 0, head); strap.rotation.x = Math.PI / 2;
    add(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), stdMat(0xffc107, { metalness: 0.8 })), 0.4, -0.05, 0, head); // náušnice
  } else if (skin === 'ninja') {
    coat(0x16181d);
    ring(0.48, -0.15, 0xb71c1c, 0.05);                                                           // opasek
    const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 8, 28), stdMat(0xc62828)), 0, 0.02, 0, head); band.rotation.x = Math.PI / 2;
    for (const s2 of [-1, 1]) {                                                                   // vlající cípy čelenky
      const tl = add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.5), stdMat(0xc62828)), s2 * 0.12, 0.02, -0.62, head);
      tl.rotation.set(0.25, s2 * 0.35, 0);
    }
    add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.13, 0.1), stdMat(0x16181d)), 0, 0.09, 0.37, head);   // maska přes oči
    for (const s2 of [-1, 1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), white), s2 * 0.17, 0.09, 0.43, head);
  } else if (skin === 'astronaut') {
    coat(0xf5f5f5);
    ring(0.48, 0.1, 0xff6f00, 0.06);                                                             // oranžový pruh
    add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.35), stdMat(0x9e9e9e)), 0, 0.6, 0, bodyFrame);  // raketový batoh na zádech
    for (const s2 of [-1, 1]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.25, 12), stdMat(0xff6f00)), s2 * 0.2, 0.62, -0.3, bodyFrame);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.66, 28, 18), new THREE.MeshStandardMaterial({ color: 0xbbdefb, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }));
    dome.position.set(0, 0.1, 0); head.add(dome);                                                // skleněná kopule přes helmu
    add(new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.04, 8, 28), stdMat(0xe0e0e0)), 0, -0.45, 0, head).rotation.x = Math.PI / 2;
  } else if (skin === 'firefighter') {
    coat(0xffc107);
    ring(0.48, -0.2, 0xcfd8dc, 0.05); ring(0.48, 0.2, 0xcfd8dc, 0.05);                            // reflexní pruhy
    ring(0.5, -0.62, 0x37474f, 0.06);                                                            // opasek
    add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.2), stdMat(0xffc107)), 0, 0.2, 0.62, helm); // zadní „límec“ přilby
    add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.04), stdMat(0xc62828)), 0, 0.42, 0.5, helm); // červený štítek na helmě
  } else if (skin === 'king') {
    coat(0xb71c1c);
    ring(0.5, 0.45, 0xfafafa, 0.1);                                                              // hermelínový límec
    for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), dark), Math.cos(i) * 0.5, 0.45 + Math.sin(i) * 0.02, Math.sin(i) * 0.5, bodyFrame);
    const cloak = add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.06, 1.3), stdMat(0x8e0000)), 0, 0.5, -0.1, bodyFrame);   // plášť přes záda
    cloak.rotation.x = 0.0;
    const crown = new THREE.Group(); crown.position.set(0, 0.52, -0.1); head.add(crown);
    const gold = stdMat(0xffc107, { metalness: 0.85, roughness: 0.25 });
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.27, 0.16, 20, 1, true), gold), 0, 0.08, 0, crown);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), gold), Math.cos(a) * 0.28, 0.24, Math.sin(a) * 0.28, crown);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), stdMat(i % 2 ? 0x2196f3 : 0xe53935)), Math.cos(a) * 0.29, 0.1, Math.sin(a) * 0.29, crown);
    }
  }

  // ---- obecný vzhled z dat: skin.look = { coat, items:[{on, shape, color, pos, size, rot, scale, mirror, metal, emissive, opacity}] } ----
  const frames = { head, body: bodyFrame };
  const geo = { sphere: (z) => new THREE.SphereGeometry(z[0], 16, 12), cone: (z) => new THREE.ConeGeometry(z[0], z[1], 16),
    cylinder: (z) => new THREE.CylinderGeometry(z[0], z[1], z[2], 18), box: (z) => new THREE.BoxGeometry(z[0], z[1], z[2]),
    torus: (z) => new THREE.TorusGeometry(z[0], z[1], 8, 24), ring: (z) => new THREE.TorusGeometry(z[0], z[1], 8, 24) };
  const place = (items) => {
    for (const it of items || []) {
      for (const sgn of it.mirror ? [1, -1] : [1]) {
        const m = new THREE.MeshStandardMaterial({ color: parseInt(it.color.replace('#', ''), 16), roughness: it.metal ? 0.3 : 0.7, metalness: it.metal ? 0.8 : 0,
          transparent: it.opacity != null, opacity: it.opacity ?? 1, emissive: it.emissive ? parseInt(it.emissive.replace('#', ''), 16) : 0x000000 });
        const mesh = new THREE.Mesh(geo[it.shape](it.size), m);
        const p = it.pos || [0, 0, 0], r = (it.rot || [0, 0, 0]).map((d) => d * Math.PI / 180);
        mesh.position.set(p[0] * sgn, p[1], p[2]);
        mesh.rotation.set(r[0] + (it.shape === 'ring' ? Math.PI / 2 : 0), r[1] * sgn, r[2] * sgn);
        if (it.scale) mesh.scale.set(...it.scale);
        frames[it.on || 'head'].add(mesh);
      }
    }
  };
  if (look) { if (look.coat) coat(parseInt(look.coat.replace('#', ''), 16)); place(look.items); }
  if (hat) place(hat.items);                                            // čepička (obchod, data/hats.json) leží navíc na helmě

  // vzpřímit: tělo svisle, hlava dopředu
  const wrap = new THREE.Group();
  g.rotation.x = -1.33; g.position.set(0, 1.15, 0);
  head.rotation.x = HEAD_BASE;
  wrap.add(g);

  ud.setEyes = (l, r = l) => {            // 0 = zavřené, 1 = otevřené
    eyes[0].scale.y = 0.12 + 0.88 * l; eyes[1].scale.y = 0.12 + 0.88 * r;
    eyeLights[0].visible = l > 0.5; eyeLights[1].visible = r > 0.5;
  };
  ud.setMouth = (open) => mouth.scale.set(0.001 + 0.11 * open, 0.001 + 0.14 * open, 0.001 + 0.09 * open);
  wrap.userData = ud;
  return wrap;
}
