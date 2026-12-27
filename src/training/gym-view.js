import * as THREE from 'three';
import { kit, METAL } from '../look/build.js';
import { MACHINES, unlocked, GYM } from './gym.js';
import { SPOTS, DOJO_F } from '../world/dojo.js';

// ---------------------------------------------------------------------------
// Desenho dos aparelhos do Centro de Treino (só navegador). Cada aparelho fica no lugar dele (SPOTS) e a
// pessoa treina no centro, olhando para +z do aparelho. Poucas peças: corpo parado + 1 a 3 partes que se mexem.
//   const view = createGymView({ scene })     view.update(dt, { pos, session, state, others })
// Aparelho bloqueado fica com a luz apagada; em uso, a força dele cresce a cada onda.
// ---------------------------------------------------------------------------
const W = '#eef1f5', G = '#b9c0ca', D = '#2b2f38', K = '#171a20';
const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
const ghost = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });

const BUILD = {
  martelos(col) { // dois martelos hidráulicos que fecham dos lados
    const b = kit().cyl(G, 1.25, 1.35, 0.1, 0, 0.05, 0, { seg: 32 }).cyl(D, 1.05, 1.05, 0.03, 0, 0.115, 0, { seg: 32 });
    for (const s of [-1, 1]) b.box(W, 0.9, 1.9, 1.1, s * 3, 0.95, 0).box(D, 0.5, 0.5, 0.7, s * 2.45, 1.25, 0).box(G, 1, 0.14, 1.24, s * 3, 1.97, 0).cyl(K, 0.09, 0.09, 1.6, s * 3, 2.7, 0.3).cyl(K, 0.09, 0.09, 1.6, s * 3, 2.7, -0.3);
    b.box(W, 7, 0.3, 0.9, 0, 3.55, 0).box(D, 2.2, 0.12, 0.7, 0, 3.36, 0);
    const parts = [-1, 1].map((s) => { const g = new THREE.Group(); g.add(kit().cyl(G, 0.13, 0.13, 1.5, s * 0.95, 0, 0, { rz: Math.PI / 2 }).cyl(D, 0.42, 0.42, 0.34, 0, 0, 0, { rz: Math.PI / 2, seg: 24 }).cyl(W, 0.36, 0.36, 0.1, -s * 0.2, 0, 0, { rz: Math.PI / 2, seg: 24 }).mesh(METAL)); g.position.y = 1.25; return g; });
    const l = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.035, 6, 48).rotateX(Math.PI / 2), glow(col)); l.position.y = 0.12;
    return { body: b, parts: [...parts, l], anim(t, u, k) { const h = u ? Math.pow(Math.max(0, Math.sin(t * 4.2)), 6) : 0.06 * Math.sin(t); const x = 1.95 - (1.3 * Math.max(h, k)); parts[0].position.x = -x; parts[1].position.x = x; } };
  },
  muralha(col) { // parede que empurra
    const b = kit().box(G, 3.6, 0.1, 5.2, 0, 0.05, 1).box(W, 3.8, 3, 0.7, 0, 1.5, 3.9).box(D, 3.2, 0.5, 0.2, 0, 2.6, 3.5);
    for (const s of [-1, 1]) b.box(D, 0.22, 0.2, 5, s * 1.72, 0.16, 1).box(W, 0.3, 2.6, 0.3, s * 1.75, 1.3, -1.3);
    const wall = new THREE.Group(); wall.add(kit().box(W, 3, 2.5, 0.35, 0, 1.4, 0).box(D, 2.6, 1.7, 0.06, 0, 1.4, -0.19).box(G, 2.9, 0.16, 0.42, 0, 2.7, 0).cyl(G, 0.13, 0.13, 2.4, -0.9, 1.4, 1.3, { rx: Math.PI / 2 }).cyl(G, 0.13, 0.13, 2.4, 0.9, 1.4, 1.3, { rx: Math.PI / 2 }).mesh(METAL));
    const l = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 0.03), glow(col)); l.position.set(0, 1.4, -0.235); wall.add(l);
    return { body: b, parts: [wall], anim(t, u, k, n) { wall.position.z = u ? 0.95 + Math.sin(t * 2.1) * 0.1 - k * 0.25 : 2.1 + Math.sin(t * 0.5) * 0.04; } };
  },
  gravidade(col) { // plataforma com anéis
    const b = kit().cyl(W, 2.3, 2.6, 0.22, 0, 0.11, 0, { seg: 40 }).cyl(D, 1.9, 1.9, 0.05, 0, 0.23, 0, { seg: 40 }).cyl(W, 1.5, 1.1, 0.5, 0, 3.9, 0, { seg: 32 }).cyl(D, 0.9, 0.7, 0.2, 0, 3.6, 0, { seg: 24 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.box(W, 0.34, 4, 0.34, Math.cos(a) * 2.75, 2, Math.sin(a) * 2.75, { ry: -a }).box(G, 0.4, 0.5, 0.4, Math.cos(a) * 2.75, 0.25, Math.sin(a) * 2.75, { ry: -a }); }
    const r = [1, 2, 3].map((i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.05, 8, 56).rotateX(Math.PI / 2), glow(col)); m.position.y = i; return m; });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.8, 3.3, 32, 1, true), ghost(col, 0.12)); beam.position.y = 1.9;
    return { body: b, parts: [...r, beam], anim(t, u, k, n) { r.forEach((m, i) => { m.position.y = u ? 3.3 - ((t * (0.9 + n * 0.08) + i * 1.1) % 3.1) : 0.35 + i * 0.14; m.scale.setScalar(u ? 1 - 0.1 * k : 1); }); beam.visible = !!u; beam.material.opacity = 0.1 + 0.03 * n / 2 + k * 0.2; } };
  },
  forno(col) { // câmara térmica: cápsula de vidro com resistências em brasa
    const b = kit().cyl(W, 1.7, 1.9, 0.2, 0, 0.1, 0, { seg: 40 }).cyl(W, 1.75, 1.75, 0.45, 0, 3.35, 0, { seg: 40 }).cyl(D, 1.2, 1.2, 0.06, 0, 0.22, 0, { seg: 32 }).box(W, 1.6, 2.4, 0.9, 0, 1.2, 2.2).box(D, 1.1, 0.7, 0.1, 0, 1.7, 1.72);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.52; b.cyl(G, 0.07, 0.07, 3, Math.cos(a) * 1.62, 1.7, Math.sin(a) * 1.62); }
    const coils = new THREE.Mesh(kit().torus('#fff', 1.52, 0.045, 0, 0.6, 0, { rx: Math.PI / 2, seg: 40 }).torus('#fff', 1.52, 0.045, 0, 1.2, 0, { rx: Math.PI / 2, seg: 40 }).torus('#fff', 1.52, 0.045, 0, 1.8, 0, { rx: Math.PI / 2, seg: 40 }).torus('#fff', 1.52, 0.045, 0, 2.4, 0, { rx: Math.PI / 2, seg: 40 }).geo(), glow(col));
    const heat = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.9, 32, 1, true), ghost(col, 0.1)); heat.position.y = 1.7; const c0 = new THREE.Color(col), dim = new THREE.Color('#4a2a22');
    return { body: b, parts: [coils, heat], own: coils, anim(t, u, k, n, on) { coils.material.color.copy(dim).lerp(c0, !on ? 0 : u ? Math.min(1, 0.7 + n * 0.04 + Math.sin(t * 9) * 0.06) : 0.3 + Math.sin(t * 1.3) * 0.08).multiplyScalar(u ? 1.2 + n * 0.06 : 1); heat.visible = !!u; heat.material.opacity = 0.1 + n * 0.012 + Math.sin(t * 11) * 0.02 + k * 0.15; } };
  },
  bobina(col) { // duas torres com raios
    const b = kit().cyl(G, 1.3, 1.4, 0.12, 0, 0.06, 0, { seg: 32 }).cyl(D, 1.1, 1.1, 0.04, 0, 0.14, 0, { seg: 32 });
    for (const s of [-1, 1]) { b.cyl(W, 0.6, 0.75, 0.6, s * 2.3, 0.3, 0.4, { seg: 24 }).cyl('#8a5a34', 0.3, 0.34, 2, s * 2.3, 1.6, 0.4, { seg: 20 }).torus(G, 0.52, 0.2, s * 2.3, 2.75, 0.4, { rx: Math.PI / 2 }).ball(W, 0.24, s * 2.3, 3.05, 0.4); for (let i = 0; i < 9; i++) b.torus('#c98a4a', 0.33, 0.035, s * 2.3, 0.8 + i * 0.2, 0.4, { rx: Math.PI / 2, seg: 18, seg2: 5 }); }
    b.box(W, 2, 1.5, 0.8, 0, 0.75, 2.4).box(D, 1.6, 0.6, 0.1, 0, 1.1, 1.97);
    const N = 26, g = new THREE.BufferGeometry(), P = new Float32Array(N * 2 * 3 * 3); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.8, 0), 4);
    const arcs = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col })); const l = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.03, 6, 48).rotateX(Math.PI / 2), glow(col)); l.position.y = 0.15; let T = 0;
    return { body: b, parts: [arcs, l], anim(t, u, k, n) { arcs.visible = !!u || Math.sin(t * 0.7) > 0.96; if (!arcs.visible || t < T) return; T = t + 0.05; let o = 0; for (let a = 0; a < 3; a++) { const s = a % 2 ? 1 : -1, A = [s * 2.3, 3, 0.4], B = a === 2 ? [-2.3, 3, 0.4] : [(Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.8, 0]; let q = A; for (let i = 1; i <= N; i++) { const m = i / N, j = Math.sin(m * Math.PI) * 0.3, r = [A[0] + (B[0] - A[0]) * m + (Math.random() - 0.5) * j, A[1] + (B[1] - A[1]) * m + (Math.random() - 0.5) * j, A[2] + (B[2] - A[2]) * m + (Math.random() - 0.5) * j]; P.set(q, o); P.set(r, o + 3); o += 6; q = r; } } g.attributes.position.needsUpdate = true; } };
  },
  nucleo(col) { // núcleo suspenso com anéis girando em volta da pessoa
    const b = kit().cyl(W, 3.1, 3.4, 0.24, 0, 0.12, 0, { seg: 48 }).cyl(K, 2.6, 2.6, 0.05, 0, 0.25, 0, { seg: 48 }).cyl(W, 1.2, 0.9, 0.5, 0, 4.25, 0, { seg: 32 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.52; b.box(W, 0.5, 1.6, 0.5, Math.cos(a) * 3.6, 0.8, Math.sin(a) * 3.6, { ry: -a }).box(D, 0.3, 2.2, 0.3, Math.cos(a) * 3.5, 2.4, Math.sin(a) * 3.5, { ry: -a, rz: 0 }); }
    const ring = (R, y) => { const g = new THREE.Group(); g.add(kit().torus(G, R, 0.1, 0, 0, 0, { seg: 48 }).ball(W, 0.22, R, 0, 0).ball(W, 0.22, -R, 0, 0).mesh(METAL)); g.position.y = y; return g; };
    const a = ring(2.15, 2.1), c = ring(1.8, 2.1), core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 3), glow(col)); core.position.y = 3.7;
    const l = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.045, 6, 64).rotateX(Math.PI / 2), core.material); l.position.y = 0.27; const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 2.2, 3.4, 32, 1, true), ghost(col, 0.12)); beam.position.y = 1.95;
    return { body: b, parts: [a, c, core, l, beam], anim(t, u, k, n) { const w = u ? 1.4 + n * 0.25 : 0.25; a.rotation.set(t * w, t * w * 0.6, 0); c.rotation.set(t * w * 0.8 + 1, 0, t * w); core.scale.setScalar(1 + (u ? 0.12 * Math.sin(t * 8) + k * 0.4 : 0.03 * Math.sin(t * 2))); beam.visible = !!u; beam.material.opacity = 0.12 + k * 0.25; } };
  },
};

export function createGymView({ scene }) {
  const root = new THREE.Group(); root.name = 'centro-de-treino'; scene.add(root);
  const list = MACHINES.map((m) => {
    const B = BUILD[m.id](m.color), g = new THREE.Group(), s = SPOTS[m.id]; g.add(B.body.mesh(METAL)); g.add(...B.parts);
    g.position.set(s.x, 0.5 + DOJO_F, s.z); g.rotation.y = s.facing; root.add(g);
    const lights = []; g.traverse((o) => { if (o.material?.isMeshBasicMaterial && !o.material.transparent && o !== B.own) lights.push(o.material); });
    return { m, B, g, lights: [...new Set(lights)], c: new THREE.Color(m.color), t: Math.random() * 9 };
  });
  const off = new THREE.Color('#3a3d44');
  let first = true;
  return {
    root, list,
    update(dt, { pos, session = null, state = null }) {
      const see = first || (pos.y < 0 && pos.x < 34 && pos.x > -80 && pos.z > 415 && pos.z < 490); first = false; // só para quem está lá embaixo
      root.visible = see; if (!see) return;
      for (const a of list) {
        const mine = session?.m.id === a.m.id, on = GYM.enabled && unlocked(a.m, state); a.t += dt;
        a.B.anim(a.t, mine && session.t > -0.6, mine ? session.k : 0, mine ? session.wave : 0, on);
        for (const l of a.lights) l.color.copy(on ? a.c : off);
      }
    },
  };
}
