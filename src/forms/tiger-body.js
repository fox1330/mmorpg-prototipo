import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ell, cap, shape, cast, flipX, onSkin, strokes } from '../look/sculpt.js';

// ---------------------------------------------------------------------------
// Corpo do homem-tigre (só geometria, uma cópia para todos): músculos esculpidos, listras pretas pintadas à
// mão (pinceladas nos ombros, peito, costelas, braços e pescoço), frente creme e cara de tigre.
// Cada peça está no espaço da junta do boneco (peito, cabeça, braço, antebraço, coxa, canela).
// Atributo aFur: x = distância até a borda da listra (m, negativo = tinta) · y = creme (m, positivo = claro) · z = sombra
// ---------------------------------------------------------------------------
const V = THREE.Vector3, sst = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
export const ARM_X = 0.075, LEG_X = 0.045; // quanto o braço e a perna ficam para fora da junta
const merge = (l) => mergeGeometries(l, false);
// listras descritas no lado +x valem para os dois lados
const both = (fn) => { const q = new V(); return (p) => fn(q.set(Math.abs(p.x), p.y, p.z)); };
const PLAIN = () => [1, -1];

function torso() {
  const f = shape([
    ell(0, 0.4, -0.012, 0.215, 0.235, 0.15), ell(0, 0.16, -0.004, 0.166, 0.27, 0.118, { k: 0.07 }),
    ell(0.196, 0.375, -0.04, 0.072, 0.18, 0.1, { az: -0.22, k: 0.05 }),                 // dorsais
    cap(0.05, 0.64, -0.045, 0.235, 0.572, -0.02, 0.06, 0.068, { k: 0.07 }),          // trapézio
    cap(0, 0.5, -0.035, 0, 0.73, 0.004, 0.125, 0.105, { k: 0.06 }),                       // pescoço
    ell(0.235, 0.535, -0.004, 0.098, 0.088, 0.094, { k: 0.06 }),                       // começo do ombro
    ell(0.104, 0.468, 0.098, 0.128, 0.086, 0.07, { az: 0.12, ay: 0.3, k: 0.02 }),      // peitoral
    ell(0.152, 0.2, 0.045, 0.036, 0.12, 0.062, { az: -0.1, k: 0.03 }),                 // oblíquo
    ...[0, 1, 2].map((i) => ell(0.183 - i * 0.012, 0.335 - i * 0.046, 0.062 + i * 0.006, 0.026, 0.02, 0.04, { az: 0.5, k: 0.018 })), // serrátil
    ell(0.046, 0.337, 0.112, 0.046, 0.034, 0.032, { k: 0.012 }), ell(0.045, 0.267, 0.11, 0.045, 0.034, 0.032, { k: 0.012 }),
    ell(0.043, 0.197, 0.106, 0.043, 0.034, 0.03, { k: 0.012 }), ell(0.038, 0.115, 0.098, 0.04, 0.05, 0.03, { k: 0.014 }),
    ell(0.05, 0.3, -0.118, 0.04, 0.22, 0.045, { k: 0.02 }), ell(0.118, 0.465, -0.108, 0.088, 0.085, 0.05, { az: 0.3, k: 0.025 }), // costas
    cap(0.02, 0.572, 0.062, 0.19, 0.578, 0.03, 0.013, 0.013, { k: 0.03 }),             // clavícula
  ], { mirror: true, extra: (x, y) => -0.034 * (1 - sst(y, 0.1, 0.165)) }); // some para dentro da calça
  // pinceladas da frente (x, y vistos de frente) e das costas
  const F = (pts, w, e) => ({ p: pts.map(([x, y]) => onSkin(f, [x, y, 0], [0, 0, 1])), w, e });
  const B = (pts, w, e) => ({ p: pts.map(([x, y]) => onSkin(f, [x, y, 0], [0, 0, -1])), w, e });
  const A = (pts, w, e) => ({ p: pts.map(([a, y]) => onSkin(f, [0, y, 0], [Math.sin(a), 0, Math.cos(a)])), w, e }); // em volta (ângulo a partir da frente)
  const ink = both(strokes([
    F([[0.215, 0.588], [0.17, 0.572], [0.12, 0.545], [0.06, 0.532]], 0.0125), F([[0.178, 0.535], [0.16, 0.515], [0.146, 0.488]], 0.012, 0.4),
    F([[0.115, 0.525], [0.098, 0.505], [0.074, 0.486]], 0.0095), F([[0.228, 0.482], [0.19, 0.466], [0.15, 0.446], [0.098, 0.44]], 0.0135),
    F([[0.205, 0.452], [0.185, 0.43], [0.168, 0.418]], 0.008), F([[0.236, 0.4], [0.214, 0.372], [0.186, 0.35], [0.156, 0.345]], 0.0125),
    F([[0.205, 0.318], [0.18, 0.302], [0.158, 0.3]], 0.0085), F([[0.176, 0.262], [0.156, 0.25], [0.13, 0.252], [0.112, 0.248]], 0.0135),
    F([[0.166, 0.2], [0.15, 0.192], [0.136, 0.196]], 0.008),
    A([[0.35, 0.612], [0.8, 0.622], [1.3, 0.618], [1.9, 0.625]], 0.0105), A([[0.55, 0.648], [1.1, 0.652], [1.7, 0.656], [2.3, 0.65]], 0.009), A([[0.15, 0.585], [0.45, 0.592], [0.75, 0.588]], 0.009),
    A([[1.35, 0.3], [1.7, 0.316], [2.1, 0.33]], 0.013), A([[1.25, 0.225], [1.7, 0.236], [2.2, 0.252]], 0.012), A([[1.3, 0.155], [1.8, 0.16], [2.3, 0.168]], 0.011),
    B([[0.02, 0.6], [0.08, 0.592], [0.15, 0.588], [0.21, 0.57]], 0.013), B([[0.022, 0.545], [0.09, 0.535], [0.16, 0.51], [0.215, 0.48]], 0.0145), B([[0.015, 0.48], [0.07, 0.472], [0.13, 0.446]], 0.0125),
    B([[0.21, 0.425], [0.16, 0.41], [0.11, 0.415]], 0.012), B([[0.014, 0.41], [0.06, 0.4], [0.1, 0.375]], 0.012), B([[0.015, 0.34], [0.06, 0.332], [0.12, 0.305]], 0.0125),
    B([[0.014, 0.268], [0.06, 0.262], [0.1, 0.24]], 0.0115), B([[0.012, 0.2], [0.05, 0.194], [0.09, 0.176]], 0.0105), B([[0.0, 0.62], [0.0, 0.45], [0.0, 0.2]], 0.006, 0.6),
  ]));
  const half = (y) => (y > 0.5 ? lerp(0.05, 0.058, sst(y, 0.56, 0.66)) : y > 0.4 ? lerp(0.082, 0.05, sst(y, 0.4, 0.5)) : lerp(0.098, 0.088, sst(y, 0.2, 0.4)));
  return cast(f, [0, 0.03, 0], [0, 0.72, 0], { rings: 76, seg: 96, endA: 0, endB: 0, bias: 0.25, paint: (p) => [ink(p), p.z > 0 ? half(p.y) - Math.abs(p.x) : -0.1] });
}

function upperArm() {
  const x = ARM_X, f = shape([
    ell(x - 0.006, -0.04, 0.0, 0.088, 0.118, 0.096), cap(x, -0.02, 0, x, -0.31, 0, 0.06, 0.052, { k: 0.05 }),
    ell(x - 0.006, -0.172, 0.036, 0.053, 0.092, 0.048, { k: 0.02 }), ell(x + 0.01, -0.15, -0.042, 0.055, 0.112, 0.048, { k: 0.022 }), ell(x, -0.3, 0, 0.054, 0.055, 0.055, { k: 0.04 }),
  ]);
  const A = (pts, w, e) => ({ p: pts.map(([a, y]) => onSkin(f, [x, y, 0], [Math.sin(a), 0, Math.cos(a)])), w, e });
  const ink = strokes([
    A([[0.45, 0.035], [0.35, -0.005], [0.5, -0.05]], 0.0125, 0.35), A([[0.95, 0.03], [1.25, -0.01], [1.3, -0.055]], 0.0105), A([[2.0, 0.035], [2.3, 0.0], [2.9, -0.03]], 0.013),
    A([[-0.35, -0.105], [0.2, -0.112], [0.8, -0.128], [1.4, -0.12]], 0.0135), A([[-0.6, -0.15], [-0.1, -0.165], [0.35, -0.172]], 0.0085), A([[1.9, -0.09], [2.5, -0.115], [3.2, -0.12]], 0.013),
    A([[-0.5, -0.222], [0.1, -0.236], [0.75, -0.226], [1.5, -0.232]], 0.0145), A([[1.8, -0.185], [2.4, -0.2], [3.1, -0.19], [3.7, -0.2]], 0.0125), A([[2.0, -0.26], [2.7, -0.27], [3.4, -0.262]], 0.011),
  ]);
  return cast(f, [x, -0.3, 0], [x, 0.0, 0], { rings: 34, seg: 40, endA: 6, endB: 10, paint: (p) => [ink(p), 0.036 - Math.hypot((p.x - x + 0.012) * 0.9, (p.y + 0.142) * 1.15, (p.z - 0.085) * 0.6)] });
}

function foreArm(fist = false) {
  const x = ARM_X, f = shape([
    cap(x, 0, 0, x, -0.26, 0.004, 0.05, 0.037), ell(x + 0.014, -0.068, 0.012, 0.045, 0.1, 0.05, { k: 0.025 }), ell(x - 0.014, -0.082, -0.006, 0.044, 0.1, 0.048, { k: 0.025 }),
    ell(x, -0.315, 0.004, 0.034, 0.066, 0.056, { k: 0.03 }), ell(x + 0.016, -0.285, 0.004, 0.02, 0.05, 0.045, { k: 0.02 }), ell(x - 0.012, -0.312, 0.035, 0.024, 0.04, 0.026, { k: 0.02 }),
  ]);
  const parts = [cast(f, [x, -0.335, 0.004], [x, 0, 0], { rings: 26, seg: 28, endA: 7, endB: 6, paint: PLAIN })];
  // dedos grossos, levemente dobrados, com a ponta virando garra
  const finger = (o, k, l, r) => { // o: raiz, k: meio, l: ponta
    const g = shape([cap(...o, ...k, r * 1.06, r), cap(...k, ...l, r, r * 0.8, { k: 0.012 }), ell(...k, r * 1.05, r * 1.05, r * 1.05, { k: 0.01 })]);
    parts.push(cast(g, l, [(o[0] + k[0]) / 2, (o[1] + k[1]) / 2, (o[2] + k[2]) / 2], { rings: 8, seg: 10, endA: 4, endB: 3, R: 0.1, ao: 0.015, paint: PLAIN }));
  };
  if (fist) { // fechada em volta do cabo da espada
    [-0.036, -0.012, 0.013, 0.037].forEach((z) => { finger([x + 0.008, -0.35, z], [x - 0.004, -0.4, z], [x - 0.04, -0.412, z], 0.0158); finger([x - 0.038, -0.412, z], [x - 0.058, -0.39, z], [x - 0.05, -0.362, z], 0.0145); });
    finger([x - 0.014, -0.305, 0.044], [x - 0.044, -0.328, 0.062], [x - 0.066, -0.36, 0.046], 0.0162);
    return merge(parts);
  }
  [[-0.038, 0.95], [-0.012, 1.08], [0.015, 1.05], [0.041, 0.92]].forEach(([z, s]) => finger([x + 0.004, -0.355, z], [x + 0.002, -0.355 - 0.05 * s, z * 1.12], [x - 0.018, -0.355 - 0.092 * s, z * 1.12 + 0.002], 0.0155));
  finger([x - 0.014, -0.3, 0.046], [x - 0.024, -0.335, 0.068], [x - 0.036, -0.372, 0.07], 0.0165);
  return merge(parts);
}
// garras: cones curvos nas pontas dos dedos
function claw(p, dir, len, r) {
  const g = new THREE.ConeGeometry(r, len, 8, 3), a = g.attributes.position; g.translate(0, len / 2, 0);
  for (let i = 0; i < a.count; i++) { const t = a.getY(i) / len; a.setZ(i, a.getZ(i) + t * t * len * 0.25); }
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), new V(...dir).normalize())); g.translate(...p); g.computeVertexNormals(); g.deleteAttribute('uv'); return g;
}
function handClaws() {
  const x = ARM_X, l = [[-0.038, 0.95], [-0.012, 1.08], [0.015, 1.05], [0.041, 0.92]].map(([z, s]) => claw([x - 0.02, -0.36 - 0.092 * s, z * 1.12 + 0.002], [-0.42, -1, 0.05], 0.034, 0.0082));
  l.push(claw([x - 0.038, -0.378, 0.071], [-0.35, -1, 0.1], 0.03, 0.0082)); return merge(l);
}

function head() {
  const f = shape([
    ell(0, 0.135, -0.012, 0.106, 0.102, 0.116), ell(0.08, 0.09, 0.0, 0.052, 0.086, 0.07, { az: -0.22, k: 0.035 }), ell(0, 0.066, 0.036, 0.072, 0.048, 0.076, { k: 0.035 }), // crânio, bochechas, mandíbula
    ell(0, 0.09, 0.104, 0.052, 0.038, 0.058, { k: 0.028 }), ell(0.025, 0.083, 0.14, 0.031, 0.028, 0.032, { k: 0.01 }), ell(0, 0.041, 0.108, 0.034, 0.021, 0.036, { k: 0.014 }), // focinho e queixo
    cap(0, 0.168, 0.09, 0, 0.12, 0.148, 0.032, 0.024, { k: 0.022 }), ell(0.045, 0.163, 0.086, 0.044, 0.017, 0.034, { az: 0.36, k: 0.018 }), ell(0.062, 0.108, 0.078, 0.034, 0.024, 0.03, { k: 0.022 }), // nariz, cenho, maçã do rosto
    ell(0.047, 0.137, 0.12, 0.024, 0.0135, 0.026, { az: 0.22, k: 0.012, cut: true }),
  ], { mirror: true });
  const S = (pts, w, e) => ({ p: pts.map(([x, y]) => onSkin(f, [x, y, 0], [0, 0, 1])), w, e });              // visto de frente
  const A = (pts, w, e) => ({ p: pts.map(([a, b]) => onSkin(f, [0, 0.12, 0], [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)])), w, e }); // em volta
  const ink = both(strokes([
    S([[0.0, 0.222], [0.001, 0.208], [0.0, 0.196]], 0.0055, 0.5), S([[0.011, 0.224], [0.02, 0.208], [0.012, 0.194], [0.016, 0.182]], 0.0048), S([[0.032, 0.222], [0.04, 0.206], [0.035, 0.192]], 0.005), S([[0.0, 0.186], [0.007, 0.178], [0.0, 0.17]], 0.0035),
    S([[0.052, 0.214], [0.062, 0.2], [0.058, 0.186]], 0.0048), S([[0.022, 0.176], [0.044, 0.183], [0.068, 0.18]], 0.0042),
    S([[0.024, 0.127], [0.04, 0.1345], [0.058, 0.146], [0.074, 0.153]], 0.0042, 0.3), S([[0.028, 0.126], [0.024, 0.112], [0.025, 0.1]], 0.003),                                   // contorno do olho
    S([[0.074, 0.142], [0.085, 0.134], [0.09, 0.12]], 0.005), S([[0.072, 0.126], [0.084, 0.112], [0.086, 0.096]], 0.0046), S([[0.064, 0.108], [0.076, 0.094], [0.076, 0.078]], 0.0038),
    S([[0.0, 0.098], [0.0, 0.079], [0.0, 0.069]], 0.0022, 0.9), S([[0.0, 0.069], [0.018, 0.061], [0.036, 0.063], [0.046, 0.07]], 0.0025, 0.5),                                     // boca
    A([[1.2, 0.35], [1.35, 0.1], [1.3, -0.2]], 0.0075), A([[1.5, 0.5], [1.75, 0.2], [1.7, -0.15]], 0.008), A([[1.95, 0.6], [2.15, 0.25], [2.1, -0.2]], 0.0085), A([[2.4, 0.7], [2.6, 0.3], [2.55, -0.2]], 0.0085), A([[3.14, 1.1], [3.14, 0.5], [3.14, -0.2]], 0.006),
    A([[1.05, -0.2], [1.2, -0.42], [1.15, -0.62]], 0.006), A([[0.4, 1.25], [0.9, 1.05], [1.3, 0.75]], 0.0065), A([[2.7, 1.2], [2.3, 0.95], [2.0, 0.8]], 0.007),
  ]));
  const E = (p, x, y, rx, ry) => (1 - Math.hypot((Math.abs(p.x) - x) / rx, (p.y - y) / ry)) * Math.min(rx, ry);
  const cream = (p) => (p.z < -0.03 ? -0.05 : Math.max(p.z > 0.04 ? E(p, 0.0, 0.074, 0.056, 0.034) : -0.05, E(p, 0, 0.03, 0.08, 0.05), E(p, 0.088, 0.078, 0.034, 0.042), p.z > 0.05 ? E(p, 0.046, 0.115, 0.024, 0.01) : -0.05));
  return cast(f, [0, 0.112, 0.012], [0, 0.128, 0.0], { rings: 2, seg: 88, endA: 34, endB: 34, R: 0.3, bias: 0.4, ao: 0.03, paint: (p) => [ink(p), cream(p)] });
}
function ears() {
  const f = shape([ell(0.083, 0.222, -0.018, 0.034, 0.04, 0.02, { az: -0.32 }), ell(0.086, 0.219, 0.011, 0.022, 0.027, 0.018, { az: -0.32, k: 0.012, cut: true })]);
  const g = cast(f, [0.079, 0.206, -0.024], [0.083, 0.225, -0.026], { rings: 3, seg: 28, endA: 7, endB: 12, R: 0.1, ao: 0.02, paint: (p, n) => { const d = Math.hypot((p.x - 0.087) / 0.03, (p.y - 0.223) / 0.035); return [n.z > 0.05 && d < 1.05 ? 0.02 : -0.02, n.z > 0.05 && d < 1.05 ? 0.03 : -0.05]; } });
  return merge([g, flipX(g)]);
}
function horns() {
  const path = new THREE.CatmullRomCurve3([[0.034, 0.215, 0.05], [0.048, 0.262, 0.056], [0.058, 0.31, 0.046], [0.055, 0.352, 0.03], [0.046, 0.386, 0.018]].map((p) => new V(...p)));
  const TS = 22, RS = 10, g = new THREE.TubeGeometry(path, TS, 0.0135, RS, false), p = g.attributes.position, c = new V(), v = new V();
  for (let i = 0; i < p.count; i++) { const t = Math.floor(i / (RS + 1)) / TS; path.getPointAt(t, c); v.fromBufferAttribute(p, i).sub(c).multiplyScalar(lerp(1.15, 0.07, Math.pow(t, 0.9)) * (1 + 0.05 * Math.sin(t * 70) * (1 - t))).add(c); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); g.deleteAttribute('uv'); return merge([g, flipX(g)]);
}
function nose() {
  const f = shape([ell(0, 0.114, 0.164, 0.021, 0.0105, 0.013), ell(0, 0.104, 0.167, 0.01, 0.01, 0.009, { k: 0.01 })]);
  const g = cast(f, [0, 0.109, 0.161], [0, 0.112, 0.161], { rings: 2, seg: 18, endA: 6, endB: 6, R: 0.06, ao: 0.01 }); g.deleteAttribute('aFur'); return g;
}

function foot() {
  const x = LEG_X, f = shape([
    cap(x, -0.18, -0.002, x, -0.42, 0.0, 0.046, 0.043), ell(x, -0.443, 0.03, 0.056, 0.034, 0.095, { k: 0.04 }), ell(x, -0.452, -0.03, 0.041, 0.028, 0.04, { k: 0.03 }),
    ...[-0.036, -0.012, 0.013, 0.037].map((d, i) => ell(x + d, -0.455, 0.118 - Math.abs(i - 1.5) * 0.008, 0.0165, 0.02, 0.036, { k: 0.008 })),
  ], { extra: null });
  const flat = (a, y, z) => Math.max(f(a, y, z), -0.478 - y); // sola reta
  const leg = cast(flat, [x, -0.36, 0], [x, -0.2, 0], { rings: 8, seg: 20, endA: 0, endB: 0, R: 0.12, paint: PLAIN });
  const paw = cast(flat, [x, -0.446, -0.01], [x, -0.446, 0.075], { rings: 14, seg: 32, endA: 7, endB: 12, R: 0.16, ao: 0.025, paint: PLAIN });
  return merge([leg, paw]);
}
// canela e pata separadas (Kheigar: o tornozelo dobra). A pata fica no espaço do tornozelo (y -0.425 do joelho)
export function tigerFeet() {
  const x = LEG_X, f = shape([
    cap(x, -0.18, -0.002, x, -0.42, 0.0, 0.046, 0.043), ell(x, -0.443, 0.03, 0.056, 0.034, 0.095, { k: 0.04 }), ell(x, -0.452, -0.03, 0.041, 0.028, 0.04, { k: 0.03 }),
    ...[-0.036, -0.012, 0.013, 0.037].map((d, i) => ell(x + d, -0.455, 0.118 - Math.abs(i - 1.5) * 0.008, 0.0165, 0.02, 0.036, { k: 0.008 })),
  ]);
  const flat = (a, y, z) => Math.max(f(a, y, z), -0.478 - y), calf = shape([cap(x, -0.18, -0.002, x, -0.415, 0.0, 0.046, 0.043)]);
  const shank = cast(calf, [x, -0.4, 0], [x, -0.2, 0], { rings: 10, seg: 20, endA: 5, endB: 0, R: 0.12, paint: PLAIN });
  const paw = cast(flat, [x, -0.446, -0.01], [x, -0.446, 0.075], { rings: 14, seg: 32, endA: 7, endB: 12, R: 0.16, ao: 0.025, paint: PLAIN });
  const two = (g) => [flipX(g), g], put = ([a, b]) => [a.translate(x, 0.425, 0), b.translate(-x, 0.425, 0)]; // para o espaço do tornozelo
  return { shank: two(shank), paw: put(two(paw)), toes: put(two(footClaws())) };
}
const footClaws = () => merge([-0.036, -0.012, 0.013, 0.037].map((d, i) => claw([LEG_X + d, -0.456, 0.146 - Math.abs(i - 1.5) * 0.008], [0, -0.45, 1], 0.026, 0.0075)));

// ---------- calça larga: pregas saindo da cintura, balão no joelho e punho justo na canela ----------
const cloth = (g, dark) => { // aFur → cor por vértice (tom do pano)
  const f = g.attributes.aFur.array, p = g.attributes.position.array, c = new Float32Array(f.length);
  for (let i = 0; i < f.length; i += 3) { const t = Math.pow(f[i + 2], 1.3) * dark(p[i], p[i + 1], p[i + 2]); c[i] = t; c[i + 1] = t; c[i + 2] = t; }
  g.deleteAttribute('aFur'); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
};
const pleat = (x, y, z, cx, k) => { const a = Math.atan2(x - cx, z); return k * (Math.sin(a * 9 + Math.sin(y * 14) * 0.7) + 0.6 * Math.sin(a * 15 - y * 9 + 1.3)); };
function thigh() {
  const x = LEG_X, f = shape([cap(x - 0.01, -0.02, 0, x + 0.012, -0.4, 0.006, 0.142, 0.186), ell(x + 0.014, -0.44, 0.012, 0.19, 0.16, 0.186, { k: 0.05 })], { extra: (a, y, z) => pleat(a, y, z, x, 0.0042 * sst(-y, -0.05, 0.12) * (1 - 0.35 * sst(-y, 0.35, 0.5))) });
  return cloth(cast(f, [x, -0.42, 0], [x, 0.0, 0], { rings: 20, seg: 48, endA: 9, endB: 5, ao: 0.03 }), (a, y) => lerp(1, 0.86, sst(-y, 0.36, 0.56)));
}
function shin() {
  const x = LEG_X, f = shape([ell(x + 0.013, -0.002, 0.01, 0.189, 0.165, 0.186), cap(x + 0.008, -0.05, 0.004, x, -0.225, 0, 0.15, 0.064, { k: 0.06 }), cap(x, -0.235, 0, x, -0.292, 0, 0.066, 0.064, { k: 0.02 })],
    { extra: (a, y, z) => pleat(a, y, z, x, 0.0042 + 0.0035 * sst(-y, 0.1, 0.2) * (1 - sst(-y, 0.235, 0.26))) + (y < -0.23 ? 0.0016 * Math.sin(y * 230) : 0) });
  return cloth(cast(f, [x, -0.29, 0], [x, 0.0, 0], { rings: 32, seg: 48, endA: 3, endB: 7, ao: 0.03 }), (a, y) => lerp(1, 0.4, sst(-y, 0.06, 0.25)));
}
function pelvis() {
  const f = shape([cap(0.03, 0.05, 0, 0.085, -0.16, 0, 0.142, 0.15, { k: 0.05 }), ell(0, -0.02, 0, 0.2, 0.14, 0.15, { k: 0.06 })], { mirror: true, extra: (a, y, z) => pleat(a, y, z, 0, 0.0035 * (1 - sst(y, 0.07, 0.11))) });
  return cloth(cast(f, [0, -0.12, 0], [0, 0.09, 0], { rings: 14, seg: 60, endA: 7, endB: 3, ao: 0.03 }), () => 1);
}
// faixa da cintura: anel achatado com duas voltas de pano
function band() {
  const N = 48, prof = [[0.092, 0], [0.095, 0.013], [0.108, 0.017], [0.121, 0.012], [0.124, 0.008], [0.127, 0.012], [0.14, 0.016], [0.152, 0.011], [0.154, 0]], pos = [], col = [], ix = [], M = prof.length;
  for (let j = 0; j <= N; j++) for (const [y, o] of prof) { const a = (j / N) * Math.PI * 2, w = 0.0015 * Math.sin(a * 7); pos.push(Math.sin(a) * (0.176 + o), y + 0.006 * Math.cos(a) + w, Math.cos(a) * (0.138 + o)); const t = o < 0.009 && o > 0 ? 0.6 : o ? 1 : 0.5; col.push(t, t, t); }
  for (let j = 0; j < N; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + M; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// pano da frente em 3 pedaços (dobram com a perna): cada um nasce na sua dobra; o último tem a ponta recortada
export const SASH = [0.17, 0.17, 0.17];
function sash(i) {
  const L = SASH[i], W = [0.052, 0.056, 0.061, 0.067], w0 = W[i], w1 = W[i + 1], NX = 8, NY = 6, pos = [], col = [], ix = [];
  for (const back of [0, 1]) for (let r = 0; r <= NY; r++) for (let c = 0; c <= NX; c++) {
    const u = c / NX * 2 - 1, v = r / NY, notch = i === 2 && r === NY ? 0.028 * (1 - Math.abs(u)) - 0.012 * Math.abs(u) : 0;
    pos.push(u * lerp(w0, w1, v), -v * L + notch + (i < 2 && r === NY ? -0.004 : 0), (0.006 - 0.012 * back) + 0.005 * Math.cos(u * 4.2) + 0.004 * u);
    const t = (0.9 + 0.1 * Math.cos(u * 4.2)) * (Math.abs(u) > 0.98 ? 0.72 : 1) * (back ? 0.7 : 1); col.push(t, t, t);
  }
  const P = (NX + 1) * (NY + 1);
  for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) { const a = r * (NX + 1) + c, b = a + NX + 1; ix.push(a, b, a + 1, b, b + 1, a + 1, a + P, a + 1 + P, b + P, b + P, a + 1 + P, b + 1 + P); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

let G = null;
export function tigerGeos() {
  if (G) return G;
  const two = (g) => [flipX(g), g]; // [esquerdo, direito]
  G = { torso: torso(), head: head(), ears: ears(), horns: horns(), nose: nose(), upper: two(upperArm()), fore: two(foreArm()), fist: foreArm(true), hand: two(handClaws()), foot: two(foot()), toes: two(footClaws()),
    thigh: two(thigh()), shin: two(shin()), pelvis: pelvis(), band: band(), sash: [0, 1, 2].map(sash), knot: new THREE.SphereGeometry(1, 14, 10), eye: new THREE.SphereGeometry(1, 14, 10) };
  return G;
}
