import { sight } from '../look/sight.js';
import { setWrist } from '../anim/wrist.js';
import { RIVAL_ID, RIVAL_LOOK, dressRival } from '../training/rival.js';
import { DUEL_ID, DUEL_LOOK, dressDuel } from '../training/duel.js';
import { deathAction as khDeath, jumpAction as khJump, landAction as khLand } from '../bosses/kheigar.js';
import * as THREE from 'three';
import { applyCustomPowers } from '../powers/custom/index.js';
import { Player } from '../player.js';
import { PLAYER_TUNE } from '../playerdef/tune.js';
import { WEAPONS, createWeaponHolder } from '../combat/weapons.js';
import { CLIPS } from '../combat/anim/clips.js';
import { sampleClip, applyPose } from '../combat/anim/animator.js';
import { createSettingsSync, createSettingsStore } from './settings-sync.js';
import { packInput, unpackInput, canEdit, INTERP_DELAY } from './protocol.js';
import { httpBaseOf } from './client.js';
import { gameModels } from '../modelskin/game.js';
import { applyBanditTypes, normalizeBandits } from '../bandits/defaults.js';
import { newProgress, unpackProgress } from '../progress.js';
import { createGrabber } from '../combat/grab.js';
import { applySlow } from '../combat/slow.js';

// ---------------------------------------------------------------------------
// Multiplayer no navegador. O servidor é a verdade; aqui:
//   • o próprio corpo é PREVISTO (responde na hora) e corrigido pela foto do servidor
//   • os outros (jogadores e boneco) são bonecos que seguem as fotos com um pequeno atraso (interpolação)
//   • lobisomem, animais, aldeões e casas são simulados no servidor: aqui só desenhados
//   • poderes: o servidor calcula; cada navegador desenha (o de quem lançou, na hora)
//   • acertos, mortes e poderes chegam como eventos e viram efeitos
//   • configurações do painel: host/admin mudam, todos recebem
//
//   const mp = createMultiplayer({ net, joined, me: conta, game: { ... } })
//   no quadro:  const f = mp.beginFrame(dt, input, yaw) → player.update(f.dt, f.input, f.yaw) → ... → mp.endFrame(dt)
// ---------------------------------------------------------------------------
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const COLORS = [0x2f5fa8, 0xa83232, 0x2f8a46, 0x8a4fb0, 0xc07a1e, 0x1e8c8c, 0xb0476f, 0x5a6b2a];
const colorFor = (id) => COLORS[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

const css = document.createElement('style');
css.textContent = `
  #netchip { position: fixed; right: 14px; bottom: 14px; z-index: 7; font: 600 11.5px system-ui, sans-serif; color: #e8edf4; background: rgba(10,12,16,.6);
    border: 1px solid rgba(255,255,255,.12); border-radius: 9px; padding: 6px 10px; display: flex; gap: 10px; align-items: center; }
  #netchip b { color: #9fd0ff; }
  #netchip button { cursor: pointer; border: 0; border-radius: 6px; padding: 3px 8px; font: 600 11px system-ui, sans-serif; background: rgba(255,255,255,.12); color: #fff; }
  #nettoasts { position: fixed; right: 14px; bottom: 52px; z-index: 7; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; pointer-events: none; }
  #nettoasts div { font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(10,12,16,.7); border-radius: 8px; padding: 5px 10px; transition: opacity .4s; }
  .nametag { position: fixed; z-index: 5; pointer-events: none; transform: translate(-50%, -100%); font: 700 12px system-ui, sans-serif; color: #fff;
    text-shadow: 0 1px 3px #000, 0 0 6px rgba(0,0,0,.6); white-space: nowrap; }
  .nametag i { font-style: normal; color: #ffd27a; margin-left: 4px; }
`;
document.head.appendChild(css);

export function createMultiplayer({ net, joined, me: account, game }) {
  const { scene, colliders, player, me, health, combat, powers, powerUp, forms, dive, progress, quests, skillTree, playerLooks, mapObjects, training, cutscenes, wind, dayNight, camera, panel, playerFighter, dummySettings, toSync, world } = game;
  let role = joined.you.role;
  const myId = joined.you.id;
  me.netId = myId;
  me.name = account.name;
  me.localEssence = true; // recarrega aqui entre as fotos (previsão); o valor certo vem do servidor
  let lastCastAt = -1e9;

  // ---------- modo espelho: a vida é do servidor (o dano daqui não vale) ----------
  health.setRemote({ damage() {}, dot() {} });
  // poder: vai como comando na ordem dos inputs (o servidor lança no mesmo ponto do movimento)
  const r2 = (v) => +v.toFixed(2), r3 = (v) => +v.toFixed(3);
  const packRay = (r) => ({ o: r.origin.toArray().map(r2), d: r.dir.toArray().map(r3) });
  powers && (powers.ctx.world.onCast = (p, info) => (lastCastAt = performance.now(), net.send({ t: 'cmd', s: seq + 1,
    c: { t: 'cast', id: p.id, aim: info.aim.toArray().map(r2), dir: info.dir.toArray().map(r3), ...(info.ray ? { ray: packRay(info.ray) } : {}) } })));
  if (powers) {
    const w = powers.ctx.world;
    w.mirror = true;                 // poderes aqui só desenham: alvo, posição e dano vêm do servidor
    w.lifeOf = (id) => lifeOf(id);   // { t: id } nas mensagens dos poderes
    // poder que segue a mira (ex.: Prisão de Vento): manda o raio da câmera enquanto dura
    w.onAim = (r) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'aim', ...packRay(r) } });
    w.onRecast = (p) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'recast', id: p.id } });
    w.onRelease = (id) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'release', id } });
  }
  // preso por um poder (combat/hold.js no servidor): o corpo segue a posição do servidor
  const srvPos = new THREE.Vector3();
  const serverHold = createGrabber({ socket: (out) => out.copy(player.position).lerp(srvPos, 0.25) });
  // Power Up: começar/soltar vira comando (o servidor conta o tempo e dá o buff de verdade)
  if (powerUp) {
    const h = powerUp.hooks, prevStart = h.onStart, prevRel = h.onRelease;
    h.onStart = (body, el) => { prevStart?.(body, el); if (body === player) net.send({ t: 'cmd', s: seq + 1, c: { t: 'pu', on: 1, e: el } }); };
    h.onRelease = (body, lv, ex) => { prevRel?.(body, lv, ex); if (body === player) net.send({ t: 'cmd', s: seq + 1, c: { t: 'pu', on: 0 } }); };
  }
  // level e atributos: o servidor guarda e decide; daqui só pedidos
  if (progress) {
    Object.assign(progress.state, newProgress());
    progress.actions = {
      spend: (id) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'attr', id } }),
      learn: (id) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'learn', id } }), // árvore de habilidades: o servidor confere
      xp: (n) => net.send({ t: 'admin', a: 'xp', n }),
      levels: (n) => net.send({ t: 'admin', a: 'lv', n }),
      refund: () => net.send({ t: 'admin', a: 'refund' }),
      money: (n) => net.send({ t: 'admin', a: 'money', n }),
      reset: () => net.send({ t: 'admin', a: 'lvReset' }),
    };
  }
  // quests (src/quests/): o servidor conta o progresso e dá a recompensa; daqui só aceitar/entregar/abandonar
  game.pressUI?.setSend((c) => net.send({ t: 'cmd', s: seq + 1, c })); // cada clique para resistir (combat/press-ui.js)
  quests?.attachNet((c) => net.send({ t: 'cmd', s: seq + 1, c }), (a) => net.send({ t: 'admin', a: 'q:' + a }));
  // personagem (src/character/): o servidor guarda o elemento e mostra a aparência aos outros
  const charOf = new Map(); // id → personagem de cada jogador
  // transformações: quem decide é o servidor (Power Up no máximo + requisitos); daqui só se pede para voltar
  const formOf = new Map(); // jogador → forma (também de quem ainda não apareceu na foto)
  if (forms) {
    forms.set(player, null, { quiet: true });
    forms.actions = {
      revert: () => net.send({ t: 'cmd', s: seq + 1, c: { t: 'form', f: '' } }),
      test: (id) => net.send({ t: 'admin', a: 'form:' + (id || '') }),
    };
  }
  // mundo do servidor: botões do painel e conversa viram mensagens
  if (world) {
    world.destruction.hooks.onRebuild = () => net.send({ t: 'admin', a: 'rebuild' });
    if (mapObjects) mapObjects.hooks.onRebuild = () => net.send({ t: 'admin', a: 'mapRebuild' });
    world.npcs.respawn = () => net.send({ t: 'admin', a: 'respawnNpcs' });
    world.werewolf.bringNear = () => net.send({ t: 'admin', a: 'bringWolf' });
    if (world.bosses?.view) world.bosses.view.myId = () => myId;
    if (world.bosses) world.bosses.actions = {
      spawn: (type) => net.send({ t: 'admin', a: 'bossSpawn:' + type }),
      clear: () => net.send({ t: 'admin', a: 'bossClear' }),
      hurt: (k) => net.send({ t: 'admin', a: 'bossHurt:' + k }),
      play: (id) => net.send({ t: 'admin', a: 'bossPlay:' + id }),
    };
    // bandidos (src/bandits/): o servidor simula; o painel manda pedidos
    if (world.bandits) Object.assign(world.bandits.actions, {
      respawn: () => net.send({ t: 'admin', a: 'bdRespawn' }),
      goto: (to) => teleport(world.bandits.places[to]),
    });
    // Kheigar: o servidor simula; o painel manda pedidos
    if (world.bosses?.kheigar) world.bosses.kheigar.actions = {
      spawn: () => net.send({ t: 'admin', a: 'khSpawn' }),
      clear: () => net.send({ t: 'admin', a: 'khClear' }),
      hurt: (n) => net.send({ t: 'admin', a: 'khHurt', n }),
      play: (id) => net.send({ t: 'admin', a: 'khPlay', id }),
    };
    // criaturas do editor: catálogo vem na entrada e a cada vez que o admin salva
    if (world.creatures) {
      if (joined.creatures) { world.creatures.setCatalog(joined.creatures.catalog); world.creatures.setSpawns(joined.creatures.spawns); }
      if (joined.creatures?.npcs) world.npcs?.setDefs(joined.creatures.npcs);
      if (joined.creatures?.bandits && world.bandits) applyBanditTypes(world.bandits.types, normalizeBandits(joined.creatures.bandits).types);
      if (joined.creatures?.models) gameModels.set(joined.creatures.models);
      if (joined.creatures?.player) playerLooks?.set(joined.creatures.player);
      if (joined.creatures?.map) mapObjects?.set(joined.creatures.map);
      if (joined.creatures?.cutscenes) cutscenes?.setData(joined.creatures.cutscenes); // tocam só na tela de quem dispara
      // criaturas que a cena invoca: o servidor faz surgir para todos
      if (cutscenes) cutscenes.hooks.net = (w) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'cs', ...w } });
      if (joined.creatures?.powers && powers) applyCustomPowers(powers, joined.creatures.powers);
      net.on('creatures', (m) => { if (m.cutscenes) cutscenes?.setData(m.cutscenes); if (m.npcs) world.npcs?.setDefs(m.npcs); if (m.bandits && world.bandits) applyBanditTypes(world.bandits.types, normalizeBandits(m.bandits).types); if (m.models) gameModels.set(m.models); if (m.catalog) world.creatures.setCatalog(m.catalog); if (m.spawns) world.creatures.setSpawns(m.spawns); if (m.player) playerLooks?.set(m.player); if (m.map) mapObjects?.set(m.map); if (m.powers && powers) applyCustomPowers(powers, m.powers); });
      world.creatures.actions = {
        spawn: (id) => net.send({ t: 'admin', a: 'crSpawn:' + id }),
        clear: () => net.send({ t: 'admin', a: 'crClear' }),
        respawn: () => net.send({ t: 'admin', a: 'crRespawn' }),
      };
    }
    world.npcs.hooks.onTalk = (n, on) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'talk', i: world.npcs.list.indexOf(n), on, d: 1 } }); // d: conversa com opções (quest "falar com" conta em 'qh')
  }

  // ---------- corpo próprio: previsão + correção ----------
  player.position.set(joined.spawn.x, joined.spawn.y, joined.spawn.z);
  game.setSpawn?.(player.position);
  let seq = 0;
  if (game.character) net.send({ t: 'cmd', s: seq + 1, c: { t: 'char', c: game.character } });
  const history = new Map();             // número do input → posição prevista depois dele
  const renderOff = new THREE.Vector3(); // diferença só visual (some devagar): correção sem tranco
  const stats = { err: 0, corrections: 0 };
  let lastWeaponCmd = -1e9, flyMismatch = 0;

  combat.setPlayer(playerFighter, {
    send: (c) => { if (c.t === 'weapon') lastWeaponCmd = performance.now(); net.send({ t: 'cmd', s: seq + 1, c }); },
    netId: (e) => e.netId ?? null,
  });

  function beginFrame(dt, input, yaw) {
    // hora do dia mudada no painel (o servidor sobrescreve todo quadro: confere já)
    if (settingsReady && envDay !== null && canEdit(role) && Math.abs(dayNight.settings.time - lastDaySet) > 1e-6) {
      net.send({ t: 'set', patches: [{ n: 'day', p: 'time', v: dayNight.settings.time }] });
      envDay = dayNight.settings.time; envTm = serverNow();
    }
    pollSettings(dt); // só pega o que o painel mudou entre os quadros
    seq++;
    const msg = packInput(seq, dt, input, yaw);
    // durante um poder o corpo é deste navegador (o servidor ainda não roda poderes)
    const a = player.action;
    const own = a && !a.clip && me.alive && !player.heldBy; // agarrado: o servidor manda
    const u = unpackInput(msg); // usa os mesmos valores arredondados que o servidor vai usar
    if (own) {
      // manda a posição DEPOIS do quadro (endFrame), quando ela existe
      pendingOwn = msg;
      return { dt: u.dt, input: u.input, yaw: u.yaw };
    }
    net.send(msg);
    return { dt: u.dt, input: u.input, yaw: u.yaw };
  }
  let pendingOwn = null;

  // ---------- os outros ----------
  const remotes = new Map(); // id → remoto
  function lifeOf(id) {
    if (id === myId) return me;
    const r = remotes.get(id);
    if (r) return r.life;
    if (!world) return null;
    if (id === 'w') return world.wolfLife;
    if (id[0] === 'B') return world.bosses?.lifeById(id) || null;
    if (id[0] === 'T') return training?.lifeById(id) || null;
    if (id[0] === 'C') return world.creatures?.lifeById(id) || null;
    const i = +String(id).slice(1);
    if (id[0] === 'n') return world.npcs.list[i]?.life || null;
    if (id[0] === 'a') return world.animals.animals[i]?.life || null;
    return null;
  }
  // vida das criaturas (vem na foto: lobisomem, aldeões, animais)
  function creatureLives() {
    if (!world) return [];
    return [world.wolfLife, ...world.npcs.list.map((n) => n.life), ...world.animals.animals.map((a) => a.life)];
  }
  function tagLives() {
    if (!world) return;
    world.npcs.list.forEach((n, i) => { if (n.life) n.life.netId = 'n' + i; });
    world.animals.animals.forEach((a, i) => { if (a.life) a.life.netId = 'a' + i; });
  }
  // comércio (src/shop/): o servidor confere o vendedor, o dinheiro e aplica o item
  const shop = game.shop;
  if (shop) {
    shop.actions = {
      buy: (s, id, n = 1) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'buy', s, id, n } }),
      use: (id) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'use', id } }),
    };
    if (shop.wardrobe) { // roupas (src/wardrobe/): quem confere o dinheiro e o que é de cada um é o servidor
      const W = shop.wardrobe;
      W.actions = { buy: (id) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'cloth', id } }), wear: (w) => net.send({ t: 'cmd', s: seq + 1, c: { t: 'wear', r: w.r, w: w.c } }) };
      const adm = (a) => net.send({ t: 'admin', a }); Object.assign(W.panelActions, { give: (id) => adm('cloth:' + id), giveAll: () => adm('cloth:*'), take: () => adm('cloth:-'), goto: () => teleport({ x: 12.4, z: 504.65 }) });
    }
    Object.assign(shop.panelActions, { give: (id) => net.send({ t: 'admin', a: 'item:' + id }), goto: () => teleport(shop.spot) });
  }
  // painel (teste): leva o jogador a um lugar (o servidor move o corpo de verdade)
  function teleport(p) {
    if (!p) return;
    player.position.set(p.x, p.y ?? player.position.y + 1, p.z);
    player.velocity.set(0, 0, 0);
    net.send({ t: 'admin', a: 'tp', x: p.x, y: player.position.y, z: p.z });
  }
  const wbuf = []; // fotos do mundo (lobisomem, animais, aldeões) para interpolar
  function fighterOf(id) { return id === myId ? playerFighter : remotes.get(id)?.fighter || null; }

  function makeRemote(s) {
    const isDummy = s.k === 'd' || s.k === 'b';
    if (s.k === 'k') return makeKheigar(s);
    const BT = s.k === 'b' ? world?.bandits?.types[s.ty] : null;
    const ch = new Player(colliders, {
      position: { x: s.x, z: s.z }, tune: isDummy ? undefined : PLAYER_TUNE,
      model: BT ? { ...BT.look } : s.id === RIVAL_ID ? RIVAL_LOOK : s.id === DUEL_ID ? DUEL_LOOK : isDummy ? { skinColor: 0xc9a46a, clothColor: 0x8a5a2b, pantsColor: 0x5a4632 } : { clothColor: colorFor(s.id) },
    });
    ch.position.set(s.x, s.y, s.z);
    scene.add(ch.object);
    if (s.id === RIVAL_ID) dressRival(ch.model);
    else if (s.id === DUEL_ID) dressDuel(ch.model);
    else if (BT) { ch.model.root.scale.setScalar(BT.size || 1); ch.facing = s.f || 0; world.bandits.view.dress({ character: ch, type: s.ty }); }
    else if (isDummy) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.14, 20), new THREE.MeshBasicMaterial({ color: 0xc0392b, side: THREE.DoubleSide }));
      ring.position.set(0, 0.42, 0.27);
      ch.model.torso.add(ring);
    }
    if (forms && formOf.get(s.id)) forms.set(ch, formOf.get(s.id), { quiet: true });
    const weapons = createWeaponHolder(ch.model, { start: s.w || 'fists' });
    const r = { id: s.id, kind: s.k, name: s.n, ch, weapons, buf: [], stanceW: 0, tag: null };
    // lutador "de vitrine": só o que os efeitos precisam ler (estado vem do servidor)
    r.fighter = {
      netId: s.id, character: ch, weapons, state: 'free', move: null, moveId: null, moveT: 0, target: null, hitStreak: 0,
      get u() { return this.move ? this.moveT / this.move.dur : 0; },
      get weapon() { return weapons.def; },
      get alive() { return r.life.alive; },
    };
    r.life = health.register({
      kind: BT ? 'bandit' : isDummy ? 'dummy' : 'rplayer', ...(s.id === RIVAL_ID ? { typeId: 'training:rival' } : s.id === DUEL_ID ? { typeId: 'training:kaede' } : BT ? { typeId: 'bandit:' + s.ty, boss: !!BT.boss, noRespawn: true } : {}), name: s.n, maxHp: s.mh, pos: ch.position, height: 1.8 * (BT?.size || 1), radius: isDummy ? 0.45 : 0.4,
      getRoot: () => ch.object, ownFall: true,
      knock() {}, // empurrão: o servidor calcula
      onDeath() {
        ch.playAction({ dur: 1e9, lockMove: true, pose(m, t) { m.root.rotation.x = -1.5 * THREE.MathUtils.smoothstep(t, 0, 0.6); } });
      },
      onRevive() { ch.action = null; ch.object.rotation.x = 0; ch.object.visible = true; },
    });
    r.life.netId = s.id;
    r.life.figure = ch; // corpo só desenhado (combat/press.js: weigh)
    r.life.hp = s.hp;
    if (!s.al) { r.life.alive = false; r.life.hp = 0; }
    if (!isDummy) {
      r.tag = document.createElement('div');
      r.tag.className = 'nametag';
      document.body.appendChild(r.tag);
    }
    if (BT) { r.type = s.ty; r.bd = { character: ch, life: r.life, type: s.ty, get T() { return world.bandits.types[s.ty]; } }; }
    remotes.set(s.id, r);
    // outros jogadores usam o perfil do jogador (modelo do editor); cada um mantém a cor da roupa
    if (!isDummy) playerLooks?.attach(ch, { keepCloth: true, isDead: () => !r.life.alive, character: () => charOf.get(s.id) || null, characterSettings: () => game.characterSettings });
    return r;
  }
  // boss Kheigar: personagem do servidor na forma de tigre de fogo (visual: bosses/kheigar-view.js)
  const KH = world?.kheigar;
  const khPending = new Map(); // eventos que chegaram antes da foto que cria o corpo
  function makeKheigar(s) {
    const ch = new Player(colliders, { position: { x: s.x, z: s.z }, model: { skinColor: 0x9e2a12, clothColor: 0x140c0a, pantsColor: 0x140c0a } });
    ch.position.set(s.x, s.y, s.z);
    ch.facing = s.f || 0;
    scene.add(ch.object);
    ch.sizeMul = KH?.settings.size || 1.35;
    forms?.set(ch, 'tiger', { quiet: true });
    const weapons = createWeaponHolder(ch.model, { start: s.w || 'khclaws', owned: ['khclaws', 'khblade'] });
    const r = { id: s.id, kind: 'k', name: s.n, ch, weapons, buf: [], stanceW: 0, tag: null };
    r.fighter = {
      netId: s.id, character: ch, weapons, state: 'free', move: null, moveId: null, moveT: 0, target: null, hitStreak: 0,
      get u() { return this.move ? this.moveT / this.move.dur : 0; },
      get weapon() { return weapons.def; },
      get alive() { return r.life.alive; },
    };
    r.life = health.register({
      kind: 'boss', typeId: 'boss:kheigar', name: s.n, boss: true, noRespawn: true, noDeathFx: true, maxHp: s.mh, pos: ch.position,
      get height() { return 1.8 * (ch.model.root.scale.y || 1); }, get radius() { return 0.45 * (ch.model.root.scale.x || 1); },
      getRoot: () => ch.object, ownFall: true, knock() {},
      onDeath() { ch.playAction(khDeath()); },
    });
    r.life.netId = s.id;
    r.life.figure = ch; // corpo só desenhado (combat/press.js: weigh)
    r.life.hp = s.hp;
    r.life.enraged = !!s.rg;
    if (!s.al) { r.life.alive = false; r.life.hp = 0; }
    remotes.set(s.id, r);
    KH?.view.dress({ character: ch, life: r.life, fighter: r.fighter });
    for (const ev of khPending.get(s.id) || []) KH?.view.event(ev, ch);
    khPending.delete(s.id);
    return r;
  }

  function dropRemote(id) {
    const r = remotes.get(id);
    if (!r) return;
    if (r.kind === 'k') KH?.view.undress(r.ch);
    scene.remove(r.ch.object);
    health.unregister(r.life);
    const i = colliders.indexOf(r.ch.selfCollider);
    if (i >= 0) colliders.splice(i, 1);
    if (playerFighter.target === r.life) combat.setLock(null);
    r.tag?.remove();
    powerUp?.clear(r.ch);
    forms?.forget(r.ch);
    playerLooks?.detach(r.ch);
    remotes.delete(id);
  }

  // ---------- relógio do servidor ----------
  let clockOff = null; // tempo do servidor - tempo local (s)
  const serverNow = () => performance.now() / 1000 + (clockOff ?? 0);

  // ---------- fotos ----------
  // diagnóstico (tela F3): fotos por segundo e tempo do servidor por passo
  const netStats = { snapsPerSec: 0, serverMs: 0, get ping() { return net.ping; } };
  let snapCount = 0, snapT = performance.now();
  net.on('snap', (m) => {
    snapCount++;
    if (performance.now() - snapT >= 1000) { netStats.snapsPerSec = snapCount * 1000 / (performance.now() - snapT); snapCount = 0; snapT = performance.now(); }
    if (m.sv != null) netStats.serverMs = m.sv;
    const off = m.tm - performance.now() / 1000;
    // o atraso da rede só faz a foto chegar "velha": fica com a estimativa mais nova, devagar
    clockOff = clockOff === null ? off : off > clockOff ? clockOff + (off - clockOff) * 0.5 : clockOff + (off - clockOff) * 0.02;
    const seen = new Set();
    for (const s of m.e) {
      seen.add(s.id);
      if (s.id === myId) { reconcile(m.ack, s); continue; }
      const r = remotes.get(s.id) || makeRemote(s);
      r.buf.push({ tm: m.tm, s });
      if (r.buf.length > 30) r.buf.shift();
      if (r.life.alive) health.setHp(r.life, s.hp, s.mh); else r.life.maxHp = s.mh;
      if (s.al && !r.life.alive) health.revive(r.life);
      r.name = s.n;
      r.life.pf = s.pf ?? null; // barra de resistência
      if (r.kind === 'k') { r.life.enraged = !!s.rg; if (KH) r.ch.sizeMul = KH.settings.size; }
    }
    for (const id of m.far || []) seen.add(id); // longe daqui: continua existindo, só não veio nesta foto
    for (const id of [...remotes.keys()]) if (!seen.has(id)) dropRemote(id);
    // mundo: criaturas (interpoladas no quadro), casas e vida
    if (world && m.w) {
      wbuf.push({ tm: m.tm, w: m.w, an: m.an, np: m.np, bs: m.bs, cr: m.cr });
      if (wbuf.length > 30) wbuf.shift();
      if (m.hs) world.destruction.applyNet(m.hs);
      if (Array.isArray(m.ch)) {
        tagLives();
        creatureLives().forEach((l, i) => {
          if (!l || 2 * i + 1 >= m.ch.length) return;
          const hp = m.ch[2 * i], mh = m.ch[2 * i + 1];
          if (hp > 0 && !l.alive) health.revive(l);
          if (l.alive) { if (hp <= 0) health.kill(l, 'fall'); else health.setHp(l, hp, mh); }
        });
      }
    }
    training?.applySnapshot(m.tr);
    // ambiente: hora do dia e vento
    if (m.env) {
      envDay = m.env.day; envTm = m.tm;
      wind._t = m.env.wt; wind._wOff = m.env.wo; wind._wTarget = m.env.wo; wind._wTimer = 1e9;
      if (m.env.wb != null) wind.boost = m.env.wb;
    }
  });
  let envDay = null, envTm = 0, lastDaySet = NaN;

  function reconcile(ack, s) {
    if (me.alive) health.setHp(me, s.hp, s.mh); else me.maxHp = s.mh;
    if (s.al && !me.alive) health.revive(me);
    playerFighter.hitStreak = s.sk;
    me.pf = s.pf ?? null; // barra de resistência
    // essência: a do servidor (logo depois de lançar, a foto ainda pode ser de antes do gasto)
    if (s.em != null) {
      me.maxEssence = s.em;
      me.essence = performance.now() - lastCastAt < 500 ? Math.min(me.essence, s.es) : s.es;
    }
    // arma: o servidor manda (depois de um tempinho do último comando, para não piscar)
    if (s.w && s.w !== playerFighter.weapons.id && performance.now() - lastWeaponCmd > 600 && playerFighter.state === 'free') playerFighter.weapons.set(s.w);
    // voo diferente por mais de meio segundo (já confirmado pelo servidor): segue o servidor
    if (!!s.fl !== player.flying) { flyMismatch ||= performance.now(); if (performance.now() - flyMismatch > 500) { player.flying = !!s.fl; flyMismatch = 0; } }
    else flyMismatch = 0;
    // agarrado: a posição vem da mão do boss (desenhada aqui) ou do servidor (preso por poder)
    srvPos.set(s.x, s.y, s.z);
    if (player.heldBy) { history.clear(); return; }
    const pred = history.get(ack);
    for (const k of history.keys()) if (k <= ack) history.delete(k);
    if (!pred) return;
    const ex = s.x - pred.x, ey = s.y - pred.y, ez = s.z - pred.z;
    const e = Math.hypot(ex, ey, ez);
    stats.err = e;
    if (e < 0.01) return;
    stats.corrections++;
    // corrige o estado já (e as previsões ainda não confirmadas); o desenho se ajusta suave
    player.position.x += ex; player.position.y += ey; player.position.z += ez;
    for (const p of history.values()) { p.x += ex; p.y += ey; p.z += ez; }
    if (e < 5) renderOff.x -= ex, renderOff.y -= ey, renderOff.z -= ez;
    else { renderOff.set(0, 0, 0); player.velocity.set(s.vx, s.vy, s.vz); player.flying = !!s.fl; }
  }

  // ---------- eventos ----------
  const toasts = document.createElement('div');
  toasts.id = 'nettoasts';
  document.body.appendChild(toasts);
  function toast(text) {
    const el = document.createElement('div');
    el.textContent = text;
    toasts.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 450); }, 3500);
  }

  net.on('ev', (m) => {
    for (const ev of m.l) {
      try { onEvent(ev); } catch (e) { console.warn('[mp] evento', ev, e); }
    }
  });
  const bossQueue = [];
  function runBossEvents() {
    const now = performance.now();
    while (bossQueue.length && bossQueue[0].at <= now) {
      const { ev, at } = bossQueue[0];
      const B = world?.bosses, b = B?.byId(ev.b);
      if (!b && now - at < 1000 && ev.e === 'spawn') break; // a foto com o boss ainda não chegou
      bossQueue.shift();
      if (ev.k === 'cr') { runCreatureEvent(ev); continue; }
      if (!B) continue;
      B.onEvent(ev);
      if (ev.t !== myId || !b) continue;
      // reações do meu corpo (o servidor já aplicou o dano)
      if (ev.e === 'hurt' && me.alive) { if (!ev.hd) playerFighter.hurt({ stun: ev.st, heavy: true, up: ev.up }, ev.kx, ev.kz, null); game.shake?.impulse(0.6); }
      else if (ev.e === 'grab' && me.alive) b.grabber.take(player, { life: me, fighter: playerFighter });
      else if (ev.e === 'drop') b.grabber.drop({ x: 0, y: -30, z: 0 });
    }
  }
  // criatura do editor: efeitos + reação do meu corpo (o servidor já aplicou o dano)
  function runCreatureEvent(ev) {
    const C = world?.creatures;
    if (!C) return;
    C.onEvent(ev);
    if (ev.t !== myId) return;
    if (ev.e === 'hurt' && me.alive) { if (!ev.hd) playerFighter.hurt({ stun: ev.st, heavy: ev.st > 0.5, up: ev.up }, ev.kx, ev.kz, null); game.shake?.impulse(0.4); }
  }
  function onEvent(ev) {
    switch (ev.k) {
      case 'tr': training?.onEvent(ev); break; // sacos de pancada / boneco que ataca
      case 'mc': case 'mr': mapObjects?.carver.applyNet(ev); break; // mapa quebrando / reconstruído (servidor)
      case 'mcs': if (ev.t === myId) mapObjects?.carver.applyNet(ev); break; // estado ao entrar
      case 'hit': {
        const att = fighterOf(ev.a) || training?.attacker(ev.a), tl = lifeOf(ev.t);
        let h = WEAPONS[ev.w]?.moves[ev.mv]?.hits[ev.hi];
        if (!att || !tl || !h) return;
        if (h.launch && ev.u) h = { ...h, up: +ev.u, knock: ev.kn ?? h.knock, decay: 1.2, stun: +ev.st || h.stun }; // força da carga
        const tf = fighterOf(ev.t);
        combat.view.hit({ attacker: att, target: tl, fighter: tf, hit: h, res: ev.r, nx: ev.nx, nz: ev.nz });
        if ((ev.r === 'hit' || ev.r === 'chit') && remotes.get(ev.a)?.kind === 'k') KH?.view.hit(tl); // golpe do Kheigar: chamas
        if (h.launch && ev.a === myId && !tl.fixed && (ev.r === 'hit' || ev.r === 'chit')) playerFighter.followLaunch(h.up, ev.nx * h.knock * combat.settings.knock * 0.95, ev.nz * h.knock * combat.settings.knock * 0.95, tl); // subo junto
        // o meu corpo reage igual ao do servidor (a correção cuida do resto)
        const CS = combat.settings;
        if (ev.t === myId && me.alive) {
          if (ev.r === 'hit' || ev.r === 'chit') playerFighter.hurt(h, ev.nx * h.knock * CS.knock, ev.nz * h.knock * CS.knock, att, ev.r === 'chit' ? CS.counterHitStun : 1);
          else if (ev.r === 'clash') playerFighter.clash(att);
          else if (ev.r === 'parry') playerFighter.counter(att); // aparei: o contra-ataque sai aqui também
        } else if (ev.a === myId && ev.r === 'clash' && tf) playerFighter.clash(tf);
        else if (ev.a === myId && ev.r === 'parry' && tf) playerFighter.stagger(tf, CS.counterStun); // fui aparado
        break;
      }
      case 'cg': { // agarrar (combat/fighter.js no servidor)
        const att = fighterOf(ev.a), L = ev.t != null ? lifeOf(ev.t) : null, CS = combat.settings;
        const v = Array.isArray(ev.v) ? { x: +ev.v[0] || 0, y: +ev.v[1] || 0, z: +ev.v[2] || 0 } : null;
        // fase de quem segura (remoto): a pose de quem está preso depende dela
        const PH = { take: 'hold', lift: 'lift', lower: 'hold', slam: 'slam', throw: 'throw' };
        if (att && att !== playerFighter) att.grab = ev.e === 'end' ? null : PH[ev.e] ? { phase: PH[ev.e] } : att.grab;
        // efeitos (o que eu mesmo fiz já apareceu aqui na hora)
        if (L && att && !(ev.a === myId && (ev.e === 'lift' || ev.e === 'lower'))) combat.view.grab({ e: ev.e, attacker: att, target: L, lifted: !!ev.l, air: !!ev.ar });
        if (ev.t === myId) {
          // eu fui agarrado: o corpo segue o servidor até soltar
          if (ev.e === 'take' && me.alive) {
            srvPos.copy(player.position);
            if (!player.heldBy) serverHold.take(player, { life: me, fighter: playerFighter });
            playerFighter.grabbedBy = att;
          } else if (ev.e === 'end') {
            if (player.heldBy === serverHold) { serverHold.drop(v); history.clear(); }
            playerFighter.grabbedBy = null;
            if (ev.r === 'escape' && me.alive) {
              combat.view.escape(playerFighter);
              const a = att?.character.position;
              if (a) playerFighter.dodge(player.position.x - a.x, player.position.z - a.z);
            }
          } else if (ev.e === 'slamHit' && me.alive) playerFighter.hurt({ stun: CS.slamStun, heavy: true, clip: 'knockdown' }, 0, 0, att);
          else if (ev.e === 'throwHit' && me.alive) playerFighter.hurt({ stun: ev.st ?? CS.throwStun, heavy: true, clip: 'knockdown', up: ev.st != null ? v?.y || 0 : CS.throwUp, decay: ev.dc ?? 2.2 }, v?.x || 0, v?.z || 0, att);
        }
        if (ev.a === myId) {
          // eu agarrei: o servidor confirmou (ou soltou sem eu pedir)
          if (ev.e === 'take' && L) playerFighter.mirrorTake(L, fighterOf(ev.t));
          else if (ev.e === 'end' && playerFighter.state === 'grab' && (playerFighter.grab?.phase === 'hold' || playerFighter.grab?.phase === 'lift')
            && ev.r !== 'drop') playerFighter.endGrab(ev.r);
        }
        break;
      }
      case 'crash': {
        const att = fighterOf(ev.a);
        if (Array.isArray(ev.p) && Array.isArray(ev.n)) combat.view.crash({ attacker: att, target: null, kind: ev.c ? 'wall' : 'ground', plow: !!ev.pl, speed: ev.s || 20, x: ev.p[0], y: ev.p[1], z: ev.p[2], nx: ev.n[0], ny: ev.n[1], nz: ev.n[2] });
        break;
      }
      case 'esc': { const f = fighterOf(ev.a); if (f && ev.a !== myId) combat.view.escape(f); break; }
      case 'slam': {
        const f = fighterOf(ev.a), s = WEAPONS[ev.w]?.moves[ev.mv]?.slam;
        if (f && s) combat.view.slam(f, s);
        break;
      }
      case 'die': { const l = lifeOf(ev.t); if (l && l.alive) health.kill(l, ev.m || 'fall'); break; }
      case 'rev': { const l = lifeOf(ev.t); if (l && !l.alive) health.revive(l); if (ev.t === myId) history.clear(); break; }
      case 'pwx': {
        // mensagem de um poder ativo (ex.: quem a Prisão de Vento prendeu)
        const body = ev.a === myId ? player : remotes.get(ev.a)?.ch;
        if (body && powers) powers.deliver(body, ev.id, ev.d || {});
        break;
      }
      case 'held': {
        // eu fui preso/solto por um poder
        if (ev.t !== myId) break;
        if (ev.on) { if (me.alive && !player.heldBy) { srvPos.copy(player.position); serverHold.take(player, { life: me, fighter: playerFighter }); } }
        else if (player.heldBy === serverHold) {
          const v = Array.isArray(ev.v) ? { x: +ev.v[0] || 0, y: +ev.v[1] || 0, z: +ev.v[2] || 0 } : null;
          serverHold.drop(v);
          history.clear();
        }
        break;
      }
      case 'slow': if (ev.t === myId) applySlow(me, +ev.v || 1, (+ev.s || 0.3) + 0.15); break; // um poder me deixou lento
      case 'press': { // um poder me esmaga contra o chão (combat/press.js): quanto já resisti
        if (ev.t !== myId) break;
        if (ev.e) { me.press = null; player.weighT = 0; history.clear(); break; }
        const v = +ev.v || 0, was = me.press;
        me.press = { hard: +ev.h || 1, max: +ev.m || 0, loose: !!ev.f, seal: !!ev.q, budget: was?.budget ?? 3, left: +ev.l || 0, v: was ? was.v + (v - was.v) * 0.5 : v };
        if (ev.w) player.weighT = 0.35;
        break;
      }
      case 'cast': {
        // poder de outro jogador: desenha aqui (o meu já foi desenhado na hora)
        const r = remotes.get(ev.a);
        if (ev.a === myId || !r || !powers) return;
        powers.castRemote(ev.id, { caster: r.ch, casterLife: r.life, aim: ev.aim, dir: ev.dir,
          scale: Array.isArray(ev.b) ? { dmg: +ev.b[0] || 1, size: +ev.b[1] || 1, pu: !!ev.b[2] } : null });
        break;
      }
      case 'prog': {
        // level/atributos de alguém (o meu inteiro; dos outros só o level aparece no nome)
        if (ev.t === myId) { if (progress) unpackProgress(ev.p, progress.state); }
        else { const r = remotes.get(ev.t); if (r) r.life.level = ev.p?.lv | 0; }
        break;
      }
      case 'explore': if (ev.t === myId) game.onExplore?.(ev); break; // lugares, baús e corridas (src/explore/)
      case 'gym': if (ev.t === myId) game.onGym?.(ev); break; // Centro de Treino: ponto ganho e luta com a Mestra Kaede
      case 'tree': skillTree?.setData(ev.d, true); break; // árvore de habilidades do servidor (assets/skilltree/tree.json)
      case 'bd': world?.bandits?.view.event(ev, myId, (id) => remotes.get(id)?.type); break; // bandido: título do mini chefe e recompensa
      case 'shop': if (ev.t === myId) shop?.onResult(ev); break; // resposta da loja
      case 'cloth': if (ev.t === myId) shop?.wardrobe?.onResult(ev); break; // roupa comprada ou trocada
      case 'quest': if (!ev.t || ev.t === myId) quests?.applyNet(ev); break; // d: definições (todos) · q: estado (meu)
      case 'char': { // aparência de outro jogador
        if (ev.a === myId || !ev.c) break;
        charOf.set(ev.a, ev.c);
        const r = remotes.get(ev.a);
        if (r) playerLooks?.refresh?.(r.ch);
        break;
      }
      case 'dive': {
        // queda rápida de outro jogador: só o desenho (a minha já foi desenhada na hora)
        const r = remotes.get(ev.a);
        if (ev.a !== myId && r && dive) dive.impact(r.ch, +ev.s || 0, { apply: false });
        break;
      }
      case 'form': {
        formOf.set(ev.a, ev.f || null);
        const body = ev.a === myId ? player : remotes.get(ev.a)?.ch;
        if (body && forms) forms.set(body, ev.f || null, { quiet: !!ev.q });
        break;
      }
      case 'pu': {
        // Power Up: o meu já começou/soltou aqui; o servidor só manda se ele soltou antes (ex.: tempo máximo)
        if (!powerUp) break;
        const body = ev.a === myId ? player : remotes.get(ev.a)?.ch;
        if (!body) break;
        if (ev.s === 1) { if (body !== player) powerUp.start(body, { element: ev.e }); }
        else if (powerUp.chargeOf(body)) powerUp.release(body, { level: +ev.lv || 0, explode: ev.s === 2 });
        break;
      }
      case 'kh': {
        // Kheigar: títulos e efeitos (entrada, despertar, fúria, postura quebrada, salto, derrota)
        const r = remotes.get(ev.a);
        if (r && ev.e === 'jump') r.ch.playAction(khJump(+ev.d || 1.6));
        if (r && ev.e === 'land') r.ch.playAction(khLand(+ev.d || 0.9));
        if (ev.e === 'hurt') { // fogo dele me acertou (o servidor já aplicou o dano)
          if (ev.t === myId && me.alive) { if (!ev.hd) playerFighter.hurt({ stun: ev.st, heavy: ev.st > 0.5, up: ev.up }, ev.kx, ev.kz, null); game.shake?.impulse(0.4); }
        } else if (r) KH?.view.event(ev, r.ch);
        else if (ev.e === 'spawn') khPending.set(ev.a, [ev]);
        break;
      }
      case 'deny': {
        // o servidor recusou um poder meu (sem essência ou recarregando)
        if (ev.t === myId) powers?.ctx.world.onNoEssence?.(ev.r);
        break;
      }
      case 'boss': case 'cr': {
        // efeitos e reações do boss / das criaturas: esperam o atraso da interpolação (batem com a animação)
        bossQueue.push({ at: performance.now() + INTERP_DELAY * 1000, ev });
        break;
      }
      case 'wolf': {
        // o lobisomem me acertou (no servidor): o corpo reage igual
        if (ev.t === myId && me.alive && !ev.hd) { playerFighter.hurt({ stun: 0.35 }, ev.dx * 7, ev.dz * 7, null); game.shake?.impulse(0.5); }
        break;
      }
      case 'join': toast(`${ev.n} entrou na sala`); break;
      case 'leave': toast(`${ev.n} saiu da sala`); break;
      case 'host': toast(ev.id === myId ? 'Você agora é o host da sala' : `${ev.n} agora é o host`); break;
    }
  }
  net.on('role', (m) => { role = m.role; applyRole(); });
  net.on('close', () => { toast('Conexão com o servidor perdida'); chip.innerHTML = '<b>Desconectado</b> <button onclick="location.reload()">Voltar ao início</button>'; });

  // ---------- configurações ----------
  const sync = createSettingsSync();
  for (const [name, obj, keys] of toSync) sync.register(name, obj, keys);
  sync.register('dummy', dummySettings);
  // cópia local do estado da sala (para reaplicar por cima do config.json deste computador)
  const room = createSettingsStore();
  room.merge(joined.settings);
  const creator = role === 'host';
  if (!creator) sync.load(room.data);
  sync.poll();
  let settingsReady = false;
  Promise.resolve(panel?.ready).then(() => {
    if (creator) net.send({ t: 'settings', all: sync.snapshot() }); // a sala nasce com as configurações do host
    else {
      sync.load(room.data);
      // a hora é a do servidor (a guardada na sala já ficou velha)
      if (!Number.isNaN(lastDaySet)) dayNight.settings.time = lastDaySet;
      panel?.refresh();
    }
    sync.poll(); // o que o config.json mudou não conta como mudança do painel
    settingsReady = true;
  });
  net.on('set', (m) => {
    room.patch(m.patches);
    sync.apply(m.patches);
    panel?.refresh();
  });
  let pollT = 0;
  function pollSettings(dt) {
    pollT += dt;
    if (pollT < 0.2 || !settingsReady) return;
    pollT = 0;
    if (cutscenes?.touching) return; // a cena mexe no clima e nas cores só aqui; no fim ela devolve tudo
    const patches = sync.poll();
    if (patches.length && canEdit(role)) net.send({ t: 'set', patches });
  }

  // ---------- painel: só host/admin ----------
  function applyRole() {
    panel?.setAllowed(canEdit(role));
    panel?.setSaveHeaders(() => ({ 'x-save-token': account.token }));
    panel?.setSaveBase?.(httpBaseOf(net.url));
    renderChip();
  }

  // ---------- chip de status ----------
  const chip = document.createElement('div');
  chip.id = 'netchip';
  document.body.appendChild(chip);
  const ROLE_NAME = { host: 'host', admin: 'admin', player: 'jogador' };
  function renderChip() {
    chip.innerHTML = `🌐 <b>${joined.room.name.replace(/[<>&]/g, '')}</b> <span>${remotes.size ? [...remotes.values()].filter((r) => r.kind === 'p').length + 1 : 1} jogador(es)</span>
      <span>${Math.round(net.ping)} ms</span> <span>${ROLE_NAME[role] || role}</span> <button>Sair</button>`;
    chip.querySelector('button').onclick = () => { net.send({ t: 'leave' }); net.close(); location.reload(); };
  }
  applyRole();
  setInterval(renderChip, 1000);

  // ---------- quadro ----------
  const tmp = new THREE.Vector3();
  function updateRemote(r, dt, rt) {
    const b = r.buf;
    if (!b.length) return;
    // duas fotos em volta do tempo de desenho
    let i = b.length - 1;
    while (i > 0 && b[i - 1].tm > rt) i--;
    const B = b[i], A = b[Math.max(0, i - 1)];
    const k = B.tm > A.tm ? THREE.MathUtils.clamp((rt - A.tm) / (B.tm - A.tm), 0, 1.25) : 1;
    const s = B.s, sa = A.s;
    const ch = r.ch;
    ch.position.set(sa.x + (s.x - sa.x) * k, sa.y + (s.y - sa.y) * k, sa.z + (s.z - sa.z) * k);
    ch.facing = lerpAngle(sa.f, s.f, Math.min(1, k));
    ch.velocity.set(s.vx, s.vy, s.vz);
    ch.grounded = !!s.g;
    ch.flying = !!s.fl;
    if (ch.selfCollider) { ch.selfCollider.x = ch.position.x; ch.selfCollider.y = ch.position.y; ch.selfCollider.z = ch.position.z; }
    ch.object.position.copy(ch.position);
    ch.object.rotation.y = ch.facing;
    // arma e estado do golpe
    if (s.w && r.weapons.id !== s.w) r.weapons.set(s.w);
    if (s.lv) r.life.level = s.lv;
    const f = r.fighter;
    f.state = s.st || 'free';
    f.moveId = s.mv;
    f.move = s.mv ? WEAPONS[s.w]?.moves[s.mv] || null : null;
    f.moveT = s.mt + Math.max(0, rt - B.tm);
    f.target = s.tg ? lifeOf(s.tg) : null;
    // animação: locomoção + clip do servidor (ou pose local: morte, poder)
    ch.netClip = null;
    if (!r.life.alive || (ch.action && !ch.action.clip)) {
      ch.flying ? ch.animateFlying(dt) : ch.animate(dt);
      ch.applyAction(dt);
      ch.object.rotation.y = ch.facing = lerpAngle(sa.f, s.f, Math.min(1, k));
    } else {
      ch.flying ? ch.animateFlying(dt) : ch.animate(dt);
      const tr = ch.model.torso.rotation, kd = 1 - Math.exp(-10 * dt);
      if (!ch.flying) { tr.y -= tr.y * kd; tr.z -= tr.z * kd; } // voando, o tronco rola nas curvas (anim/flight.js)
      const a = s.a;
      const clip = a && CLIPS[a[0]];
      if (ch.model._tilt) { ch.model._tilt = false; ch.object.rotation.x = 0; } // pose que tomba (derrubado)
      if (clip) {
        if (ch.flying && ch.model.elbowL) { ch.model.elbowL.rotation.z = ch.model.elbowR.rotation.z = 0; setWrist(ch.model, 0); } // golpe no ar: cotovelos e mãos do golpe
        const t = Math.min(a[2], a[1] + Math.max(0, rt - B.tm));
        ch.netClip = { clip: a[0], t, dur: a[2] }; // o corpo do Kheigar lê daqui (bosses/kh/rig.js)
        const w = Math.max(0, Math.min(1, t / Math.max(0.01, a[3]), (a[2] - t) / Math.max(0.01, a[4])));
        applyPose(ch.model, sampleClip(clip, t / a[2]), w);
      } else {
        // guarda de luta / espada empunhada
        const want = s.tg || s.cw < combat.settings.stanceTime || r.weapons.armed ? 1 : 0;
        r.stanceW += (want - r.stanceW) * (1 - Math.exp(-8 * dt));
        const st = CLIPS[r.weapons.def.stance];
        const moving = Math.hypot(s.vx, s.vz) / 8.5;
        if (st && r.stanceW > 0.01) applyPose(ch.model, sampleClip(st, 0), r.stanceW * (1 - Math.min(0.6, moving * 0.6)));
      }
      if (ch.model.handR && !clip) {
        const hr = ch.model.handR.rotation, g = r.weapons.id === 'sword' ? 0.35 : 0;
        hr.x += (g - hr.x) * (1 - Math.exp(-12 * dt)); hr.y *= 0.8; hr.z *= 0.8;
      }
    }
    if (ch.weighT > 0 || ch.pressK > 0.01) { ch.weighT = Math.max(0, (ch.weighT || 0) - dt); ch.pressPose(dt); } // esmagado por um poder
    // nome em cima da cabeça
    if (r.tag) {
      tmp.copy(ch.position); tmp.y += 2.15;
      const seesIt = sight.sees(r, camera.position, tmp); tmp.project(camera);
      const vis = seesIt && tmp.z < 1 && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2 && camera.position.distanceTo(ch.position) < 80;
      r.tag.style.display = vis ? 'block' : 'none';
      if (vis) {
        r.tag.style.left = (tmp.x * 0.5 + 0.5) * innerWidth + 'px';
        r.tag.style.top = (-tmp.y * 0.5 + 0.5) * innerHeight + 'px';
        r.tag.innerHTML = `${r.life.level ? `<i class="lv">Nv ${r.life.level}</i> ` : ''}${r.name.replace(/[<>&]/g, '')}${r.life.alive ? '' : '<i>☠</i>'}`;
      }
    }
  }

  function endFrame(dt) {
    runBossEvents();
    // posição prevista depois deste input (para comparar com o servidor)
    history.set(seq, { x: player.position.x, y: player.position.y, z: player.position.z });
    if (history.size > 240) history.delete(history.keys().next().value);
    if (pendingOwn) {
      pendingOwn.own = [player.position.x, player.position.y, player.position.z, player.facing].map((v) => +v.toFixed(3));
      net.send(pendingOwn);
      pendingOwn = null;
    }
    // correção visual some devagar
    renderOff.multiplyScalar(Math.exp(-12 * dt));
    player.object.position.copy(player.position).add(renderOff);
    // outros
    const rt = serverNow() - INTERP_DELAY;
    for (const r of remotes.values()) updateRemote(r, dt, rt);
    if (world && wbuf.length) {
      tagLives();
      let i = wbuf.length - 1;
      while (i > 0 && wbuf[i - 1].tm > rt) i--;
      const B = wbuf[i], A = wbuf[Math.max(0, i - 1)];
      const k = B.tm > A.tm ? THREE.MathUtils.clamp((rt - A.tm) / (B.tm - A.tm), 0, 1) : 1;
      world.werewolf.applyNet(A.w, B.w, k, dt);
      world.bosses?.applyNet(A.bs, B.bs, k, dt);
      world.creatures?.applyNet(A.cr, B.cr, k, dt);
      world.animals.applyNet(A.an, B.an, k, dt, performance.now() / 1000);
      world.npcs.applyNet(A.np, B.np, k, dt);
    }
    // hora do dia do servidor (anda junto entre as fotos)
    if (envDay !== null) {
      const ds = dayNight.settings;
      let t = envDay + (ds.paused ? 0 : (serverNow() - envTm) * 24 / Math.max(ds.dayMinutes * 60, 1));
      if (t >= 24) t -= 24;
      ds.time = t; lastDaySet = t;
      sync.touch('day', 'time', t);
    }
  }

  return {
    net, remotes, stats, netStats, beginFrame, endFrame, cmd: (c) => net.send({ t: 'cmd', s: seq + 1, c }),
    get role() { return role; },
    get seq() { return seq; },
    // boneco de treino (para o painel): configurações sincronizadas + botões que vão para o servidor
    dummyProxy: {
      settings: dummySettings,
      get life() { return remotes.get('dummy')?.life || null; },
      bringTo() { net.send({ t: 'admin', a: 'bringDummy', dist: 4 }); },
    },
  };
}
