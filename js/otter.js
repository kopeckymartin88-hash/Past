import * as THREE from '../vendor/three.module.js';

// 3D vydra se světle modrou cyklistickou helmou (poskládaná z jednoduchých těles)
export const HELMET_COLOR = 0x8fd3ff;

export function createOtter() {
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
  tail.rotation.x = -Math.PI / 2 - 0.15;
  // nohy
  for (const [x, z] of [[-0.28, 0.45], [0.28, 0.45], [-0.28, -0.4], [0.28, -0.4]]) {
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.22, 6, 10), fur), x, 0.2, z);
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
  // helma: půlkoule + pruhy + popruh
  const dome = add(new THREE.Mesh(new THREE.SphereGeometry(0.47, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet), 0, 0.08, -0.02, head);
  dome.scale.set(1, 0.95, 1.1);
  for (const a of [-0.55, 0, 0.55]) {
    const vent = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.34, 4, 8), white), 0, 0.46, 0, head);
    vent.rotation.set(Math.PI / 2 - 0.1, 0, 0); vent.rotation.order = 'YXZ'; vent.rotation.y = a;
    vent.position.set(Math.sin(a) * 0.2, 0.43, 0.02);
  }
  const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 8, 32), white), 0, 0.1, -0.02, head);
  rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.1, 1);
  const strap = add(new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.014, 6, 24, Math.PI), dark), 0, 0.02, 0.1, head);
  strap.rotation.set(Math.PI, 0, 0);
  return g;
}
