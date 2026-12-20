import * as THREE from 'three';
import { CLIPS } from './clips.js';

// ---------------------------------------------------------------------------
// Animador: a ÚNICA ponte entre a lógica de combate e as animações.
//
// A lógica (golpes, esquivas, reações) só chama:
//     animator.play('jab', { dur, lockMove, face, drive })   e   animator.stance('fists', peso)
// e nunca mexe em ossos. Hoje as animações são poses procedurais (keyframes em clips.js)
// aplicadas no boneco de cápsulas. Para trocar pelo modelo 3D com animações prontas,
// crie outro animador com a MESMA interface (ex.: createMixerAnimator usando
// THREE.AnimationMixer, tocando o clip de mesmo nome e esticando para durar `dur`)
// e passe ele para o lutador. Os golpes continuam iguais.
//
// Formato dos clips procedurais (clips.js): lista de chaves [u (0..1), pose].
// pose = { armL:[x,y,z], armR, legL, legR, torso:[x,y,z], lift: deslocamento do tronco (m),
//          grip:[x,y,z] (giro da mão/arma), fall: tomba o corpo inteiro para trás (rad, ex.: derrubado) }   ângulos em radianos, juntas ausentes não mudam.
// ---------------------------------------------------------------------------

const JOINTS = ['armL', 'armR', 'legL', 'legR', 'torso', 'head'];
const BENDS = ['kneeL', 'kneeR', 'elbowL', 'elbowR']; // números: quanto dobra (0 = esticado)

// Curva entre as chaves: cúbica monótona (Fritsch-Carlson). Passa por todas as chaves com velocidade
// contínua (sem o 'para e recomeça' de cada chave), sem passar do ponto e segurando poses repetidas.
function slope(v0, v1, v2, u0, u1, u2) {
  const d0 = (v1 - v0) / Math.max(1e-4, u1 - u0), d1 = (v2 - v1) / Math.max(1e-4, u2 - u1);
  if (d0 * d1 <= 0) return 0;
  return 2 / (1 / d0 + 1 / d1); // média harmônica: nunca ultrapassa
}
function cubic(v0, v1, v2, v3, u0, u1, u2, u3, x, first, last) {
  const h = Math.max(1e-4, u2 - u1), s = (x - u1) / h;
  const m1 = first ? 0 : slope(v0, v1, v2, u0, u1, u2) * h;
  const m2 = last ? 0 : slope(v1, v2, v3, u1, u2, u3) * h;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * v1 + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * v2 + (s3 - s2) * m2;
}
const val = (pose, j, c, fb) => { const v = pose[j]; return v == null ? fb : typeof v === 'number' ? v : v[c]; };

// pose do clip no tempo normalizado u
const tmpPose = {};
export function sampleClip(clip, u) {
  const keys = clip.keys, n = keys.length;
  u = THREE.MathUtils.clamp(u, 0, 1);
  let i = 0;
  while (i < n - 2 && u > keys[i + 1][0]) i++;
  const i2 = Math.min(i + 1, n - 1), i0 = Math.max(0, i - 1), i3 = Math.min(n - 1, i2 + 1);
  const K0 = keys[i0], K1 = keys[i], K2 = keys[i2], K3 = keys[i3];
  const x = THREE.MathUtils.clamp(u, K1[0], K2[0]);
  const first = i === 0, last = i2 === n - 1;
  const go = (j, c, fb) => {
    const v1 = val(K1[1], j, c, null), v2 = val(K2[1], j, c, null);
    if (v1 == null && v2 == null) return null;
    const a = v1 ?? v2, b = v2 ?? v1;
    if (K2[0] <= K1[0]) return b;
    return cubic(val(K0[1], j, c, a), a, b, val(K3[1], j, c, b), K0[0], K1[0], K2[0], K3[0], x, first, last);
  };
  for (const j of [...JOINTS, 'grip']) {
    if (!(K1[1][j] || K2[1][j])) { tmpPose[j] = null; continue; }
    const o = tmpPose[j] || (tmpPose[j] = [0, 0, 0]);
    o[0] = go(j, 0); o[1] = go(j, 1); o[2] = go(j, 2);
  }
  for (const j of BENDS) tmpPose[j] = go(j, 0);
  tmpPose.lift = go('lift', 0) ?? 0;
  // tombar: chave sem 'fall' vale 0 (volta a ficar em pé)
  const f = (K) => K[1].fall ?? 0;
  tmpPose.fall = K2[0] <= K1[0] ? f(K2) : cubic(f(K0), f(K1), f(K2), f(K3), K0[0], K1[0], K2[0], K3[0], x, first, last);
  return tmpPose;
}

// aplica uma pose no boneco com peso w (0 = animação normal, 1 = pose inteira)
export function applyPose(model, pose, w) {
  if (w <= 0) return;
  for (const j of JOINTS) {
    const p = pose[j];
    if (!p || !model[j]) continue;
    const r = model[j].rotation;
    r.x += (p[0] - r.x) * w; r.y += (p[1] - r.y) * w; r.z += (p[2] - r.z) * w;
  }
  // joelhos e cotovelos (anim/gait.js aplica no fim do quadro)
  const W = model.want;
  if (W) {
    for (const j of BENDS) { const v = pose[j]; if (v != null) W[j] += (v - W[j]) * w; }
    if (pose.elbowL != null || pose.elbowR != null) W.lockE = Math.max(W.lockE, w);
  }
  if (pose.lift) model.torso.position.y += pose.lift * w;
  // tombar o corpo todo (pé no chão como eixo). Player.applyAction desfaz no quadro seguinte
  if (pose.fall && model.root) { model.root.rotation.x = -pose.fall * w; model._tilt = true; }
  if (pose.grip && model.handR) {
    const r = model.handR.rotation, p = pose.grip;
    r.x += (p[0] - r.x) * w; r.y += (p[1] - r.y) * w; r.z += (p[2] - r.z) * w;
  }
}

// Animador procedural para personagens com o controlador Player (jogador, boneco, inimigos)
export function createProceduralAnimator(character, clips = CLIPS) {
  let current = null;
  const api = {
    // toca um clip durando `dur` segundos. opts: lockMove, face (ângulo ou função), drive(t),
    // blendIn, blendOut, turn (velocidade de giro). Devolve a ação (compare com character.action
    // para saber se ainda está tocando)
    play(name, { dur = 0.5, lockMove = true, face, drive, blendIn = 0.05, blendOut = 0.12, turn } = {}) {
      const clip = clips[name];
      if (!clip) { console.warn('[animator] clip inexistente:', name); return null; }
      current = { name, dur };
      const act = {
        dur, lockMove, face, drive, blendIn, blendOut, turn, clip: name,
        pose(m, t, w) { applyPose(m, sampleClip(clip, t / dur), w); },
      };
      character.playAction(act);
      return character.action;
    },
    // interrompe o clip atual (devolve o controle para a animação normal)
    stop() { if (character.action && character.action.clip) character.action = null; current = null; },
    // pose contínua por cima da locomoção (guarda dos punhos, espada empunhada); w = peso
    stance(name, w) {
      const clip = clips[name];
      if (!clip || w <= 0 || (character.action && character.action.clip)) return;
      applyPose(character.model, sampleClip(clip, 0), w);
    },
    has(name) { return !!clips[name]; },
    get playing() { return character.action && character.action.clip ? character.action.clip : null; },
    get time() { return character.action && character.action.clip ? character.action.t : 0; },
  };
  return api;
}
