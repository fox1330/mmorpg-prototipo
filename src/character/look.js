import * as THREE from 'three';
import { CHARACTER_DEFAULTS } from './defaults.js';
import { HEAD_Y as NEW_Y, HEAD_R as NEW_R } from '../player.js';

// ---------------------------------------------------------------------------
// Aparência do personagem no boneco de cápsulas (buildModel do player.js): pele, olhos, cabelo,
// camisa e calça. Serve para o jogador no jogo e para a prévia da tela de criação.
//   applyCharacterLook(model, personagem, settings)
// O cabelo é um grupo 'charHair' preso na cabeça; as peças são userData.base (a transformação
// esconde junto com o corpo). Chamar de novo troca tudo.
// ---------------------------------------------------------------------------
// o cabelo é desenhado no tamanho da cabeça antiga (raio 0,22) e encolhido para a cabeça de agora
const HEAD_Y = 0.12, HEAD_R = 0.22;
const K = NEW_R / HEAD_R, SX = 0.95, SY = 1.1, SZ = 1.04; // cabeça nova: um pouco mais alta que larga

function hairMeshes(style, mat) {
  const out = [];
  const add = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    out.push(m);
    return m;
  };
  // touca: meia esfera inclinada para trás (a testa e os olhos ficam de fora)
  const cap = (r = HEAD_R + 0.018, tilt = -0.55, open = 0.55) =>
    add(new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, Math.PI * open), 0, HEAD_Y, 0, tilt);
  if (style === 'careca') return out;
  if (style === 'moicano') {
    add(new THREE.BoxGeometry(0.07, 0.13, 0.42), 0, HEAD_Y + HEAD_R - 0.01, -0.04, -0.25);
    return out;
  }
  cap();
  if (style === 'espetado') {
    const g = new THREE.ConeGeometry(0.06, 0.2, 6);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = 0.13;
      add(g, Math.sin(a) * r * 0.9, HEAD_Y + 0.19, Math.cos(a) * r - 0.04, Math.cos(a) * 0.7 - 0.2, 0, -Math.sin(a) * 0.7);
    }
    add(g, 0, HEAD_Y + 0.27, -0.03, -0.15);
  } else if (style === 'longo') {
    const back = add(new THREE.CapsuleGeometry(0.17, 0.26, 4, 12), 0, HEAD_Y - 0.13, -0.11, 0.12);
    back.scale.set(1.25, 1, 0.55);
  } else if (style === 'rabo') {
    add(new THREE.SphereGeometry(0.07, 12, 10), 0, HEAD_Y + 0.05, -0.23);
    add(new THREE.CapsuleGeometry(0.05, 0.24, 4, 8), 0, HEAD_Y - 0.12, -0.27, 0.25);
  } else {
    // curto: franja leve
    add(new THREE.BoxGeometry(0.3, 0.05, 0.08), 0, HEAD_Y + 0.17, 0.15, -0.5);
  }
  return out;
}

export function applyCharacterLook(model, c, s = CHARACTER_DEFAULTS) {
  if (!model || !c) return;
  const mats = model.mats;
  if (mats) {
    mats.skin.color.set(c.skin);
    mats.cloth.color.set(s.shirt);
    mats.pants.color.set(s.pants);
    mats.eyes?.color.set(c.eyes);
  }
  const head = model.head;
  if (!head) return;
  // pupilas (uma vez): o olho colorido fica com um ponto preto na frente
  if (!head.userData.pupils) {
    head.userData.pupils = true;
    const pm = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const pg = new THREE.SphereGeometry(0.0075, 8, 6);
    for (const x of [-0.036, 0.036]) {
      const p = new THREE.Mesh(pg, pm);
      p.position.set(x, NEW_Y + 0.018, 0.1);
      p.userData.base = true;
      head.add(p);
    }
  }
  // cabelo
  const old = head.getObjectByName('charHair');
  if (old) { head.remove(old); old.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
  const mat = head.userData.hairMat || (head.userData.hairMat = new THREE.MeshStandardMaterial({ roughness: 0.75 }));
  mat.color.set(c.hairColor);
  const g = new THREE.Group();
  g.name = 'charHair';
  g.scale.set(K * SX, K * SY, K * SZ);
  g.position.y = NEW_Y - HEAD_Y * K * SY;
  for (const m of hairMeshes(c.hair, mat)) { m.castShadow = true; m.userData.base = true; g.add(m); }
  head.add(g);
}
