import * as THREE from '../vendor/three.module.js';

// Díly pasti. Každý díl má userData.fire(t, ctx): animace t sekund po spuštění pasti.
// ctx.dir = jednotkový vektor od dílu k návnadě. Poloha dílu nikdy nerozhoduje o tom, jestli past funguje.
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
const mk = (geo, m, x, y, z, parent) => {
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh;
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const baseOf = (g) => (g.userData.base ||= g.position.clone());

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
  anvil() {
    const g = new THREE.Group(), wood = mat(0x7b5a3a);
    for (const z of [-0.75, 0.75]) mk(new THREE.BoxGeometry(0.16, 3, 0.16), wood, 0, 1.5, z, g);   // sloupky po stranách cesty,
    mk(new THREE.BoxGeometry(0.16, 0.16, 1.66), wood, 0, 3, 0, g);                                 // vydra projde pod trámem
    const rope = mk(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), mat(0x444444), 0, 2.55, 0, g);
    const a = new THREE.Group(); a.position.y = 2.0; a.rotation.y = Math.PI / 2; g.add(a);
    const iron = mat(0x607d8b, { metalness: 0.6, roughness: 0.4 });
    mk(new THREE.BoxGeometry(0.9, 0.3, 0.5), iron, 0, 0.15, 0, a);
    mk(new THREE.BoxGeometry(1.1, 0.26, 0.6), iron, 0, 0.43, 0, a);
    mk(new THREE.ConeGeometry(0.2, 0.5, 8), iron, 0.75, 0.43, 0, a).rotation.z = -Math.PI / 2;
    g.userData.fire = (t) => {
      rope.visible = t < 0.02;
      a.position.y = t < 0.35 ? 2.0 * (1 - (t / 0.35) ** 2) : Math.abs(Math.sin((t - 0.35) * 13)) * 0.3 * Math.exp(-(t - 0.35) * 6);
    };
    return g;
  },
  ball() {
    const g = new THREE.Group(); g.position.y = 0;
    const b = new THREE.Group(); b.position.y = 0.45; g.add(b);
    mk(new THREE.SphereGeometry(0.45, 24, 16), mat(0xe53935), 0, 0, 0, b);
    mk(new THREE.TorusGeometry(0.45, 0.06, 8, 32), mat(0xffffff), 0, 0, 0, b);
    g.userData.fire = (t, ctx) => {
      const base = baseOf(g), s = 2.6 * easeOut(clamp01(t / 1.1)), d = ctx.dir;
      g.position.set(base.x + d.x * s, base.y, base.z + d.z * s);
      b.quaternion.setFromAxisAngle(new THREE.Vector3(d.z, 0, -d.x), s / 0.45);
    };
    return g;
  },
  spring() {
    const g = new THREE.Group();
    mk(new THREE.CylinderGeometry(0.5, 0.55, 0.12, 20), mat(0x546e7a), 0, 0.06, 0, g);
    const coil = new THREE.Group(); g.add(coil);
    for (let i = 0; i < 6; i++) { const r = mk(new THREE.TorusGeometry(0.28, 0.05, 8, 20), mat(0xff7043), 0, 0.2 + i * 0.1, 0, coil); r.rotation.x = Math.PI / 2; }
    const top = new THREE.Group(); top.position.y = 0.9; g.add(top);
    mk(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 20), mat(0xfdd835), 0, 0, 0, top);
    mk(new THREE.OctahedronGeometry(0.22), mat(0xffee58), 0, 0.25, 0, top);
    g.userData.fire = (t) => {
      const u = clamp01(t / 1.0);
      top.position.y = 0.9 + 2.8 * Math.sin(u * Math.PI); top.rotation.y = u * 9;
      coil.scale.y = 1 + 0.6 * Math.sin(u * Math.PI);
    };
    return g;
  },
  barrel() {
    const g = new THREE.Group(), pivot = new THREE.Group(); g.add(pivot);
    const b = new THREE.Group(); b.position.y = 0.45; pivot.add(b);
    mk(new THREE.CylinderGeometry(0.38, 0.38, 0.9, 20), mat(0x8d6e63), 0, 0, 0, b);
    for (const y of [-0.28, 0.28]) { const t = mk(new THREE.TorusGeometry(0.385, 0.03, 6, 24), mat(0x37474f), 0, y, 0, b); t.rotation.x = Math.PI / 2; }
    g.userData.fire = (t, ctx) => {
      const base = baseOf(g), u = clamp01(t / 0.6), d = ctx.dir, slide = 0.9 * easeOut(clamp01(t / 1.0));
      g.position.set(base.x + d.x * slide, base.y, base.z + d.z * slide);
      b.quaternion.setFromAxisAngle(new THREE.Vector3(d.z, 0, -d.x), (Math.PI / 2) * easeOut(u));
      b.position.y = 0.45 - 0.07 * u + (t > 0.6 ? Math.abs(Math.sin((t - 0.6) * 12)) * 0.12 * Math.exp(-(t - 0.6) * 5) : 0);
    };
    return g;
  },
};

export function createPart(id) {
  const g = BUILDERS[id]();
  g.userData.partId = id;
  return g;
}
