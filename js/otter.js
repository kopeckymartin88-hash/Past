import * as THREE from '../vendor/three.module.js';

// 3D vydra se světle modrou cyklistickou helmou (poskládaná z jednoduchých těles)
export const HELMET_COLOR = 0x8fd3ff;

export function createOtter({ upright = true } = {}) {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd9b48a, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });
  const helmet = new THREE.MeshStandardMaterial({ color: HELMET_COLOR, roughness: 0.35, metalness: 0.1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const add = (mesh, x, y, z, parent = g) => { mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };

  // tělo (protáhlá kapsle)
  const body = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 8, 16), fur), 0, 0.62, 0);
  body.rotation.x = Math.PI / 2 - 0.25;
  const bel = add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), belly), 0, 0.5, 0.18);
  bel.scale.set(1, 0.9, 1.5);
  // ocas
  const tail = add(new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.3, 12), fur), 0, 0.42, -1.1);
  tail.rotation.x = -Math.PI / 2 + 0.1; tail.position.set(0, 0.3, -1.45);
  // nohy: zadní nohy nesou vydru (u vzpřímené pózy), přední „ruce“ visí před břichem
  for (const x of [-0.26, 0.26]) {
    const hind = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.35, 6, 10), fur), x, 0.4, -0.62);
    hind.rotation.x = Math.PI / 2;
    const foot = add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), fur), x, 0.4, -1.05);
    foot.scale.set(1, 0.6, 1.5);
    const arm = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 6, 10), fur), x * 1.35, 0.28, 0.4);
    arm.rotation.x = Math.PI / 2;
  }
  // hlava
  const head = new THREE.Group(); head.position.set(0, 1.05, 0.85); g.add(head);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 18), fur), 0, 0, 0, head);
  const snout = add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), belly), 0, -0.1, 0.33, head);
  snout.scale.set(1.2, 0.85, 1);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), dark), 0, -0.02, 0.52, head);
  for (const s of [-1, 1]) {
    add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), dark), s * 0.17, 0.08, 0.34, head);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), white), s * 0.18, 0.1, 0.4, head);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), fur), s * 0.3, 0.3, -0.05, head); // uši
    // vousky
    for (const dy of [-0.03, 0.03]) {
      const w = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.32, 4), white), s * 0.3, -0.08 + dy, 0.42, head);
      w.rotation.z = Math.PI / 2 + s * dy * 3;
    }
  }
  // helma jako na kolo: protáhlá aerodynamická skořepina, kšilt, větrací otvory, popruhy
  const helm = new THREE.Group(); helm.position.set(0, 0.15, -0.05); head.add(helm);
  const R = { x: 0.44, y: 0.42, z: 0.62 }, C = new THREE.Vector3(0, 0, -0.08); // poloosy a střed skořepiny
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.6 });
  const shell = add(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.5), helmet), C.x, C.y, C.z, helm);
  shell.scale.set(R.x, R.y, R.z);
  // spodní okraj (bílá výstelka)
  const rim = add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48), white), C.x, C.y, C.z, helm);
  rim.rotation.x = Math.PI / 2; rim.scale.set(R.x, R.z, 0.7);
  // zúžený týl (aerodynamický ocásek)
  const rear = add(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.38, 24, 1, true), helmet), 0, 0.1, -0.72, helm);
  rear.rotation.x = -Math.PI / 2; rear.scale.set(1, 1, 0.55);
  // přední kšilt (zešikmená plochá elipsa)
  const visor = add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), helmet), 0, 0.08, 0.5, helm);
  visor.scale.set(0.26, 0.025, 0.15); visor.rotation.x = 0.3;
  // otvor na povrchu v pozici (x, z) půdorysu; výška y se dopočítá z elipsoidu
  const patch = (x, z, w, l, mat = ventMat) => {
    const dx = (x - C.x) / R.x, dz = (z - C.z) / R.z, t = 1 - dx * dx - dz * dz;
    if (t <= 0.02) return;
    const y = C.y + R.y * Math.sqrt(t);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat);
    m.position.set(x, y + 0.004, z); m.scale.set(w, 0.012, l);
    const n = new THREE.Vector3(dx / R.x, (y - C.y) / (R.y * R.y), dz / R.z).normalize();
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    helm.add(m); return m;
  };
  // 3 podélné řady otvorů od čela k týlu + bílá žebra mezi nimi
  for (const x of [-0.2, 0, 0.2]) for (const z of [0.34, 0.1, -0.14, -0.38]) patch(x, z, x === 0 ? 0.05 : 0.042, 0.075);
  for (const x of [-0.1, 0.1]) for (const z of [0.34, 0.1, -0.14, -0.38]) patch(x, z, 0.012, 0.09, white);
  // zadní stavěcí kolečko
  const dial = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), white), 0, 0.02, -0.7, helm);
  dial.rotation.x = Math.PI / 2;
  // popruhy z helmy pod bradu + přezka
  const strapMat = dark;
  const link = (p1, p2, r = 0.016) => {
    const d = new THREE.Vector3().subVectors(p2, p1), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 6), strapMat);
    m.position.copy(p1).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); head.add(m);
  };
  const buckle = new THREE.Vector3(0, -0.3, 0.3);
  for (const s2 of [-1, 1]) {
    link(new THREE.Vector3(s2 * 0.4, 0.12, 0.05), new THREE.Vector3(s2 * 0.34, -0.12, 0.15));   // u ucha
    link(new THREE.Vector3(s2 * 0.34, -0.12, 0.15), buckle);                                    // pod bradu
  }
  add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), white), buckle.x, buckle.y, buckle.z, head);
  if (!upright) return g;
  // postavit na zadní: tělo svisle, hlava zůstává otočená dopředu
  const wrap = new THREE.Group();
  g.rotation.x = -1.33; g.position.set(0, 1.15, 0.0);
  head.rotation.x = 1.15;
  wrap.add(g);
  return wrap;
}
