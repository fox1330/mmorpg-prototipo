import { fakeScene } from './headless.js';
import { Player, PLAYER_TUNE } from '../src/player.js';
import { createHealth } from '../src/health.js';
import { createCombatCore } from '../src/combat/core.js';
import { pressClick } from '../src/combat/press.js';
import { createDummy } from '../src/combat/dummy.js';
import { WEAPONS } from '../src/combat/weapons.js';
import { spawnPoint, buildWorldLayout } from '../src/world/layout.js';
import { wind } from '../src/wind.js';
import { createRoomGlobals, useRoomGlobals } from './room-globals.js';
import { createWorldSim } from './world-sim.js';
import { createPowerSim } from './power-sim.js';
import { linkCreaturePowers } from '../src/creatures/powers.js';
import { applyCustomPowers } from '../src/powers/custom/index.js';
import { createForms } from '../src/forms/index.js';
import { createDive } from '../src/moves/dive.js';
import { createKheigars } from '../src/bosses/kheigar.js';
import { createSettingsSync, createSettingsStore } from '../src/net/settings-sync.js';
import { packCharacter, unpackInput, TICK_HZ } from '../src/net/protocol.js';
import { ECONOMY, addMoney } from '../src/economy/index.js';
import { createQuestSystem } from '../src/quests/index.js';
import { newQuestState, packQuests } from '../src/quests/core.js';
import { applyMapColliders } from '../src/map/defaults.js';
import { createMapCarver, CARVE_READONLY } from '../src/map/carve.js';
import { bindQuestActions } from '../src/quests/actions.js';
import { createTrainingSim } from '../src/training/sim.js';
import { createRival } from '../src/training/rival.js';
import { createTrainingCenter, DUEL_SETTINGS } from '../src/training/center-sim.js';
import { createExplore, EXPLORE } from '../src/explore/sim.js';
import { CHEST_TIERS, TRIALS } from '../src/world/wilds.js';
import { DUEL_ID } from '../src/training/duel.js';
import { GYM, MACHINES } from '../src/training/gym.js';
import { noPowersAt } from '../src/world/shield.js';
import { rivalStage } from '../src/quests/core.js';
import { canUsePower, UNLOCK_DEFAULTS } from '../src/unlocks.js';
import { abilityUnlocked, learnNode } from '../src/skilltree/core.js';
import { normalizeCharacter, CHARACTER_DEFAULTS } from '../src/character/defaults.js';
import { summonFor, summonAt } from '../src/summon.js';
import { liftGo } from '../src/world/lifts.js';
import { SHOP_SETTINGS, buyItem, useItem, createItemEffects } from '../src/shop/items.js';
import { WARDROBE, PRICES as CLOTHES_PRICES, COLORS as CLOTHES_COLORS, CLOTHES, CLOTHES_IDS, buyClothes, wearClothes, ownedWear, cleanClothes } from '../src/wardrobe/items.js';
import { createBandits } from '../src/bandits/index.js';
import { applyBanditTypes } from '../src/bandits/defaults.js';
import { PROGRESS_DEFAULTS, newProgress, addXp, addLevels, spend, refund, applyEffects, packProgress } from '../src/progress.js';

// ---------------------------------------------------------------------------
// Simulação de UMA sala no servidor (a verdade do jogo no multiplayer).
// Roda com os mesmos módulos do navegador: Player (corpo), health (vida), combat/core (golpes),
// combat/dummy (boneco + IA), world-sim (lobisomem, animais, aldeões, casas, vento) e
// power-sim (poderes). O navegador só prevê o próprio corpo e desenha.
//
//   const sim = new RoomSim({ emit })
//   sim.addPlayer(id, name) / removePlayer(id)
//   sim.input(id, msg) / sim.command(id, msg)   (comandos: golpes, esquiva, arma, mira, poder, conversa)
//   sim.tick(dt)  → avança tudo
//   sim.snapshot() → estado de todos para mandar aos navegadores
// emit(evento): eventos que vão para todos (acertos, mortes, renascer...)
// ---------------------------------------------------------------------------
// mesmas listas do navegador (src/main.js): o que é de cada um não vai para a sala
const WIND_KEYS = ['strength', 'direction', 'wander', 'wanderAngle', 'wanderTime', 'gustiness', 'eventGain', 'eventMax', 'eventDecay', 'linger', 'waveRecover', 'waveBounce', 'waveDrag', 'waveSpread', 'reachByStrength', 'energyLoss'];
const PERSONAL = ['element', 'hud', 'crosshair'];
const DESTRUCTION_KEYS = (o) => Object.keys(o).filter((k) => k !== 'destroyed' && k !== 'debris');

export class RoomSim {
  constructor({ emit, creatures = null, quests = null, skillTree = null }) {
    this.emit = emit;
    this.creatureData = creatures; // dados do editor (cutscenes: o que cada cena pode invocar)
    // cada sala tem o seu mundo (casas quebram só nela), o seu vento e as suas armas
    this.layout = buildWorldLayout();
    this.colliders = this.layout.colliders;
    if (creatures?.map) applyMapColliders(this.colliders, creatures.map); // objetos do mapa (editor)
    // destruição do mapa (src/map/carve.js): o servidor cava as colisões e avisa os navegadores
    this.carve = createMapCarver({ colliders: this.colliders });
    this.carve.hooks.onEvent = (ev) => this.emit(ev);
    this.carve.setObjects(creatures?.map?.objects);
    this.globals = createRoomGlobals(); // vento e tabela de armas desta sala
    useRoomGlobals(this.globals);
    this.health = createHealth();
    this.core = createCombatCore({ health: this.health, authority: true });
    this.players = new Map();
    this.time = 0;
    this.spawnIdx = 0;
    // tempo do dia e vento (o navegador desenha a partir destes valores)
    this.day = { time: 10, dayMinutes: 12, paused: false };

    // boneco de treino: luta contra o jogador vivo mais perto
    this.dummy = createDummy({
      scene: fakeScene, colliders: this.colliders, health: this.health, combat: this.core,
      position: { x: 3, z: 7 }, enemy: () => this.nearestPlayerFighter(this.dummy.character.position),
    });
    this.dummy.life.netId = 'dummy';
    this.dummy.fighter.netId = 'dummy';
    this.progressSettings = { ...PROGRESS_DEFAULTS }; // level e atributos: usado também pelos sistemas abaixo
    // sacos de pancada e bonecos que atacam (objetos do mapa, src/training/)
    this.training = createTrainingSim({ health: this.health, core: this.core, emit: (e) => this.emit(e) });
    this.training.sync(creatures?.map?.objects);
    // adversário da luta de treino: enfrenta quem estiver nessa parte da quest (espera a cutscene da pessoa)
    this.rival = createRival({ scene: fakeScene, colliders: this.colliders, health: this.health, combat: this.core, settings: this.training.settings, stepFighter: true,
      opponents: () => [...this.players.values()].map((p) => ({ fighter: p.fighter, stage: rivalStage(p.quests, this.quests.defs), wait: 9 })) });
    this.rival.sync(creatures?.map?.objects);
    // Centro de Treino (subsolo da torre): aparelhos de Resistência e a Mestra Kaede
    this.center = createTrainingCenter({ scene: fakeScene, colliders: this.colliders, health: this.health, combat: this.core, stepFighter: true,
      xpSettings: this.progressSettings, who: (id) => this.players.get(id) || null, onProgress: (id) => { const p = this.players.get(id); if (p) this.emitProgress(p); }, emit: (e) => this.emit(e) });

    // mundo vivo e poderes
    const plist = () => [...this.players.values()];
    this.world = createWorldSim({ colliders: this.colliders, village: this.layout.village, health: this.health, emit: (e) => this.emit(e), players: plist, creatures });
    this.world.creatures.hooks.onReward.push((id, xp) => { const p = this.players.get(id); if (p) { addXp(p.progress, xp, this.progressSettings); this.emitProgress(p); } });
    this.world.bosses.hooks.onReward.push((id, xp) => { const p = this.players.get(id); if (p) { addXp(p.progress, xp, this.progressSettings); this.emitProgress(p); } });
    // transformações: Power Up no máximo + requisitos (level, técnica) → forma
    this.forms = createForms({ headless: true });
    this.powers = createPowerSim({ health: this.health, destruction: this.world.destruction, mapCarve: this.carve, colliders: this.colliders, emit: (e) => this.emit(e),
      canUse: (p, def) => canUsePower(def, p.progress, p.quests, this.unlockSettings, this.quests.defs),
      // árvore: só transforma quem aprendeu o nó Transformação (ramo do Power Up)
      onRelease: (p, lv, ex) => { if (ex && p.life.alive && !p.character.form && (!this.unlockSettings.enabled || abilityUnlocked('transform', p.progress, p.quests, this.quests.defs))) { const f = this.forms.pick(p.progress); if (f) this.setForm(p, f); } } });
    if (creatures?.powers) applyCustomPowers(this.powers.powers, creatures.powers); // poderes do Criador de poder
    linkCreaturePowers(this.world.creatures, this.powers.powers); // criaturas com ataques de poder elemental

    // queda rápida (no ar, segurando Ctrl): o impacto de verdade é calculado aqui
    this.dive = createDive({ powers: this.powers.powers, headless: true });

    // boss Kheigar (src/bosses/kheigar.js): simulado aqui; os navegadores o desenham como um personagem (k: 'k')
    const khPseudo = (k) => ({ id: k.netId, character: k.character, life: k.life, fighter: k.fighter });
    this.kheigars = createKheigars({
      scene: fakeScene, colliders: this.colliders, health: this.health, combat: this.core, forms: this.forms, dive: this.dive, stepFighter: true,
      targets: () => [...this.players.values()].filter((p) => !p.life.safe).map((p) => ({ id: p.id, life: p.life, fighter: p.fighter, character: p.character })),
      castPower: (k, id, aim, dir) => this.powers.cast(khPseudo(k), { id, aim, dir }),
      powerUp: (k, on) => this.powers.powerUp(khPseudo(k), on, 'fire'),
      scaleOf: (b) => this.powers.powers.scaleOf(b),
      onDive: (k, sp, mul) => { this.dive.impact(k.character, sp, { life: k.life, mul, visual: false }); this.emit({ k: 'dive', a: k.netId, s: +sp.toFixed(1) }); },
      emit: (ev) => {
        this.emit(ev);
        // derrota: XP para quem estava perto
        if (ev.e === 'die') for (const id of ev.to || []) { const p = this.players.get(id); if (p) { addXp(p.progress, ev.xp, this.progressSettings); this.emitProgress(p); } }
      },
    });

    // bandidos (src/bandits/): simulados aqui; os navegadores os desenham como personagens (k: 'b')
    this.bandits = createBandits({
      scene: fakeScene, colliders: this.colliders, health: this.health, combat: this.core, stepFighter: true,
      ...(creatures?.bandits ? { types: applyBanditTypes({}, creatures.bandits.types), spawns: creatures.bandits.spawns } : {}),
      targets: () => [...this.players.values()].filter((p) => !p.life.safe).map((p) => ({ id: p.id, life: p.life, fighter: p.fighter, character: p.character })),
      castPower: (b, id, aim, dir) => this.powers.cast(khPseudo(b), { id, aim, dir }),
      emit: (ev) => {
        this.emit(ev);
        if (ev.e === 'die') for (const id of ev.to || []) { const p = this.players.get(id); if (p) { addXp(p.progress, ev.xp, this.progressSettings); addMoney(p.progress, ev.m); this.emitProgress(p); } }
      },
    });
    // comércio (src/shop/): cura aos poucos dos itens
    this.itemFx = createItemEffects(this.health);

    // configurações que o servidor usa de verdade; o resto só é guardado e repassado
    this.sync = createSettingsSync();
    this.sync.register('combat', this.core.settings);
    this.sync.register('health', this.health.settings);
    this.sync.register('dummy', this.dummy.settings);
    this.sync.register('training', this.training.settings);
    this.sync.register('gym', GYM); this.sync.register('duel', DUEL_SETTINGS); for (const m of MACHINES) this.sync.register('gym.' + m.id, m, ['need', 'power', 'grow', 'xp']); // Centro de Treino
    this.sync.register('weapons', WEAPONS);
    this.sync.register('day', this.day);
    this.sync.register('wind', wind, WIND_KEYS);
    for (const [n, o] of Object.entries(this.world.settings)) this.sync.register(n, o, n === 'destruction' ? DESTRUCTION_KEYS(o) : undefined);
    this.sync.register('powers', this.powers.settings, Object.keys(this.powers.settings).filter((k) => !PERSONAL.includes(k)));
    for (const p of this.powers.list) this.sync.register('pw.' + p.id, p.settings);
    this.sync.register('powerup', this.powers.powerUpSettings);
    this.sync.register('forms', this.forms.settings);
    this.sync.register('economy', ECONOMY);
    this.sync.register('dive', this.dive.settings);
    this.sync.register('kheigar', this.kheigars.settings);
    this.sync.register('bandits', this.bandits.settings);
    for (const [id, t] of Object.entries(this.bandits.types)) this.sync.register('bd.' + id, t);
    this.sync.register('shop', SHOP_SETTINGS);
    this.sync.register('clothes', WARDROBE); this.sync.register('clothesPrices', CLOTHES_PRICES); this.sync.register('clothesColors', CLOTHES_COLORS); // roupas (src/wardrobe/)
    this.sync.register('mapCarve', this.carve.settings, Object.keys(this.carve.settings).filter((k) => !CARVE_READONLY.includes(k)));
    // level e atributos (progress.js): o servidor guarda o de cada jogador enquanto ele está na sala
    this.sync.register('progress', this.progressSettings);
    this.unlockSettings = { ...UNLOCK_DEFAULTS }; // desbloqueio de poderes (src/unlocks.js)
    this.sync.register('unlocks', this.unlockSettings);
    this.characterSettings = { shirt: CHARACTER_DEFAULTS.shirt, pants: CHARACTER_DEFAULTS.pants }; // uniforme (src/character/)
    this.sync.register('character', this.characterSettings);
    // quests (src/quests/): o servidor conta o progresso de cada jogador e dá a recompensa
    this.quests = createQuestSystem({ health: this.health, players: plist,
      onChange: (p) => this.emit({ k: 'quest', t: p.id, q: packQuests(p.quests) }),
      onReward: (p) => this.emitProgress(p),
      // objetivo com criaturas para invocar: surgem para todos, perto de quem fez a quest
      onSpawn: (p, s) => summonFor(s, { pos: p.character.position, facing: p.character.facing },
        { creatures: this.world.creatures, bosses: this.world.bosses, kheigars: this.kheigars, werewolf: this.world.werewolf, wolfLife: this.world.wolfLife, health: this.health }) });
    this.skillTreeStore = skillTree; // server/skilltree-store.js (assets/skilltree/tree.json)
    this.questStore = quests; // server/quest-store.js (arquivo assets/quests/quests.json)
    this.questData = quests?.data || null;
    this.quests.setDefs(this.questData);
    this.sync.register('quests', this.quests.settings);
    // exploração (src/explore/): lugares descobertos, baús e corridas
    this.explore = createExplore({ players: plist, xpSettings: this.progressSettings, emit: (e) => this.emit(e), onProgress: (p) => this.emitProgress(p), onQuests: (p) => this.emit({ k: 'quest', t: p.id, q: packQuests(p.quests) }) });
    this.sync.register('explore', EXPLORE); for (const [k, v] of Object.entries(CHEST_TIERS)) this.sync.register('chest.' + k, v, ['xp', 'money']); for (const t of TRIALS) this.sync.register('trial.' + t.id, t, ['ouro', 'prata', 'xp', 'agi', 'money']);
    // golpes, esquivas e contra-ataques contam nas quests (tutorial)
    bindQuestActions(this.core, (f, kind, life) => { const p = plist().find((x) => x.fighter === f); if (p) this.quests.action(p, kind, life); });
    this.store = createSettingsStore();
    this.store.merge(this.sync.snapshot());

    // eventos do combate → navegadores
    this.core.on('hit', ({ attacker, target, hit, res, nx, nz, moveId, weaponId }) => {
      const w = weaponId || attacker.weapons.id, mv = moveId || attacker.moveId;
      this.emit({ k: 'hit', a: attacker.netId, t: target.netId, w, mv,
        hi: Math.max(0, WEAPONS[w]?.moves[mv]?.hits.indexOf(hit) ?? 0), r: res, nx: +nx.toFixed(3), nz: +nz.toFixed(3),
        ...(hit.launch ? { u: +hit.up.toFixed(2), kn: +hit.knock.toFixed(2), st: +hit.stun.toFixed(2) } : {}) }); // soco ascendente: altura vem da carga
    });
    this.core.on('slam', (f) => this.emit({ k: 'slam', a: f.netId, w: f.weapons.id, mv: f.moveId }));
    // agarrar (combat/fighter.js): efeitos para todos; quem foi agarrado segue a posição do servidor
    //   e: take | lift | lower | slam | throw | slamHit | throwHit | end (r = motivo)
    this.core.on('grab', ({ e, reason, attacker, target, vel, lifted, air, stun, decay }) => {
      if (e === 'try') return; // a animação já vai na foto
      this.emit({ k: 'cg', e, a: attacker.netId, t: target?.netId ?? null, ...(reason ? { r: reason } : {}), ...(lifted ? { l: 1 } : {}), ...(air ? { ar: 1 } : {}), ...(stun != null ? { st: stun, dc: decay } : {}),
        ...(vel ? { v: [vel.x, vel.y, vel.z].map((x) => +x.toFixed(2)) } : {}) });
    });
    // bateu numa casa: ela sofre dano (e pode quebrar)
    this.core.on('crash', (c) => {
      if (c.destructible) this.world.destruction?.damageAt(c.x, c.z, 3, c.speed / 70);
    });
    // arremessado que bateu forte (parede/chão): o efeito aparece para todos
    this.core.on('crash', (c) => this.emit({ k: 'crash', a: c.attacker.netId, t: c.target.netId ?? null, c: c.kind === 'wall' ? 1 : 0, ...(c.plow ? { pl: 1 } : {}), s: +c.speed.toFixed(1),
      p: [c.x, c.y, c.z].map((v) => +v.toFixed(2)), n: [c.nx, c.ny, c.nz].map((v) => +v.toFixed(2)) }));
    // escape (esquiva apanhando ou agarrado)
    this.core.on('escape', (f) => this.emit({ k: 'esc', a: f.netId }));
    this.health.on('death', (e, mode) => this.emit({ k: 'die', t: e.netId, m: mode }));
    this.health.on('revive', (e) => this.emit({ k: 'rev', t: e.netId }));
  }

  nearestPlayerFighter(pos) {
    let best = null, bd = Infinity;
    for (const p of this.players.values()) {
      if (!p.life.alive) continue;
      const d = p.character.position.distanceToSquared(pos);
      if (d < bd) { bd = d; best = p.fighter; }
    }
    return best;
  }

  // ---------- jogadores ----------
  addPlayer(id, name) {
    useRoomGlobals(this.globals);
    const sp = spawnPoint(this.spawnIdx++ % 12);
    const ch = new Player(this.colliders, { position: sp, tune: PLAYER_TUNE });
    const spawn = ch.position.clone();
    const life = this.health.register({
      kind: 'player', name, maxHp: this.health.settings.playerHp, maxEssence: this.health.settings.playerEssence,
      pos: ch.position, height: 1.8, radius: 0.4, ownFall: true, body: ch,
      knock(vx, vy, vz) { ch.velocity.x += vx; ch.velocity.z += vz; if (!ch.flying) ch.velocity.y = Math.max(ch.velocity.y, vy); },
      onDeath() { ch.playAction({ dur: 1e9, lockMove: true, pose() {} }); ch.flying = false; },
      onRevive() { ch.action = null; ch.position.copy(spawn); ch.velocity.set(0, 0, 0); },
    });
    life.netId = id;
    const fighter = this.core.addFighter({ name, character: ch, life, team: 'player' });
    fighter.netId = id;
    const spare = (e) => e === fighter.grab?.life; // quem está sendo segurado não leva o impacto
    this.dive.attach(ch, { life, spare, onImpact: (b, sp) => {
      this.dive.impact(b, sp, { life, mul: fighter.punchMul || 1, visual: false, spare });
      this.emit({ k: 'dive', a: id, s: +sp.toFixed(1) });
    } });
    const p = { id, name, character: ch, life, fighter, spawn, queue: [], cmds: [], ack: 0, budget: 0.25, lastIn: this.time, progress: newProgress(),
      quests: newQuestState(), pos: ch.position, progressSettings: this.progressSettings };
    this.players.set(id, p);
    if (this.carve.states.size) this.emit({ k: 'mcs', t: id, s: this.carve.netState() }); // mapa já quebrado
    // dash e super pulo só depois de liberados na árvore de habilidades (src/skilltree/)
    ch.skillCheck = (k) => !this.unlockSettings.enabled || abilityUnlocked(k, p.progress, p.quests, this.quests.defs);
    applyEffects(p.progress, this.progressSettings, { life, fighter, character: ch });
    for (const q of this.players.values()) this.emitProgress(q); // quem entrou recebe o de todos
    this.emit({ k: 'quest', d: this.questData, t: id, q: packQuests(p.quests) }); // quem entrou recebe as quests da sala
    if (this.skillTreeStore?.data) this.emit({ k: 'tree', d: this.skillTreeStore.data }); // e a árvore de habilidades
    for (const q of this.players.values()) if (q.character.form) this.emit({ k: 'form', a: q.id, f: q.character.form.id, q: 1 });
    for (const q of this.players.values()) if (q.char) this.emit({ k: 'char', a: q.id, c: q.char }); // aparência de quem já estava
    return p;
  }

  removePlayer(id) {
    useRoomGlobals(this.globals);
    const p = this.players.get(id);
    if (!p) return;
    this.core.removeFighter(p.fighter);
    this.center.leave(id); this.explore.leave(id);
    this.forms.forget(p.character);
    this.health.unregister(p.life);
    const i = this.colliders.indexOf(p.character.selfCollider);
    if (i >= 0) this.colliders.splice(i, 1);
    // quem estava travado nele solta
    for (const f of this.core.fighters) if (f.target === p.life) f.target = null;
    this.players.delete(id);
    this.world.talk({ id }, 0, false);
    this.powers.forget(id);
  }

  // input de um quadro do navegador (processado no próximo passo, na ordem)
  input(id, msg) {
    const p = this.players.get(id);
    if (!p || p.queue.length > 120) return;
    const inp = unpackInput(msg);
    // posição própria durante poderes (o servidor ainda não simula poderes: confia, com limite)
    if (msg.own && Array.isArray(msg.own)) inp.own = msg.own.map(Number);
    p.queue.push(inp);
  }
  command(id, msg) {
    const p = this.players.get(id);
    if (!p || !msg.c || p.cmds.length > 30) return;
    p.cmds.push({ s: msg.s | 0, c: msg.c });
  }

  runCommand(p, c) {
    const f = p.fighter;
    switch (c.t) {
      case 'light': f.command('light'); break;
      case 'heavy': f.command('heavy'); break;
      case 'heavyDown': f.startThrowCharge(); break;
      case 'heavyUp': f.releaseThrowCharge(); break;
      case 'up': f.startLaunch(!!c.f); break;
      case 'upGo': f.releaseLaunch(); break;
      case 'dodge': f.dodge(+c.x || 0, +c.z || 0); break;
      case 'weapon': f.toggleWeapon(); break;
      case 'parry': f.parry(true); break;
      case 'parryUp': f.parryRelease(); break;
      case 'grab': f.grabKey(); break;
      case 'lock': f.target = c.id == null ? null : this.lifeById(c.id); break;
      case 'cast': if (this.powers.cast(p, { id: String(c.id), aim: c.aim, dir: c.dir, ray: c.ray })) this.quests.action(p, 'power'); break;
      case 'aim': this.powers.aim(p, c); break;
      case 'recast': this.powers.recast(p, String(c.id)); break;
      case 'release': this.powers.release(p, String(c.id)); break;
      case 'talk': this.world.talk(p, c.i | 0, !!c.on); if (c.on) { const n = this.world.npcs.list[c.i | 0]; if (n) this.quests.talk(p, n.name, c.d ? false : undefined); } break;
      case 'qh': { // puxou o assunto da quest e ouviu a resposta: confere o aldeão e a distância
        const n = this.world.npcs.list[c.i | 0], pos = p.character.position;
        if (n && !n.dead && !n.hidden && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 7) this.quests.talk(p, n.name, String(c.id));
        break;
      }
      case 'qa': case 'qt': { // aceitar / entregar: confere o aldeão e a distância
        const n = this.world.npcs.list[c.i | 0];
        if (!n || n.dead || n.hidden) break;
        if (c.t === 'qa') this.quests.accept(p, String(c.id), { name: n.name, pos: n.pos, quests: n.def?.quests });
        else this.quests.turnIn(p, String(c.id), { name: n.name, pos: n.pos, quests: n.def?.quests });
        break;
      }
      case 'qx': this.quests.abandon(p, String(c.id)); break;
      case 'qk': this.quests.skip(p, String(c.id)); break; // pular o tutorial
      case 'qs': this.quests.sceneEnded(p, String(c.id)); break; // viu a cutscene que abre a quest
      case 'pu': if (c.on && noPowersAt(p.character.position)) break; // zona protegida (src/world/shield.js)
        if (c.on && this.unlockSettings.enabled && !abilityUnlocked('powerUp', p.progress, p.quests, this.quests.defs)) break; // ainda não aprendeu (árvore)
        if (c.on && p.life.alive) this.quests.action(p, 'powerup'); this.powers.powerUp(p, !!c.on, String(c.e || 'fire').slice(0, 16)); break;
      case 'resist': pressClick(p.life, this.core.settings); break; // clicou para se livrar da gravidade (combat/press.js)
      case 'form': if (!c.f) this.setForm(p, null); break; // o jogador só pode pedir para voltar
      case 'attr': if (spend(p.progress, String(c.id), this.progressSettings)) this.emitProgress(p); break;
      case 'cs': this.cutsceneSummon(p, c); break; // cutscene com "surgir criatura" (só as que existem na cena)
      case 'buy': { // loja: só perto de um vendedor daquela loja
        const sid = String(c.s);
        const near = this.nearShop(p, sid);
        const r = near ? buyItem(p.progress, sid, String(c.id), Math.max(1, Math.min(20, c.n | 0))) : { ok: false, msg: 'Chegue perto do vendedor.' };
        if (r.ok) this.emitProgress(p);
        this.emit({ k: 'shop', t: p.id, ok: r.ok ? 1 : 0, msg: r.msg });
        break;
      }
      case 'lift': if (p.life.alive && !p.character.heldBy && liftGo(p.character.position, String(c.id), c.f | 0)) p.character.velocity.set(0, 0, 0); break; // elevador: só quem está na porta dele
      case 'use': {
        const r = useItem(p.progress, String(c.id), { life: p.life, health: this.health, effects: this.itemFx });
        if (r.ok) { if (r.effect === 'recharge') this.powers.resetCooldowns(p); this.emitProgress(p); }
        this.emit({ k: 'shop', t: p.id, ok: r.ok ? 1 : 0, msg: r.msg, effect: r.effect || '' });
        break;
      }
      case 'explore': this.explore.command(p, c); break; // baús e corridas (src/explore/sim.js)
      case 'gym': this.center.command(p.id, c); break; // Centro de Treino (src/training/center-sim.js)
      case 'learn': if (learnNode(String(c.id).slice(0, 60), p.progress, p.quests, this.quests.defs)) this.emitProgress(p); break; // árvore de habilidades
      case 'cloth': case 'wear': { // roupas: comprar só no ateliê; trocar em qualquer lugar (se a sala deixar)
        const near = this.nearShop(p, 'atelie'), buy = c.t === 'cloth';
        const r = !p.life.alive ? { ok: false, msg: 'Agora não dá.' } : !near && (buy || !WARDROBE.anywhere) ? { ok: false, msg: 'Chegue perto do Noar, no ateliê.' }
          : buy ? buyClothes(p.progress, String(c.id).slice(0, 40)) : wearClothes(p.progress, { r: typeof c.r === 'string' ? c.r.slice(0, 40) : undefined, c: typeof c.w === 'string' ? c.w.slice(0, 40) : undefined });
        if (r.ok) { this.emitProgress(p); this.emitWear(p); }
        this.emit({ k: 'cloth', t: p.id, ok: r.ok ? 1 : 0, msg: r.msg });
        break;
      }
      case 'char': { // personagem (src/character/): elemento (só os poderes dele) e aparência para os outros
        const ch = normalizeCharacter(c.c);
        if (!ch) break;
        p.char = ch; ch.wear = ownedWear(p.progress);
        p.progress.element = ch.element;
        this.emitProgress(p);
        this.emit({ k: 'char', a: p.id, c: ch });
        break;
      }
    }
  }

  nearShop(p, sid) { const pos = p.character.position; return this.world.npcs.list.some((n) => n.def?.shop === sid && n.pos && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 7); }
  emitWear(p) { if (p.char) { p.char.wear = ownedWear(p.progress); this.emit({ k: 'char', a: p.id, c: p.char }); } } // os outros veem a roupa nova

  lifeById(id) {
    if (id === 'dummy') return this.dummy.life;
    if (id === 'rival') return this.rival.life;
    if (id === DUEL_ID) return this.center.duel.life;
    if (typeof id === 'string' && id[0] === 'T') return this.training.lifeById(id) || this.players.get(id)?.life || null;
    if (typeof id === 'string' && id[0] === 'B') return this.bandits.byNetId(id)?.life || null;
    if (typeof id === 'string' && id[0] === 'K') return this.kheigars.byNetId(id)?.life || null;
    return this.players.get(id)?.life || this.world.lifeById(id);
  }

  // ---------- passo ----------
  tick(dt) {
    useRoomGlobals(this.globals);
    this.time += dt;
    // jogadores: cada input com o mesmo passo que o navegador usou (previsão bate certinho)
    for (const p of this.players.values()) {
      if (!p.life.alive && p.character.form) this.setForm(p, null); // morreu: volta ao normal
      applyEffects(p.progress, this.progressSettings, { life: p.life, fighter: p.fighter, character: p.character }); // painel pode mudar os valores
      p.budget = Math.min(p.budget + dt * 1.3, 0.5); // limite de tempo: impede acelerar o jogo
      while (p.queue.length && p.queue[0].dt <= p.budget) {
        const q = p.queue.shift();
        p.budget -= q.dt;
        while (p.cmds.length && p.cmds[0].s <= q.s) this.runCommand(p, p.cmds.shift().c);
        this.stepPlayer(p, q);
        p.ack = q.s;
        p.lastIn = this.time;
      }
      // sem input há muito tempo (aba escondida): continua caindo/terminando golpes parado
      if (this.time - p.lastIn > 0.25) { this.stepPlayer(p, { dt, input: null, yaw: 0 }); p.lastIn = this.time - 0.2; }
    }
    // boneco e o resto do mundo
    this.dummy.update(dt);
    this.dummy.fighter.update(dt);
    this.kheigars.update(dt);
    this.bandits.update(dt);
    this.itemFx.update(dt);
    this.rival.update(dt);
    this.center.update(dt); this.explore.update(dt);
    this.training.update(dt);
    this.world.update(dt, { day: this.day });
    this.powers.update(dt);
    this.carve.update(dt);
    this.quests.update(dt);
    this.forms.update(dt);
    this.health.applyMax();
    this.health.update(dt);
    this.core.poise.tick(dt); // barras de resistência voltam com o tempo
    // hora do dia
    if (!this.day.paused) { this.day.time += (dt * 24) / Math.max(this.day.dayMinutes * 60, 1); if (this.day.time >= 24) this.day.time -= 24; }
  }

  stepPlayer(p, q) {
    const ch = p.character;
    if (q.own && !ch.heldBy) { // agarrado: quem manda é a mão que segura (servidor)
      // durante um poder o corpo é do navegador: aceita a posição se for plausível
      const [x, y, z, f] = q.own;
      const d = Math.hypot(x - ch.position.x, y - ch.position.y, z - ch.position.z);
      if (Number.isFinite(d) && d < 60 * Math.max(q.dt, 0.02) + 0.5) { ch.position.set(x, y, z); ch.facing = f; }
      ch.velocity.set(0, 0, 0);
      // a ação do poder (trava o andar) anda junto com a do navegador
      if (ch.action && !ch.action.clip) { ch.action.t += q.dt; if (ch.action.t >= ch.action.dur) ch.action = null; }
      p.fighter.update(q.dt);
      return;
    }
    // o navegador parou de mandar a posição: o poder acabou lá. Sobrou ação de poder aqui (começou
    // um pouco depois)? Solta, senão o servidor seguraria o jogador parado e puxaria ele de volta.
    if (ch.action && !ch.action.clip && !ch.heldBy && p.life.alive && q.input) ch.action = null;
    ch.update(q.dt, q.input || { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 }, q.yaw);
    this.core.faceLocked(p.fighter);
    p.fighter.update(q.dt);
  }

  // ---------- estado ----------
  snapshot() {
    const e = [];
    for (const p of this.players.values()) e.push(packCharacter(p.id, 'p', p.name, p.character, p.fighter, p.life));
    const d = this.dummy;
    e.push(packCharacter('dummy', 'd', d.life.name, d.character, d.fighter, d.life));
    const rv = this.rival;
    const kd = this.center.duel; e.push(packCharacter(DUEL_ID, 'd', kd.life.name, kd.character, kd.fighter, kd.life));
    if (rv.active) e.push(packCharacter('rival', 'd', rv.life.name, rv.character, rv.fighter, rv.life));
    for (const k of this.kheigars.list) e.push({ ...packCharacter(k.netId, 'k', k.life.name, k.character, k.fighter, k.life), ...(k.enraged ? { rg: 1 } : {}) });
    for (const b of this.bandits.list) if (!b.hidden) e.push({ ...packCharacter(b.netId, 'b', b.life.name, b.character, b.fighter, b.life), ty: b.type });
    useRoomGlobals(this.globals);
    const w = this.world.snapshot();
    const tr = this.training.snapshot();
    return { e, ...w, ...(tr.length ? { tr } : {}), env: { day: +this.day.time.toFixed(4), wt: w.ws.w, wo: w.ws.o, wb: w.ws.b } };
  }

  // configurações vindas do host/admin
  applySettings(patches) {
    useRoomGlobals(this.globals);
    this.store.patch(patches);
    this.sync.apply(patches);
  }
  loadSettings(all) {
    useRoomGlobals(this.globals);
    this.store.merge(all);
    this.sync.load(all);
    this.store.merge(this.sync.snapshot());
  }

  // comandos de administração (botões do painel)
  emitProgress(p) {
    applyEffects(p.progress, this.progressSettings, { life: p.life, fighter: p.fighter, character: p.character });
    this.emit({ k: 'prog', t: p.id, p: packProgress(p.progress) });
  }

  setForm(p, id) {
    if (!this.forms.set(p.character, id)) return;
    applyEffects(p.progress, this.progressSettings, { life: p.life, fighter: p.fighter, character: p.character });
    this.emit({ k: 'form', a: p.id, f: id || '' });
  }

  // quests: o arquivo mudou (painel → Editar quests → salvar). Todos recebem as novas definições.
  setQuests(data) {
    this.questData = data;
    this.quests.setDefs(data);
    this.emit({ k: 'quest', d: data });
  }
  questAdmin(p, a) {
    if (a === 'complete') this.quests.completeAll(p);
    else if (a === 'reset') this.quests.reset(p);
    else if (a === 'reload') { if (this.questStore) this.questStore.reload(); else this.setQuests(this.questData); } // reload → todas as salas
  }

  // cutscene que invoca criaturas (item "Ação no jogo" → surgir criatura / boss): o navegador de quem
  // assistiu pede; aqui confere que a cena tem esse item, a distância e repetição
  cutsceneSummon(p, c) {
    const sc = this.creatureData?.cutscenes?.scenes?.find((s) => s.id === String(c.s));
    let k = null;
    for (const tr of sc?.tracks || []) if (tr.type === 'world') k = tr.keys.find((x) => x.id === String(c.k)) || k;
    if (!k || (k.action !== 'spawn' && k.action !== 'boss')) return;
    const key = sc.id + '|' + k.id, now = this.time;
    p.csSummon ||= new Map();
    if (now - (p.csSummon.get(key) ?? -1e9) < 8) return; // a mesma cena não invoca de novo logo em seguida
    p.csSummon.set(key, now);
    const at = p.character.position;
    let x = +c.x, z = +c.z;
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - at.x, z - at.z) > 150) { x = at.x; z = at.z; } // longe demais: perto de quem pediu
    const ref = k.action === 'boss' ? (k.boss === 'kheigar' ? 'game:kheigar' : 'game:boss:' + k.boss) : k.ref;
    useRoomGlobals(this.globals);
    summonAt({ ref, count: k.count, spread: k.spread }, { x, z }, +c.f || 0,
      { creatures: this.world.creatures, bosses: this.world.bosses, kheigars: this.kheigars, werewolf: this.world.werewolf, wolfLife: this.world.wolfLife, health: this.health });
  }

  // o editor de criaturas salvou: catálogo ou pontos do mapa
  setCreatures(data, what) {
    useRoomGlobals(this.globals);
    if (what === 'npcs') this.world.npcs.setDefs(data.npcs);
    else if (what === 'bandits') this.bandits.setData(data.bandits); // editor → Bandidos
    else if (what === 'catalog') this.world.creatures.setCatalog(data.catalog);
    else if (what === 'spawns') this.world.creatures.setSpawns(data.spawns);
    else if (what === 'map') { applyMapColliders(this.colliders, data.map); this.carve.setObjects(data.map?.objects); this.emit({ k: 'mr', i: '*' }); this.training.sync(data.map?.objects); this.rival.sync(data.map?.objects); }
    else if (what === 'powers') applyCustomPowers(this.powers.powers, data.powers); // Criador de poder
    // 'player': já aplicado no server.js (golpes e velocidades são do módulo, valem para todas as salas)
  }

  admin(id, msg) {
    useRoomGlobals(this.globals);
    const p = this.players.get(id);
    // level (painel dev): vale para quem pediu
    const n = Math.max(1, Math.min(1e7, +msg.n || 1));
    if (p && msg.a === 'xp') { addXp(p.progress, n, this.progressSettings); this.emitProgress(p); return; }
    if (p && msg.a === 'lv') { addLevels(p.progress, Math.round(n), this.progressSettings); this.emitProgress(p); return; }
    if (p && msg.a === 'money') { addMoney(p.progress, n); this.emitProgress(p); return; }
    if (p && msg.a === 'lvReset') { const { money, element, clothes, wear } = p.progress; p.progress = newProgress(); Object.assign(p.progress, { money, element, clothes, wear }); this.emitProgress(p); return; }
    if (p && String(msg.a).startsWith('form:')) { this.setForm(p, String(msg.a).slice(5) || null); return; } // painel: testar forma
    if (p && String(msg.a).startsWith('q:')) { this.questAdmin(p, String(msg.a).slice(2)); return; } // painel: quests
    if (msg.a === 'mapRebuild') { this.carve.restoreAll(); return; } // painel: reconstruir o mapa
    if (p && msg.a === 'refund') { refund(p.progress); this.emitProgress(p); return; }
    if (p && msg.a === 'tp' && [msg.x, msg.y, msg.z].every(Number.isFinite)) { p.character.position.set(+msg.x, +msg.y, +msg.z); p.character.velocity.set(0, 0, 0); return; } // painel: ir a um lugar
    if (msg.a === 'bdRespawn') { this.bandits.respawnAll(); return; } // painel → Bandidos
    if (p && String(msg.a).startsWith('cloth:')) { const it = String(msg.a).slice(6), P = p.progress; P.clothes = it === '-' ? [] : cleanClothes([...(P.clothes || []), ...(it === '*' ? CLOTHES_IDS : [it, ...(CLOTHES[it]?.gives || [])])]); P.wear = ownedWear(P); this.emitProgress(p); this.emitWear(p); return; } // painel → Roupas (teste)
    if (p && String(msg.a).startsWith('item:')) { const it = String(msg.a).slice(5); p.progress.items = { ...(p.progress.items || {}), [it]: ((p.progress.items || {})[it] | 0) + 1 }; this.emitProgress(p); return; }
    // Kheigar (painel → Bosses → Kheigar)
    if (msg.a === 'khSpawn' && p) {
      const f = p.character.facing, d = 22;
      this.kheigars.spawn({ x: p.character.position.x + Math.sin(f) * d, z: p.character.position.z + Math.cos(f) * d }, f + Math.PI);
      return;
    }
    if (msg.a === 'khPlay') { for (const k of this.kheigars.list) if (k.life.alive && typeof msg.id === 'string') k.director.play(msg.id); return; }
    if (msg.a === 'khClear') { this.kheigars.clear(); return; }
    if (msg.a === 'khHurt') { for (const k of this.kheigars.list) if (k.life.alive) this.health.damage(k.life, k.life.maxHp * Math.max(0, Math.min(1, +msg.n || 0.2))); return; }
    if (msg.a === 'bringDummy' && p) {
      this.dummy.bringTo(p.character.position, p.character.facing, +msg.dist || 4);
    } else this.world.admin(String(msg.a), p);
  }
}

export const SIM_DT = 1 / TICK_HZ;
