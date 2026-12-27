import * as THREE from 'three';
import { Player } from '../player.js';
import { createFighterBrain, brainSettings } from '../combat/ai.js';
import { createBossSystem } from '../bosses/index.js';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Palco do trailer: o jogo de verdade andando quadro a quadro, com heróis controlados pelo roteiro.
//   const P = await abrir({ w, h })     prende o laço do jogo e o relógio (o tempo só anda em P.passo)
//   P.heroi({ nome, x, z, y, ... })     lutador igual a um jogador (corpo, uniforme, armas, poderes)
//   P.chefe('colossus', {x,z}, ang)     chefe do jogo que ataca os heróis (P.alvos)
//   P.passo(dt)                         um quadro; P.cena = { quadro(dt, t), camera(cam, t) }
//   P.limpar(semente)                   tira tudo do palco e começa outra cena sempre igual
// ---------------------------------------------------------------------------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NO = { forward: 0, right: 0, run: false, jump: false, jumpHeld: false, flyToggle: false, up: 0, down: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export async function abrir({ w = 1920, h = 1080 } = {}) {
  const g = window.__game, P = { g, THREE, herois: [], cena: null, t: 0, eventos: [], foco: V(), alvos: () => P.herois, sons: true };
  // ---------- relógio e laço ----------
  let fake = performance.now(), quadro = null;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => { if (f.name === 'frame') { quadro = f; return 0; } return raf(f); };
  await new Promise((r) => setTimeout(r, 400));
  performance.now = () => (fake += 0.0005);
  const tam = (W, H) => { for (const [k, v] of [['innerWidth', W], ['innerHeight', H]]) Object.defineProperty(window, k, { configurable: true, get: () => v }); g.gfx.settings.pixelRatio = 1; g.renderer.setPixelRatio(1); dispatchEvent(new Event('resize')); };
  P.tamanho = tam; tam(w, h);
  // sorteio com semente: a mesma cena sai sempre igual
  let seed = 1; const rnd0 = Math.random;
  P.semear = (s) => { seed = s >>> 0; Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

  // ---------- o jogador do navegador vira só o "centro" do mundo (sombra, grama, poeira) ----------
  const pl = g.player;
  const ci = g.colliders.indexOf(pl.selfCollider); if (ci >= 0) g.colliders.splice(ci, 1);
  g.creatures.setSpawns?.({ spawns: [] }); g.creatures.clearTests?.();
  if (g.dummy.life) { g.dummy.update = () => {}; g.dummy.life.pos.set(3000, 0, 3000); for (const f of [...g.combat.fighters]) if (f.life === g.dummy.life) { f.character.object.visible = false; f.character.object.position.set(3000, 0, 3000); g.combat.removeFighter(f); } g.health.unregister(g.dummy.life); }
  for (const f of [...g.combat.fighters]) if (f !== g.playerFighter) { f.character.object.visible = false; g.combat.removeFighter(f); g.health.unregister(f.life); }
  if (g.rival) { g.rival.update = () => {}; }
  g.dayNight.settings.paused = true;
  g.wind.wander = false;
  g.kheigars.clear(); g.bosses.clear();
  for (const b of [...g.bandits.list]) b.character.object.visible = false;
  g.bandits.setData({ version: 1, types: {}, spawns: [] });
  for (const id of ['d2674', 'd2681', 'o4442', 'c557']) g.mapObjects.remove(id); // peças de telhado flutuando no mapa: fora das filmagens
  if (g.worldEvents) g.worldEvents.settings && (g.worldEvents.settings.enabled = false);
  if (window.__events?.settings) window.__events.settings.enabled = false;

  // ---------- registro de batidas (a trilha sonora usa) ----------
  const nota = (k, o = {}) => P.eventos.push({ t: +P.real.toFixed(3), k, ...o });
  P.nota = nota;
  const imp = g.shake.impulse.bind(g.shake);
  P.tremor = 0.6;
  g.shake.impulse = (a) => { nota('tremor', { a: +a.toFixed(2) }); imp(a * P.tremor); };
  g.combat.on('hit', (e) => { if (P.herois.some((x) => x.f === e.attacker)) nota('golpe', { a: e.hit?.damage || 5, d: +g.camera.position.distanceTo(e.target.pos).toFixed(1), arma: e.attacker.weapons.id }); });
  const cast0 = g.powers.castRemote;
  P.poder = (h, id, aim, { dir = null, tam: size = 1, seguir = null } = {}) => {
    const a = aim.clone(), d = (dir ? dir.clone() : a.clone().sub(h.ch.position)).normalize(); h.ch.facing = Math.atan2(d.x, d.z);
    nota('poder', { id, d: +g.camera.position.distanceTo(h.ch.position).toFixed(1) });
    return cast0(id, { caster: h.ch, casterLife: h.life, aim: a.toArray(), dir: d.toArray(), scale: { dmg: 1, size }, spare: (e) => P.herois.some((x) => x.life === e && !x.rival),
      aimRay: () => { const o = h.ch.position.clone(); o.y += 1.4; return { origin: o, dir: (seguir ? seguir() : a).clone().sub(o).normalize() }; } });
  };
  P.solta = (h, id) => g.powers.releaseRemote(h.ch, id);
  P.chefes = createBossSystem({ scene: g.scene, colliders: g.colliders, health: g.health, targets: () => P.alvos().map((x) => ({ id: x.nome, life: x.life, fighter: x.f, character: x.ch })),
    emit: (ev) => nota('chefe', { e: ev.e, id: ev.id ?? ev.i ?? ev.b }), view: { ...g.bosses.view, hud: null } });
  P.chefes.view.tele = () => ({ set() {}, hide() {} });
  P.chefe = (id, pos, ang = 0) => { const b = P.chefes.spawn(id, pos, ang); return b; };

  // ---------- heróis ----------
  P.heroi = ({ nome = 'Herói', x = 0, z = 0, y = null, ang = 0, cabelo = 'curto', corCabelo = '#1b1612', pele = '#f0c9a0', olhos = '#2f6fd6', camisa = '#f4f4f4', calca = '#161616', arma = 'fists', espada = false, time = 'heroi', rival = false, vida = 100000, forca = 1 } = {}) => {
    const ch = new Player(g.colliders, { position: { x, z }, model: {}, tune: pl.tune });
    ch.position.y = y ?? terrainHeight(x, z); ch.facing = ang; ch.skillCheck = () => true; ch.object.position.copy(ch.position);
    g.scene.add(ch.object);
    const char = { v: 1, name: nome, hair: cabelo, hairColor: corCabelo, eyes: olhos, skin: pele, element: 'fire' }, uni = { shirt: camisa, pants: calca };
    g.playerLooks.attach(ch, { character: () => char, characterSettings: () => uni, isDead: () => false });
    const H = { nome, ch, rival, sin: { ...NO }, yaw: null, brain: null, inimigo: null, vivo: true };
    H.life = g.health.register({ kind: 'player', name: nome, maxHp: vida, maxEssence: 9999, pos: ch.position, body: ch, height: 1.8, radius: 0.42, ownFall: true, noRespawn: true, getRoot: () => ch.object, active: () => true,
      knock(vx, vy, vz) { ch.velocity.x += vx; ch.velocity.z += vz; if (!ch.flying) ch.velocity.y = Math.max(ch.velocity.y, vy); }, onDeath() {}, onRevive() {} });
    H.f = g.combat.addFighter({ name: nome, character: ch, life: H.life, team: time, weapon: arma, owned: arma === 'sword' || espada ? ['fists', 'sword'] : ['fists'] });
    H.f.dmgMul = forca;
    H.ia = (enemy, over = {}) => { H.brain = createFighterBrain(H.f, brainSettings({ mode: 'agressivo', aggression: 1, comboMax: 6, reaction: 0.15, grabChance: 0, ...over }), () => (typeof enemy === 'function' ? enemy() : enemy)); return H; };
    // andar para um ponto do mundo (vel: 0 parado · 1 anda · 2 corre)
    H.ir = (px, pz, corre = true) => { H.dest = V(px, 0, pz); H.corre = corre; };
    H.parar = () => { H.dest = null; };
    P.herois.push(H); return H;
  };
  P.tira = (H) => { const i = P.herois.indexOf(H); if (i >= 0) P.herois.splice(i, 1); g.powerUp.clear?.(H.ch); g.combat.removeFighter(H.f); g.health.unregister(H.life); g.playerLooks.detach(H.ch); g.scene.remove(H.ch.object); const c = g.colliders.indexOf(H.ch.selfCollider); if (c >= 0) g.colliders.splice(c, 1); };

  function moveHeroi(H, dt) {
    const ch = H.ch; let inp = { ...NO, ...H.sin }, yaw = H.yaw ?? ch.facing + Math.PI;
    if (H.brain && !H.dest) { const o = H.brain.update(dt); inp = { ...NO, ...o.input }; yaw = o.camYaw; }
    else if (H.dest) { const dx = H.dest.x - ch.position.x, dz = H.dest.z - ch.position.z, d = Math.hypot(dx, dz); if (d > 0.4) { inp.forward = 1; inp.run = H.corre; yaw = Math.atan2(-dx, -dz); } else if (H.noFim) { const f = H.noFim; H.noFim = null; H.dest = null; f(); } }
    if (H.life.hp < H.life.maxHp * 0.5) H.life.hp = H.life.maxHp;
    H.life.essence = 9999;
    ch.update(dt, inp, yaw);
    H.sin.jump = false; H.sin.flyToggle = false;
  }
  // depois da luta e dos chefes do quadro (com o tempo já em câmera lenta)
  g.bandits.update = (dt) => {
    P.t += dt; // tempo da cena (anda junto com a câmera lenta)
    P.cena?.quadro?.(dt, P.t);
    for (const H of [...P.herois]) moveHeroi(H, dt);
    P.chefes.update(dt);
  };
  // ---------- câmera ----------
  const cam = g.camera;
  g.tpc.update = () => {
    P.cena?.camera?.(cam, P.t, P.real); cam.updateMatrixWorld();
  };
  P.olhar = (de, para, fov = 45, { rol = 0, perto = 0.1 } = {}) => { if (cam.near !== perto) { cam.near = perto; cam.updateProjectionMatrix(); } cam.position.copy(de); cam.up.set(0, 1, 0); cam.lookAt(para); if (rol) cam.rotateZ(rol); if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); } };
  g.interiors.update = () => {};
  // parada de impacto dos golpes: fica (dá peso), mas o tempo do vídeo é o real
  P.real = 0;
  P.passo = (dt = 1 / 60, vel = 1) => {
    fake += dt * 1000 * vel; P.real += dt;
    pl.object.visible = false; pl.velocity.set(0, 0, 0); pl.position.copy(P.foco); pl.flying = true; pl.action = null; g.me.hp = g.me.maxHp;
    const f = quadro || g.frame; quadro = null; f(fake);
  };
  P.limpar = (semente = 1) => {
    for (const H of [...P.herois]) P.tira(H);
    P.chefes.clear(); P.cena = null; P.alvos = () => P.herois;
    for (const a of [...g.powers.active]) { try { a.inst.release?.(); } catch { /* sem soltar */ } }
    for (let i = 0; i < 150; i++) g.powers.update(0.1, g.renderer);
    g.powers.fx.clearParticles?.(); g.wind.blasts.length = 0; g.wind.boost = 0; g.shake.kick = 0; g.mapObjects.rebuild(); g.mapObjects.debris.clear(); g.destruction.reset?.();
    P.semear(semente); P.eventos.length = 0; P.t = 0; P.real = 0; P.tremor = 0.6;
  };
  P.hora = (t) => { g.dayNight.settings.time = t; };
  P.look = (o) => { Object.assign(g.gfx.settings, o); g.gfx.apply(); };
  P.chao = terrainHeight; P.V = V; P.wrap = wrap;
  document.querySelectorAll('body > *:not(canvas):not(script)').forEach((e) => { e.style.display = 'none'; });
  window.P = P;
  return P;
}
