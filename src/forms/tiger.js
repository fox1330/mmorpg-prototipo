import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Forma "Tigre": tigre antropomórfico enorme e musculoso, com dois chifres saindo da testa, calça
// larga de lutador com faixa na cintura e ataduras nas canelas.
// Mesmo estilo do boneco do jogador (formas arredondadas, sombreamento suave) e montado nos MESMOS
// pivôs (pernas + joelhos, tronco, cabeça, braços + cotovelos): animações, golpes, poderes e armas
// continuam funcionando. As listras são pintadas no shader (nenhuma peça a mais).
//   build(model) → { meshes: [...], update(dt, body) }   (model = buildModel() do player.js)
// ---------------------------------------------------------------------------
const C = {
  fur: 0xd8752a, cream: 0xf1e2cb, stripe: 0x24170f, pants: 0x2a1e1a, sash: 0x8c2a1c, wrap: 0xd9ccb2,
  horn: 0xe6dcc4, hornBase: 0x4a3426, eye: 0xf2b21c, pupil: 0x0b0806, nose: 0x3a2420, claw: 0xf0ebe0, inner: 0xd9a08a,
};

// pelo com listras de tigre: faixas onduladas no espaço da própria peça (acompanham o movimento).
// cada peça escolhe a direção e a frequência das listras (userData não serve: é por material)
function furMat(color, { freq = 22, axis = 1, amount = 1, stripe = C.stripe } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStripe = { value: new THREE.Color(stripe) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTp = position;');
    const ax = ['vTp.x', 'vTp.y', 'vTp.z'][axis];
    const o = ['vTp.yz', 'vTp.xz', 'vTp.xy'][axis];
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTp;\nuniform vec3 uStripe;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 q = ${o};
        float a = atan(q.x, q.y);
        float w = ${ax} * ${freq.toFixed(1)} + sin(a * 3.0 + ${ax} * 7.0) * 0.9 + sin(q.x * 31.0) * 0.35;
        float band = sin(w);
        // listras pontudas: mais grossas no meio, quebradas em volta
        float cut = 0.55 + 0.35 * sin(a * 2.0 + floor(w / 6.2831) * 1.7);
        float s = smoothstep(cut, cut + 0.12, band) * ${amount.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, s);
      }`);
  };
  m.customProgramCacheKey = () => `tigerfur|${color}|${freq}|${axis}|${amount}`;
  return m;
}

let MATS = null; // materiais compartilhados por todos os tigres (menos shaders e memória)
function mats() {
  if (MATS) return MATS;
  const m = (color, roughness = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  MATS = {
    fur: furMat(C.fur, { freq: 24, axis: 1 }),          // braços, pernas, tronco (listras em volta)
    furBody: furMat(C.fur, { freq: 18, axis: 1 }),
    furHead: furMat(C.fur, { freq: 34, axis: 1, amount: 0.9 }),
    furTail: furMat(C.fur, { freq: 30, axis: 1 }),
    cream: m(C.cream, 0.95), pants: m(C.pants, 0.95), sash: m(C.sash, 0.85), wrap: m(C.wrap, 0.95),
    horn: m(0xffffff, 0.45, { vertexColors: true }), hornBase: m(C.hornBase, 0.6), eye: m(C.eye, 0.25, { emissive: 0x3a2400 }), pupil: m(C.pupil, 0.2),
    nose: m(C.nose, 0.5), claw: m(C.claw, 0.35), inner: m(C.inner, 0.9), stripe: m(C.stripe, 0.9),
  };
  return MATS;
}

// ---------- geometrias (uma cópia para todos os tigres) ----------
let GEO = null;
const sph = (r, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
// tronco de cone com topo em y0 descendo len
const cap = (r0, r1, len, y0 = 0, seg = 14) => { const g = new THREE.CylinderGeometry(r0, r1, len, seg, 1); g.translate(0, y0 - len / 2, 0); return g; };
// chifre: tubo curvo que afina até a ponta
function hornGeo(side) {
  const pts = [[0, 0, 0], [0.012 * side, 0.05, 0.025], [0.035 * side, 0.11, 0.01], [0.055 * side, 0.16, -0.04], [0.06 * side, 0.19, -0.1]].map((p) => new THREE.Vector3(...p));
  const path = new THREE.CatmullRomCurve3(pts);
  const TS = 14, RS = 8;
  const g = new THREE.TubeGeometry(path, TS, 0.024, RS, false);
  const p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3(), col = [];
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (RS + 1)) / TS;
    path.getPointAt(t, c);
    v.fromBufferAttribute(p, i).sub(c).multiplyScalar(1 - 0.88 * t).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
    // cor: raiz escura, ponta cor de osso
    const k = Math.min(1, t * 1.4);
    col.push(0.3 + 0.62 * k, 0.22 + 0.64 * k, 0.16 + 0.6 * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function geos() {
  if (GEO) return GEO;
  GEO = {
    ball: sph(1, 20, 16), ballLo: sph(1, 12, 9),
    cone: new THREE.ConeGeometry(1, 1, 10), claw: new THREE.ConeGeometry(0.012, 0.05, 6).rotateX(Math.PI / 2 + 0.5),
    thigh: cap(0.15, 0.135, 0.42), shin: cap(0.14, 0.11, 0.36), ankle: cap(0.075, 0.07, 0.1),
    upperArm: cap(0.095, 0.085, 0.27), foreArm: cap(0.095, 0.065, 0.26),
    neck: cap(0.12, 0.135, 0.13, 0.07), waist: cap(0.2, 0.215, 0.2, 0.1), sash: cap(0.215, 0.215, 0.08, 0.04, 18),
    cuff: cap(0.105, 0.105, 0.09, 0.045), tail: cap(0.055, 0.05, 0.16),
    hornL: hornGeo(-1), hornR: hornGeo(1),
  };
  return GEO;
}

export function buildTiger(model) {
  const M = mats(), Gm = geos();
  const meshes = [];
  // peça: geometria, material, pai, posição, escala (x,y,z) e giro
  const mk = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    o.rotation.set(rx, ry, rz);
    o.castShadow = true;
    o.userData.form = 'tiger';
    parent.add(o);
    meshes.push(o);
    return o;
  };
  const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const B = Gm.ball;

  // ---------- tronco (origem no quadril): peito em V enorme, cintura mais fina ----------
  const T = model.torso;
  mk(T, B, M.pants, 0, 0.02, -0.005, 0.25, 0.16, 0.2);                       // quadril (calça)
  mk(T, Gm.sash, M.sash, 0, 0.13, 0, 1.0, 1, 0.82);                          // faixa
  mk(T, B, M.sash, 0.07, 0.11, 0.17, 0.06, 0.05, 0.035);                     // nó
  mk(T, B, M.sash, 0.09, -0.05, 0.168, 0.035, 0.13, 0.015, 0, 0, -0.12);    // ponta pendurada
  mk(T, B, M.sash, 0.04, -0.03, 0.17, 0.03, 0.11, 0.015, 0, 0, 0.1);
  mk(T, Gm.waist, M.furBody, 0, 0.32, 0, 1, 1, 0.78);                       // cintura
  mk(T, B, M.furBody, 0, 0.44, -0.01, 0.31, 0.22, 0.21);                     // caixa torácica (larga)
  for (const s of [-1, 1]) mk(T, B, M.furBody, s * 0.2, 0.38, -0.03, 0.12, 0.2, 0.15, 0, 0, s * 0.25); // dorsais (V)
  mk(T, B, M.furBody, 0, 0.58, -0.05, 0.27, 0.11, 0.17);                     // trapézio subindo para o pescoço
  for (const s of [-1, 1]) mk(T, B, M.furBody, s * 0.09, 0.47, -0.13, 0.1, 0.14, 0.08); // costas (eretores)
  // frente clara: peitorais saltados e abdômen em gomos
  for (const s of [-1, 1]) mk(T, B, M.furBody, s * 0.105, 0.5, 0.115, 0.135, 0.1, 0.09, 0.12, s * 0.18, 0);
  mk(T, B, M.cream, 0, 0.5, 0.15, 0.06, 0.12, 0.05);                         // peito claro entre os peitorais
  for (const y of [0.38, 0.31, 0.24]) for (const s of [-1, 1]) mk(T, Gm.ballLo, M.cream, s * 0.045, y, 0.156 - (0.38 - y) * 0.12, 0.044, 0.032, 0.028);
  mk(T, B, M.cream, 0, 0.3, 0.135, 0.11, 0.12, 0.05);
  mk(T, Gm.neck, M.furBody, 0, 0.6, -0.01, 1, 1, 0.92);                     // pescoço grosso
  mk(T, B, M.cream, 0, 0.66, 0.065, 0.085, 0.06, 0.055);                     // garganta clara

  // ---------- cauda (balança sozinha) ----------
  const tail = [];
  let parent = group(T, 0, 0.02, -0.19);
  parent.rotation.set(0.7, 0, 0);
  const tailRoot = parent;
  for (let i = 0; i < 7; i++) {
    const seg = group(parent, 0, i === 0 ? 0 : -0.15, 0);
    const k = 1 - i * 0.07;
    mk(seg, Gm.tail, i === 6 ? M.stripe : M.furTail, 0, 0, 0, k, 1, k);
    mk(seg, Gm.ballLo, i === 6 ? M.stripe : M.furTail, 0, -0.15, 0, 0.052 * k, 0.052 * k, 0.052 * k);
    tail.push(seg);
    parent = seg;
  }

  // ---------- cabeça: crânio largo, bochechas peludas, focinho, testa franzida e chifres ----------
  const H = model.head, hy = 0.11;
  mk(H, B, M.furHead, 0, hy + 0.02, -0.01, 0.145, 0.135, 0.15);              // crânio
  for (const s of [-1, 1]) {
    mk(H, B, M.cream, s * 0.1, hy - 0.035, 0.035, 0.085, 0.07, 0.08, 0, 0, s * 0.4);   // bochecha (juba clara)
    mk(H, Gm.cone, M.cream, s * 0.165, hy - 0.06, 0.0, 0.04, 0.09, 0.03, 0, 0, s * 2.1); // tufo da bochecha
    // olho âmbar com pupila e sobrancelha pesada (cara de bravo)
    mk(H, Gm.ballLo, M.eye, s * 0.058, hy + 0.035, 0.122, 0.024, 0.018, 0.012);
    mk(H, Gm.ballLo, M.pupil, s * 0.058, hy + 0.035, 0.132, 0.007, 0.015, 0.004);
    mk(H, B, M.furHead, s * 0.058, hy + 0.067, 0.115, 0.05, 0.022, 0.03, 0.2, 0, -s * 0.32);
    // orelha arredondada
    mk(H, B, M.furHead, s * 0.105, hy + 0.13, -0.035, 0.045, 0.05, 0.022, 0, 0, s * 0.3);
    mk(H, B, M.inner, s * 0.103, hy + 0.128, -0.022, 0.028, 0.032, 0.01, 0, 0, s * 0.3);
    // chifre saindo da testa: base escura, curva para cima e para trás
    mk(H, Gm.ballLo, M.hornBase, s * 0.045, hy + 0.1, 0.1, 0.034, 0.024, 0.03);
    mk(H, s < 0 ? Gm.hornL : Gm.hornR, M.horn, s * 0.045, hy + 0.105, 0.098, 1.15, 1.15, 1.15, -0.25, 0, 0);
  }
  mk(H, B, M.cream, 0, hy - 0.025, 0.115, 0.07, 0.045, 0.06);                // focinho
  mk(H, B, M.nose, 0, hy + 0.0, 0.168, 0.028, 0.017, 0.018);                 // nariz
  mk(H, B, M.cream, 0, hy - 0.075, 0.09, 0.05, 0.03, 0.045);                 // queixo
  mk(H, B, M.furHead, 0, hy + 0.07, 0.1, 0.06, 0.03, 0.05);                  // testa (entre os chifres)

  // ---------- braços: deltoide redondo, bíceps saltado, antebraço grosso, pata com garras ----------
  for (const [A, E, s] of [[model.armL, model.elbowL, -1], [model.armR, model.elbowR, 1]]) {
    const o = s * 0.075; // braço mais para fora (peito largo)
    mk(A, B, M.fur, o, -0.02, 0, 0.14, 0.13, 0.135);                         // deltoide
    mk(A, Gm.upperArm, M.fur, o, -0.04, 0);
    mk(A, B, M.fur, o, -0.16, 0.045, 0.085, 0.1, 0.075);                     // bíceps
    mk(A, B, M.fur, o, -0.14, -0.05, 0.08, 0.11, 0.07);                      // tríceps
    mk(A, B, M.fur, o, -0.3, 0, 0.085, 0.07, 0.08);                          // cotovelo
    const F = E || A, fy = E ? 0 : -0.3;                                     // antebraço (no cotovelo)
    mk(F, Gm.foreArm, M.fur, o, fy - 0.01, 0);
    mk(F, B, M.fur, o, fy - 0.08, 0.02, 0.098, 0.1, 0.09);                   // músculo do antebraço
    mk(F, Gm.cuff, M.wrap, o, fy - 0.2, 0, 0.82, 1, 0.82);                   // atadura no pulso
    mk(F, B, M.cream, o, fy - 0.32, 0.01, 0.075, 0.075, 0.07);              // pata
    for (const x of [-0.04, -0.013, 0.013, 0.04]) mk(F, Gm.claw, M.claw, o + x, fy - 0.37, 0.04);
  }

  // ---------- pernas: calça larga, ataduras e patas grandes ----------
  for (const [Lg, K, s] of [[model.legL, model.kneeL, -1], [model.legR, model.kneeR, 1]]) {
    const o = s * 0.04;
    mk(Lg, Gm.thigh, M.pants, o, 0.02, 0, 1, 1, 1.05);
    mk(Lg, B, M.pants, o, -0.17, 0.02, 0.165, 0.21, 0.165);                     // coxa (calça folgada)
    mk(Lg, B, M.pants, o, -0.44, 0.01, 0.12, 0.08, 0.12);                    // joelho
    const N = K || Lg, ny = K ? 0 : -0.44;
    mk(N, Gm.shin, M.pants, o, ny, 0);
    mk(N, Gm.cuff, M.wrap, o, ny - 0.27, 0, 1.08, 1, 1.08);                  // atadura da canela
    mk(N, Gm.ankle, M.fur, o, ny - 0.36, 0);
    mk(N, B, M.fur, o, ny - 0.445, 0.04, 0.085, 0.045, 0.13);                // pata
    mk(N, B, M.cream, o, ny - 0.45, 0.13, 0.075, 0.035, 0.05);               // dedos
    for (const x of [-0.04, 0, 0.04]) mk(N, Gm.claw, M.claw, o + x, ny - 0.455, 0.175);
  }

  let time = Math.random() * 10;
  return {
    meshes,
    // cauda balançando (mais rápida e alta quando corre) e respiração pesada no peito
    update(dt, body) {
      time += dt;
      const sp = body ? Math.min(1, Math.hypot(body.velocity.x, body.velocity.z) / 8) : 0;
      tailRoot.rotation.x = 0.7 + sp * 0.55 + Math.sin(time * 0.8) * 0.05;
      tail.forEach((seg, i) => {
        if (i === 0) return;
        seg.rotation.z = Math.sin(time * (1.4 + sp * 3) - i * 0.55) * (0.1 + 0.07 * sp);
        seg.rotation.x = -0.12 - 0.035 * i + Math.sin(time * 1.1 - i * 0.4) * 0.04;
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
    minLevel: 1,    // level mínimo
    minTech: 0,      // pontos mínimos em Técnica
    scale: 1.3,       // tamanho do corpo (x)
    punch: 1.8,       // dano dos golpes (x)
    power: 1.5,       // dano dos poderes (x)
    size: 1.25,       // tamanho dos poderes (x)
    resist: 0.35,     // menos dano sofrido (0..0.9)
    run: 1.40,        // velocidade de corrida (x)
  },
  // pede: level e técnica
  eligible: (st, s) => !!st && st.level >= s.minLevel && (st.attrs?.tech || 0) >= s.minTech,
};
