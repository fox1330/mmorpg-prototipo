import * as THREE from 'three';
import { Player } from '../player.js';
import { terrainHeight } from '../terrain.js';
import { buildNpcModel } from '../npcs.js';
import { createWeaponHolder } from '../combat/weapons.js';
import { CLIPS } from '../combat/anim/clips.js';
import { sampleClip, applyPose } from '../combat/anim/animator.js';
import { createCreatureVisual } from '../creatures/view.js';
import { normalizeCreature } from '../creatures/defaults.js';
import { buildAnimal } from '../animals.js';
import { BOSS_TYPES } from '../bosses/index.js';
import { loadModel } from '../models.js';
import { WEREWOLF_ENABLED } from '../werewolf-switch.js';

// criaturas que vêm do próprio jogo (não do catálogo do editor): ref = 'game:<id>'
export const GAME_CREATURES = [
  ...BOSS_TYPES.map((b) => ['game:boss:' + b.id, `👹 ${b.name} (boss)`]),
  ['game:kheigar', '🐯 Kheigar (boss)'],
  ...(WEREWOLF_ENABLED ? [['game:werewolf', '🐺 Lobisomem']] : []),
  ['game:cow', '🐄 Vaca'], ['game:ox', '🐂 Boi'], ['game:sheep', '🐑 Ovelha'],
];

// ---------------------------------------------------------------------------
// Atores das cutscenes: o corpo que aparece na cena (só navegador).
//   const a = createActor(def, env)      def: ator da cena (defaults.js); env: sistemas do jogo
//   a.update(dt, estado)                 estado = { pos, ry, vel, pose, visible, scale, tilt, roll, spin, anim }
//   a.point(parte, out)                  ponto no mundo: 'body' | 'handR' | 'handL' | 'head'
//   a.setWeapon(id) · a.setForm(id, quiet) · a.dispose()
// a.body: corpo usado pelos poderes e pelo Power Up (posição, virada, mãos, playAction)
// Tudo fica dentro de a.group, que faz o tamanho e o giro em volta dos pés sem mexer nas coordenadas do mundo.
// ---------------------------------------------------------------------------
const D2R = THREE.MathUtils.degToRad;
const CLIP_LEN = 0.7; // duração de uma pose procedural quando o bloco não a estica

const hex = (v) => new THREE.Color(v).getHex();

export function createActor(def, env) {
  const { scene, player, npcs, creatures, playerLooks, forms, powerUp, assetBase } = env;
  const group = new THREE.Group();
  group.name = 'cutscene:' + def.id;
  group.matrixAutoUpdate = false;
  group.userData.cutActor = def.id;
  scene.add(group);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
  let ch = null, vis = null, cst = null, prop = null, looks = false, scale0 = 1, acting = null, height = 1.7;
  const game = def.kind === 'creature' && String(def.ref || '').startsWith('game:') ? def.ref.slice(5) : null;

  if (game === 'kheigar') {
    ch = new Player([], { collider: false, tune: player.tune, model: { skinColor: 0x9e2a12, clothColor: 0x140c0a, pantsColor: 0x140c0a } });
    createWeaponHolder(ch.model, { start: 'fists', owned: ['fists'] });
    group.add(ch.object);
    forms?.set(ch, 'tiger', { quiet: true });
    scale0 = 1.35;
  } else if (game) {
    const B = game.startsWith('boss:') ? BOSS_TYPES.find((b) => 'boss:' + b.id === game) : null;
    if (B) { prop = B.build().root; height = B.height || 4; group.add(prop); }
    else if (game === 'werewolf') {
      height = 2.7; prop = new THREE.Group(); group.add(prop);
      if (WEREWOLF_ENABLED) loadModel('./assets/models/werewolf.fbx', { height }).then((m) => { if (prop) prop.add(m.root); }).catch(() => {});
    } else { const an = buildAnimal(game, 7); prop = an.root; prop.scale.setScalar(an.size || 1); height = 1.5 * (an.size || 1); group.add(prop); }
  } else if (def.kind === 'player' || def.kind === 'human' || def.kind === 'npc') {
    const npc = def.kind === 'npc' ? npcs?.defs?.find((d) => d.name === def.ref) : null;
    const mats = player.model.mats, isP = def.kind === 'player';
    ch = new Player([], { collider: false, tune: player.tune, model: isP
      ? { skinColor: mats.skin.color.getHex(), clothColor: mats.cloth.color.getHex(), pantsColor: mats.pants.color.getHex() }
      : { skinColor: hex(def.skin), clothColor: hex(def.cloth), pantsColor: hex(def.pants) } });
    if (npc) {
      const b = buildNpcModel(npc, npcs.defs.indexOf(npc));
      ch.model = b.model; ch.object = b.model.root; scale0 = b.scale;
      ch.object.scale.setScalar(1); // o tamanho vai no grupo (as formas mexem na escala do corpo)
    }
    createWeaponHolder(ch.model, isP ? { start: player.model.weaponHolder?.id || 'fists' } : { start: 'fists', owned: ['fists'] });
    group.add(ch.object);
    if (isP) {
      const po = playerLooks?.optsOf?.(player) || {}; // mesmo personagem (cabelo, olhos) do jogador
      playerLooks?.attach(ch, { keepCloth: true, character: po.character, characterSettings: po.characterSettings }); looks = true;
      if (player.form?.id) forms.set(ch, player.form.id, { quiet: true });
    }
  } else if (def.kind === 'creature' || def.kind === 'model') {
    const src = def.kind === 'creature' ? creatures?.defs?.get(def.ref) : null;
    const d = src || normalizeCreature({ id: 'cut', name: def.name, model: def.kind === 'model' ? def.ref : '', look: { height: def.size, yaw: def.yaw }, anims: {} });
    height = d.body?.height || d.look?.height || 1.7;
    cst = { pos: new THREE.Vector3(), facing: 0, mode: 'idle', speed: 0, attack: null, deadT: 0, enraged: false };
    // sem a marcação de loop do catálogo: aqui quem manda no tempo da animação é a linha do tempo
    vis = createCreatureVisual({ ...d, loops: {} }, { st: cst, life: null }, { base: assetBase });
    group.add(vis.root);
  } else if (def.kind === 'shape') {
    const geo = def.shape === 'sphere' ? new THREE.SphereGeometry(0.5, 32, 20).translate(0, 0.5, 0) : def.shape === 'cylinder' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 32).translate(0, 0.5, 0) : new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const col = new THREE.Color(def.color);
    prop = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, emissive: col, emissiveIntensity: def.glow }));
    prop.scale.set(def.w, def.h, def.d);
    prop.castShadow = prop.receiveShadow = true;
    height = def.h;
    group.add(prop);
  }

  // corpo para os poderes: o próprio boneco, ou um simples para criaturas, objetos e pontos
  const body = ch || {
    position: new THREE.Vector3(), velocity: new THREE.Vector3(), facing: 0, grounded: true, flying: false, object: vis?.root || prop || group, model: null, action: null,
    playAction(o) { this.action = { t: 0, ...o }; return this.action; },
    handPos(side = 'R', out = new THREE.Vector3()) {
      const f = this.facing, r = side === 'L' ? -0.35 : 0.35;
      return out.copy(this.position).add(new THREE.Vector3(Math.cos(f) * -r + Math.sin(f) * 0.5, height * 0.62, Math.sin(f) * r + Math.cos(f) * 0.5));
    },
  };

  let faceUntil = 0, faceAng = 0, clock = 0;

  // animação da trilha: anim = { name, u (0..1), w (peso), time (s) } ou null
  function applyAnim(anim) {
    if (ch) {
      const foreign = ch.action && !ch.action._cut; // pose de um poder / Power Up / transformação: termina primeiro
      const skin = looks ? playerLooks.skinOf(ch) : null;
      if (skin) skin.seek = null;
      if (foreign) return;
      if (!anim) { ch.action = null; acting = null; return; }
      const [kind, name] = split(anim.name);
      if (kind === 'model') { if (skin) skin.seek = { name, u: anim.u }; ch.action = null; return; }
      const clip = CLIPS[name];
      if (!clip) { ch.action = null; return; }
      if (!acting || acting.clip !== name) {
        acting = { _cut: true, dur: 1, t: 0, clip: name, blendIn: 1e-6, blendOut: 1e-6, pose(m) { applyPose(m, sampleClip(clip, acting.u), acting.w); } };
      }
      acting.u = anim.u; acting.w = anim.w;
      ch.action = acting;
    } else if (vis) {
      if (!anim) { cst.mode = 'idle'; cst.attack = null; return; }
      const [, name] = split(anim.name);
      cst.mode = 'attack';
      if (!cst.attack || cst.attack.def.anim !== name) cst.attack = { def: { anim: name, speed: 1, kind: '' }, t: 0, dur: 1 };
      cst.attack.t = anim.u;
    }
  }
  const split = (s) => { const i = s.indexOf(':'); return i < 0 ? ['model', s] : [s.slice(0, i), s.slice(i + 1)]; };

  const a = {
    id: def.id, def, group, body, character: ch, visual: vis,
    get height() { return height * a.scale; },
    scale: def.scale * scale0, visible: true,
    // duração natural de uma animação (s); 0 = ainda não sabe (modelo carregando)
    clipLength(full) {
      const [kind, name] = split(full);
      if (kind === 'clip') return CLIP_LEN;
      if (vis) return vis.durations[name] || 0;
      const s = looks ? playerLooks.skinOf(ch) : null;
      return s?.lengthOf?.(name) || 0;
    },
    // animações que este ator sabe fazer: [[valor, nome], ...]
    anims() {
      if (vis) return vis.clipNames.map((n) => ['model:' + n, n]);
      if (!ch) return [];
      const s = looks ? playerLooks.skinOf(ch) : null;
      return [...Object.keys(CLIPS).map((n) => ['clip:' + n, n]), ...(s?.clipNames || []).map((n) => ['model:' + n, '★ ' + n])];
    },
    face(angle, secs = 0.8) { faceAng = angle; faceUntil = clock + secs; },
    update(dt, st) {
      clock += dt;
      const turned = clock < faceUntil;
      const facing = turned ? faceAng : st.ry;
      a.visible = st.visible; a.scale = st.scale * scale0;
      group.visible = st.visible;
      body.position.copy(st.pos);
      body.velocity.copy(st.vel);
      body.facing = facing;
      if (ch) {
        if (ch.powerTag && (ch.powerTag.t -= dt) <= 0) ch.powerTag = null;
        const gy = terrainHeight(st.pos.x, st.pos.z);
        ch.flying = st.pose === 'fly';
        ch.grounded = !ch.flying && (st.pose === 'slide' || !def.ground || st.pos.y - gy < 0.12);
        if (st.pose === 'slide') ch.velocity.set(0, 0, 0);
        ch.object.position.copy(st.pos);
        ch.object.rotation.y = facing;
        if (ch.flying) ch.animateFlying(dt); else ch.animate(dt);
        applyAnim(st.anim);
        if (acting && ch.action === acting) acting.t = 0.5 - dt; // o tempo vem da trilha: aqui só fica "no meio"
        ch.applyAction(dt);
      } else if (vis) {
        cst.pos.copy(st.pos); cst.facing = facing;
        cst.speed = st.pose === 'auto' ? Math.hypot(st.vel.x, st.vel.z) : 0;
        applyAnim(st.anim);
        vis.update(dt);
      } else if (prop) { prop.position.copy(st.pos); prop.rotation.y = facing; }
      if (!ch && body.action && (body.action.t += dt) >= body.action.dur) body.action = null;
      // tamanho e tombo em volta dos pés: M = T(pos) · R · S · T(-pos)
      const s = a.scale;
      E.set(D2R(st.tilt), 0, D2R(st.roll), 'YXZ');
      Q.setFromAxisAngle(S.set(0, 1, 0), facing);
      const local = new THREE.Quaternion().setFromEuler(E), spin = new THREE.Quaternion().setFromAxisAngle(S, D2R(st.spin));
      const rot = Q.clone().multiply(spin).multiply(local).multiply(Q.invert()); // tomba no eixo do corpo
      M.compose(st.pos, rot, S.set(s, s, s));
      group.matrix.copy(M).multiply(new THREE.Matrix4().makeTranslation(-st.pos.x, -st.pos.y, -st.pos.z));
      group.matrixWorldNeedsUpdate = true;
    },
    point(part, out = new THREE.Vector3()) {
      if (part === 'handR' || part === 'handL') return body.handPos(part === 'handL' ? 'L' : 'R', out);
      if (part === 'head') {
        if (ch) { ch.model.head.updateWorldMatrix(true, false); return ch.model.head.getWorldPosition(out); }
        return out.copy(body.position).setY(body.position.y + height * a.scale * 0.92);
      }
      return out.copy(body.position);
    },
    setWeapon(id) { if (ch) ch.model.weaponHolder?.set(id); },
    setForm(id, quiet) { if (ch) forms.set(ch, id || null, { quiet }); },
    get form() { return ch?.form?.id || ''; },
    dispose() {
      if (ch) {
        powerUp.clear?.(ch);
        if (ch.form) forms.set(ch, null, { quiet: true });
        forms.forget(ch);
        if (looks) playerLooks.detach(ch);
      }
      vis?.dispose();
      if (prop && !game) { prop.geometry.dispose(); prop.material.dispose(); }
      prop = null;
      scene.remove(group);
    },
  };
  a.setWeapon(def.kind === 'player' ? player.model.weaponHolder?.id || 'fists' : def.weapon);
  return a;
}
