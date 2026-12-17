import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Desenho dos equipamentos de treino (só navegador). Medidas do objeto do mapa: w = grossura, h = altura.
//   buildTraining(o)            → grupo com userData.training = { partes que se mexem }
//   animateTraining(grupo, u)   todo quadro, com a unidade de src/training/sim.js
// ---------------------------------------------------------------------------
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...o });
const cyl = (r0, r1, h, n = 20) => new THREE.CylinderGeometry(r0, r1, h, n);

export function buildTraining(o) {
  const g = new THREE.Group();
  const parts = {};
  const add = (geo, mat, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    m.userData.mapId = o.id; m.userData.own = true; m.userData.ownGeo = true;
    parent.add(m);
    return m;
  };
  const R = o.w / 2, H = o.h;
  const color = new THREE.Color(o.color);
  const dark = color.clone().multiplyScalar(0.45);
  if (o.type === 'striker') buildStriker(); else buildBag();
  g.userData.training = parts;
  return g;

  // saco de chão: base pesada, mola e corpo acolchoado com faixas
  function buildBag() {
    const base = H * 0.13, neck = H * 0.08;
    add(cyl(R * 1.05, R * 1.35, base, 28), std(0x23262b, { roughness: 0.5 }), g, 0, base / 2);
    add(cyl(R * 1.07, R * 1.07, 0.025, 28), std(0x9aa1aa, { metalness: 0.7, roughness: 0.35 }), g, 0, base);
    const body = parts.body = new THREE.Group(); // gira a partir da mola
    body.position.y = base;
    g.add(body);
    add(cyl(R * 0.34, R * 0.34, neck * 1.6, 12), std(0x777d85, { metalness: 0.6, roughness: 0.4 }), body, 0, neck * 0.6);
    const h = H - base - neck;
    const bag = parts.bag = new THREE.Group(); bag.position.y = neck; body.add(bag);
    // perfil arredondado em cima e embaixo
    const pts = [];
    const round = Math.min(R * 0.7, h * 0.2), N = 7;
    for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, R - round + Math.cos(a) * round) * (i ? 1 : 0.001), round + Math.sin(a) * round)); }
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, R - round + Math.cos(a) * round), h - round + Math.sin(a) * round)); }
    pts.push(new THREE.Vector2(0.001, h));
    parts.skin = add(new THREE.LatheGeometry(pts, 28), std(color, { roughness: 0.55 }), bag);
    const band = std(dark, { roughness: 0.6 });
    for (const k of [0.2, 0.82]) add(cyl(R * 1.03, R * 1.03, h * 0.06, 28), band, bag, 0, h * k);
    // alvos (cabeça e corpo) na frente e atrás
    const white = std(0xe9e2d2, { side: THREE.DoubleSide, roughness: 0.8 });
    for (const s of [1, -1]) for (const k of [0.45, 0.67]) {
      const ring = add(new THREE.TorusGeometry(R * 0.42, R * 0.06, 8, 24), white, bag, 0, h * k, s * R * 0.95);
      ring.scale.z = 0.5;
      const dot = add(new THREE.SphereGeometry(R * 0.13, 10, 8), white, bag, 0, h * k, s * R * 0.99);
      dot.scale.z = 0.4;
    }
  }

  // boneco de ataque: poste com tronco acolchoado que gira e dois braços
  function buildStriker() {
    const wood = std(0x7a5836, { roughness: 0.9 }), metal = std(0x3a3f46, { metalness: 0.6, roughness: 0.4 });
    add(cyl(R * 1.2, R * 1.45, H * 0.08, 8), wood, g, 0, H * 0.04);
    add(cyl(R * 0.3, R * 0.36, H * 0.5, 12), wood, g, 0, H * 0.3);
    const body = parts.body = new THREE.Group(); body.position.y = H * 0.08; g.add(body);
    const turn = parts.turn = new THREE.Group(); body.add(turn);
    const torso = add(new THREE.CapsuleGeometry(R * 0.62, H * 0.2, 6, 18), std(color, { roughness: 0.6 }), turn, 0, H * 0.52);
    torso.scale.z = 0.8;
    add(cyl(R * 0.66, R * 0.66, H * 0.04, 20), std(dark), turn, 0, H * 0.44).scale.z = 0.85;
    add(new THREE.SphereGeometry(R * 0.46, 18, 14), std(0xd8c39a, { roughness: 0.9 }), turn, 0, H * 0.82);
    add(cyl(R * 0.48, R * 0.48, H * 0.035, 18), std(0xb3261e), turn, 0, H * 0.855); // faixa na testa
    // olhos: acendem quando arma o golpe
    const eye = parts.eye = std(0x1a1a1a, { emissive: 0xff2a10, emissiveIntensity: 0 });
    for (const s of [1, -1]) add(new THREE.SphereGeometry(R * 0.07, 8, 6), eye, turn, s * R * 0.17, H * 0.82, R * 0.43);
    // braços: o direito bate
    const glove = parts.glove = std(0xb3261e, { roughness: 0.5, emissive: 0xff3010, emissiveIntensity: 0 });
    for (const s of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(s * R * 0.72, H * 0.62, 0); turn.add(arm);
      const bar = add(cyl(R * 0.13, R * 0.13, 0.62, 10), wood, arm, 0, 0, 0.31); bar.rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(R * 0.2, 10, 8), metal, arm);
      add(new THREE.SphereGeometry(R * 0.42, 14, 12), s < 0 ? glove : std(0x8c231c, { roughness: 0.5 }), arm, 0, 0, 0.72);
      if (s < 0) parts.arm = arm; else { parts.arm2 = arm; arm.rotation.x = -0.5; }
    }
  }
}

const ease = (t) => t * t * (3 - 2 * t);
export function animateTraining(g, u, settings) {
  const P = g?.userData.training;
  if (!P?.body) return;
  // inclinação vem em eixos do mundo: passa para os do objeto
  const ry = g.rotation.y, c = Math.cos(ry), s = Math.sin(ry);
  const lx = u.tx * c - u.tz * s, lz = u.tx * s + u.tz * c;
  P.body.rotation.set(lz, 0, -lx);
  if (P.bag) { const q = u.squash * 0.07; P.bag.scale.set(1 + q, 1 - q, 1 + q); }
  if (P.turn) {
    let turn = 0, reach = 0, glow = 0;
    if (u.state === 'wind') { const k = ease(Math.min(1, u.t / settings.windup)); turn = 1.0 * k; reach = -0.25 * k; glow = 0.4 + k * 2.2; }
    else if (u.state === 'strike') { const k = Math.min(1, u.t / settings.strikeTime); turn = 1.0 - 1.75 * k; reach = -0.25 + 1.2 * k; glow = 2.4; }
    else if (u.state === 'pause') { const k = 1 - ease(Math.min(1, u.t / 0.5)); turn = -0.75 * k; reach = 0.95 * k; }
    else if (u.state === 'stun') { turn = Math.sin(u.t * 13) * 0.5 * Math.max(0, 1 - u.t / u.stunDur); P.body.rotation.x += Math.sin(u.t * 9) * 0.12 * Math.max(0, 1 - u.t / u.stunDur); }
    // vira para quem vai levar o golpe
    let d = Math.atan2(Math.sin(u.angle - ry - (P.face || 0)), Math.cos(u.angle - ry - (P.face || 0)));
    P.face = (P.face || 0) + d * 0.25;
    P.turn.rotation.y = P.face - turn; // recua o braço direito e solta para a frente
    P.arm.position.z = reach; P.arm.scale.z = 1 + Math.max(0, reach) * 0.9;
    P.arm.rotation.x = u.state === 'idle' ? -0.35 : -0.05;
    P.eye.emissiveIntensity = glow * 1.6; P.glove.emissiveIntensity = glow * 0.5;
  }
}
