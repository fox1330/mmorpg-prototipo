import { sight } from './look/sight.js';
import './fast-math.js';
import * as THREE from 'three';
import { finishAllRigs } from './anim/gait.js';
import { createSky } from './sky.js';
import { createGround, createRocks, terrainHeight, fillTerrainIdle, LAKES } from './terrain.js';
import { createLakes } from './lakes.js';
import { createDust } from './dust.js';
import { createAnimals, PENS } from './animals.js';
import { createGrass } from './grass.js';
import { Player, AIR_DASH } from './player.js';
import { Keyboard, ThirdPersonCamera } from './controls.js';
import { isTouchDevice, createTouchControls, TOUCH_DEFAULTS } from './input/touch.js';
import { createTrees } from './trees.js';
import { wind } from './wind.js';
import { createCityLife } from './world/city-life.js';
import { createDevPanel } from './devpanel.js';
import { ScreenShake } from './shake.js';
import { createLeafParticles } from './leafParticles.js';
import { createWerewolf } from './werewolf.js';
import { WEREWOLF_ENABLED } from './werewolf-switch.js';
import { createVillage, VILLAGE, setVillageNight, setVillageLampLights } from './village.js';
import { createDayNight } from './daynight.js';
import { createClouds } from './clouds.js';
import { createGraphics } from './graphics.js';
import { createDrawDistance } from './drawdist.js';
import { batchStatic, createHouseProxies } from './batch.js';
import { createMountains } from './mountains.js';
import { createNPCs } from './npcs.js';
import { createDestruction } from './destruction.js';
import { loadModel, modelHooks, enableDropImport, pickFiles, modelsPending, modelsIdle } from './models.js';
import { createPowerSystem } from './powers/index.js';
import { linkCreaturePowers, mirrorCreaturePowers } from './creatures/powers.js';
import { registerAllPowers } from './powers/all.js';
import { applyCustomPowers, registerElements } from './powers/custom/index.js';
import { createPowerUp, createPowerUpHud } from './powers/powerup.js';
import { PROGRESS_DEFAULTS, xpToNext, newProgress, addXp, addLevels, spend, refund, applyEffects, packProgress, unpackProgress } from './progress.js';
import { createProgressUI } from './ui/progress-ui.js';
import { createPressUI } from './combat/press-ui.js';
import { lazyMatrix } from './look/lazy-matrix.js';
import { CITY, cityDeep } from './terrain.js';
import { createHudTheme } from './ui/hud-theme.js';
import { activeObjectives } from './quests/core.js';
import { createSkillTreeUI } from './ui/skilltree-ui.js';
import { createPowerBag } from './ui/power-bag.js';
import { createLoadout, LOADOUT_DEFAULTS } from './powers/loadout.js';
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
import { createCreatureViewKit, loadCreatureAssets } from './creatures/view.js';
import { createEditor } from './editor/index.js';
import { httpBaseOf } from './net/client.js';
import { createHealth } from './health.js';
import { createDeathFX } from './deathfx.js';
import { createHUD } from './hud.js';
import { createWindstorm } from './windstorm.js';
import { keybinds } from './input/keybinds.js';
import { options } from './settings/options.js';
import { createCombat } from './combat/index.js';
import { createDummy } from './combat/dummy.js';
import { comboList, WEAPONS, createWeaponHolder } from './combat/weapons.js';
import { createKeyGuide } from './ui/keyguide.js';
import { createWhiteGuard } from './look/white-guard.js';
import { createPerfPanel } from './ui/perf.js';
import { watchGL } from './ui/gl-watch.js';
import { buildWorldLayout } from './world/layout.js';
import { dummySettings } from './combat/dummy.js';
import { openLobby } from './ui/lobby.js';
import { showLoading } from './ui/loading.js';
import { menu } from './ui/menu/index.js';
import { skipFrame } from './settings/quality.js';
import { createMultiplayer } from './net/mp-game.js';
import { createInteriors } from './world/interiors.js';
import { setTerrain, onTerrain, grassNear } from './world/terrain-edits.js';
import { inShield, noPowersAt, shieldTouch } from './world/shield.js';
import { createShieldFX } from './world/shield-fx.js';
import { ECONOMY, addMoney } from './economy/index.js';
import { rivalStage } from './quests/core.js';
import { createQuestGame } from './quests/game.js';
import { createQuestGuide } from './quests/guide.js';
import { bindQuestActions } from './quests/actions.js';
import { setKeybinds, setTextVars } from './ui/keytext.js';
import { ensureCharacter, peekCharacter } from './character/index.js';
import { normalizePowerData } from './powers/custom/defaults.js';
import { elementInfo } from './powers/elements.js';
import { createCutscenes } from './cutscene/index.js';
import { createCutsceneAudio } from './cutscene/sound.js';
import { createPlayerLooks } from './playerdef/index.js';
import { PLAYER_TUNE } from './playerdef/tune.js';
import { createTrainingSim } from './training/sim.js';
import { createRival } from './training/rival.js';
import { animateTraining } from './training/view.js';
import { createCavesView } from './world/caves-view.js';
import { createTrainingCenter, DUEL_SETTINGS } from './training/center-sim.js';
import { GYM, MACHINES } from './training/gym.js';
import { createGymView } from './training/gym-view.js';
import { createGymUI } from './training/gym-ui.js';
import { buildCenterPanel } from './training/panel.js';
import { createExplore, EXPLORE } from './explore/sim.js';
import { createExploreView } from './explore/view.js';
import { buildExplorePanel } from './explore/panel.js';
import { createTrails, trailMask, maskRects } from './world/trails.js';
import { CHEST_TIERS, TRIALS } from './world/wilds.js';
import { DOJO_F, HALL } from './world/dojo.js';
import { groundPatches } from './map/defaults.js';
import { createMapObjects, setMapNight, setLookTime } from './map/index.js';
import { installHaze } from './look/haze.js';
import { installSteadyShaders } from './look/steady.js';
import { createEnvLight } from './look/env-light.js';
import { createWet } from './look/wet.js';
import { createRigBatch } from './look/rig-batch.js';
import { createSkyline } from './look/skyline.js';
import { instanceProps } from './look/props.js';
import { CARVE_READONLY } from './map/carve.js';
import { createModelSkin } from './modelskin/skin.js';
import { createGameSkins } from './modelskin/world.js';
import { gameModels } from './modelskin/game.js';
import { summonFor } from './summon.js';
import { createShopGame } from './shop/index.js';
import { buildShopPanel, COMMERCE_SPOT } from './shop/panel.js';
import { SHOP_SETTINGS } from './shop/items.js';
import { createWardrobe } from './wardrobe/index.js';
import { buildWardrobePanel } from './wardrobe/panel.js';
import { WARDROBE, PRICES as CLOTHES_PRICES, COLORS as CLOTHES_COLORS } from './wardrobe/items.js';
import { CLOTH } from './wardrobe/cloth.js';
import { createBandits, banditSettings, banditTypes } from './bandits/index.js';
import { createBanditView } from './bandits/view.js';
import { buildBanditPanel, BANDIT_PLACES } from './bandits/panel.js';

// ---------- Tela inicial: sozinho ou multiplayer ----------
// Personagem (src/character/): criação na primeira vez (nome, aparência e a roleta do elemento),
// antes de entrar no jogo ou na sala (no multiplayer o jogador não fica parado no mundo enquanto cria)
// elementos criados no editor entram antes: sem eles o personagem salvo com um deles viraria outro elemento
await fetch('assets/powers/powers.json', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) }).then((r) => (r.ok ? r.json() : null)).then((d) => d && registerElements(normalizePowerData(d).elements)).catch(() => {});
let charReady = null;
const getCharacter = () => (charReady ||= ensureCharacter({ name: (() => { try { return JSON.parse(localStorage.getItem('mmorpg.lobby'))?.name || ''; } catch { return ''; } })() }));
const session = await openLobby({ beforeEnter: getCharacter, peek: peekCharacter });
const MP = session.mode === 'mp';
const character = await getCharacter();
const myChar = character.char; // null: criação desligada no painel

// ---------- Tela de carregamento (src/ui/loading.js) ----------
// O que vem do servidor espera até o jogo estar montado (net.resume, em Multiplayer)
if (MP) session.net.pause?.();
const loading = showLoading(); performance.mark('ld0');
await loading.step('Preparando a tela...', 0.05);
// daqui até o aquecimento o navegador fica ocupado de uma vez só: a barra anda sozinha (animação da placa de vídeo)
await loading.toward(0.7, 8);

// ---------- Renderer / cena ----------
// high-performance: em PCs com duas placas (integrada + dedicada), pede a dedicada ao navegador
// antisserrilhado: feito no alvo do mundo (graphics.js), não na tela (seria pago duas vezes)
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const glWatch = watchGL(renderer); // causa das travadas (tela F3)
renderer.debug.checkShaderErrors = /[?&]shaders/.test(location.search); // perguntar os avisos de cada shader fazia a página esperar a placa (?shaders=1 no endereço mostra os erros)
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

installHaze(); installSteadyShaders();
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8cdf0, 60, 900);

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
// luz ambiente e reflexos tirados do céu (existe desde o começo: entrar depois recompilaria os shaders)
const envLight = createEnvLight({ renderer, scene, sky });
dayNight.update(0); envLight.update(0, dayNight.state, dayNight.settings.time);
const skyline = createSkyline();
scene.add(skyline.mesh);

// ---------- Mundo ----------
// o mapa vem primeiro: o terreno mudado no editor precisa estar pronto antes de montar o chão, as árvores e a vila
const mapData = await fetch((MP ? httpBaseOf(session.net.url) + '/' : '') + 'assets/map/map.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
setTerrain(mapData?.terrain);
const ground = createGround();
scene.add(ground);

// Montanhas no horizonte
const mountains = createMountains();
scene.add(mountains.mesh);

// Vilarejo, pedras e árvores (montagem fixa, igual à do servidor: src/world/layout.js)
const layout = buildWorldLayout();
const { village, villageArea, rocks, trees } = layout;
scene.add(village.group, rocks.group, trees.group);
const villageProps = instanceProps(village.props);
scene.add(villageProps);

const grass = createGrass();
grass.setSun(sunDir);
grass.setLight(sun, renderer);
grass.setMask(trailMask());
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

// ---------- Lobisomem (desligado em src/werewolf-switch.js) ----------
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
  attrs: () => ({ str: health.settings.werewolfStr, res: health.settings.werewolfRes, tech: health.settings.werewolfTech }), // Força e Resistência (combat/poise.js)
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
if (!WEREWOLF_ENABLED) health.unregister(wolfLife); // desligado: não é um ser vivo do mundo (barra de vida, alvo, sucção...)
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
const powerAudio = createCutsceneAudio({ base: () => powerBase, channel: 'powers' });
function powerSound(src, { volume = 1, pitch = 1, pos = null, dur = 2 } = {}) {
  const d = pos ? camera.position.distanceTo(pos) : 0, v = volume / (1 + (d / 25) ** 2);
  if (v > 0.01) return powerAudio.play(src, { volume: v, pitch, dur });
}

// Poderes (modulares: cada poder é um arquivo em src/powers/)
const powers = createPowerSystem({
  scene: fxScene, worldScene: scene, camera, player,
  world: {
    npcs, animals, destruction, werewolf, grass, shake, colliders, health, playerLife: me,
    isBusy: () => menu.isOpen || !!shop?.wardrobe?.isOpen || !!npcs.talking || progressUI.open || powersUI?.open || powerBag?.open || !!cutscenes?.active || gymBusy(),
    onNoEssence: (reason) => (reason === 'shield' ? shieldWarn() : reason === 'sealed' ? sealWarn() : hud.noEssence(reason)),
    onSealed: () => sealWarn(),
    onShielded: () => shieldWarn(),
    setStorm: (k) => dayNight.setStorm(k), // céu de tempestade (Tornado)
    focus: (out) => tpc.lockCenter(out), // alvo travado: os poderes vão nele
    playSound: (src, o) => powerSound(src, o), // sons dos eventos do editor de poderes
    get assetBase() { return powerBase; },
    targets: () => {
      const out = [];
      for (const e of health.entities) if (e !== me && e.alive && !e.safe && e.active()) out.push(e.pos);
      return out;
    },
  },
});
registerAllPowers(powers);
// Torre Áurea (src/world/shield.js): campo de força contra golpes de fora; lá dentro ninguém ataca
const shieldFx = createShieldFX({ scene: fxScene, onHit: (p, r) => { powers.fx.sparkBurst(new THREE.Vector3(p.x, p.y, p.z), Math.round(6 + r * 2), 7, 0.4); shake.impulse(Math.min(0.5, r * 0.05) / (1 + camera.position.distanceToSquared(p) * 0.002)); } });
let shieldWarnT = -1e9;
let sealWarnT = -1e9;
function sealWarn() { // esmagado pela gravidade: sem poderes (combat/press.js)
  if (performance.now() - sealWarnT < 2500) return;
  sealWarnT = performance.now();
  quests.ui.toast?.('Poderes bloqueados', 'A gravidade não deixa você usar poderes. Resista para se livrar!');
}
function shieldWarn() {
  shieldFx.pulse(0.6);
  if (performance.now() - shieldWarnT < 2500) return;
  shieldWarnT = performance.now();
  if (!inShield(player.position)) { quests.ui.toast?.('Sala de Combate', 'Aqui só valem os golpes: nada de poderes.'); return; }
  quests.ui.toast?.('Torre Áurea: zona protegida', 'Aqui dentro ninguém usa poderes nem ataca.');
}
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
  isBusy: () => menu.isOpen || !!shop?.wardrobe?.isOpen || !!npcs.talking || keyguide.open || progressUI.open || powersUI?.open || powerBag?.open || !!cutscenes?.active || gymBusy(),
  authority: !MP, // multiplayer: o servidor decide acertos e dano
});
// arremessado bateu numa casa: ela sofre dano (e pode quebrar)
// rachadura de quem bate na parede: do tamanho da parede; tronco e poste não racham (só lascas)
combat.view.surfaceSpan = (x, y, z) => {
  let best = null, bd = 0.9;
  for (const c of colliders) {
    if (c === player.selfCollider || Math.abs(c.x - x) > 60 || Math.abs(c.z - z) > 60 || (c.hh != null && y < (c._top ?? 1e9) - c.hh - 0.3) || y > (c._top ?? 1e9) + 0.5) continue;
    if (c.type === 'box') {
      const s = Math.sin(c.rot || 0), k = Math.cos(c.rot || 0), dx = x - c.x, dz = z - c.z, ax = Math.abs(dx * k - dz * s), az = Math.abs(dx * s + dz * k), d = Math.max(ax - c.hx, az - c.hz);
      if (d < bd) { bd = d; best = Math.min(d === ax - c.hx ? c.hz - az : c.hx - ax, 3); }
    } else if (c.r) { const d = Math.hypot(c.x - x, c.z - z) - c.r; if (d < bd) { bd = d; best = c.r < 2.5 ? 0 : c.r * 0.4; } }
  }
  return best == null ? 1.2 : Math.max(0, best);
};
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
combat.on('pacified', (f) => { if (f === playerFighter) shieldWarn(); });
if (!MP) combat.setPlayer(playerFighter); // no multiplayer o módulo de rede liga (manda os comandos)
// boneco de treino perto do início
// solo: boneco local. Multiplayer: o boneco vive no servidor (aqui só as configurações e botões)
let mp = null, gym = null; // gym: Centro de Treino (criado mais abaixo)
const gymBusy = () => !!gym?.busy;
let editor = null;
let cutscenes = null; // src/cutscene/ (criado mais abaixo)
const dummy = MP
  ? { settings: dummySettings(), get life() { return mp?.dummyProxy.life || null; }, bringTo() { mp?.dummyProxy.bringTo(); }, update() {} }
  : createDummy({ scene, colliders, health, combat, position: { x: playerSpawn.x + 3, z: playerSpawn.z + 7 }, enemy: () => playerFighter });
werewolf.onAttack = (dmg, dx, dz) => {
  if (!me.alive) return;
  if (health.guarded(me, wolfLife, dmg)) return; // Campo Astral
  dmg *= health.might(wolfLife);
  health.damage(me, dmg);
  if (me.alive && playerFighter.staggers(dmg, wolfLife)) playerFighter.hurt({ stun: 0.35 }, dx * 7, dz * 7, null);
  shake.impulse(0.5);
};
// ---------- Bosses (src/bosses/): solo simula aqui; multiplayer o servidor simula e aqui só desenha ----------
const bossView = { fx: powers.fx, explode: powers.ctx.explode, blast: powers.ctx.blast, scorch: powers.ctx.scorch, shake, camera, fxScene, worldScene: scene, hud: null };
const bosses = createBossSystem({ scene, colliders, health, view: bossView, remote: MP,
  targets: () => (me.safe ? [] : [{ id: 'me', life: me, fighter: playerFighter, character: player }]) });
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
  onChange: (objects) => { training.sync(objects); rival?.sync(objects); { const p = groundPatches(objects).sort((a, b) => a.hx * a.hz - b.hx * b.hz); grass.setPatches(p.slice(0, 12)); maskRects(p.slice(12)); } } });
// destruição do mapa: poeira onde quebra; poderes e batidas cavam (multiplayer: quem cava é o servidor)
// (o mesmo sistema da poeira das casas do vilarejo; nuvem do tamanho do que caiu, maior nas explosões)
const _bc = new THREE.Vector3(), _bs = new THREE.Vector3();
mapObjects.hooks.onBreak = (c, r, info) => {
  const mode = info?.mode | 0, cells = (info?.removed?.length || 0) + (info?.loose?.length || 0);
  const w = Math.max(r * 2, Math.cbrt(Math.max(1, cells)) * 1.3) * (mode === 3 ? 1.35 : 1);
  dust.burst(_bc.set(c.x, c.y, c.z), _bs.set(w, Math.max(r * 1.6, w * 0.8), w), mode === 1 ? 0.45 : mode === 3 ? 1.6 : 1, info?.vel);
};
// vida da cidade: trânsito, pedestres, pombos, vapor e luz dos postes (só visual)
const cityLife = createCityLife({ scene, mapObjects, colliders, fx: powers.fx, dust });
{ const hit = mapObjects.hit, brk = mapObjects.hooks.onBreak; mapObjects.hit = (c, r, o) => { if (o?.dir && o.coneCos > -1.5) { const w = shieldTouch(c, r); if (w && ((w.x - c.x) * o.dir.x + (w.z - c.z) * o.dir.z) / (Math.hypot(w.x - c.x, w.z - c.z) || 1) > o.coneCos - 0.15) shieldFx.touch(c, r); } else shieldFx.touch(c, r); cityLife.blast(c, r); return hit(c, r, o); }; mapObjects.hooks.onBreak = (c, r, info) => { cityLife.blast(c, r); brk(c, r, info); }; }
// campo de força da torre: sucção (tornado, buraco negro) e golpes que caem nele também acendem
mapObjects.shield = (c, r) => shieldFx.touch(c, r);
for (const k of ['rip', 'eat']) { const f = mapObjects[k]; mapObjects[k] = (c, r, o) => { shieldFx.touch(c, r * 0.8); return f(c, r, o); }; }
{ const f = mapObjects.spray; mapObjects.spray = (c, r, k) => (inShield(c, 0.3) ? null : f(c, r, k)); }
mapObjects.debris.hooks.onLand = (x, y, z, size) => dust.puff(x, y, z, size);
// dentro dos prédios: câmera, luz e elevador
const caves = createCavesView({ scene, groundMat: ground.userData.skinMat }); sight.setup({ colliders, caves }); // cavernas (src/world/relief.js, caves-view.js)
createTrails({ scene }); // trilhas de terra (src/world/wilds.js)
const interiors = createInteriors({ caves, hemi, sun, day: () => dayNight.state.day, mapObjects, colliders, tpc, player, go: MP ? (id, f) => mp?.cmd({ t: 'lift', id, f }) : null, busy: () => !!shop?.wardrobe?.isOpen || !!npcs.talking || !!npcs.nearest || !me.alive });
// reflexo dos lagos: o que está longe do lago não é desenhado de novo no espelho (pesava muito olhando a vila)
lakes.cullInReflection.push(npcs.group, animals.group, village.group, rocks.group, trees.group, mapObjects.root);
if (MP) mapObjects.carver.setRemote(true);
powers.ctx.world.mapCarve = mapObjects;
// arremesso: forte atravessa destruindo (player.js plow); fraco só racha a superfície (combat/crash.js)
if (!MP && mapData) mapObjects.set(mapData);
onTerrain((r) => { if (!r.live) mapObjects.reseat(r); });
playerLooks.attach(player, { isDead: () => !me.alive, character: () => myChar, characterSettings: () => character.settings });
// solo: lê da pasta do jogo (multiplayer: vem do servidor ao entrar)
if (!MP) fetch('assets/creatures/player.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => playerLooks.set(d));
const creatureView = createCreatureViewKit({ scene, fx: powers.fx, shake, base: () => assetBase, debug: () => creatures.settings.debug,
  onBossTitle: (name, c) => bossHud.title(name.toUpperCase(), c.def.boss.title ? c.def.name : 'boss', 3.5) });
const creatures = createCreatureSystem({ colliders, health, view: creatureView, remote: MP,
  targets: () => (me.safe ? [] : [{ id: 'me', life: me, fighter: playerFighter, character: player }]) });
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
const bossHud = createBossHud({ bosses: bossSource, getPos: () => player.position, health });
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
  play: (id) => { for (const b of bosses.list) if (b.life.alive) b.force(id); }, // testar um ataque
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
  if (!powers.settings.enabled || !me.alive || npcs.talking || keyguide.open || progressUI.open || powerBag.open || player.action) return;
  // liberado pela árvore de habilidades (nó com grants 'ability:powerUp')
  if (!player.canSkill('powerUp')) { quests.ui.toast?.('Power Up bloqueado', 'Aprenda o Power Up na árvore de habilidades (K).'); return; }
  if (noPowersAt(player.position)) { shieldWarn(); return; }
  if (me.press?.seal) { sealWarn(); return; }
  powerUp.start(player, { element: powers.settings.element });
  if (!MP) quests.action('powerup');
});
keybinds.onUp('powers.powerup', () => { if (powerUp.chargeOf(player)) powerUp.release(player); });

// ---------- Boss Kheigar (src/bosses/kheigar.js): lutador tigre de fogo. Solo simula aqui; no multiplayer o servidor ----------
const khSettings = { ...kheigarSettings(), cameraPull: 3 };
const khView = createKheigarView({ powers, shake: (a, p) => powers.ctx.shake(a, p), hud: bossHud, settings: khSettings, scene: fxScene, me: player });
// modelos importados das criaturas do jogo (editor F4 → Criaturas do jogo)
const gameSkins = createGameSkins({ animals, werewolf, bosses, khView, base: () => assetBase });
const khEvent = (ev, body) => {
  khView.event(ev, body);
  if (!MP && ev.e === 'die' && ev.to?.includes('me')) progress.actions.xp(ev.xp);
};
const kheigars = MP ? null : createKheigars({
  scene, colliders, health, combat, forms, dive, settings: khSettings, view: khView,
  targets: () => (me.safe ? [] : [{ id: 'me', life: me, fighter: playerFighter, character: player }]),
  castPower: (k, id, aim, dir) => !!powers.castRemote(id, { caster: k.character, casterLife: k.life, aim, dir, scale: powers.scaleOf(k.character) }),
  powerUp: (k, on) => { if (on) powerUp.start(k.character, { element: 'fire' }); else if (powerUp.chargeOf(k.character)) powerUp.release(k.character); },
  scaleOf: (b) => powers.scaleOf(b),
  emit: (ev) => khEvent(ev, kheigars?.byNetId(ev.a)?.character),
});
// quem está preso na mão dele acompanha a mão desenhada
khView.heldBodies = (ch) => [player, ...(mp ? [...mp.remotes.values()].map((r) => r.ch) : [])].filter((b) => b !== ch && b.heldBy && b.position.distanceTo(ch.position) < 5).map((b) => b.object);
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
    play: (id) => { for (const k of kheigars.list) if (k.life.alive) k.director.play(id); }, // testar um ataque
  },
};
keybinds.doc('Mundo', 'Conversar com aldeão / próxima fala', ['KeyE']);
keybinds.doc('Interface', 'Painel de desenvolvimento', ['Backquote']);
// guia de teclas (H): mostra também as sequências de cada arma
const SEQ = { light: '<kbd class="l">Esq</kbd>', heavy: '<kbd class="h">Dir</kbd>', run: '<kbd>Shift</kbd>+' };
const keyguide = createKeyGuide({
  keybinds,
  sections: () => Object.values(WEAPONS).filter((w) => !w.npc).map((w) => ({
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
  reset: () => { const { money, element, clothes, wear } = progress.state; Object.assign(progress.state, newProgress()); Object.assign(progress.state, { money, element, clothes, wear }); saveProgress(); },
};
// ---------- Quests (src/quests/): aldeões dão quests com recompensa; dados em assets/quests/quests.json ----------
// solo: conta aqui e salva neste navegador. Multiplayer: o servidor conta e dá a recompensa.
const quests = createQuestGame({ MP, health, me, player, progress, saveProgress, npcs, scene,
  panel: { post: (...a) => panel.post(...a) },
  // objetivo com criaturas para invocar (editor de quests). No multiplayer quem invoca é o servidor
  onSpawn: (s) => summonFor(s, { pos: player.position, facing: player.facing }, { creatures, bosses, kheigars, werewolf, wolfLife, health }) });
// ---------- Centro de Treino (src/training/): aparelhos de Resistência e a Mestra Kaede (Agilidade), no subsolo da torre ----------
const onGym = (ev) => { if (ev.e === 'gain') gym.gain(ev.a, ev.n, ev.v); else if (ev.e === 'duel') gym.duelState(ev); };
const center = MP ? null : createTrainingCenter({ scene, colliders, health, combat, xpSettings: progress.settings,
  who: () => ({ fighter: playerFighter, progress: progress.state }), onProgress: saveProgress, emit: onGym });
const gymSend = (c) => (center ? center.command('me', { t: 'gym', ...c }) : mp?.cmd({ t: 'gym', ...c }));
const gymView = createGymView({ scene });
gym = createGymUI({ player, getState: () => progress.state, shake: (k) => shake.impulse(k), canAct: () => me.alive && !uiBusy() && !menu.isOpen && !player.action,
  actions: { start: (m) => gymSend({ a: 'start', m }), wave: (n, q) => gymSend({ a: 'wave', n, q }), stop: () => gymSend({ a: 'stop' }), duel: () => gymSend({ a: 'duel' }) } });
// ---------- Exploração (src/explore/): lugares para descobrir, baús e corridas de anéis (dados em src/world/wilds.js) ----------
const explore = MP ? null : createExplore({ xpSettings: progress.settings, emit: (ev) => exploreView.event(ev), onProgress: saveProgress, onQuests: () => quests.save(),
  players: () => [{ id: 'me', pos: player.position, life: me, progress: progress.state, quests: quests.state }] });
const exploreView = createExploreView({ scene, player, done: () => quests.state?.done, shake: (k) => shake.impulse(k), canAct: () => me.alive && !uiBusy() && !menu.isOpen && !gym.near,
  send: (c) => (explore ? explore.command({ id: 'me', pos: player.position, life: me, progress: progress.state, quests: quests.state }, c) : mp?.cmd({ t: 'explore', ...c })) });
// ---------- Comércio (src/shop/): vendedores da cidade, bolsa (B) e item rápido (U) ----------
// depois das quests: a conversa do vendedor começa oferecendo as mercadorias
const shop = createShopGame({ MP, npcs, progress, saveProgress, health, me, powers, keybinds,
  canAct: () => me.alive && !cutscenes?.active && !editor?.isOpen });
shop.spot = COMMERCE_SPOT;
// ---------- Roupas (src/wardrobe/): loja do Ateliê Noar, guarda-roupa (N), manequins e capas que balançam ----------
const wardrobe = createWardrobe({ MP, char: () => myChar, progress, saveProgress, player, playerLooks, tpc, camera, renderer, scene, colliders, mapObjects, me, keybinds,
  portrait: () => hudTheme.setCharacter(myChar, character.settings), toast: (a, ok) => shop.ui.toast(a, ok), canOpen: () => !uiBusy() && !menu.isOpen, busy: () => !!npcs.talking || !!cutscenes?.active || !!editor?.isOpen });
shop.wardrobe = wardrobe;
// ---------- Bandidos (src/bandits/): galpões da cidade e esconderijo a leste; mini chefes com poderes ----------
const bdSettings = banditSettings(), bdTypes = banditTypes();
const bdView = createBanditView({ camera, getPos: () => player.position, bossHud, toast: (a, b) => shop.ui.toast(b ? a + ' · ' + b : a, true), settings: bdSettings, types: bdTypes });
const bandits = MP ? null : createBandits({
  scene, colliders, health, combat, settings: bdSettings, types: bdTypes, view: bdView,
  targets: () => (me.safe ? [] : [{ id: 'me', life: me, fighter: playerFighter, character: player }]),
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
const pressUI = createPressUI({ life: me, settings: combat.settings }); // "RESISTA!" (combat/press.js)
const progressUI = createProgressUI({ getState: () => progress.state, settings: progress.settings, keybinds, getCombat: () => combat.settings,
  actions: { spend: (id) => progress.actions.spend(id) } });
// (visual da interface e minimapa: hudTheme, logo depois da árvore de habilidades)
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
// inventário de poderes (I): o jogador escolhe o poder e a evolução de cada tecla (src/powers/loadout.js)
const loadout = createLoadout({ powers, settings: { ...LOADOUT_DEFAULTS } });
const powerBag = createPowerBag({ powers, loadout, keybinds, canOpen: () => loadout.settings.enabled && !npcs.talking && !keyguide.open && !progressUI.open && !powersUI.open && !cutscenes?.active && !editor?.isOpen });
// ---------- Visual da interface: retrato, minimapa, mapa (M) e estilo (src/ui/hud-theme.js) ----------
let markT = -1, markList = [];
const mapMarks = () => {
  const now = performance.now();
  if (now - markT < 400) return markList;
  markT = now; markList = [];
  for (const n of npcs.list) { const m = npcs.hooks.mark?.(n); if (m && m !== '…') markList.push({ x: n.object.position.x, z: n.object.position.z, kind: m }); }
  for (const q of quests.defs) if (quests.state.active[q.id]) for (const i of activeObjectives(quests.state, q)) { const o = q.objectives[i]; if (o.type === 'goto') markList.push({ x: o.x, z: o.z, kind: 'goal' }); }
  markList.push(...exploreView.marks());
  for (const b of banditList()) if (b.life.alive) markList.push({ x: b.character.position.x, z: b.character.position.z, kind: 'foe' });
  if (mp) for (const r of mp.remotes.values()) if (r.tag && !r.bd) markList.push({ x: r.ch.position.x, z: r.ch.position.z, kind: 'player' });
  return markList;
};
const hudTheme = createHudTheme({ renderer, keybinds, getPos: () => player.position, getFacing: () => player.facing, getMarks: mapMarks, village, mapObjects, trees: trees.colliders });
hudTheme.setCharacter(myChar || { name: '', skin: '#f0c9a0', hair: 'curto', hairColor: '#4a2e1c', eyes: '#3b2414' }, character.settings);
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
  // conversa dos NPCs (src/dialogue/): quem é o jogador e se tem prédio quebrado por perto
  npcs.hooks.player = () => ({ name: myChar?.name || '', level: progress.state.level || 1, element: progress.state.element || '', quests: quests.state, hour: dayNight.settings.time });
  npcs.hooks.ruin = (p) => { for (const st of mapObjects.carver.states.values()) if (Math.hypot(st.o.x - p.x, st.o.z - p.z) < 40) return true; return false; };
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
  hooks: { learnable: () => powersUI.learnable, talking: () => !!npcs.talking, canInteract: () => !!npcs.nearest || interiors.near, openMenu: () => { if (!uiBusy()) menu.open(); } } }) : null;

// HUD do canto: vida, essência, level e o selo da arma um embaixo do outro (sem sobrepor)
{
  const vit = document.getElementById('vitals'), chip = document.getElementById('weaponchip');
  if (vit && chip) { Object.assign(chip.style, { position: 'static', width: 'fit-content', marginTop: '6px' }); vit.insertBefore(chip, vit.querySelector('.hint')); }
}

// distância de desenho: casas, pedras, aldeões e animais longe não são desenhados (PCs fracos)
const drawDist = createDrawDistance({ camera, groups: [village.group, rocks.group, npcs.group, animals.group].filter(Boolean) });
// rua molhada: espelho no chão da cidade
const wet = createWet({ renderer, scene, sky, hide: [grass.mesh, leaves.mesh, ground], far: [npcs.group, animals.group] });
const gfx = createGraphics({ wet, renderer, scene, fxScene, camera, sunLight: sun, clouds, grass, leaves, lakes, fx: powers.fx, dust, setLampLights: setVillageLampLights, drawDist, ground });
modelHooks.prepare = gfx.prepare; // modelos que chegam jogando não travam
// bonecos (moradores, bandidos, jogadores, animais) desenhados juntos: src/look/rig-batch.js
const rigs = createRigBatch({ scene, prepare: gfx.prepare }); rigs.loading(true);
const eachRig = (f) => {
  for (const grp of [npcs.group, animals.group]) if (grp?.visible) for (const o of grp.children) f(o);
  for (const b of banditList()) f(b.character.object);
  for (const c of creatures.list) if (c.view && c.def.look.shape && !c.def.model) f(c.view.root); // bichos desenhados por código (creatures/shapes.js)
  if (mp) for (const r of mp.remotes.values()) f(r.ch?.object);
};
const shadowReach = () => (gfx.settings.shadows ? gfx.settings.shadowDistance : 0) * 1.45 + 4;
// antes das posições: quem não aparece (nem faz sombra por perto) fica de fora do quadro
function cullRigs() {
  const focus = cutscenes?.focus || player.position;
  mapObjects.cullProps(camera, focus, shadowReach() + 16, CITY.h); trees.cull(camera, focus, shadowReach() + 16, CITY.h);
  rigs.begin(camera, focus, shadowReach()); eachRig((o) => rigs.cull(o));
}
function batchRigs() {
  eachRig((o) => rigs.add(o));
  rigs.add(player.object); rigs.add(dummy?.object); if (rival) rigs.add(rival.character?.object); if (center) rigs.add(center.duel.character.object);
  rigs.end();
}
// celular: começa e fica no Equilibrado (o menu deixa escolher outro)
if (MOBILE) gfx.applyPreset('Equilibrado');
// ---------- Cutscenes (src/cutscene/): cenas com linha do tempo feitas no editor F4; dados em assets/cutscenes/cutscenes.json ----------
cutscenes = createCutscenes({ MP, assetBase, scene, camera, tpc, keyboard, keybinds, player, me, health, npcs, creatures, bosses, kheigars, khView, werewolf, wolfLife, animals, dummy,
  rivalBody: () => (MP ? mp?.remotes?.get('rival')?.ch.object : rival.character?.object),
  powers, powerUp, forms, playerLooks, dayNight, wind, clouds, gfx, shake, destruction, progress, quests,
  isBusy: () => !!npcs.talking || keyguide.open || progressUI.open || powerBag.open || !!editor?.isOpen });
cutscenes.hooks.onEnd.push((s) => quests.sceneEnded(s.id)); // a cena de abertura começa a quest ligada a ela
if (!MP) fetch('assets/cutscenes/cutscenes.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => d && cutscenes.setData(d));
const panel = createDevPanel({ wet, cityLife, character, unlocks: unlockSettings, loadout: loadout.settings, worldEvents, training, cutscenes,  wind, shake, leaves, grass, werewolf, player, destruction, mapCarve: mapObjects, dayNight, clouds, gfx, mountains, npcs, lakes, animals, dust, powers, powerUp, forms, progress, bosses, quests, touch: touchSettings, health, hud, windstorm, importer: { settings: importSettings, pick: () => pickFiles(importModels) },
  combatCtx: { combat, tpc, dummy, keyguide, player, playerLooks },
  extras: [
    (ctx) => buildBanditPanel(ctx, { settings: bdSettings, types: bdTypes, actions: bdPanelActions }),
    (ctx) => buildShopPanel(ctx, { actions: shop.panelActions, openShop: (id) => shop.open(id, '') }),
    (ctx) => buildWardrobePanel(ctx, wardrobe),
    (ctx) => buildExplorePanel(ctx, { goto: (L) => { player.position.set(L.x, terrainHeight(L.x, L.z) + 0.6, L.z); player.velocity.set(0, 0, 0); } }),
    (ctx) => buildCenterPanel(ctx, { goto: () => { player.position.set(HALL.x1 - 3, 0.6 + DOJO_F, 451); player.velocity.set(0, 0, 0); player.facing = -Math.PI / 2; } }),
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
    ['loadout', loadout.settings],
    ['character', character.settings, ['shirt', 'pants']], // uniforme igual para todos na sala
    ['economy', ECONOMY],
    ['quests', quests.settings],
    ['bosses', bosses.settings],
    ['kheigar', khSettings],
    ['bandits', bdSettings],
    ...Object.entries(bdTypes).map(([id, t]) => ['bd.' + id, t]),
    ['shop', SHOP_SETTINGS],
    ['clothes', WARDROBE],
    ['clothesPrices', CLOTHES_PRICES],
    ['clothesColors', CLOTHES_COLORS],
    ['cloth', CLOTH],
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
    ['gym', GYM],
    ['duel', DUEL_SETTINGS],
    ['explore', EXPLORE], ...Object.entries(CHEST_TIERS).map(([k, v]) => ['chest.' + k, v, ['xp', 'money']]), ...TRIALS.map((t) => ['trial.' + t.id, t, ['ouro', 'prata', 'xp', 'agi', 'money']]),
    ...MACHINES.map((m) => ['gym.' + m.id, m, ['need', 'power', 'grow', 'xp']]),
    ['animals', animals.settings],
    ['npcs', npcs.settings],
    ['destruction', destruction.settings, Object.keys(destruction.settings).filter((k) => k !== 'destroyed' && k !== 'debris')],
    ['mapCarve', mapObjects.carver.settings, Object.keys(mapObjects.carver.settings).filter((k) => !CARVE_READONLY.includes(k))],
    ...powers.list.map((p) => ['pw.' + p.id, p.settings]),
  ];
  mp = createMultiplayer({
    net: session.net, joined: session.joined, me: session.me,
    game: { onExplore: (ev) => exploreView.event(ev), character: myChar, characterSettings: character.settings, scene, colliders, player, me, health, combat, powers, powerUp, forms, dive, progress, quests, skillTree, playerLooks, mapObjects, training, cutscenes, wind, dayNight, camera, panel, playerFighter, dummySettings: dummy.settings, onGym, toSync, pressUI,
      world: { werewolf, wolfLife, animals, npcs, destruction, bosses, creatures, kheigar: { view: khView, settings: khSettings },
        bandits: { view: bdView, types: bdTypes, settings: bdSettings, actions: bdPanelActions, places: BANDIT_PLACES } }, shake, shop,
      setSpawn: (p) => playerSpawn.copy(p) },
  });
  session.net.resume?.(); // agora entrega o que chegou enquanto montava
}

// ---------- Modo editor (F4, só administrador): criaturas do catálogo e pontos no mapa ----------
editor = createEditor({ bandits, cutscenes, cutsceneEnv: { forms, bosses }, MP, session, assetBase, npcs, quests, skillTree, skillTreeUI: powersUI, creatures, playerLooks, mapObjects, powers, player, tpc, camera, scene, renderer, keybinds, getMp: () => mp, panel });

// ---------- Desempenho (F3): medidas e qualidade gráfica deste computador ----------
const imageGuard = createWhiteGuard({ renderer, gfx, on: MOBILE }); // tela branca/preta em placa de celular: desliga o efeito culpado
const perf = createPerfPanel({ renderer, watch: glWatch, gfx, targets: { gfx: gfx.settings, clouds: clouds.settings, grass: grass.settings, lakes: lakes.settings, leaves: leaves.settings, dust: dust.settings }, keybinds, openGraphics: () => menu.open('graphics'), getNet: () => mp?.netStats || null, mobile: MOBILE ? 'Equilibrado' : null });
// a escolha salva neste navegador vale por cima do config.json (que é de quem hospeda)
const gfxReady = Promise.resolve(panel.ready).then(() => perf.applySaved()).catch((e) => console.warn('[gráficos]', e));

// ---------- Menu (Esc / O / botão Menu no celular): src/ui/menu/ ----------
// outra tela na frente: o Esc é dela
function uiBusy() {
  return !!(gymBusy() || wardrobe.isOpen || npcs.talking || keyguide.open || progressUI.open || powersUI.open || powerBag.open || hudTheme.mapOpen || shop.ui.isOpen || cutscenes?.active || editor?.isOpen || perf.open || interiors.menuOpen || document.activeElement?.closest?.('#dev, #qedit'));
}
menu.attach({
  busy: uiBusy, editing: () => !!editor?.isOpen, touch: touchSettings, fov: () => tpc.settings.fov,
  me: () => ({ name: myChar?.name, level: progress.state.level || 1, element: progress.state.element ? elementInfo(progress.state.element).name : '', xp: Math.min(1, (progress.state.xp || 0) / xpToNext(progress.state.level || 1, progress.settings)) }),
  stats: () => ({ ...perf.stats, w: renderer.domElement.width, h: renderer.domElement.height }),
  leave() { window.__leaving = true; saveProgress?.(); location.reload(); },
  relock() { // depois do Esc o navegador recusa travar o mouse por cerca de 1 s: tenta de novo
    const go = (n) => { if (menu.isOpen || document.pointerLockElement) return; let p; try { p = renderer.domElement.requestPointerLock?.(); } catch { /* recusado */ } p?.catch?.(() => { if (n) setTimeout(() => go(n - 1), 700); }); };
    go(2);
  },
});
hudTheme.drawKeys();

// ---------- Loop ----------
const clock = new THREE.Clock();
let time = 0;
const _aimV = new THREE.Vector3();

function frame(now = performance.now()) {
  if (skipFrame(now)) { requestAnimationFrame(frame); return; } // limite de quadros (menu → Gráficos)
  const covered = !!editor?.covers; // editor cobrindo a tela inteira: o jogo continua, mas não precisa ser desenhado
  perf.frame(covered);
  perf.cpuBegin(); glWatch.stage('jogador e luta');
  const dtReal = Math.min(clock.getDelta(), 1 / 20); // evita saltos após travadas/aba em segundo plano
  // cutscene tocando (ou editor de cutscenes aberto): ela manda no tempo, no teclado e na câmera
  const cut = cutscenes.begin(dtReal), inCut = cutscenes.active;
  // multiplayer: o servidor manda no tempo do jogo; a câmera lenta vale só para a cena e os efeitos
  let dt = inCut && !MP ? cut.dt : dtReal * combat.step(dtReal); // parada de impacto dos golpes
  if (menu.isOpen && !MP && !inCut && options.ui.pause) dt *= 0.0005; // sozinho: o menu pausa o jogo
  const cdt = inCut ? cut.dt : dt;
  // multiplayer: o input vira mensagem para o servidor (e o corpo é previsto com os mesmos valores)
  let input = keyboard.read(), yaw = tpc.yaw;
  if (inCut || interiors.riding || menu.isOpen || wardrobe.isOpen || gym.busy) input = { ...cutscenes.neutral };
  const frozen = cutscenes.freeze; // o mundo para durante a cena (opção dela; só no solo)
  input.aim = Math.asin(Math.max(-1, Math.min(1, camera.getWorldDirection(_aimV).y))); // elevação da mira (arremesso)
  if (mp) ({ dt, input, yaw } = mp.beginFrame(dt, input, yaw));
  time += dt;

  khView.restore(); // o boneco do Kheigar volta à pose comum antes de o jogo mexer nele
  if (!frozen) {
    player.update(dt, input, yaw);
    dummy.update(dt);
    rival?.update(dt);
    center?.update(dt); if (!inCut) explore?.update(dt); exploreView.update(dt);
    gym.update(dt); gymView.update(dt, { pos: player.position, session: gym.session, state: progress.state });
    combat.update(dt);
    bosses.update(dt);
    if (kheigars) kheigars.update(dt); else khView.update(dt);
    if (bandits) bandits.update(dt); else bdView.update(dt, banditList());
    gameSkins.update(dt);
    creatures.update(dt);
  }
  glWatch.stage('mundo');
  // equipamentos de treino: balançam também nas cenas (quem bate neles é o ator)
  training.update(frozen ? cdt : dt);
  for (const u of training.units.values()) animateTraining(mapObjects.groupOf(u.id), u, training.settings);
  cutscenes.update(cdt); // atores, efeitos e clima da cena
  const focus = cutscenes.focus || player.position; // centro do que é desenhado em volta (sombra, folhas, poeira)
  wind.update(dt);
  if (!MP && !frozen) werewolf.update(dt, player.position, me.alive); // multiplayer: mp.endFrame desenha o do servidor
  {
    const t = windstorm.settings.target;
    const at = t === 'jogador' ? player.position : t === 'lobisomem' && WEREWOLF_ENABLED && wolfLife.alive ? werewolf.state.position : null;
    windstorm.update(dt, at, t === 'lobisomem' ? 0.75 + 0.25 * (werewolf.state.moving || 0) : 1);
  }
  destruction.update(dt);
  mapObjects.update(dt);
  mixers.forEach((mx) => mx.update(dt));
  mp?.endFrame(dt); // corrige o próprio corpo e move os outros jogadores
  // perto de um boss a câmera se afasta (a luta cabe na tela)
  {
    const nb = bossSource.nearest(player.position, 80);
    const pull = powers.camPull() + (!nb ? 0 : nb.creature ? nb.creature.def.boss.cameraPull : nb.kheigar ? khSettings.cameraPull : nb.bandit ? 1.5 : bosses.settings.cameraPull);
    // gigante perto (menos de 22 m): a câmera abre para a cabeça e os braços caberem; no rugido, abre mais
    const big = nb && nb.st && nb.def && (nb.def.height || 0) * (nb.settings?.scale || 1) > 7 ? nb : null;
    if (big) { const bp = big.st.pos, h = big.def.height * (big.settings.scale || 1), d = Math.hypot(bp.x - player.position.x, bp.z - player.position.z), scene = big.st.attack?.def.id === 'roar'; const g = tpc.giant || (tpc.giant = { pos: bp, height: h, w: 0 }); g.pos = bp; g.height = h; g.w = Math.max(0, Math.min(1, (30 - d) / 14)) * (scene ? 1.5 : 1); }
    else { // a queda do gigante é o prêmio da luta: a câmera continua mostrando ele por uns segundos
      const dg = tpc.giantSettings.death > 0 ? bosses.list.find((b) => b.st.mode === 'dead' && b.st.deadT < tpc.giantSettings.death && b.def.height * (b.settings.scale || 1) > 7 && b.st.pos.distanceTo(player.position) < 45) : null;
      if (dg) { const h = dg.def.height * (dg.settings.scale || 1), k = THREE.MathUtils.smoothstep(dg.st.deadT, 1, 3), g = tpc.giant || (tpc.giant = { pos: new THREE.Vector3(), height: h, w: 0 }); g.pos = new THREE.Vector3(Math.sin(dg.st.facing), 0, Math.cos(dg.st.facing)).multiplyScalar(h * 0.5 * k).add(dg.st.pos); g.height = h * (1 - 0.6 * k); g.w = 1.5; } else tpc.giant = null;
    }
    tpc.extraDistance = (tpc.extraDistance || 0) + (pull - (tpc.extraDistance || 0)) * (1 - Math.exp(-2 * dt));
  }
  tpc.fovBoost = player.dashT > 0 && !player.grounded ? 1 : 0; // dash no ar: campo de visão maior
  interiors.update(dt, camera); caves.update(dt, camera.position); shieldFx.update(dt);
  if (!inCut) wardrobe.beforeCamera(dtReal);
  tpc.update(dt, player.object.position);
  wardrobe.afterCamera();
  // Tremor: vento global + vento local do lobisomem sentido pelo jogador
  cutscenes.camera(cdt); // a câmera da cena entra no lugar da do jogo
  shake.update(cdt, inCut ? 0 : wind.current + wind.gustAt(player.position)); // depois da câmera

  glWatch.stage('ambiente');
  const push = 1 - THREE.MathUtils.clamp(player.heightAboveGround / 0.8, 0, 1);
  grass.update(time, player.position, push);
  leaves.update(dt, focus);

  // Dia e noite: sol/lua, céu, luzes, neblina
  dayNight.update(dt);
  const ds = dayNight.state;
  grass.setSun(ds.lightDir);
  leaves.setSun(ds.lightDir);
  sky.uniforms.uTime.value = time;
  setVillageNight(ds.night); interiors.light(dt);
  setMapNight(ds.night); setLookTime(time);
  envLight.update(dt, ds, dayNight.settings.time); scene.environmentIntensity *= gfx.envOff ? 0 : 1 - 0.55 * interiors.under; gfx.setSky(1 - interiors.under);
  skyline.update(ds);
  // neblina se afasta com a altura da câmera (voando alto dá para ver longe)
  const camAlt = Math.max(0, camera.position.y - terrainHeight(camera.position.x, camera.position.z));
  scene.fog.near = 45 + camAlt * 1.5;
  scene.fog.far = 900 + camAlt * 4;
  if (inCut) cutscenes.rt.applyFog(scene.fog);
  mountains.update(ds, sky.uniforms, scene.fog);
  cityLife.update(dt, camera, player.position);
  lakes.update(dt, ds, sky.uniforms);
  dust.setSun(ds.lightDir);
  dust.update(dt, { center: focus, camera, renderer });
  glWatch.stage('poderes'); powers.update(cdt, renderer);
  if (!me.alive) powerUp.clear(player); // morreu: perde a carga e o buff
  powerUp.update(cdt);
  if (!MP && !me.alive && player.form) forms.set(player, null); // morreu: volta ao normal
  forms.update(cdt);
  playerLooks.update(cdt); // modelo importado dos jogadores (depois do corpo e da forma)
  drawDist.update(dt);
  houseProxies.update();
  glWatch.stage('interface');
  puHud.update();
  pressUI.update(dt);
  applyEffects(progress.state, progress.settings, { life: me, fighter: playerFighter, character: player });
  progressUI.update();
  powersUI.update(dt);
  powerBag.update(dt);
  quests.update(dt);
  shop.update(dt); wardrobe.update(dt);
  worldEvents?.update(dt);
  questGuide.update(dt);
  touch?.update();
  health.applyMax();
  if (!frozen) health.update(dt);
  hud.update(dt);
  hudTheme.update(dt);
  bossHud.update(dt);
  cutscenes.late(dt); // faixas, textos e tela escura
  glWatch.stage('aldeões e animais');
  const npcCtx = { playerPos: player.position, werewolfPos: WEREWOLF_ENABLED && wolfLife.alive ? werewolf.state.position : null, dayState: ds, windStrength: wind.current, destroyed: destruction.settings.destroyed, camera };
  if (frozen) { /* aldeões e animais parados */ } else if (!MP) {
    animals.update(dt, { werewolfPos: WEREWOLF_ENABLED ? werewolf.state.position : null, windStrength: wind.current, time });
    npcs.update(dt, npcCtx);
  } else npcs.interact(dt, npcCtx); // conversa e nomes (a simulação é do servidor)

  // Luz direcional (sol ou lua) acompanha o jogador para a sombra ficar nítida por perto
  // (alvo no chão embaixo do jogador: voando alto, a sombra continua no chão)
  sun.target.position.set(focus.x, terrainHeight(focus.x, focus.z), focus.z);
  sun.position.copy(sun.target.position).addScaledVector(ds.lightDir, 80);

  glWatch.stage('preparar desenho');
  if (!covered) clouds.update(dt, camera, renderer, ds);
  const culled = cullFar(); // antes: quem está longe demais não gasta nada no desenho
  finishAllRigs(); if (!frozen) khView.late(dt); wardrobe.late(cdt); // joelhos/cotovelos/quadril depois de tudo que mexe nos bonecos (poderes, formas...)
  perf.cpuEnd();
  // longe do campo (no meio da cidade) a grama e as flores não aparecem: nem desenha
  const gd = grass.settings.distance + 4, cp = player.position;
  const noGrass = cityDeep(cp.x, cp.z, gd) && !inCut && grass.mesh.visible && !grassNear(cp.x, cp.z, gd);
  if (noGrass) grass.mesh.visible = false;
  // as posições do mundo são calculadas UMA vez por quadro (o espelho, as sombras e a tela usam as mesmas)
  if (!covered) cullRigs();
  scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false;
  if (!covered) {
    batchRigs();
    glWatch.stage('espelho da rua'); wet.update(camera, false, gfx.shadowNext, gfx.load.tight);
    glWatch.stage('desenho');
    gfx.render(ds.sunDir, THREE.MathUtils.smoothstep(ds.sunDir.y, -0.02, 0.08)); imageGuard.frame(dtReal);
  }
  glWatch.endJs(); perf.frameEnd();
  rigs.restore();
  scene.matrixWorldAutoUpdate = true;
  if (noGrass) grass.mesh.visible = true;
  for (const o of culled) o.visible = true;
  culled.length = 0;
  requestAnimationFrame(frame);
}
// NPCs, bandidos e animais longe da câmera não são desenhados (cada boneco são ~30 peças;
// a 160 m+ quase não aparecem). Só esconde durante o desenho: a lógica continua igual.
lazyMatrix(mapObjects.root); lazyMatrix(village.group); lazyMatrix(npcs.group, 12); lazyMatrix(animals.group, 12);
const CULL_DIST = 130, culledList = [];
// corpo escondido por estar longe: não refaz as matrizes dele (dezenas de peças cada um); volta a refazer quando aparece
const umw = THREE.Object3D.prototype.updateMatrixWorld;
const restWhenHidden = (o) => { if (o.userData.rests) return; o.userData.rests = true; o.updateMatrixWorld = function (force) { if (this.visible || force) umw.call(this, force); }; };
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
  // corpos soltos na cena: bandidos, boneco de treino, rival e outros jogadores
  const far = (o) => { if (!o?.visible) return; restWhenHidden(o); const dx = o.position.x - c.x, dz = o.position.z - c.z; if (dx * dx + dz * dz > d2) { o.visible = false; culledList.push(o); } };
  for (const b of banditList()) far(b.character.object);
  if (rival) far(rival.character?.object); if (center) far(center.duel.character.object); far(dummy?.object);
  // sacos de pancada e golpeadores: 14 peças cada, e de longe são um ponto
  for (const o of mapObjects.gear) { if (!o.visible) continue; restWhenHidden(o); const dx = o.position.x - c.x, dz = o.position.z - c.z; if (dx * dx + dz * dz > 230 * 230) { o.visible = false; culledList.push(o); } }
  for (const o of mapObjects.signs) { if (!o.visible) continue; const q = o.userData.obj, dx = o.position.x - c.x, dz = o.position.z - c.z, R = 60 + Math.max(q.w, q.h, q.d) * 38; if (dx * dx + dz * dz > R * R) { o.visible = false; culledList.push(o); } }
  for (const q of creatures.list) { const o = q.view?.root; if (!o?.visible) continue; restWhenHidden(o); const dx = q.st.pos.x - c.x, dz = q.st.pos.z - c.z, R = CULL_DIST + q.def.body.height * 25; if (dx * dx + dz * dz > R * R) { o.visible = false; culledList.push(o); } }
  if (mp) for (const r of mp.remotes.values()) far(r.ch?.object);
  return culledList;
}
// Aquece os shaders antes do 1º quadro (efeitos dos poderes, destroços das casas...):
// sem isso a GPU compila no meio do jogo, na primeira vez que cada efeito aparece (travada).
await loading.step('Preparando os efeitos dos poderes...', 0.74);
// a qualidade escolhida entra ANTES de preparar os shaders (luzes e sombras diferentes = shaders diferentes)
await Promise.race([gfxReady, new Promise((r) => setTimeout(r, 6000))]);
try { powers.warmup({ onStep: () => gfx.compile() }); } catch (e) { console.warn("[aquecimento]", e); }
await loading.step('Preparando o Power Up e os chefes...', 0.82);
try {
  powerUp.warmup({ onStep: () => gfx.compile() });
  bosses.warmup(() => gfx.compile());
} catch (e) { console.warn("[aquecimento]", e); }
await loading.step('Preparando as transformações...', 0.88);
try {
  forms.warmup(scene, () => gfx.compile());
  { // Kheigar: pelo com ossos, chão rachado, Sol Negro e rastros
    const t = new Player([], { position: { x: 3000, z: 3000 } }); scene.add(t.object); forms.set(t, 'tiger', { quiet: true });
    createWeaponHolder(t.model, { start: 'khblade', owned: ['khclaws', 'khblade'] });
    khView.warmup(t, () => gfx.compile()); forms.forget(t); scene.remove(t.object);
  }
  wardrobe.warmup();
  gfx.compile();
} catch (e) { console.warn("[aquecimento]", e); }
shake.kick = 0; // nada do aquecimento treme a tela ao entrar
// explosões (Power Up, chefes) e partículas que os aquecimentos deixaram lá longe acabam aqui
for (let i = 0; i < 60 && powers.explosions.settings.count > 0; i++) powers.explosions.update(0.5);
powers.fx.clearParticles?.();
wind.blasts.length = 0; wind.boost = 0; // ondas de vento do aquecimento não chegam no mundo

// modelos 3D (jogador, NPCs, chefes, objetos do mapa) que ainda estão chegando: espera e prepara na
// placa de vídeo antes de entrar (senão cada um trava o jogo na primeira vez que aparece)
// (todas as criaturas do catálogo, mesmo as que ainda vão nascer: online elas só aparecem com o jogo já rodando)
for (const d of creatures.defs.values()) if (d.model) loadCreatureAssets({ model: d.model, animFiles: d.animFiles, inPlace: d.look.inPlace, base: assetBase }).catch(() => {});
if (modelsPending()) {
  await loading.step('Carregando os modelos...', 0.89);
  await modelsIdle(15000);
}
await loading.step('Preparando a placa de vídeo...', 0.9);
try {
  scene.updateMatrixWorld(true); rigs.begin(camera, player.position, 1e4); batchRigs(); rigs.restore(); // tipos de peça dos bonecos: os shaders entram na fila
  await gfx.whenReady((n, all) => loading.say(`Preparando a placa de vídeo... ${n} de ${all}`, 0.9 + 0.05 * (n / Math.max(1, all))));
  await loading.step('Desenhando o mundo pela primeira vez...', 0.95);
  const sunD = dayNight.state?.sunDir || new THREE.Vector3(0, 1, 0);
  gfx.warmAll(sunD); rigs.loading(false); // daqui em diante, tipo novo só entra depois de pronto
  await loading.step('Últimos ajustes...', 0.98);
  // reflexo de cada lago: desenha uma vez agora (senão o jogo trava quando o primeiro lago aparece)
  const cp = camera.position.clone(), cq = camera.quaternion.clone();
  for (const l of lakes.lakes) {
    camera.position.set(l.x + l.r + 12, l.level + 6, l.z); camera.lookAt(l.x, l.level, l.z); camera.updateMatrixWorld();
    for (let i = 0; i < 2; i++) { if (dayNight.state) lakes.update(0, dayNight.state, sky.uniforms); gfx.render(sunD, 1); }
  }
  camera.position.set(-5, 3, 400); camera.lookAt(-5, 3, 460); camera.updateMatrixWorld();
  wet.update(camera, true); gfx.render(sunD, 1);
  camera.position.copy(cp); camera.quaternion.copy(cq); camera.updateMatrixWorld();
} catch (e) { console.warn("[aquecimento]", e); }

requestAnimationFrame(frame);
// alguns quadros de verdade atrás da tela de carregamento (sombras, nuvens, texturas sobem para a placa)
await loading.step('Pronto!', 1);
await new Promise((r) => setTimeout(r, 250));
try { powerAudio.warm(); } catch { /* sem áudio */ }
loading.done(); performance.mark('ld1'); fillTerrainIdle();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  gfx.resize();
  lakes.resize();
});
// Acesso para depuração no console
window.__game = { imageGuard, explore, exploreView, caves, center, gym, gymView, rigs, keyboard, loadout, powerBag, THREE, shieldFx, glWatch, interiors, hudTheme, cityLife, gfx, renderer, envLight, wet, skyline, sky, sun, hemi, shop, wardrobe, bandits, bdView, training, rival, questGuide, cutscenes, frame, kheigars, khView, perf, player, playerLooks, mapObjects, tpc, fxScene, wind, shake, leaves, grass, werewolf, colliders, scene, destruction, village, renderer, camera, dayNight, clouds, gfx, sky, mountains, npcs, lakes, animals, dust, powers, powerUp, forms, progress, progressUI, quests, skillTree, powersUI, bosses, me, playerFighter, health, hud, windstorm, combat, dummy, keybinds, keyguide, creatures, editor, get mp() { return mp; } };
