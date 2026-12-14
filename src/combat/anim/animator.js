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

const JOINTS = ['armL', 'armR', 'legL', 'legR', 'torso'];
const smooth = (x) => x * x * (3 - 2 * x);

// pose do clip no tempo normalizado u (interpolação suave entre as chaves)
const tmpPose = {};
export function sampleClip(clip, u) {
  const keys = clip.keys;
  u = THREE.MathUtils.clamp(u, 0, 1);
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [u0, a] = keys[i];
  const [u1, b] = keys[Math.min(i + 1, keys.length - 1)];
  const k = u1 > u0 ? smooth(THREE.MathUtils.clamp((u - u0) / (u1 - u0), 0, 1)) : 1;
  for (const j of [...JOINTS, 'grip']) {
    const va = a[j], vb = b[j];
    if (!va && !vb) { tmpPose[j] = null; continue; }
    const A = va || vb, B = vb || va;
    const o = tmpPose[j] || (tmpPose[j] = [0, 0, 0]);
    o[0] = A[0] + (B[0] - A[0]) * k; o[1] = A[1] + (B[1] - A[1]) * k; o[2] = A[2] + (B[2] - A[2]) * k;
  }
  const la = a.lift ?? 0, lb = b.lift ?? la;
  tmpPose.lift = la + (lb - la) * k;
  const fa = a.fall ?? 0, fb = b.fall ?? 0;
  tmpPose.fall = fa + (fb - fa) * k;
  return tmpPose;
}

// aplica uma pose no boneco com peso w (0 = animação normal, 1 = pose inteira)
export function applyPose(model, pose, w) {
  if (w <= 0) return;
  for (const j of JOINTS) {
    const p = pose[j];
    if (!p) continue;
    const r = model[j].rotation;
    r.x += (p[0] - r.x) * w; r.y += (p[1] - r.y) * w; r.z += (p[2] - r.z) * w;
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
