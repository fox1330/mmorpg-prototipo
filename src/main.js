import * as THREE from 'three';
import { finishAllRigs } from './anim/gait.js';
import { createSky } from './sky.js';
import { createGround, createRocks, terrainHeight, LAKES } from './terrain.js';
import { createLakes } from './lakes.js';
import { createDust } from './dust.js';
import { createAnimals, PENS } from './animals.js';
import { createGrass } from './grass.js';
import { Player, AIR_DASH } from './player.js';
import { Keyboard, ThirdPersonCamera } from './controls.js';
import { isTouchDevice, createTouchControls, TOUCH_DEFAULTS } from './input/touch.js';
import { createTrees } from './trees.js';
import { wind } from './wind.js';
import { createDevPanel } from './devpanel.js';
import { ScreenShake } from './shake.js';
import { createLeafParticles } from './leafParticles.js';
import { createWerewolf } from './werewolf.js';
import { createVillage, VILLAGE, setVillageNight, setVillageLampLights } from './village.js';
import { createDayNight } from './daynight.js';
import { createClouds } from './clouds.js';
import { createGraphics, PRESETS } from './graphics.js';
import { createDrawDistance } from './drawdist.js';
import { batchStatic, createHouseProxies } from './batch.js';
import { createMountains } from './mountains.js';
import { createNPCs } from './npcs.js';
import { createDestruction } from './destruction.js';
import { loadModel, enableDropImport, pickFiles, modelsPending, modelsIdle } from './models.js';
import { createPowerSystem } from './powers/index.js';
import { linkCreaturePowers, mirrorCreaturePowers } from './creatures/powers.js';
import { registerAllPowers } from './powers/all.js';
import { applyCustomPowers } from './powers/custom/index.js';
import { createPowerUp, createPowerUpHud } from './powers/powerup.js';
import { PROGRESS_DEFAULTS, newProgress, addXp, addLevels, spend, refund, applyEffects, packProgress, unpackProgress } from './progress.js';
import { createProgressUI } from './ui/progress-ui.js';
import { createSkillTreeUI } from './ui/skilltree-ui.js';
import { createSkillTree } from './skilltree/index.js';
import { abilityUnlocked, learnNode } from './skilltree/core.js';
import { UNLOCK_DEFAULTS, canUsePower, lockLabel, unlockInfo } from './unlocks.js';
import { createWorldEvents } from './events/index.js';
import { createBossSystem } from './bosses/index.js';
import { createForms } from './forms/index.js';
import { createDive } from './moves/dive.js';
import { createBossHud } from './bosses/hud.js';
import { createKheigars, kheigarSettings, KHEIGAR } from './bosses/kheigar.js';
import { createKheigarView } from './bosses/kheigar-view.js';
import { createCreatureSystem } from './creatures/index.js';
import { createCreatureViewKit } from './creatures/view.js';
import { createEditor } from './editor/index.js';
import { httpBaseOf } from './net/client.js';
import { createHealth } from './health.js';
import { createDeathFX } from './deathfx.js';
import { createHUD } from './hud.js';
import { createWindstorm } from './windstorm.js';
import { keybinds } from './input/keybinds.js';
import { createCombat } from './combat/index.js';
import { createDummy } from './combat/dummy.js';
import { comboList, WEAPONS } from './combat/weapons.js';
import { createKeyGuide } from './ui/keyguide.js';
import { createPerfPanel } from './ui/perf.js';
import { buildWorldLayout } from './world/layout.js';
import { dummySettings } from './combat/dummy.js';
import { openLobby } from './ui/lobby.js';
import { showLoading } from './ui/loading.js';
import { createMultiplayer } from './net/mp-game.js';
import { ECONOMY, addMoney } from './economy/index.js';
import { rivalStage } from './quests/core.js';
import { createQuestGame } from './quests/game.js';
import { createQuestGuide } from './quests/guide.js';
import { bindQuestActions } from './quests/actions.js';
import { setKeybinds, setTextVars } from './ui/keytext.js';
import { ensureCharacter, peekCharacter } from './character/index.js';
import { elementInfo } from './powers/elements.js';
import { createCutscenes } from './cutscene/index.js';
import { createCutsceneAudio } from './cutscene/sound.js';
import { createPlayerLooks } from './playerdef/index.js';
import { PLAYER_TUNE } from './playerdef/tune.js';
import { createTrainingSim } from './training/sim.js';
import { createRival } from './training/rival.js';
import { animateTraining } from './training/view.js';
import { groundPatches } from './map/defaults.js';
import { createMapObjects, setMapNight } from './map/index.js';
import { CARVE_READONLY } from './map/carve.js';
import { createModelSkin } from './modelskin/skin.js';
import { createGameSkins } from './modelskin/world.js';
import { gameModels } from './modelskin/game.js';
import { summonFor } from './summon.js';
import { createShopGame } from './shop/index.js';
import { buildShopPanel, COMMERCE_SPOT } from './shop/panel.js';
import { SHOP_SETTINGS } from './shop/items.js';
import { createBandits, banditSettings, banditTypes } from './bandits/index.js';
import { createBanditView } from './bandits/view.js';
import { buildBanditPanel, BANDIT_PLACES } from './bandits/panel.js';

// ---------- Tela inicial: sozinho ou multiplayer ----------
// Personagem (src/character/): criação na primeira vez (nome, aparência e a roleta do elemento),
// antes de entrar no jogo ou na sala (no multiplayer o jogador não fica parado no mundo enquanto cria)
let charReady = null;
const getCharacter = () => (charReady ||= ensureCharacter({ name: (() => { try { return JSON.parse(localStorage.getItem('mmorpg.lobby'))?.name || ''; } catch { return ''; } })() }));
const session = await openLobby({ beforeEnter: getCharacter, peek: peekCharacter });
const MP = session.mode === 'mp';
const character = await getCharacter();
const myChar = character.char; // null: criação desligada no painel

// ---------- Tela de carregamento (src/ui/loading.js) ----------
// O que vem do servidor espera até o jogo estar montado (net.resume, em Multiplayer)
if (MP) session.net.pause?.();
const loading = showLoading();
await loading.step('Preparando a tela...', 0.05);
// daqui até o aquecimento o navegador fica ocupado de uma vez só: a barra anda sozinha (animação da placa de vídeo)
await loading.toward(0.7, 8);

// ---------- Renderer / cena ----------
// high-performance: em PCs com duas placas (integrada + dedicada), pede a dedicada ao navegador
// antisserrilhado da tela: só dá para trocar ao abrir a página (Gráficos → Antisserrilhado guarda a escolha)
const AA = (() => { try { return localStorage.getItem('mmorpg.aa') !== '0'; } catch { return true; } })();
const renderer = new THREE.WebGLRenderer({ antialias: AA, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
// trava o mouse ao entrar (o clique do lobby ainda vale como gesto); se o navegador recusar, o clique no jogo trava (controls.js)
if (!matchMedia('(pointer: coarse)').matches) {
  const lock = () => { try { if (document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch {} };
  lock();
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8cdf0, 90, 520);

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 12000);

// ---------- Céu, sol/lua e ciclo de dia e noite ----------
const sky = createSky();
scene.add(sky.mesh);

const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x4a6b2a, 1.0);
scene.add(hemi);

const dayNight = createDayNight({ sunLight: sun, hemiLight: hemi, scene, sky });
const sunDir = dayNight.state.sunDir; // direção real do sol (atualizada todo frame)

// ---------- Mundo ----------
const ground = createGround();
scene.add(ground);

// Montanhas no horizonte
const mountains = createMountains();
scene.add(mountains.mesh);

// Vilarejo, pedras e árvores (montagem fixa, igual à do servidor: src/world/layout.js)
const layout = buildWorldLayout();
const { village, villageArea, rocks, trees } = layout;
scene.add(village.group, rocks.group, trees.group);

const grass = createGrass();
grass.setSun(sunDir);
grass.setLight(sun, renderer);
grass.setClearings({ area: { ...villageArea, r: VILLAGE.z + 2 }, circles: village.clearCircles, segments: village.clearSegs });
scene.add(grass.mesh);

const leaves = createLeafParticles(sunDir);
scene.add(leaves.mesh);

const clouds = createClouds({ scene, sky });

// Lagos com reflexo e especular
const lakes = createLakes({ scene, renderer, sky, hideInReflection: [grass.mesh, leaves.mesh] });

// ---------- Jogador ----------
// Lista única de colisores do mundo (NPCs e modelos importados entram aqui também)
const colliders = layout.colliders;
const player = new Player(colliders, { tune: PLAYER_TUNE });
scene.add(player.object);

// ---------- Lobisomem ----------
const werewolf = createWerewolf(scene, colliders);

// Aldeões do vilarejo (andam, conversam com E, fogem do lobisomem)
const npcs = createNPCs({ scene, village, colliders });

// Cercados com bois, vacas e ovelhas
const animals = createAnimals({ scene, colliders });
// objetos parados do vilarejo e dos cercados viram poucas malhas (uma por material): bem menos
// chamadas de desenho, mesmo visual. Casas (destrutíveis) e animais (se mexem) ficam separados.
{
  const houseObjs = new Set(village.houses.map((h) => h.obj));
  const animalRoots = new Set(animals.animals.map((a) => a.body.root));
  const a = batchStatic(village.group, (c) => !houseObjs.has(c));
  const b = batchStatic(animals.group, (c) => !animalRoots.has(c));
  console.info(`[lotes] vilarejo ${a.before}→${a.after} malhas · cercados ${b.before}→${b.after}`);
}
// casas inteiras também viram lote (voltam às peças no primeiro dano)
const houseProxies = createHouseProxies(village.houses);

// ---------- Destruição das casas pelo vento ----------
const destruction = createDestruction(scene, village.houses);

// Poeira: desabamentos e terra levantada pelo vento forte
// Cena dos efeitos (poderes, partículas, poeira): desenhada DEPOIS das nuvens volumétricas,
// usando a profundidade do mundo. Assim os efeitos não ficam por baixo das nuvens.
const fxScene = new THREE.Scene();
fxScene.fog = scene.fog;
const dust = createDust({ scene: fxScene });
destruction.hooks.onBreak = (center, size) => dust.burst(center, size);

// ---------- Importar modelos 3D (arrastar e soltar na tela ou botão no painel) ----------
const importSettings = { height: 2, lastStatus: 'arraste um .fbx/.glb/.gltf/.obj na tela' };
const mixers = [];
async function importModels(files) {
  importSettings.lastStatus = 'carregando...';
  try {
    const m = await loadModel(files, { height: importSettings.height });
    const f = player.facing;
    const x = player.position.x + Math.sin(f) * 4, z = player.position.z + Math.cos(f) * 4;
    m.root.position.set(x, terrainHeight(x, z), z);
    m.root.rotation.y = f + Math.PI; // de frente para o jogador
    scene.add(m.root);
    colliders.push({ x, z, r: Math.max(m.radius * 0.7, 0.3), h: Math.max(1, m.height || 3) });
    if (m.animations.length) {
      const mixer = new THREE.AnimationMixer(m.model);
      mixer.clipAction(m.animations[0]).play();
      mixers.push(mixer);
    }
    importSettings.lastStatus = 'ok: ' + m.name;
  } catch (e) {
    console.error(e);
    importSettings.lastStatus = 'erro: ' + e.message;
  }
}
enableDropImport(importModels);

const keyboard = new Keyboard();
// Ctrl+W (W = andar) fecha a aba. O navegador não deixa bloquear de vez: pede confirmação antes de fechar,
// e em tela cheia (F11 / clicar no jogo com a API de teclado) o Ctrl+W passa a ser bloqueado de verdade.
addEventListener('beforeunload', (e) => { if (window.__leaving) return; e.preventDefault(); e.returnValue = ''; });
addEventListener('keydown', (e) => { if (e.ctrlKey && e.code === 'KeyW') e.preventDefault(); });
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyT', 'KeyN']).catch(() => {});
  else navigator.keyboard?.unlock?.();
});
const tpc = new ThirdPersonCamera(camera, renderer.domElement);
tpc.boneResolver = (name) => player.model.root.getObjectByName(name); // pivô da câmera: osso do personagem (painel dev → Câmera)
// ---------- Teclas (registro central: o guia de teclas lê daqui) ----------
keybinds.attach(renderer.domElement);
keybinds.doc('Movimento', 'Andar', ['KeyW', 'KeyA', 'KeyS', 'KeyD']);
keybinds.doc('Movimento', 'Correr (segurar)', ['ShiftLeft']);
keybinds.doc('Movimento', 'Pular', ['Space']);
keybinds.doc('Movimento', 'Voar (liga / desliga)', ['KeyF']);
keybinds.doc('Movimento', 'Voando: subir / descer', ['Space', 'KeyC'], 'Shift voa mais rápido');
keybinds.doc('Câmera', 'Girar a câmera', ['MouseMove']);
keybinds.doc('Câmera', 'Aproximar / afastar', ['Wheel']);
keybinds.doc('Câmera', 'Travar o mouse na tela / soltar', ['Mouse0', 'Escape']);
const shake = new ScreenShake(camera);
// Ventania local (módulo reutilizável). O painel escolhe em quem ela fica; começa desligada.
const windstorm = createWindstorm(scene);
windstorm.settings.target = 'nenhum'; // nenhum | jogador | lobisomem

// ---------- Vida (todo ser vivo tem vida; poderes e o lobisomem tiram) ----------
const health = createHealth();
// multiplayer: aldeões, animais, lobisomem e casas rodam no servidor; aqui só são desenhados
// (a vida deles também vem do servidor)
npcs.attachHealth(health);
animals.attachHealth(health);
if (MP) destruction.setRemote(true);
const wolfLife = health.register({
  kind: 'werewolf', typeId: 'werewolf', name: 'Lobisomem', maxHp: health.baseHp('werewolf'), pos: werewolf.state.position,
  get height() { return werewolf.settings.height; }, radius: 0.6,
  getRoot: () => werewolf.state.root, active: () => werewolf.state.loaded,
  knock: (vx, vy, vz) => werewolf.knockback(vx * 0.7, vy * 0.6, vz * 0.7),
  onDeath() { werewolf.state.dead = true; },
  setHeld: (on) => { werewolf.state.held = on; }, // preso (combat/hold.js)
  onRevive() {
    werewolf.state.dead = false;
    if (!MP) werewolf.bringNear(player.position, player.facing + Math.PI);
    werewolf.state.knock.set(0, 0, 0);
  },
});
wolfLife.netId = 'w';
const playerSpawn = player.position.clone();
const me = health.register({
  kind: 'player', name: 'Você', maxHp: health.settings.playerHp, maxEssence: health.settings.playerEssence,
  pos: player.position, height: 1.8, getRoot: () => player.object, ownFall: true, body: player,
  knock(vx, vy, vz) { player.velocity.x += vx; player.velocity.z += vz; if (!player.flying) player.velocity.y = Math.max(player.velocity.y, vy); },
  onDeath() {
    // cai de costas e fica no chão até renascer
    player.playAction({ dur: 1e9, lockMove: true, pose(m, t) {
      const k = THREE.MathUtils.smoothstep(t, 0, 0.6);
      m.root.rotation.x = -1.5 * k;
      m.armL.rotation.x = -2.4 * k; m.armR.rotation.x = -2.2 * k; m.armL.rotation.z = -0.5 * k; m.armR.rotation.z = 0.5 * k;
    } });
    player.flying = false;
  },
  onRevive() {
    player.heldBy = null;
    player.action = null;
    player.object.rotation.x = 0;
    player.position.copy(playerSpawn);
    player.velocity.set(0, 0, 0);
  },
});

// sons dos poderes (mesmo sintetizador/arquivos das cutscenes): mais baixo longe da câmera
const powerBase = MP ? httpBaseOf(session.net.url) + '/' : '';
const powerAudio = createCutsceneAudio({ base: () => powerBase });
function powerSound(src, { volume = 1, pitch = 1, pos = null, dur = 2 } = {}) {
  const d = pos ? camera.position.distanceTo(pos) : 0, v = volume / (1 + (d / 25) ** 2);
  if (v > 0.01) return powerAudio.play(src, { volume: v, pitch, dur });
}

// Poderes (modulares: cada poder é um arquivo em src/powers/)
const powers = createPowerSystem({
  scene: fxScene, worldScene: scene, camera, player,
  world: {
    npcs, animals, destruction, werewolf, grass, shake, colliders, health, playerLife: me,
    isBusy: () => !!npcs.talking || progressUI.open || powersUI?.open || !!cutscenes?.active,
    onNoEssence: (reason) => hud.noEssence(reason),
    setStorm: (k) => dayNight.setStorm(k), // céu de tempestade (Tornado)
    focus: (out) => tpc.lockCenter(out), // alvo travado: os poderes vão nele
    playSound: (src, o) => powerSound(src, o), // sons dos eventos do editor de poderes
    get assetBase() { return powerBase; },
    targets: () => {
      const out = [];
      for (const e of health.entities) if (e !== me && e.alive && e.active()) out.push(e.pos);
      return out;
    },
  },
});
registerAllPowers(powers);
// poderes e elementos do Criador de poder (editor); no multiplayer vêm do servidor
if (!MP) fetch('assets/powers/powers.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d && applyCustomPowers(powers, d));

health.setDeathFX(createDeathFX({ fx: powers.fx, health }));

// ---------- Combate corpo a corpo (modular: src/combat/) ----------
const isDown = (...c) => keyboard.has(...c);
const combat = createCombat({
  fxScene, camera, tpc, keybinds, health, fx: powers.fx, shake, wind,
  getMoveInput: () => {
    // teclado + joystick de toque (senão a esquiva no celular sempre vai para trás)
    const v = keyboard.virtual;
    const cl = (n) => Math.max(-1, Math.min(1, n));
    return {
      forward: cl((isDown('KeyW', 'ArrowUp') ? 1 : 0) - (isDown('KeyS', 'ArrowDown') ? 1 : 0) + (v?.forward || 0)),
      right: cl((isDown('KeyD', 'ArrowRight') ? 1 : 0) - (isDown('KeyA', 'ArrowLeft') ? 1 : 0) + (v?.right || 0)),
    };
  },
  isBusy: () => !!npcs.talking || keyguide.open || progressUI.open || powersUI?.open || !!cutscenes?.active,
  authority: !MP, // multiplayer: o servidor decide acertos e dano
});
// arremessado bateu numa casa: ela sofre dano (e pode quebrar)
if (!MP) combat.on('crash', (c) => { if (c.destructible) destruction.damageAt(c.x, c.z, 3, c.speed / 70); });
// dash no ar: pequeno impacto (onda de ar atrás, faíscas e um tremor leve)
let _dashFx = 0;
player.onAirDash = (b, d) => {
  if (!AIR_DASH.impact) return;
  const now = performance.now();
  if (now - _dashFx < 250) return; // a rede pode refazer o quadro: um efeito só
  _dashFx = now;
  const fx = powers.fx, p = b.position, k = AIR_DASH.fx;
  shake.impulse(AIR_DASH.shake);
  if (k <= 0) return;
  const c = new THREE.Vector3(p.x, p.y + 0.9, p.z);
  fx.ring(new THREE.Vector3(p.x, p.y + 0.9, p.z), 1.8 * k, 0.3, new THREE.Color(1.5, 1.6, 1.8));
  fx.flash(c, 0.9 * k, new THREE.Color(2.5, 3, 4), 0.1);
  const back = c.clone().addScaledVector(new THREE.Vector3(d.x, 0, d.z), -0.6);
  fx.sparkBurst(back, Math.round(14 * k), 8, 0.35);
};
const playerFighter = combat.addFighter({ name: 'Você', character: player, life: me, team: 'player' });
if (!MP) combat.setPlayer(playerFighter); // no multiplayer o módulo de rede liga (manda os comandos)
// boneco de treino perto do início
// solo: boneco local. Multiplayer: o boneco vive no servidor (aqui só as configurações e botões)
let mp = null;
let editor = null;
let cutscenes = null; // src/cutscene/ (criado mais abaixo)
const dummy = MP
  ? { settings: dummySettings(), get life() { return mp?.dummyProxy.life || null; }, bringTo() { mp?.dummyProxy.bringTo(); }, update() {} }
  : createDummy({ scene, colliders, health, combat, position: { x: playerSpawn.x + 3, z: playerSpawn.z + 7 }, enemy: () => playerFighter });
werewolf.onAttack = (dmg, dx, dz) => {
  if (!me.alive) return;
  health.damage(me, dmg);
  if (me.alive) playerFighter.hurt({ stun: 0.35 }, dx * 7, dz * 7, null);
  shake.impulse(0.5);
};
// ---------- Bosses (src/bosses/): solo simula aqui; multiplayer o servidor simula e aqui só desenha ----------
const bossView = { fx: powers.fx, explode: powers.ctx.explode, blast: powers.ctx.blast, scorch: powers.ctx.scorch, shake, camera, fxScene, worldScene: scene, hud: null };
const bosses = createBossSystem({ scene, colliders, health, view: bossView, remote: MP,
  targets: () => [{ id: 'me', life: me, fighter: playerFighter, character: player }] });
// ---------- Criaturas do catálogo (editor do admin, src/creatures/): mesmo esquema dos bosses ----------
// os modelos ficam no servidor do jogo (no multiplayer a página pode estar em outro site, ex.: GitHub)
const assetBase = MP ? httpBaseOf(session.net.url) + '/' : '';
// ---------- Perfil do jogador (editor → Jogador, src/playerdef/): modelo, animações, golpes ----------
const playerLooks = createPlayerLooks({ base: () => assetBase });
// modelos importados: aldeões (aba NPCs) e criaturas do jogo (aba Criaturas do jogo)
npcs.setSkinKit((parent, look) => createModelSkin(parent, look, { base: () => assetBase }));
// ---------- Objetos do mapa (editor → Mapa → Editar no mundo, src/map/): greybox e modelos ----------
// equipamentos de treino (src/training/): sacos de pancada e bonecos que atacam, postos no editor de mapa
const training = createTrainingSim({ health, core: combat.core, authority: !MP, canTarget: () => !cutscenes?.playing });
// adversário da luta de treino: solo simula aqui; no multiplayer ele vive no servidor
const rival = MP ? null : createRival({ scene, colliders, health, combat, settings: training.settings,
  opponents: () => [{ fighter: playerFighter, stage: cutscenes?.playing ? 0 : rivalStage(quests.state, quests.defs), wait: 2.5 }] });
powers.ctx.training = training; // efeitos das cutscenes mexem neles
const mapObjects = createMapObjects({ scene, colliders, base: () => assetBase,
  onChange: (objects) => { training.sync(objects); rival?.sync(objects); grass.setPatches(groundPatches(objects)); } });
// destruição do mapa: poeira onde quebra; poderes e batidas cavam (multiplayer: quem cava é o servidor)
// (o mesmo sistema da poeira das casas do vilarejo; nuvem do tamanho do que caiu, maior nas explosões)
const _bc = new THREE.Vector3(), _bs = new THREE.Vector3();
mapObjects.hooks.onBreak = (c, r, info) => {
  const mode = info?.mode | 0, cells = (info?.removed?.length || 0) + (info?.loose?.length || 0);
  const w = Math.max(r * 2, Math.cbrt(Math.max(1, cells)) * 1.3) * (mode === 3 ? 1.35 : 1);
  dust.burst(_bc.set(c.x, c.y, c.z), _bs.set(w, Math.max(r * 1.6, w * 0.8), w), mode === 1 ? 0.45 : mode === 3 ? 1.6 : 1, info?.vel);
};
mapObjects.debris.hooks.onLand = (x, y, z, size) => dust.puff(x, y, z, size);
// reflexo dos lagos: o que está longe do lago não é desenhado de novo no espelho (pesava muito olhando a vila)
lakes.cullInReflection.push(npcs.group, animals.group, village.group, rocks.group, trees.group, mapObjects.root);
if (MP) mapObjects.carver.setRemote(true);
powers.ctx.world.mapCarve = mapObjects;
// arremesso: forte atravessa destruindo (player.js plow); fraco só racha a superfície (combat/crash.js)
if (!MP) fetch('assets/map/map.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d && mapObjects.set(d));
playerLooks.attach(player, { isDead: () => !me.alive, character: () => myChar, characterSettings: () => character.settings });
// solo: lê da pasta do jogo (multiplayer: vem do servidor ao entrar)
if (!MP) fetch('assets/creatures/player.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => playerLooks.set(d));
const creatureView = createCreatureViewKit({ scene, fx: powers.fx, shake, base: () => assetBase, debug: () => creatures.settings.debug,
  onBossTitle: (name, c) => bossHud.title(name.toUpperCase(), c.def.boss.title ? c.def.name : 'boss', 3.5) });
const creatures = createCreatureSystem({ colliders, health, view: creatureView, remote: MP,
  targets: () => [{ id: 'me', life: me, fighter: playerFighter, character: player }] });
creatures.hooks.onReward.push((id, xp) => { if (!MP && id === 'me') progress.actions.xp(xp); });
// ataques com poderes elementais: solo lança aqui; multiplayer só desenha o que o servidor lançou
if (MP) mirrorCreaturePowers(creatures, powers); else linkCreaturePowers(creatures, powers);
creatures.actions = {
  spawn(id) {
    const d = creatures.defs.get(id), f = player.facing, dist = 4 + (d?.body.radius || 1) * 2;
    creatures.spawnTest(id, { x: player.position.x + Math.sin(f) * dist, z: player.position.z + Math.cos(f) * dist }, f + Math.PI);
  },
  clear: () => creatures.clearTests(),
  respawn: () => creatures.respawnAll(),
};
// solo: lê o catálogo e os pontos do mapa da pasta do jogo (multiplayer: vêm do servidor)
if (!MP) {
  const getJson = (f) => fetch('assets/creatures/' + f, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([getJson('catalog.json'), getJson('spawns.json')]).then(([c, s]) => { creatures.setCatalog(c); creatures.setSpawns(s); });
  getJson('npcs.json').then((n) => { if (n) npcs.setDefs(n); }); // aldeões do editor (aba NPCs)
  getJson('game-models.json').then((m) => { if (m) gameModels.set(m); }); // modelos das criaturas do jogo
}
// barra de vida grande: boss de verdade ou criatura marcada como boss (o mais perto)
const crBossWrap = new WeakMap();
const bossSource = {
  get settings() { return bosses.settings; },
  nearest(pos, range) {
    let b = bosses.nearest(pos, range);
    const kh = khNearest(pos, range);
    if (kh && (!b || Math.hypot(kh.st.pos.x - pos.x, kh.st.pos.z - pos.z) < Math.hypot(b.st.pos.x - pos.x, b.st.pos.z - pos.z))) b = kh;
    const bb = banditBoss(pos, Math.min(range, 40));
    if (bb && (!b || Math.hypot(bb.st.pos.x - pos.x, bb.st.pos.z - pos.z) < Math.hypot(b.st.pos.x - pos.x, b.st.pos.z - pos.z))) b = bb;
    const c = creatures.nearestBoss(pos, range);
    if (!c) return b;
    const dist = (p) => Math.hypot(p.x - pos.x, p.z - pos.z);
    if (b && dist(b.st.pos) <= dist(c.st.pos)) return b;
    let w = crBossWrap.get(c);
    if (!w) { w = { def: c.def, life: c.life, st: c.st, settings: { get enrageAt() { return c.def.boss.enrageAt; } }, creature: c }; crBossWrap.set(c, w); }
    return w;
  },
};
const bossHud = createBossHud({ bosses: bossSource, getPos: () => player.position });
bossView.hud = bossHud;
bosses.hooks.onReward.push((id, xp) => { if (!MP && id === 'me') progress.actions.xp(xp); });
// botões do painel (no multiplayer viram pedidos ao servidor: mp-game troca)
bosses.actions = {
  spawn(type) {
    const f = player.facing, d = 45;
    bosses.spawn(type, { x: player.position.x + Math.sin(f) * d, z: player.position.z + Math.cos(f) * d }, f + Math.PI);
  },
  clear: () => bosses.clear(),
  hurt: (frac) => { for (const b of bosses.list) if (b.life.alive) health.damage(b.life, b.life.maxHp * frac); },
};

keybinds.doc('Poderes', 'Usar técnica 1 a 6', ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);
keybinds.doc('Poderes', 'Trocar elemento', ['KeyQ']);

// ---------- Transformações (src/forms/): Power Up no máximo com os requisitos → forma (ex.: tigre) ----------
const forms = createForms({ fx: powers.fx, shake: (a, p) => powers.ctx.shake(a, p) });
// solo: muda aqui mesmo. Multiplayer (net/mp-game.js) troca por pedidos ao servidor.
forms.actions = { revert: () => forms.set(player, null), test: (id) => forms.set(player, id || null) };
forms.hooks.onChange.push((body, id) => { if (body === player && id) bossHud.title(body.form.name.toUpperCase(), 'transformação', 2.5); });

// ---------- Queda rápida (src/moves/dive.js): no ar, segurar Ctrl/C → impacto no chão ----------
// solo: o impacto acontece aqui. Multiplayer: o servidor calcula o dano; aqui só o desenho na hora.
const dive = createDive({ powers, shake, dust });
dive.attach(player, { life: me, mul: () => playerFighter.punchMul || 1, spare: (e) => e === playerFighter.grab?.life,
  onImpact: MP ? (b, sp) => dive.impact(b, sp, { apply: false }) : null });
keybinds.doc('Movimento', 'No ar: queda rápida com impacto (segurar)', ['ControlLeft', 'KeyC']);

// ---------- Power Up (segurar): fica mais forte por um tempo (src/powers/powerup.js) ----------
const powerUp = createPowerUp({ powers, scene: fxScene });
// segurou até o máximo (explodiu) com level e técnica suficientes → transforma (no multiplayer o servidor decide)
powerUp.hooks.onRelease = (body, lv, ex) => {
  if (MP || body !== player || !ex || player.form || !player.canSkill('transform')) return; // árvore: Power Up → Transformação
  const id = forms.pick(progress.state);
  if (id) forms.set(player, id);
};
powers.attachPowerUp(powerUp);
// golpes também ficam mais fortes com o buff (no multiplayer quem calcula é o servidor)
powerUp.hooks.onBuff = (body, b) => { if (body === player) playerFighter.dmgMul = b ? b.dmg : 1; };
// só aparece depois de aprender o Power Up na árvore (ou transformado: o quadrado mostra como voltar)
const puHud = createPowerUpHud({ powerUp, body: player, keyLabel: 'Z', visible: () => powers.settings.enabled && powers.settings.hud && (player.canSkill('powerUp') || !!player.form) });
keybinds.define('powers.powerup', { keys: ['KeyZ'], label: 'Power Up (segurar)', group: 'Poderes', hint: 'quanto mais segurar, mais forte' });
let puTap = -1e9; // transformado: apertar duas vezes seguidas volta ao normal
keybinds.on('powers.powerup', (e) => {
  if (e?.repeat) return;
  const now = performance.now();
  if (player.form && me.alive && now - puTap < forms.settings.doubleTap * 1000) { puTap = -1e9; powerUp.cancel(player); forms.actions.revert(); return; }
  puTap = now;
  if (!powers.settings.enabled || !me.alive || npcs.talking || keyguide.open || progressUI.open || player.action) return;
  // liberado pela árvore de habilidades (nó com grants 'ability:powerUp')
  if (!player.canSkill('powerUp')) { quests.ui.toast?.('Power Up bloqueado', 'Aprenda o Power Up na árvore de habilidades (K).'); return; }
  powerUp.start(player, { element: powers.settings.element });
  if (!MP) quests.action('powerup');
});
keybinds.onUp('powers.powerup', () => { if (powerUp.chargeOf(player)) powerUp.release(player); });

// ---------- Boss Kheigar (src/bosses/kheigar.js): lutador tigre de fogo. Solo simula aqui; no multiplayer o servidor ----------
const khSettings = { ...kheigarSettings(), cameraPull: 3 };
const khView = createKheigarView({ powers, shake: (a, p) => powers.ctx.shake(a, p), hud: bossHud });
// modelos importados das criaturas do jogo (editor F4 → Criaturas do jogo)
const gameSkins = createGameSkins({ animals, werewolf, bosses, khView, base: () => assetBase });
const khEvent = (ev, body) => {
  khView.event(ev, body);
  if (!MP && ev.e === 'die' && ev.to?.includes('me')) progress.actions.xp(ev.xp);
};
const kheigars = MP ? null : createKheigars({
  scene, colliders, health, combat, forms, dive, settings: khSettings, view: khView,
  targets: () => [{ id: 'me', life: me, fighter: playerFighter, character: player }],
  castPower: (k, id, aim, dir) => !!powers.castRemote(id, { caster: k.character, casterLife: k.life, aim, dir, scale: powers.scaleOf(k.character) }),
  powerUp: (k, on) => { if (on) powerUp.start(k.character, { element: 'fire' }); else if (powerUp.chargeOf(k.character)) powerUp.release(k.character); },
  scaleOf: (b) => powers.scaleOf(b),
  emit: (ev) => khEvent(ev, kheigars?.byNetId(ev.a)?.character),
});
dive.hooks.onImpact.push((body) => { if (khView.bodies.has(body)) khView.landFire(body); });
// barra de vida: o Kheigar vivo mais perto (solo e multiplayer: os corpos vestidos pelo visual)
const khWrap = new WeakMap();
function khNearest(pos, range) {
  let best = null, bd = range;
  for (const [ch, b] of khView.bodies) {
    if (!b.life.alive) continue;
    const d = Math.hypot(ch.position.x - pos.x, ch.position.z - pos.z);
    if (d < bd) { bd = d; best = ch; }
  }
  if (!best) return null;
  let w = khWrap.get(best);
  if (!w) {
    const b = khView.bodies.get(best);
    w = { def: { name: KHEIGAR.name }, life: b.life, st: { pos: best.position, get enraged() { return b.enraged(); } }, settings: { get enrageAt() { return khSettings.enrageAt; } }, kheigar: true };
    khWrap.set(best, w);
  }
  return w;
}
// botões do painel (multiplayer: mp-game troca por pedidos ao servidor)
bosses.kheigar = {
  settings: khSettings,
  actions: {
    spawn() { const f = player.facing, d = 22; kheigars.spawn({ x: player.position.x + Math.sin(f) * d, z: player.position.z + Math.cos(f) * d }, f + Math.PI); },
    clear: () => kheigars.clear(),
    hurt: (frac) => { for (const k of kheigars.list) if (k.life.alive) health.damage(k.life, k.life.maxHp * frac); },
  },
};
keybinds.doc('Mundo', 'Conversar com aldeão / próxima fala', ['KeyE']);
keybinds.doc('Interface', 'Painel de desenvolvimento', ['Backquote']);
// guia de teclas (H): mostra também as sequências de cada arma
const SEQ = { light: '<kbd class="l">Esq</kbd>', heavy: '<kbd class="h">Dir</kbd>', run: '<kbd>Shift</kbd>+' };
const keyguide = createKeyGuide({
  keybinds,
  sections: () => Object.values(WEAPONS).map((w) => ({
    title: `Sequências — ${w.icon || ''} ${w.name}`,
    html: comboList(w.id, 4).slice(0, 9).map((c) => `<div class="combo">${c.seq.map((k) => SEQ[k]).join(' ')} <span class="n">${c.names.join(' → ')}</span></div>`).join('')
      + '<div class="combo n" style="opacity:.55">Esq = botão esquerdo, Dir = botão direito. Aperte no ritmo do golpe.</div>',
  })).concat([{
    title: 'Luta: aparar, agarrar, escapar',
    html: [
      ['<kbd>V</kbd>', 'Aparar: na hora em que o golpe chega, ele é anulado, o outro fica tonto e você contra-ataca sozinho'],
      ['<kbd class="l">Esq</kbd>', 'Na brecha: acertar quem está começando um golpe dá mais dano e atordoa mais'],
      ['<kbd>G</kbd>', 'Agarrar quem está na sua frente (vence quem está aparando)'],
      ['<kbd>G</kbd> <kbd>G</kbd>', 'Segurando: levantar pelo pescoço (sufoca) · G de novo esmaga no chão · clique dá socos'],
      ['<kbd>G</kbd> <kbd class="l">Esq</kbd>', 'Segurando pela gola: jogar no chão · pelo pescoço: soco (pode repetir)'],
      ['<kbd>G</kbd> <kbd class="h">Dir</kbd>', 'Segurando: segure para mirar e carregar a força, solte para arremessar na direção que olha'],
      ['<kbd>C</kbd>', 'Apanhando: escapar (recarga) · agarrado: aperte várias vezes para escapar'],
    ].map(([k, t]) => `<div class="combo">${k} <span class="n">${t}</span></div>`).join(''),
  }]),
});
const hud = createHUD({ health, camera, me });

// ---------- Level e atributos (src/progress.js) ----------
// solo: guardado neste navegador. Multiplayer: o servidor guarda e decide (mp-game troca as ações).
const PROGRESS_KEY = 'mmorpg.progress';
const progress = { settings: { ...PROGRESS_DEFAULTS }, state: newProgress() };
if (!MP) { try { unpackProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY)), progress.state); } catch { /* novo */ } }
if (myChar) progress.state.element = myChar.element; // o elemento é do personagem (no multiplayer o servidor recebe: mp-game)
const saveProgress = () => { if (!MP) try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(packProgress(progress.state))); } catch { /* sem espaço */ } };
progress.actions = {
  spend: (id) => { if (spend(progress.state, id, progress.settings)) saveProgress(); },
  xp: (n) => { addXp(progress.state, n, progress.settings); saveProgress(); },
  money: (n) => { addMoney(progress.state, n); saveProgress(); },
  levels: (n) => { addLevels(progress.state, n, progress.settings); saveProgress(); },
  refund: () => { refund(progress.state); saveProgress(); },
  learn: (id) => { if (learnNode(id, progress.state, quests.state, quests.defs)) saveProgress(); }, // árvore de habilidades (clique)
  reset: () => { const { money, element } = progress.state; Object.assign(progress.state, newProgress()); Object.assign(progress.state, { money, element }); saveProgress(); },
};
// ---------- Quests (src/quests/): aldeões dão quests com recompensa; dados em assets/quests/quests.json ----------
// solo: conta aqui e salva neste navegador. Multiplayer: o servidor conta e dá a recompensa.
const quests = createQuestGame({ MP, health, me, player, progress, saveProgress, npcs, scene,
  panel: { post: (...a) => panel.post(...a) },
  // objetivo com criaturas para invocar (editor de quests). No multiplayer quem invoca é o servidor
  onSpawn: (s) => summonFor(s, { pos: player.position, facing: player.facing }, { creatures, bosses, kheigars, werewolf, wolfLife, health }) });
// ---------- Comércio (src/shop/): vendedores da cidade, bolsa (B) e item rápido (U) ----------
// depois das quests: a conversa do vendedor começa oferecendo as mercadorias
const shop = createShopGame({ MP, npcs, progress, saveProgress, health, me, powers, keybinds,
  canAct: () => me.alive && !cutscenes?.active && !editor?.isOpen });
shop.spot = COMMERCE_SPOT;
// ---------- Bandidos (src/bandits/): galpões da cidade e esconderijo a leste; mini chefes com poderes ----------
const bdSettings = banditSettings(), bdTypes = banditTypes();
const bdView = createBanditView({ camera, getPos: () => player.position, bossHud, toast: (a, b) => shop.ui.toast(b ? a + ' · ' + b : a, true), settings: bdSettings, types: bdTypes });
const bandits = MP ? null : createBandits({
  scene, colliders, health, combat, settings: bdSettings, types: bdTypes, view: bdView,
  targets: () => [{ id: 'me', life: me, fighter: playerFighter, character: player }],
  castPower: (b, id, aim, dir) => !!powers.castRemote(id, { caster: b.character, casterLife: b.life, aim, dir, scale: powers.scaleOf(b.character) }),
  emit: (ev) => {
    bdView.event(ev, 'me', (id) => bandits?.byNetId(id)?.type);
    if (ev.e === 'die' && ev.to?.includes('me')) { progress.actions.xp(ev.xp); addMoney(progress.state, ev.m); saveProgress(); }
  },
});
// lista para nomes, barra de chefe e câmera (multiplayer: os corpos vindos do servidor)
if (!MP) fetch(assetBase + 'assets/creatures/bandits.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d && bandits.setData(d)); // editor F4 → Bandidos
const banditList = () => (bandits ? bandits.list : mp ? [...mp.remotes.values()].filter((r) => r.bd).map((r) => r.bd) : []);
const bdWrap = new WeakMap();
function banditBoss(pos, range) {
  let best = null, bd = range;
  for (const b of banditList()) {
    if (!b.T?.boss || !b.life.alive || !b.character.object.visible) continue;
    const d = Math.hypot(b.character.position.x - pos.x, b.character.position.z - pos.z);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return null;
  let w = bdWrap.get(best.life);
  if (!w) { w = { def: { get name() { return best.T.name; } }, life: best.life, st: { pos: best.character.position, enraged: false }, settings: { enrageAt: 0 }, bandit: true }; bdWrap.set(best.life, w); }
  return w;
}
const bdPanelActions = {
  respawn: () => bandits?.respawnAll(),
  goto: (to) => { const p = BANDIT_PLACES[to]; if (p) { player.position.set(p.x, terrainHeight(p.x, p.z) + 1, p.z); player.velocity.set(0, 0, 0); } },
};
shop.panelActions = {
  give: (id) => { progress.state.items = { ...(progress.state.items || {}), [id]: ((progress.state.items || {})[id] | 0) + 1 }; saveProgress(); },
  goto: () => { const p = COMMERCE_SPOT; player.position.set(p.x, terrainHeight(p.x, p.z) + 1, p.z); player.velocity.set(0, 0, 0); },
};
// tutoriais: ações de combate contam nas quests (no multiplayer quem conta é o servidor) e o cartão de lição
setKeybinds(keybinds);
if (!MP) {
  bindQuestActions(combat.core, (f, kind, life) => { if (f === playerFighter) quests.action(kind, life); });
  powers.ctx.world.onCast = () => { if (!cutscenes?.playing) { quests.action('power'); worldEvents?.onPower(); } };
}
const questGuide = createQuestGuide({ getDefs: () => quests.defs, getState: () => quests.state, settings: quests.settings, cutscenes: () => cutscenes,
  ready: () => me.alive && player.grounded && !player.action && playerFighter.state === 'free' && !npcs.talking && !editor?.isOpen });
const progressUI = createProgressUI({ getState: () => progress.state, settings: progress.settings, keybinds,
  actions: { spend: (id) => progress.actions.spend(id) } });
// ---------- Desbloqueio de poderes (src/unlocks.js): level + quests liberam os poderes ----------
const unlockSettings = { ...UNLOCK_DEFAULTS };
powers.ctx.world.canUse = (p) => canUsePower(p, progress.state, quests.state, unlockSettings, quests.defs);
powers.ctx.world.lockLabel = (p) => lockLabel(p, progress.state, quests.state, unlockSettings, quests.defs);
// um elemento só: a barra fica sempre nele (Q não troca)
powers.ctx.world.fixedElement = () => (unlockSettings.enabled && unlockSettings.oneElement && progress.state.element) || null;
powers.ctx.world.onLocked = (p) => quests.ui.toast?.('Poder bloqueado', `${p.name}: ${unlockInfo(p, unlockSettings).hint}`);
// árvore de habilidades (src/skilltree/, assets/skilltree/tree.json): tela K com abas Combate, Habilidades e Poderes
const skillTree = createSkillTree();
player.skillCheck = (k) => !unlockSettings.enabled || abilityUnlocked(k, progress.state, quests.state, quests.defs); // dash e super pulo
const powersUI = createSkillTreeUI({ powers, getProgress: () => progress.state, getQuests: () => quests.state, getQuestDefs: () => quests.defs, settings: unlockSettings, keybinds, learn: (id) => progress.actions.learn(id) });
// ---------- Eventos do mapa (src/events/): estrelas, baú, fenda, colosso. Só no solo ----------
const worldEvents = MP ? null : createWorldEvents({ scene, player, me, health, bosses, progress, saveProgress,
  isBusy: () => !!npcs.talking || !!cutscenes?.active || !!editor?.isOpen });
window.__events = worldEvents; // teste pelo console: __events.start('fenda')
// começa no elemento do personagem (sem personagem: num elemento que tenha poder liberado)
if (powers.ctx.world.fixedElement()) powers.cycleElement(1);
else if (!powers.list.some((p) => p.element === powers.settings.element && powers.ctx.world.canUse(p))) powers.cycleElement(1);
// palavras nos textos (falas, quests, cutscenes): {name}, {element}, {poder1} {poder2} {poder3}
{
  const myPower = (slot) => (progress.state.element && powers.slotPower(progress.state.element, slot)?.name) || '';
  setTextVars({
    name: () => myChar?.name || '',
    element: () => (progress.state.element ? elementInfo(progress.state.element).name : ''),
    poder1: () => myPower(1), poder2: () => myPower(2), poder3: () => myPower(3),
  });
}
// ---------- Celular: controles de toque (src/input/touch.js) ----------
const MOBILE = isTouchDevice();
const touchSettings = { ...TOUCH_DEFAULTS };
const touch = MOBILE ? createTouchControls({ keyboard, tpc, canvas: renderer.domElement, player, settings: touchSettings,
  hooks: { learnable: () => powersUI.learnable, talking: () => !!npcs.talking, canInteract: () => !!npcs.nearest } }) : null;

// HUD do canto: vida, essência, level e o selo da arma um embaixo do outro (sem sobrepor)
{
  const vit = document.getElementById('vitals'), chip = document.getElementById('weaponchip');
  if (vit && chip) { Object.assign(chip.style, { position: 'static', width: 'fit-content', marginTop: '6px' }); vit.insertBefore(chip, vit.querySelector('.hint')); }
}

// distância de desenho: casas, pedras, aldeões e animais longe não são desenhados (PCs fracos)
const drawDist = createDrawDistance({ camera, groups: [village.group, rocks.group, npcs.group, animals.group].filter(Boolean) });
const gfx = createGraphics({ renderer, scene, fxScene, camera, sunLight: sun, clouds, grass, leaves, lakes, fx: powers.fx, dust, setLampLights: setVillageLampLights, drawDist, ground });
// celular: começa e fica no Equilibrado (o F3 / botão de gráficos ainda deixa escolher outro)
if (MOBILE) gfx.applyPreset('Equilibrado');
// ---------- Cutscenes (src/cutscene/): cenas com linha do tempo feitas no editor F4; dados em assets/cutscenes/cutscenes.json ----------
cutscenes = createCutscenes({ MP, assetBase, scene, camera, tpc, keyboard, keybinds, player, me, health, npcs, creatures, bosses, kheigars, khView, werewolf, wolfLife, animals, dummy,
  rivalBody: () => (MP ? mp?.remotes?.get('rival')?.ch.object : rival.character?.object),
  powers, powerUp, forms, playerLooks, dayNight, wind, clouds, gfx, shake, destruction, progress, quests,
  isBusy: () => !!npcs.talking || keyguide.open || progressUI.open || !!editor?.isOpen });
cutscenes.hooks.onEnd.push((s) => quests.sceneEnded(s.id)); // a cena de abertura começa a quest ligada a ela
if (!MP) fetch('assets/cutscenes/cutscenes.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d && cutscenes.setData(d));
const panel = createDevPanel({ character, unlocks: unlockSettings, worldEvents, training, cutscenes,  wind, shake, leaves, grass, werewolf, player, destruction, mapCarve: mapObjects, dayNight, clouds, gfx, mountains, npcs, lakes, animals, dust, powers, powerUp, forms, progress, bosses, quests, touch: touchSettings, health, hud, windstorm, importer: { settings: importSettings, pick: () => pickFiles(importModels) },
  combatCtx: { combat, tpc, dummy, keyguide, player, playerLooks },
  extras: [
    (ctx) => buildBanditPanel(ctx, { settings: bdSettings, types: bdTypes, actions: bdPanelActions }),
    (ctx) => buildShopPanel(ctx, { actions: shop.panelActions, openShop: (id) => shop.ui.open(id, '') }),
  ] });

// ---------- Multiplayer ----------
if (MP) {
  const WIND_KEYS = ['strength', 'direction', 'wander', 'wanderAngle', 'wanderTime', 'gustiness', 'eventGain', 'eventMax', 'eventDecay', 'linger', 'waveRecover', 'waveBounce', 'waveDrag', 'waveSpread', 'reachByStrength', 'energyLoss'];
  const PERSONAL = ['element', 'hud', 'crosshair']; // cada um tem o seu
  const CLOUD_QUALITY = ['mode', 'steps', 'lightSteps', 'resolution', 'simpleCount']; // qualidade gráfica: de cada computador
  const toSync = [
    ['combat', combat.settings],
    ['powerup', powerUp.settings],
    ['forms', forms.settings],
    ['dive', dive.settings],
    ['progress', progress.settings],
    ['unlocks', unlockSettings],
    ['character', character.settings, ['shirt', 'pants']], // uniforme igual para todos na sala
    ['economy', ECONOMY],
    ['quests', quests.settings],
    ['bosses', bosses.settings],
    ['kheigar', khSettings],
    ['bandits', bdSettings],
    ...Object.entries(bdTypes).map(([id, t]) => ['bd.' + id, t]),
    ['shop', SHOP_SETTINGS],
    ...Object.entries(bosses.types).map(([id, T]) => ['boss_' + id, { s: T.settings, a: T.attacks }]),
    ['health', health.settings, Object.keys(health.settings).filter((k) => k !== 'alive' && k !== 'dead')],
    ['weapons', WEAPONS],
    ['day', dayNight.settings],
    ['wind', wind, WIND_KEYS],
    ['powers', powers.settings, Object.keys(powers.settings).filter((k) => !PERSONAL.includes(k))],
    ['fx', powers.fx.settings, Object.keys(powers.fx.settings).filter((k) => !['quality', 'alive', 'maxParticles', 'lightCount'].includes(k))],
    ['explosion', powers.explosions.settings],
    ['clouds', clouds.settings, Object.keys(clouds.settings).filter((k) => !CLOUD_QUALITY.includes(k))],
    ['werewolf', werewolf.settings],
    ['windstorm', windstorm.settings],
    ['training', training.settings],
    ['animals', animals.settings],
    ['npcs', npcs.settings],
    ['destruction', destruction.settings, Object.keys(destruction.settings).filter((k) => k !== 'destroyed' && k !== 'debris')],
    ['mapCarve', mapObjects.carver.settings, Object.keys(mapObjects.carver.settings).filter((k) => !CARVE_READONLY.includes(k))],
    ...powers.list.map((p) => ['pw.' + p.id, p.settings]),
  ];
  mp = createMultiplayer({
    net: session.net, joined: session.joined, me: session.me,
    game: { character: myChar, characterSettings: character.settings, scene, colliders, player, me, health, combat, powers, powerUp, forms, dive, progress, quests, skillTree, playerLooks, mapObjects, training, cutscenes, wind, dayNight, camera, panel, playerFighter, dummySettings: dummy.settings, toSync,
      world: { werewolf, wolfLife, animals, npcs, destruction, bosses, creatures, kheigar: { view: khView, settings: khSettings },
        bandits: { view: bdView, types: bdTypes, settings: bdSettings, actions: bdPanelActions, places: BANDIT_PLACES } }, shake, shop,
      setSpawn: (p) => playerSpawn.copy(p) },
  });
  session.net.resume?.(); // agora entrega o que chegou enquanto montava
}

// ---------- Modo editor (F4, só administrador): criaturas do catálogo e pontos no mapa ----------
editor = createEditor({ bandits, cutscenes, cutsceneEnv: { forms, bosses }, MP, session, assetBase, npcs, quests, skillTree, skillTreeUI: powersUI, creatures, playerLooks, mapObjects, powers, player, tpc, camera, scene, renderer, keybinds, getMp: () => mp, panel });

// ---------- Desempenho (F3): medidas e qualidade gráfica deste computador ----------
const perf = createPerfPanel({ renderer, gfx, keybinds, presets: PRESETS.filter((p) => p !== 'Personalizado'), getNet: () => mp?.netStats || null, mobile: MOBILE ? 'Equilibrado' : null });
// a escolha salva neste navegador vale por cima do config.json (que é de quem hospeda)
const gfxReady = Promise.resolve(panel.ready).then(() => perf.applySaved()).catch((e) => console.warn('[gráficos]', e));

// ---------- Loop ----------
const clock = new THREE.Clock();
let time = 0;
const _aimV = new THREE.Vector3();

function frame() {
  perf.frame();
  perf.cpuBegin();
  const dtReal = Math.min(clock.getDelta(), 1 / 20); // evita saltos após travadas/aba em segundo plano
  // cutscene tocando (ou editor de cutscenes aberto): ela manda no tempo, no teclado e na câmera
  const cut = cutscenes.begin(dtReal), inCut = cutscenes.active;
  // multiplayer: o servidor manda no tempo do jogo; a câmera lenta vale só para a cena e os efeitos
  let dt = inCut && !MP ? cut.dt : dtReal * combat.step(dtReal); // parada de impacto dos golpes
  const cdt = inCut ? cut.dt : dt;
  // multiplayer: o input vira mensagem para o servidor (e o corpo é previsto com os mesmos valores)
  let input = keyboard.read(), yaw = tpc.yaw;
  if (inCut) input = { ...cutscenes.neutral };
  const frozen = cutscenes.freeze; // o mundo para durante a cena (opção dela; só no solo)
  input.aim = Math.asin(Math.max(-1, Math.min(1, camera.getWorldDirection(_aimV).y))); // elevação da mira (arremesso)
  if (mp) ({ dt, input, yaw } = mp.beginFrame(dt, input, yaw));
  time += dt;

  if (!frozen) {
    player.update(dt, input, yaw);
    dummy.update(dt);
    rival?.update(dt);
    combat.update(dt);
    bosses.update(dt);
    if (kheigars) kheigars.update(dt); else khView.update(dt);
    if (bandits) bandits.update(dt); else bdView.update(dt, banditList());
    gameSkins.update(dt);
    creatures.update(dt);
  }
  // equipamentos de treino: balançam também nas cenas (quem bate neles é o ator)
  training.update(frozen ? cdt : dt);
  for (const u of training.units.values()) animateTraining(mapObjects.groupOf(u.id), u, training.settings);
  cutscenes.update(cdt); // atores, efeitos e clima da cena
  const focus = cutscenes.focus || player.position; // centro do que é desenhado em volta (sombra, folhas, poeira)
  wind.update(dt);
  if (!MP && !frozen) werewolf.update(dt, player.position, me.alive); // multiplayer: mp.endFrame desenha o do servidor
  {
    const t = windstorm.settings.target;
    const at = t === 'jogador' ? player.position : t === 'lobisomem' && wolfLife.alive ? werewolf.state.position : null;
    windstorm.update(dt, at, t === 'lobisomem' ? 0.75 + 0.25 * (werewolf.state.moving || 0) : 1);
  }
  destruction.update(dt);
  mapObjects.update(dt);
  mixers.forEach((mx) => mx.update(dt));
  mp?.endFrame(dt); // corrige o próprio corpo e move os outros jogadores
  // perto de um boss a câmera se afasta (a luta cabe na tela)
  {
    const nb = bossSource.nearest(player.position, 80);
    const pull = !nb ? 0 : nb.creature ? nb.creature.def.boss.cameraPull : nb.kheigar ? khSettings.cameraPull : nb.bandit ? 1.5 : bosses.settings.cameraPull;
    tpc.extraDistance = (tpc.extraDistance || 0) + (pull - (tpc.extraDistance || 0)) * (1 - Math.exp(-2 * dt));
  }
  tpc.fovBoost = player.dashT > 0 && !player.grounded ? 1 : 0; // dash no ar: campo de visão maior
  tpc.update(dt, player.object.position);
  // Tremor: vento global + vento local do lobisomem sentido pelo jogador
  cutscenes.camera(cdt); // a câmera da cena entra no lugar da do jogo
  shake.update(cdt, inCut ? 0 : wind.current + wind.gustAt(player.position)); // depois da câmera

  const push = 1 - THREE.MathUtils.clamp(player.heightAboveGround / 0.8, 0, 1);
  grass.update(time, player.position, push);
  leaves.update(dt, focus);

  // Dia e noite: sol/lua, céu, luzes, neblina
  dayNight.update(dt);
  const ds = dayNight.state;
  grass.setSun(ds.lightDir);
  leaves.setSun(ds.lightDir);
  sky.uniforms.uTime.value = time;
  setVillageNight(ds.night);
  setMapNight(ds.night);
  // neblina se afasta com a altura da câmera (voando alto dá para ver longe)
  const camAlt = Math.max(0, camera.position.y - terrainHeight(camera.position.x, camera.position.z));
  scene.fog.near = 90 + camAlt * 1.5;
  scene.fog.far = 520 + camAlt * 4;
  if (inCut) cutscenes.rt.applyFog(scene.fog);
  mountains.update(ds, sky.uniforms, scene.fog);
  lakes.update(dt, ds, sky.uniforms);
  dust.setSun(ds.lightDir);
  dust.update(dt, { center: focus, camera, renderer });
  powers.update(cdt, renderer);
  if (!me.alive) powerUp.clear(player); // morreu: perde a carga e o buff
  powerUp.update(cdt);
  if (!MP && !me.alive && player.form) forms.set(player, null); // morreu: volta ao normal
  forms.update(cdt);
  playerLooks.update(cdt); // modelo importado dos jogadores (depois do corpo e da forma)
  drawDist.update(dt);
  houseProxies.update();
  puHud.update();
  applyEffects(progress.state, progress.settings, { life: me, fighter: playerFighter, character: player });
  progressUI.update();
  powersUI.update(dt);
  quests.update(dt);
  shop.update(dt);
  worldEvents?.update(dt);
  questGuide.update(dt);
  touch?.update();
  health.applyMax();
  if (!frozen) health.update(dt);
  hud.update(dt);
  bossHud.update(dt);
  cutscenes.late(dt); // faixas, textos e tela escura
  const npcCtx = { playerPos: player.position, werewolfPos: wolfLife.alive ? werewolf.state.position : null, dayState: ds, windStrength: wind.current, destroyed: destruction.settings.destroyed, camera };
  if (frozen) { /* aldeões e animais parados */ } else if (!MP) {
    animals.update(dt, { werewolfPos: werewolf.state.position, windStrength: wind.current, time });
    npcs.update(dt, npcCtx);
  } else npcs.interact(dt, npcCtx); // conversa e nomes (a simulação é do servidor)

  // Luz direcional (sol ou lua) acompanha o jogador para a sombra ficar nítida por perto
  // (alvo no chão embaixo do jogador: voando alto, a sombra continua no chão)
  sun.target.position.set(focus.x, terrainHeight(focus.x, focus.z), focus.z);
  sun.position.copy(sun.target.position).addScaledVector(ds.lightDir, 80);

  clouds.update(dt, camera, renderer, ds);
  finishAllRigs(); // joelhos/cotovelos/quadril depois de tudo que mexe nos bonecos (poderes, formas...)
  perf.cpuEnd();
  const culled = cullFar();
  gfx.render(ds.sunDir, THREE.MathUtils.smoothstep(ds.sunDir.y, -0.02, 0.08));
  for (const o of culled) o.visible = true;
  culled.length = 0;
  requestAnimationFrame(frame);
}
// NPCs, bandidos e animais longe da câmera não são desenhados (cada boneco são ~30 peças;
// a 160 m+ quase não aparecem). Só esconde durante o desenho: a lógica continua igual.
const CULL_DIST = 160, culledList = [];
function cullFar() {
  const c = camera.position, d2 = CULL_DIST * CULL_DIST;
  for (const grp of [npcs.group, animals.group]) {
    if (!grp) continue;
    for (const o of grp.children) {
      if (!o.visible) continue;
      const dx = o.position.x - c.x, dz = o.position.z - c.z;
      if (dx * dx + dz * dz > d2) { o.visible = false; culledList.push(o); }
    }
  }
  return culledList;
}
// Aquece os shaders antes do 1º quadro (efeitos dos poderes, destroços das casas...):
// sem isso a GPU compila no meio do jogo, na primeira vez que cada efeito aparece (travada).
await loading.step('Preparando os efeitos dos poderes...', 0.74);
// a qualidade escolhida entra ANTES de preparar os shaders (luzes e sombras diferentes = shaders diferentes)
await Promise.race([gfxReady, new Promise((r) => setTimeout(r, 6000))]);
try { powers.warmup({ onStep: () => gfx.compile() }); } catch (e) { console.warn("[aquecimento]", e); }
await loading.step('Preparando o Power Up e os chefes...', 0.86);
try {
  powerUp.warmup({ onStep: () => gfx.compile() });
  bosses.warmup(() => gfx.compile());
} catch (e) { console.warn("[aquecimento]", e); }
await loading.step('Últimos ajustes...', 0.95);
try {
  forms.warmup(scene, () => gfx.compile());
  gfx.compile();
} catch (e) { console.warn("[aquecimento]", e); }
shake.kick = 0; // nada do aquecimento treme a tela ao entrar
// explosões (Power Up, chefes) e partículas que os aquecimentos deixaram lá longe acabam aqui
for (let i = 0; i < 60 && powers.explosions.settings.count > 0; i++) powers.explosions.update(0.5);
powers.fx.clearParticles?.();
wind.blasts.length = 0; wind.boost = 0; // ondas de vento do aquecimento não chegam no mundo

// modelos 3D (jogador, NPCs, chefes, objetos do mapa) que ainda estão chegando: espera e prepara na
// placa de vídeo antes de entrar (senão cada um trava o jogo na primeira vez que aparece)
if (modelsPending()) {
  await loading.step('Carregando os modelos...', 0.97);
  await modelsIdle(15000);
}
await loading.step('Últimos ajustes...', 0.99);
try {
  const sunD = dayNight.state?.sunDir || new THREE.Vector3(0, 1, 0);
  gfx.warmAll(sunD);
  // reflexo de cada lago: desenha uma vez agora (senão o jogo trava quando o primeiro lago aparece)
  const cp = camera.position.clone(), cq = camera.quaternion.clone();
  for (const l of lakes.lakes) {
    camera.position.set(l.x + l.r + 12, l.level + 6, l.z); camera.lookAt(l.x, l.level, l.z); camera.updateMatrixWorld();
    for (let i = 0; i < 2; i++) { if (dayNight.state) lakes.update(0, dayNight.state, sky.uniforms); gfx.render(sunD, 1); }
  }
  camera.position.copy(cp); camera.quaternion.copy(cq); camera.updateMatrixWorld();
} catch (e) { console.warn("[aquecimento]", e); }

requestAnimationFrame(frame);
// alguns quadros de verdade atrás da tela de carregamento (sombras, nuvens, texturas sobem para a placa)
await loading.step('Pronto!', 1);
await new Promise((r) => setTimeout(r, 250));
loading.done();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  gfx.resize();
  lakes.resize();
});
// Acesso para depuração no console
window.__game = { shop, bandits, bdView, training, rival, questGuide, cutscenes, frame, kheigars, khView, perf, player, playerLooks, mapObjects, tpc, fxScene, wind, shake, leaves, grass, werewolf, colliders, scene, destruction, village, renderer, camera, dayNight, clouds, gfx, sky, mountains, npcs, lakes, animals, dust, powers, powerUp, forms, progress, progressUI, quests, skillTree, powersUI, bosses, me, playerFighter, health, hud, windstorm, combat, dummy, keybinds, keyguide, creatures, editor, get mp() { return mp; } };
