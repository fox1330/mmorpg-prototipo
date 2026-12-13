import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Forma "Tigre": tigre humanoide musculoso, de calça larga com faixa na cintura e chifres.
// O modelo é montado nos MESMOS pivôs do boneco (pernas, tronco, cabeça, braços), então
// todas as animações, golpes, poderes e armas continuam funcionando sem mudar nada.
//   build(model) → { meshes: [...], update(dt, body) }   (model = buildModel() do player.js)
// ---------------------------------------------------------------------------
const C = {
  fur: 0xe27b27, cream: 0xf3dfc4, creamLine: 0xd8c2a4, stripe: 0x3b2519,
  pants: 0x2b1d19, sash: 0x3e2b22, horn: 0x4b3324, eye: 0x101010, nose: 0xc47a5c,
};
let MATS = null; // materiais compartilhados por todos os tigres (menos shaders e memória)
function mats() {
  if (MATS) return MATS;
  const m = (color, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
  MATS = {
    fur: m(C.fur), cream: m(C.cream), creamLine: m(C.creamLine), stripe: m(C.stripe, 0.9), pants: m(C.pants, 0.95),
    sash: m(C.sash, 0.95), horn: m(C.horn, 0.6), eye: m(C.eye, 0.3), nose: m(C.nose, 0.6),
  };
  return MATS;
}

// caixa com o topo mais largo/estreito (kx, kz multiplicam o topo)
function taper(geo, kx, kz = kx) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz); }
  geo.computeVertexNormals();
  return geo;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);

export function buildTiger(model) {
  const M = mats();
  const meshes = [];
  const mk = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    o.userData.form = 'tiger';
    parent.add(o);
    meshes.push(o);
    return o;
  };
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  // ---------- tronco (origem na cintura) ----------
  const T = model.torso;
  mk(T, taper(box(0.56, 0.22, 0.38), 1.04), M.pants, 0, -0.02, 0);           // quadril (calça)
  mk(T, box(0.59, 0.09, 0.41), M.sash, 0, 0.1, 0);                            // faixa
  mk(T, box(0.12, 0.1, 0.05), M.sash, -0.03, 0.1, 0.21);                      // nó da faixa
  mk(T, box(0.09, 0.42, 0.03), M.sash, -0.04, -0.14, 0.22, 0, 0, 0.03);       // pontas penduradas
  mk(T, box(0.07, 0.34, 0.03), M.sash, 0.04, -0.1, 0.225, 0, 0, -0.05);
  mk(T, taper(box(0.5, 0.26, 0.34), 1.16), M.fur, 0, 0.27, 0);                // abdômen
  mk(T, taper(box(0.6, 0.38, 0.42), 1.3), M.fur, 0, 0.56, 0);                 // peito (V largo)
  mk(T, taper(box(0.58, 0.14, 0.3), 0.55, 0.75), M.fur, 0, 0.79, -0.03);      // trapézio alto
  mk(T, box(0.27, 0.14, 0.25), M.fur, 0, 0.84, 0);                            // pescoço grosso
  mk(T, box(0.18, 0.12, 0.02), M.cream, 0, 0.84, 0.125);
  // frente clara: barriga, peitoral saltado e abdômen marcado
  mk(T, taper(box(0.32, 0.3, 0.02), 1.15), M.cream, 0, 0.27, 0.175);
  mk(T, taper(box(0.44, 0.36, 0.02), 1.2), M.cream, 0, 0.55, 0.212);
  mk(T, box(0.24, 0.17, 0.08), M.cream, -0.125, 0.62, 0.215, 0.14, 0, 0);
  mk(T, box(0.24, 0.17, 0.08), M.cream, 0.125, 0.62, 0.215, 0.14, 0, 0);
  mk(T, box(0.008, 0.36, 0.01), M.creamLine, 0, 0.36, 0.187);
  for (const y of [0.22, 0.31, 0.42]) mk(T, box(0.25, 0.008, 0.01), M.creamLine, 0, y, 0.187);
  // listras: frente (diagonais perto do braço), lados e costas
  for (const s of [-1, 1]) {
    mk(T, box(0.15, 0.034, 0.02), M.stripe, s * 0.29, 0.66, 0.214, 0, 0, s * 0.55);
    mk(T, box(0.13, 0.032, 0.02), M.stripe, s * 0.27, 0.5, 0.214, 0, 0, s * 0.45);
    mk(T, box(0.09, 0.028, 0.02), M.stripe, s * 0.24, 0.32, 0.176, 0, 0, s * 0.4);
    for (const [y, hw] of [[0.2, 0.258], [0.32, 0.28], [0.46, 0.315], [0.6, 0.35]]) {
      mk(T, box(0.02, 0.034, 0.24), M.stripe, s * (hw + 0.006), y, -0.02, 0, 0, -s * 0.17);
    }
    for (const y of [0.24, 0.4, 0.56, 0.7]) mk(T, box(0.17, 0.03, 0.02), M.stripe, s * 0.12, y, y > 0.38 ? -0.215 : -0.175, 0, 0, s * 0.35);
  }

  // ---------- cauda (balança sozinha) ----------
  const tail = [];
  let parent = group(T, 0.05, 0.0, -0.2);
  parent.rotation.set(0.55, 0, 0.35);
  const tailRoot = parent;
  for (let i = 0; i < 6; i++) {
    const r = 0.075 - i * 0.004, L = 0.17;
    const seg = group(parent, 0, i === 0 ? 0 : -L, 0);
    const tip = i === 5;
    mk(seg, box(r * 2, L + 0.01, r * 2), tip ? M.stripe : M.fur, 0, -L / 2, 0);
    if (!tip && i % 2 === 1) mk(seg, box(r * 2 + 0.01, 0.04, r * 2 + 0.01), M.stripe, 0, -L * 0.45, 0);
    tail.push(seg);
    parent = seg;
  }

  // ---------- cabeça ----------
  const H = model.head;
  mk(H, box(0.36, 0.32, 0.32), M.fur, 0, 0.17, 0);
  mk(H, box(0.31, 0.13, 0.08), M.cream, 0, 0.07, 0.15);                       // bochechas/queixo
  mk(H, box(0.15, 0.08, 0.07), M.cream, 0, 0.1, 0.2);                         // focinho
  mk(H, taper(box(0.07, 0.04, 0.03), 0.6), M.nose, 0, 0.13, 0.235, Math.PI);  // nariz
  const eyeGeo = new THREE.SphereGeometry(0.032, 8, 6);
  for (const s of [-1, 1]) {
    mk(H, eyeGeo, M.eye, s * 0.085, 0.2, 0.158).scale.set(1, 1.1, 0.5);
    // orelha
    mk(H, taper(box(0.13, 0.13, 0.05), 0.35, 0.6), M.fur, s * 0.165, 0.36, -0.06, 0, 0, -s * 0.35);
    mk(H, taper(box(0.08, 0.085, 0.02), 0.3), M.cream, s * 0.163, 0.35, -0.03, 0, 0, -s * 0.35);
    // chifre: dois gomos curvando para cima e para fora
    const h1 = group(H, s * 0.075, 0.32, 0.02);
    h1.rotation.set(-0.15, 0, -s * 0.22);
    mk(h1, cyl(0.026, 0.04, 0.15, 6), M.horn, 0, 0.075, 0);
    const h2 = group(h1, 0, 0.15, 0);
    h2.rotation.set(-0.25, 0, -s * 0.35);
    mk(h2, cyl(0.006, 0.026, 0.13, 6), M.horn, 0, 0.065, 0);
    // listras do rosto
    mk(H, box(0.06, 0.022, 0.02), M.stripe, s * 0.13, 0.3, 0.16, 0, 0, -s * 0.25);
    mk(H, box(0.05, 0.02, 0.02), M.stripe, s * 0.14, 0.25, 0.16, 0, 0, -s * 0.15);
    for (const y of [0.13, 0.19]) mk(H, box(0.02, 0.024, 0.11), M.stripe, s * 0.181, y, 0.06, 0, 0, s * 0.1);
  }
  mk(H, box(0.03, 0.08, 0.02), M.stripe, 0, 0.29, 0.161);

  // ---------- braços (pivô no ombro; mão em y -0.68) ----------
  for (const [A, s] of [[model.armL, -1], [model.armR, 1]]) {
    const o = s * 0.07; // braço mais afastado do tronco
    mk(A, box(0.32, 0.27, 0.32), M.fur, o, -0.03, 0);                         // ombro (deltoide)
    mk(A, taper(box(0.24, 0.3, 0.25), 1.15), M.fur, o, -0.27, 0.01);          // bíceps
    mk(A, box(0.15, 0.16, 0.12), M.fur, o, -0.26, 0.1);                        // bíceps saltado
    mk(A, taper(box(0.2, 0.24, 0.21), 1.2), M.fur, o, -0.49, 0);              // antebraço
    mk(A, box(0.21, 0.19, 0.21), M.cream, o, -0.66, 0);                       // mão/punho
    for (const y of [-0.15, -0.29, -0.44, -0.53]) mk(A, box(0.02, 0.03, 0.2), M.stripe, o + s * (y > -0.4 ? 0.128 : 0.112), y, 0, 0, 0, s * 0.25);
    mk(A, box(0.13, 0.03, 0.02), M.stripe, o + s * 0.04, -0.05, 0.165, 0, 0, s * 0.3);
  }

  // ---------- pernas: calça larga balonê, pés de tigre ----------
  for (const [Lg, s] of [[model.legL, -1], [model.legR, 1]]) {
    mk(Lg, cyl(0.19, 0.23, 0.5), M.pants, s * 0.05, -0.26, 0);
    mk(Lg, cyl(0.23, 0.17, 0.14), M.pants, s * 0.05, -0.58, 0.01);
    mk(Lg, cyl(0.135, 0.135, 0.05), M.sash, s * 0.04, -0.67, 0.01);
    mk(Lg, box(0.16, 0.08, 0.16), M.fur, s * 0.04, -0.72, 0.01);
    mk(Lg, box(0.2, 0.08, 0.3), M.fur, s * 0.04, -0.78, 0.05);
    mk(Lg, box(0.205, 0.075, 0.1), M.cream, s * 0.04, -0.785, 0.19);
    for (const x of [-0.04, 0.04]) mk(Lg, box(0.012, 0.03, 0.05), M.stripe, s * 0.04 + x, -0.77, 0.22);
    mk(Lg, box(0.16, 0.02, 0.02), M.stripe, s * 0.04, -0.71, 0.091);
  }

  let time = Math.random() * 10;
  return {
    meshes,
    // cauda balançando (mais quando corre)
    update(dt, body) {
      time += dt;
      const sp = body ? Math.min(1, Math.hypot(body.velocity.x, body.velocity.z) / 8) : 0;
      tailRoot.rotation.x = 0.55 + sp * 0.5;
      tail.forEach((seg, i) => {
        if (i === 0) return;
        seg.rotation.z = Math.sin(time * (1.6 + sp * 3) - i * 0.6) * (0.12 + 0.08 * sp);
        seg.rotation.x = -0.16 - 0.03 * i;
      });
    },
  };
}

export const tiger = {
  id: 'tiger',
  name: 'Tigre',
  icon: '🐯',
  build: buildTiger,
  // valores padrão (painel dev): como chega na forma e quanto fica mais forte
  defaults: {
    minLevel: 100,    // level mínimo
    minTech: 70,      // pontos mínimos em Técnica
    scale: 1.3,       // tamanho do corpo (x)
    punch: 1.8,       // dano dos golpes (x)
    power: 1.5,       // dano dos poderes (x)
    size: 1.25,       // tamanho dos poderes (x)
    resist: 0.35,     // menos dano sofrido (0..0.9)
    run: 1.15,        // velocidade de corrida (x)
  },
  // pede: level e técnica
  eligible: (st, s) => !!st && st.level >= s.minLevel && (st.attrs?.tech || 0) >= s.minTech,
};
