// ---------------------------------------------------------------------------
// Poderes e elementos criados no editor (aba ✨ Criador de poder). Só dados, sem three.js nem DOM:
// o servidor usa o mesmo arquivo para conferir o que o editor mandou.
// Arquivo: assets/powers/powers.json  →  { elements: [...], powers: [...] }
//
// Elemento novo: { id, name, icon, color, color2 }  (cores da barra, do Power Up e sugestão para os poderes)
// Poder novo: atributos (custo, recarga, dano, raio...), tipo (projétil, onda em volta, golpe no alvo,
//   feixe, orbe...), pose, efeito de shader (predefinido ou GLSL próprio) e emissores de partículas.
//   kind 'game': o poder ORIGINAL do jogo (base) rodando com outros ajustes / shaders / cores (game.js).
//   layers: camadas visuais (formas com shader ou modelos 3D importados)  → layers.js
//   events: "quando acontecer X, faça Y"                                  → events.js
//   Os ids dos poderes começam com "cp_" e os dos elementos com "ce_" (não batem com os do jogo).
// ---------------------------------------------------------------------------
import { ELEMENT_IDS } from '../elements.js';

export const BASE_ELEMENTS = [...ELEMENT_IDS]; // fire, lightning, wind (os do código)

export const POWER_KINDS = [
  ['game', 'Poder do jogo (cópia exata, editável)'],
  ['orb', 'Orbe controlável (segue a mira no ar enquanto segura)'],
  ['projectile', 'Projétil (sai da mão e explode)'],
  ['nova', 'Onda em volta de si'],
  ['strike', 'Golpe no ponto mirado (cai do céu)'],
  ['beam', 'Feixe contínuo'],
  ['cone', 'Rajada em cone (palma)'],
  ['grab', 'Prender e arrastar (segura o alvo na mira)'],
  ['vortex', 'Funil segurável (anda até a mira enquanto segura a tecla)'],
  ['spray', 'Jato contínuo (lança-chamas, segura a tecla)'],
  ['leap', 'Salto (pula longe e explode ao cair)'],
  ['rain', 'Chuva no ponto mirado (projéteis caindo do céu)'],
  ['gravity', 'Aumento gravitacional (segure a tecla: ergue, esmaga e prende; o alvo clica para resistir)'],
  ['orbit', 'Órbita de esferas em volta de si (dano perto, para projéteis)'],
  ['field', 'Campo protetor (cúpula: defende golpes de fora gastando essência; enfraquece quem está dentro)'],
];
export const POWER_POSES = [['throw', 'Arremessar (mão direita)'], ['push', 'Empurrar (duas mãos)'], ['raise', 'Erguer os braços'], ['open', 'Abrir os braços (onda)'], ['point', 'Apontar (mão estendida)'], ['crouch', 'Encolher e explodir (aura)'], ['clap', 'Bater palmas (à frente)'], ['none', 'Nenhuma']];
// explosão padrão do jogo (a mesma da Bola de Fogo, Relâmpago, Lança...): clarão, onda de choque, fumaça e flare
export const EXPLOSION_TYPES = [['none', 'Nenhuma (só a do shader)'], ['auto', 'Do elemento (padrão do jogo)'], ['fire', 'Fogo'], ['lightning', 'Raio'], ['wind', 'Vento'], ['neutral', 'Neutra']];
export const POWER_STATUS = [['none', 'Nada (derruba)'], ['fire', 'Queima'], ['shock', 'Eletrocuta']];
export const IMPACT_SHAPES = [['sphere', 'Esfera'], ['ring', 'Anel no chão'], ['both', 'Esfera + anel'], ['none', 'Nenhum']];
export const SHADER_PRESETS = [
  ['glow', 'Brilho (núcleo quente)'], ['plasma', 'Plasma (ruído que se mexe)'], ['shield', 'Escudo (borda brilhante)'],
  ['rings', 'Anéis pulsando'], ['flame', 'Chama (sobe)'], ['electric', 'Elétrico (veias)'],
  ['jet', 'Jato de luz (feixe)'], ['accretion', 'Disco girando'], ['void', 'Vazio (preto com borda)'], ['blackhole', 'Buraco negro (curva a luz)'],
  ['custom', 'GLSL próprio'], ['full', 'Shader inteiro (vertex + fragment)'],
];
export const BLENDS = [['auto', 'Automática'], ['add', 'Soma luz'], ['light', 'Luz que tapa o fundo'], ['normal', 'Cor opaca / transparente']];
export const SIDES = [['front', 'Frente'], ['back', 'Costas'], ['double', 'Os dois lados']];
export const EMIT_WHEN = [
  ['charge', 'Carregando (na mão)'], ['trail', 'Rastro / corpo do poder'], ['impact', 'Impacto (explosão)'], ['aura', 'Em volta de quem lança'], ['event', 'Só por evento'],
];
export const EMIT_SHAPES = [['ball', 'Bola (área)'], ['shell', 'Casca da esfera'], ['ring', 'Anel deitado'], ['column', 'Coluna para cima']];
export const EMIT_STYLES = [['soft', 'Suave (fogo, energia)'], ['spark', 'Faísca (ponto forte)'], ['smoke', 'Fumaça (opaca)']];
export const EMIT_DIRS = [['out', 'Para fora'], ['up', 'Para cima'], ['down', 'Para baixo'], ['random', 'Qualquer direção'], ['back', 'Para trás (contra o movimento)'], ['forward', 'Para a frente'], ['in', 'Para dentro (sugada)'], ['orbit', 'Girando em volta']];

export const SHADER_DEFAULTS = { preset: 'glow', colorA: '#fff4d6', colorB: '#ff7a28', colorC: '#802000', intensity: 1.6, noise: 2.5, speed: 1.5, fresnel: 2, opacity: 1, additive: true, blend: 'auto', side: 'front', glsl: '', vert: '', uniforms: [] };

export const EMITTER_DEFAULTS = {
  name: 'Partículas', on: true, when: 'trail', style: 'soft',
  rate: 80,       // por segundo (carregando, rastro, aura)
  count: 40,      // de uma vez (impacto)
  life: 0.5, lifeVar: 0.3,
  size0: 0.5, size1: 0.1,
  speed: 2, spread: 0.5, dir: 'out',
  offset: 0.3,    // raio da área de onde saem (m)
  buoyancy: 0, drag: 1.5, turbulence: 0,
  color0: '#ffffff', color1: '#ffa040', color2: '#802000', glow: 2, alpha: 0.8,
  ground: true,
  shape: 'ball', grow: false, // grow: área, tamanho e velocidade acompanham o tamanho do poder
};

// ---------- camadas ----------
export const LAYER_WHEN = [['active', 'No corpo do poder (enquanto dura)'], ['charge', 'Carregando (na mão)'], ['caster', 'Em quem lança'], ['ground', 'No chão, embaixo do poder'], ['impact', 'No impacto'], ['event', 'Só por evento']];
export const LAYER_GEOS = [['sphere', 'Esfera'], ['column', 'Coluna / feixe'], ['cone', 'Cone'], ['funnel', 'Funil (malha do Tornado)'], ['ring', 'Anel'], ['disc', 'Disco'], ['torus', 'Rosca'], ['plane', 'Quadro (sprite)'], ['ground', 'Plano deitado'], ['arc', 'Lâmina (meia-lua)'], ['box', 'Caixa'], ['rock', 'Pedra'], ['spike', 'Espinho'], ['swarm', 'Enxame de luzes em órbita'], ['model', 'Modelo 3D importado']];
export const LAYER_DEFAULTS = {
  name: 'Camada', on: true, when: 'active', geo: 'sphere',
  size: 1, sx: 1, sy: 1, sz: 1, grow: true,    // grow: acompanha o tamanho do poder (size 1 = raio do poder)
  ox: 0, oy: 0, oz: 0, rx: 0, ry: 0, rz: 0,    // posição (m) e rotação (graus)
  spinX: 0, spinY: 0, spinZ: 0,                // giro (graus por segundo)
  billboard: false, align: false,              // vira para a câmera · aponta para onde o poder anda
  life: 0.6, from: 0.3, to: 1,                 // impacto/evento: duração e crescimento
  fadeIn: 0.15, fadeOut: 0.25, pulse: 0, pulseSpeed: 4,
  copies: 1, orbitR: 0, orbitSpeed: 90, orbitTilt: 0, // cópias girando em volta
  count: 300, inner: 0.4, thick: 0.15, spiral: 0.2, dot: 0.05, tail: 6, hole: 0, // enxame: luzes, raio de dentro, espessura, queda em espiral, tamanho, rastro; hole: parte do centro que tapa as luzes de trás
  swarmShape: 'disk', far: 3, streak: 1,       // enxame: forma (SWARM_SHAPES) · de quantas vezes o raio vêm as sugadas · comprimento do rastro (x)
  model: '', anim: '', clip: '', animSpeed: 1, animLoop: true, useShader: false, tint: '#ffffff', glow: 0,
  shader: SHADER_DEFAULTS,
};
export const LAYER_LIMITS = {
  size: [0.01, 200], sx: [0.001, 200], sy: [0.001, 200], sz: [0.001, 200], ox: [-100, 100], oy: [-100, 100], oz: [-100, 100], rx: [-360, 360], ry: [-360, 360], rz: [-360, 360],
  spinX: [-2000, 2000], spinY: [-2000, 2000], spinZ: [-2000, 2000], life: [0.03, 30], from: [0, 20], to: [0, 20], fadeIn: [0, 10], fadeOut: [0, 10], pulse: [0, 1], pulseSpeed: [0, 60],
  copies: [1, 24], orbitR: [0, 60], orbitSpeed: [-2000, 2000], orbitTilt: [-180, 180], animSpeed: [0, 10], glow: [0, 20],
  count: [1, 3000], inner: [0, 1], thick: [0, 1], spiral: [0, 5], dot: [0.001, 5], tail: [1, 16], hole: [0, 1], far: [1, 10], streak: [0.1, 10],
};
// enxame: disco (órbitas quase no mesmo plano) · nuvem (órbitas em todas as direções, em volta como uma bola)
// · sugadas (vêm de longe, de todos os lados, girando cada vez mais rápido até o centro)
export const SWARM_SHAPES = [['disk', 'Disco girando'], ['cloud', 'Nuvem em órbita (todas as direções)'], ['inflow', 'Sugadas de longe (espiral até o centro)']];

// ---------- eventos ----------
export const EVENT_TRIGGERS = [
  ['castStart', 'Começou a conjurar'], ['cast', 'Lançou (fim da conjuração)'], ['tick', 'A cada X segundos (enquanto dura)'],
  ['ground', 'Encostou no chão'], ['wall', 'Encostou numa parede / casa'], ['hit', 'Acertou alguém'], ['kill', 'Matou alguém'], ['impact', 'Explodiu / impacto'],
  ['capture', 'Engoliu / prendeu alguém'], ['maxSize', 'Chegou no tamanho máximo'], ['release', 'Soltou a tecla'], ['noEssence', 'Acabou a essência'], ['timeout', 'Acabou o tempo'], ['block', 'O campo defendeu um golpe'], ['break', 'O campo quebrou'], ['end', 'O poder terminou'],
];
export const EVENT_AT = [['point', 'Onde aconteceu'], ['ground', 'No chão, embaixo'], ['caster', 'Em quem lançou'], ['hand', 'Na mão'], ['aim', 'No ponto mirado']];
// tipo → [texto, campos que o editor mostra]
export const ACTION_TYPES = {
  emit: ['Soltar partículas (emissor)', ['ref', 'amount']],
  layer: ['Mostrar camada', ['ref']],
  explode: ['Explosão do jogo', ['radius', 'element', 'amount']],
  damage: ['Dano em área', ['radius', 'power', 'force', 'status', 'time']],
  pull: ['Puxar para o ponto', ['radius', 'force', 'up']],
  slow: ['Deixar lento', ['radius', 'slowK', 'time']],
  wind: ['Vento (negativo = suga)', ['radius', 'strength', 'time']],
  shake: ['Tremer a câmera', ['strength']],
  sound: ['Tocar som', ['src', 'volume', 'pitch']],
  flash: ['Clarão na tela', ['amount', 'time', 'color']],
  shell: ['Onda de choque (casca)', ['radius', 'time', 'color', 'glow']],
  implode: ['Onda que se fecha', ['radius', 'time', 'color', 'glow']],
  ring: ['Anel no chão', ['radius', 'time', 'color', 'glow']],
  bolts: ['Raios saindo', ['radius', 'n']],
  sky: ['Raio caindo do céu', ['height', 'glow']],
  scorch: ['Queimar a grama', ['radius']],
  fires: ['Focos de fogo no chão', ['radius', 'n', 'time']],
  light: ['Luz', ['color', 'strength', 'radius', 'time']],
  heal: ['Curar quem lançou', ['n']],
  essence: ['Devolver essência', ['n']],
  dash: ['Impulso em quem lançou', ['force', 'up']],
  cast: ['Lançar outro poder', ['ref']],
  end: ['Terminar o poder', []],
};
export const ACTION_DEFAULTS = { type: 'shake', at: 'point', ref: '', src: 'synth:magic', radius: 5, power: 20, force: 10, up: 0, strength: 1, amount: 1, n: 8, time: 1, height: 40, slowK: 0.5, volume: 0.8, pitch: 1, glow: 2, color: '#ffffff', element: 'auto', status: 'none', grow: false };
export const ACTION_LIMITS = { radius: [0.1, 100], power: [0, 5000], force: [-100, 100], up: [-60, 60], strength: [-200, 400], amount: [0, 10], n: [0, 500], time: [0.02, 60], height: [2, 200], slowK: [0, 1], volume: [0, 2], pitch: [0.1, 4], glow: [0, 20] };
export const EVENT_DEFAULTS = { name: 'Evento', on: true, trigger: 'impact', every: 0.5, delay: 0, chance: 1, once: false, actions: [] };
export const EVENT_LIMITS = { every: [0.05, 30], delay: [0, 20], chance: [0, 1] };
export const MAX_LAYERS = 16, MAX_EVENTS = 24, MAX_ACTIONS = 10;

// animação do corpo ao lançar: pose do boneco (pose) ou um clipe importado (só para quem tem modelo)
export const ANIM_MODES = [['fit', 'Ajustar ao tempo de conjuração'], ['once', 'Tocar uma vez'], ['loop', 'Repetir enquanto dura']];
export const ANIM_DEFAULTS = { file: '', clip: '', mode: 'fit', speed: 1 };
// recolorir um poder do jogo (kind 'game')
export const TINT_DEFAULTS = { on: false, hue: 0, sat: 1, bright: 1, color: '#8050ff', paint: 0 }; // paint: pinta tudo com uma cor só (0..1)
export const CAST_AIMS = [['start', 'Ao apertar a tecla'], ['fire', 'No fim da conjuração (acompanha a mira)']];

export const POWER_DEFAULTS = {
  id: '', name: 'Novo poder', icon: '✨', element: 'fire', slot: 4, enabled: true,
  kind: 'projectile', pose: 'throw',
  // atributos
  cost: 10, cooldown: 1, castTime: 0.3, recover: 0.3, hideWeapon: true,
  power: 40, damage: 0.5, force: 10, radius: 5, status: 'none', burnTime: 4, wind: 4, shake: 0.6,
  // projétil
  speed: 35, gravity: 0, size: 0.4, maxTime: 3, count: 1, spread: 8,
  // feixe
  range: 30, duration: 1.5, tick: 0.2, width: 0.35,
  // golpe no alvo / onda
  delay: 0.4, height: 25, growTime: 0.5,
  aimWhen: 'start',   // quando a mira é decidida (CAST_AIMS)
  // projétil: segue a mira / procura alvos (graus por segundo), atravessa, quica, acelera, rajada
  steer: 0, homing: 0, homingRange: 15, pierce: 0, bounces: 0, bounceK: 0.7, accel: 0, shotDelay: 0,
  // gasto contínuo (por segundo) dos poderes seguráveis; upkeepGrow: quanto o tamanho encarece
  upkeep: 0, upkeepGrow: 1,
  // orbe controlável: nasce a minDist, vai até range na mira; cresce até growTo vezes em growSecs
  growTo: 1, growSecs: 8, floorGap: 0.5, stopOnBody: false,
  // sugar: raio (radius), puxão (pull), quem tem resistência >= resistMin não é engolido: fica lento (slowK)
  hold: false, // feixe: dura enquanto a tecla está apertada
  capture: false, resistMin: 0.4, slowK: 0.4, maxHeld: 8, coreK: 1.2, swirl: 1,
  // orbe x prédios do mapa: arranca pedaços (rip por segundo, raio ripSize) até ripRange x o raio da sucção,
  // objetos até ripWhole m³ saem inteiros; tudo cresce com o orbe. Os destroços são puxados e engolidos.
  ripRange: 1.6, rip: 5, ripSize: 1.4, ripWhole: 60,
  // ripGrow: quanto o tamanho multiplica os pedaços por segundo (1 = 10x maior arranca 10x mais) ·
  // mapEat: o que o orbe ENCOSTA some na hora (x raio do orbe; 0 = não) ·
  // dustSpiral: cortina de poeira que nasce do chão e sobe em espiral até o orbe (quantidade x; 0 = sem) e opacidade
  ripGrow: 1, mapEat: 1, dustSpiral: 1, dustSpiralOpacity: 0.6,
  // sucção do orbe: distância (x raio) e força por distância: colado (suckNear), na borda (suckFar), queda (suckCurve: 1 reta, 2+ só perto)
  suckRange: 1, suckNear: 1.95, suckFar: 0.25, suckCurve: 1.7,
  // distorção da imagem em volta do poder (lente)
  lens: false, lensPower: 1, lensSize: 3,
  // rajada em cone
  angle: 70,
  // levitar enquanto carrega (Onda de Choque) · tempo ainda no ar depois de soltar
  levitate: 0, hover: 0.5, lockMove: false,
  // explosão padrão do jogo (mesmos ajustes da pasta 💥 Explosão dos poderes do jogo)
  explosion: 'none', exScale: 1, exPower: 1,
  exFlash: 1, exFlashTime: 0.14, exShockSpeed: 90, exShockReach: 2.2, exSmoke: 1, exSmokeTime: 7, exSmokeDrag: 1.4,
  exFlare: 1, exFlareDelay: 0, exFlareTime: 0.6, exFlareSize: 0.12, exForce: 1, exWindReach: 1.2, exWindLinger: 1, exLiftDust: 1,
  exLight: 1, exLightRange: 6, exLightTime: 0.7,
  // onda de choque (casca que se expande, anel no chão, clarão na tela, raios saindo)
  shock: false, shockColor: '#6aa8ff', shockGlow: 1.8, shockSize: 1, shockTime: 0.6, shockRing: true, screenFlash: 0, shockBolts: 0, groundArcs: 0,
  // chão: grama queimada e focos de fogo
  scorch: 0, fires: 0, fireTime: 7,
  // raios: arcos na mão carregando, raio do céu no golpe no alvo, raios pulando para alvos perto
  chargeArcs: 0, skyBolt: false, column: true, chain: 0, chainRange: 10,
  // prender e arrastar (Prisão de Vento): power = dano por segundo preso, burst = dano ao estourar
  grabWidth: 1.6, minDist: 4, follow: 9, lift: 1.5, throwForce: 1.2, maxThrow: 30, burst: 40, grabSize: 1, bosses: false,
  // funil segurável (Tornado): anda a speed até a mira, puxa (pull) e levanta (liftForce) quem chega perto
  turn: 2.5, pull: 10, liftForce: 8, edgeDamage: 0.2,
  // visual
  light: '#ffaa55', lightPower: 40, core: true, impact: 'sphere',
  shader: SHADER_DEFAULTS,
  emitters: [], layers: [], events: [],
  anim: ANIM_DEFAULTS,
  // segurar a tecla para carregar: até chargeMax s, dano x chargePower e tamanho x chargeSize no máximo
  chargeHold: false, chargeMax: 1.5, chargePower: 2, chargeSize: 1.5,
  // tetos em x vezes o normal (scale.js): ao lançar · com Power Up (0 = igual) · segurando/crescendo (0 = livre)
  maxSizeK: 0, maxDmgK: 0, maxSizePuK: 0, maxDmgPuK: 0, maxSizeHoldK: 0, maxDmgHoldK: 0,
  // joga para o alto quem é acertado (m/s a mais para cima)
  launch: 0,
  // área em chamas depois do impacto: dura zoneTime s, raio x zoneSize, zonePower de dano por segundo
  zoneTime: 0, zoneSize: 1, zonePower: 10,
  // jato contínuo: calor acumulado segurando (heatTime s até o máximo; heatMax = dano x no máximo)
  heatTime: 0, heatMax: 2,
  // rajada em cone: explode ao bater num obstáculo ou alvo
  coneBoom: false,
  // salto: subida e avanço (m/s); airJumps = impulsos extras no ar (tecla de novo); dive = tecla no ar mergulha
  leapUp: 14, leapForward: 16, airJumps: 0, airUp: 12, dive: false, diveSpeed: 45, diveBoost: 1.6, flightDamage: false,
  // chuva: raio da área onde caem
  area: 8,
  // gravidade: tempo erguido e dificuldade de resistir · órbita: altura e tempo de cada esfera voltar depois de parar
  // um projétil · campo: quanto dano a menos (0..1) e se a cúpula anda com quem lançou · camPull: câmera se afasta (m)
  liftTime: 1, resistHard: 1, orbitY: 2, blockTime: 2.5, guard: 0.6, domeFollow: true, camPull: 0,
  // Técnica de quem lança: gasta menos essência (techSave por ponto: lançar, gasto contínuo, defender) e bate mais (techDmg por ponto,
  // além do que a Técnica já dá a todo poder)
  techSave: 0, techDmg: 0,
  // gravidade segurável: holdMax = tempo máximo segurando (0 = enquanto houver essência); cresce até cobrir o alvo (coverK x o raio dele;
  // 0 = não cresce) e aí gasta mais (upkeepGrow); growK = quanto Técnica/Power Up aumentam a coluna; cada "clique" de quem resiste gasta
  // resistCost de essência, + resistPerRes por ponto de Resistência dele
  holdMax: 0, coverK: 1.35, growK: 0, resistCost: 0.8, resistPerRes: 0.04,
  // disputa Técnica × Resistência (combat/duel.js)
  duelBase: 10, duelK: 1, duelFree: 0.4, duelDmg: 0.35, duelHard: 0.5, slowMin: 0.06,
  // alvo mais forte que quem lançou (vida e atributos): essência x força^gapK, até gapMax vezes. seal: o alvo não usa poderes; sealLoose: nem quem resiste e anda
  gapK: 0.5, gapMax: 12, seal: true, sealLoose: true,
  // cada tentativa do alvo de se livrar custa pela força dele (combat/duel.js strainOf) e cansa mais a cada segundo preso
  resistForce: 1, resistMax: 40, resistGrow: 0.15,
  // campo: velocidade de quem lançou, dano que os inimigos dentro causam (x), preço de cada golpe parado (fixo + por dano),
  // golpe mais forte que blockMax (+ blockPerTech por ponto de Técnica) quebra o campo; quanto passa parado (leak) e ao quebrar (breakLeak)
  selfSlow: 0.45, weakK: 0.6, blockCost: 2, blockPerDmg: 0.25, blockMax: 110, blockPerTech: 4, leak: 0, breakLeak: 0.5,
  // substitui um poder do jogo (mesmo id: mesma tecla, árvore de habilidades e nível)
  replaces: '',
  // kind 'game'
  base: '', game: {}, shaders: {}, tint: TINT_DEFAULTS,
};

export const ELEMENT_DEFAULTS = { id: '', name: 'Novo elemento', icon: '✦', color: '#9fe8ff', color2: '#1d4a66' };

// limites de cada número (min, max): o servidor corta o que vier de fora
export const POWER_LIMITS = {
  liftTime: [0, 5], resistHard: [0.2, 10], orbitY: [0, 10], blockTime: [0.1, 30], guard: [0, 0.95], camPull: [0, 20],
  techSave: [0, 1], techDmg: [0, 1], holdMax: [0, 600], coverK: [0, 5], growK: [0, 1], resistCost: [0, 50], resistPerRes: [0, 2],
  duelBase: [0.1, 200], duelK: [0, 4], duelFree: [0, 0.95], duelDmg: [0, 3], duelHard: [0, 3], slowMin: [0, 1], gapK: [0, 3], gapMax: [1, 100], resistForce: [0, 3], resistMax: [1, 500], resistGrow: [0, 5],
  selfSlow: [0, 1], weakK: [0, 1], blockCost: [0, 200], blockPerDmg: [0, 10], blockMax: [0, 10000], blockPerTech: [0, 500], leak: [0, 1], breakLeak: [0, 1],
  slot: [1, 9], cost: [0, 500], cooldown: [0, 120], castTime: [0, 5], recover: [0, 5],
  power: [0, 5000], damage: [0, 20], force: [0, 100], radius: [0.2, 60], burnTime: [0, 30], wind: [0, 40], shake: [0, 5],
  speed: [1, 200], gravity: [-30, 60], size: [0.05, 5], maxTime: [0.2, 20], count: [1, 80], spread: [0, 90],
  range: [2, 200], duration: [0.1, 120], tick: [0.05, 2], width: [0.02, 30],
  delay: [0, 5], height: [2, 120], growTime: [0.05, 5], lightPower: [0, 400],
  angle: [5, 360], levitate: [0, 20], hover: [0, 5],
  exScale: [0.1, 5], exPower: [0, 5], exFlash: [0, 5], exFlashTime: [0.02, 2], exShockSpeed: [5, 400], exShockReach: [0, 10], exSmoke: [0, 5], exSmokeTime: [0, 30],
  exSmokeDrag: [0, 10], exFlare: [0, 5], exFlareDelay: [0, 3], exFlareTime: [0, 5], exFlareSize: [0, 1], exForce: [0, 10], exWindReach: [0, 5], exWindLinger: [0, 5],
  exLiftDust: [0, 5], exLight: [0, 10], exLightRange: [0, 30], exLightTime: [0, 5],
  shockGlow: [0, 20], shockSize: [0.1, 5], shockTime: [0.05, 5], screenFlash: [0, 1], shockBolts: [0, 30], groundArcs: [0, 20],
  grabWidth: [0.2, 10], minDist: [0, 60], follow: [1, 30], lift: [0, 10], throwForce: [0, 10], maxThrow: [0, 80], burst: [0, 5000], grabSize: [0.2, 5],
  turn: [0.2, 20], pull: [0, 60], liftForce: [0, 60], edgeDamage: [0, 1],
  steer: [0, 1080], homing: [0, 1080], homingRange: [1, 80], pierce: [0, 50], bounces: [0, 20], bounceK: [0, 1.5], accel: [-200, 400], shotDelay: [0, 2],
  upkeep: [0, 500], upkeepGrow: [0, 5], growTo: [0.1, 20], growSecs: [0.1, 120], floorGap: [0, 20],
  resistMin: [0, 1.01], slowK: [0, 1], maxHeld: [0, 30], coreK: [0.1, 10], swirl: [0, 5], ripRange: [0, 5], rip: [0, 60], ripSize: [0.3, 6], ripWhole: [0, 2000], ripGrow: [0, 3], mapEat: [0, 3], suckRange: [0.1, 6], suckNear: [0, 8], suckFar: [0, 4], suckCurve: [0.2, 5], dustSpiral: [0, 4], dustSpiralOpacity: [0, 1], lensPower: [0, 5], lensSize: [1, 12],
  scorch: [0, 3], fires: [0, 40], fireTime: [0, 60], chargeArcs: [0, 60], chain: [0, 12], chainRange: [1, 60],
  maxSizeK: [0, 20], maxDmgK: [0, 20], maxSizePuK: [0, 40], maxDmgPuK: [0, 40], maxSizeHoldK: [0, 60], maxDmgHoldK: [0, 60],
  chargeMax: [0.1, 10], chargePower: [1, 10], chargeSize: [1, 5], launch: [0, 60], zoneTime: [0, 30], zoneSize: [0.1, 5], zonePower: [0, 2000],
  heatTime: [0, 20], heatMax: [1, 10], leapUp: [0, 80], leapForward: [0, 80], airJumps: [0, 5], airUp: [0, 80], diveSpeed: [5, 150], diveBoost: [1, 5], area: [0.5, 60],
};
export const SHADER_LIMITS = { intensity: [0, 20], noise: [0.1, 20], speed: [-10, 10], fresnel: [0.2, 8], opacity: [0, 1] };
export const EMITTER_LIMITS = {
  rate: [0, 1500], count: [0, 600], life: [0.02, 10], lifeVar: [0, 1], size0: [0, 20], size1: [0, 20], speed: [0, 120], spread: [0, 1],
  offset: [0, 20], buoyancy: [-40, 40], drag: [0, 20], turbulence: [0, 40], glow: [0, 20], alpha: [0, 1],
};
export const MAX_EMITTERS = 16;
export const MAX_POWERS = 120;
export const MAX_ELEMENTS = 20;

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v, d) => (HEX.test(String(v)) ? String(v).toLowerCase() : d);
const clampNum = (v, [a, b], d) => { const n = +v; return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const pick = (v, list, d) => (list.some(([k]) => k === v) ? v : d);
const str = (v, d, n = 40) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : d);
const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);

export function powerId(name, taken = []) {
  const base = 'cp_' + (slug(name) || 'poder');
  let id = base, n = 2;
  while (taken.includes(id)) id = base + '_' + n++;
  return id;
}
export function elementId(name, taken = []) {
  const base = 'ce_' + (slug(name) || 'elemento');
  let id = base, n = 2;
  while (taken.includes(id) || BASE_ELEMENTS.includes(id)) id = base + '_' + n++;
  return id;
}

const FILE = /^[a-z0-9_\-. ()]{1,80}$/i;
const file = (v) => (typeof v === 'string' && FILE.test(v) && !v.includes('..') ? v : '');
const nums = (r, lims, d, out) => { for (const [k, lim] of Object.entries(lims)) out[k] = clampNum(r[k], lim, d[k]); return out; };
const GLSL_MAX = 16000;
const RESERVED = ['uTime', 'uSpeed', 'uNoise', 'uFres', 'uIntensity', 'uAlpha', 'uSeed', 'uGrow', 'uA', 'uB', 'uC'];
function normalizeUniforms(list, full) {
  const out = [];
  for (const u of (Array.isArray(list) ? list : []).slice(0, 48)) {
    if (!u || !/^u[A-Za-z0-9_]{1,30}$/.test(u.n) || out.some((x) => x.n === u.n) || (!full && RESERVED.includes(u.n))) continue;
    if (Array.isArray(u.v)) { if (u.v.length >= 2 && u.v.length <= 4) out.push({ n: u.n, v: u.v.map((x) => clampNum(x, [-1e5, 1e5], 0)) }); }
    else out.push({ n: u.n, v: clampNum(u.v, [-1e5, 1e5], 0) });
  }
  return out;
}

export function normalizeShader(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = SHADER_DEFAULTS;
  const out = { preset: pick(r.preset, SHADER_PRESETS, d.preset), colorA: hex(r.colorA, d.colorA), colorB: hex(r.colorB, d.colorB), additive: r.additive !== false,
    colorC: hex(r.colorC, d.colorC), blend: pick(r.blend, BLENDS, d.blend), side: pick(r.side, SIDES, d.side),
    glsl: typeof r.glsl === 'string' ? r.glsl.slice(0, GLSL_MAX) : '', vert: typeof r.vert === 'string' ? r.vert.slice(0, GLSL_MAX) : '', uniforms: normalizeUniforms(r.uniforms, r.preset === 'full') };
  for (const [k, lim] of Object.entries(SHADER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  return out;
}

export function normalizeEmitter(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = EMITTER_DEFAULTS;
  const out = { name: str(r.name, d.name), on: r.on !== false, when: pick(r.when, EMIT_WHEN, d.when), style: pick(r.style, EMIT_STYLES, d.style),
    dir: pick(r.dir, EMIT_DIRS, d.dir), ground: r.ground !== false, shape: pick(r.shape, EMIT_SHAPES, d.shape), grow: !!r.grow,
    color0: hex(r.color0, d.color0), color1: hex(r.color1, d.color1), color2: hex(r.color2, d.color2) };
  for (const [k, lim] of Object.entries(EMITTER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  return out;
}

export function normalizeLayer(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, d = LAYER_DEFAULTS;
  const out = nums(r, LAYER_LIMITS, d, {
    name: str(r.name, d.name), on: r.on !== false, when: pick(r.when, LAYER_WHEN, d.when), geo: pick(r.geo, LAYER_GEOS, d.geo), grow: r.grow !== false,
    billboard: !!r.billboard, align: !!r.align, model: file(r.model), anim: file(r.anim), clip: str(r.clip, '', 80), animLoop: r.animLoop !== false, useShader: !!r.useShader,
    tint: hex(r.tint, d.tint), shader: normalizeShader(r.shader), swarmShape: pick(r.swarmShape, SWARM_SHAPES, d.swarmShape),
  });
  for (const k of ['copies', 'count', 'tail']) out[k] = Math.round(out[k]);
  return out;
}

export function normalizeAction(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, d = ACTION_DEFAULTS;
  return nums(r, ACTION_LIMITS, d, {
    type: ACTION_TYPES[r.type] ? r.type : d.type, at: pick(r.at, EVENT_AT, d.at), ref: str(r.ref, '', 60), src: /^(synth:[a-z]{1,20}|file:[\w\-. ()]{1,80})$/i.test(r.src) ? r.src : d.src,
    color: hex(r.color, d.color), element: pick(r.element, EXPLOSION_TYPES, d.element), status: pick(r.status, POWER_STATUS, d.status), grow: !!r.grow,
  });
}

export function normalizeEvent(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, d = EVENT_DEFAULTS;
  return nums(r, EVENT_LIMITS, d, { name: str(r.name, d.name), on: r.on !== false, trigger: pick(r.trigger, EVENT_TRIGGERS, d.trigger), once: !!r.once,
    actions: (Array.isArray(r.actions) ? r.actions : []).slice(0, MAX_ACTIONS).map(normalizeAction) });
}

// ajustes do poder do jogo: só números e ligado/desligado (game.js usa apenas os que o poder original tem)
function normalizeGame(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 150)) {
    if (!/^[a-zA-Z]\w{0,40}$/.test(k) || k in Object.prototype) continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(5000, Math.max(-5000, v));
  }
  return out;
}
function normalizeShaderMap(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' ? raw : {}).slice(0, 12)) {
    if (!/^[a-z]{1,20}$/.test(k) || k in Object.prototype || !v || typeof v !== 'object') continue;
    out[k] = { vert: typeof v.vert === 'string' ? v.vert.slice(0, GLSL_MAX) : '', frag: typeof v.frag === 'string' ? v.frag.slice(0, GLSL_MAX) : '', uniforms: normalizeUniforms(v.uniforms, true) };
  }
  return out;
}

export function normalizePower(raw, elementIds = BASE_ELEMENTS) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = POWER_DEFAULTS;
  const id = /^cp_[a-z0-9_]{1,40}$/.test(r.id) ? r.id : powerId(r.name);
  const out = {
    id, name: str(r.name, d.name, 32), icon: str(r.icon, d.icon, 8), element: elementIds.includes(r.element) ? r.element : d.element,
    enabled: r.enabled !== false, kind: pick(r.kind, POWER_KINDS, d.kind), pose: pick(r.pose, POWER_POSES, d.pose),
    status: pick(r.status, POWER_STATUS, d.status), impact: pick(r.impact, IMPACT_SHAPES, d.impact),
    hideWeapon: r.hideWeapon !== false, core: r.core !== false, light: hex(r.light, d.light),
    explosion: pick(r.explosion, EXPLOSION_TYPES, d.explosion), lockMove: !!r.lockMove,
    shock: !!r.shock, shockRing: r.shockRing !== false, shockColor: hex(r.shockColor, d.shockColor), skyBolt: !!r.skyBolt, column: r.column !== false, bosses: !!r.bosses, seal: r.seal !== false, sealLoose: r.sealLoose !== false,
    shader: normalizeShader(r.shader),
    emitters: (Array.isArray(r.emitters) ? r.emitters : []).slice(0, MAX_EMITTERS).map(normalizeEmitter),
    layers: (Array.isArray(r.layers) ? r.layers : []).slice(0, MAX_LAYERS).map(normalizeLayer),
    events: (Array.isArray(r.events) ? r.events : []).slice(0, MAX_EVENTS).map(normalizeEvent),
    anim: { file: file(r.anim?.file), clip: str(r.anim?.clip, '', 80), mode: pick(r.anim?.mode, ANIM_MODES, 'fit'), speed: clampNum(r.anim?.speed, [0.05, 10], 1) },
    aimWhen: pick(r.aimWhen, CAST_AIMS, d.aimWhen), hold: !!r.hold, chargeHold: !!r.chargeHold, coneBoom: !!r.coneBoom, dive: !!r.dive, flightDamage: !!r.flightDamage,
    replaces: typeof r.replaces === 'string' && /^[a-z][a-z0-9_-]{1,40}$/i.test(r.replaces) && !r.replaces.startsWith('cp_') ? r.replaces : '', capture: !!r.capture, lens: !!r.lens, stopOnBody: !!r.stopOnBody, domeFollow: r.domeFollow !== false,
    base: typeof r.base === 'string' && /^[a-z][a-z0-9-]{1,40}$/i.test(r.base) ? r.base : '', game: normalizeGame(r.game), shaders: normalizeShaderMap(r.shaders),
    tint: { on: !!r.tint?.on, hue: clampNum(r.tint?.hue, [-180, 180], 0), sat: clampNum(r.tint?.sat, [0, 4], 1), bright: clampNum(r.tint?.bright, [0, 5], 1), color: hex(r.tint?.color, d.tint.color), paint: clampNum(r.tint?.paint, [0, 1], 0) },
  };
  for (const [k, lim] of Object.entries(POWER_LIMITS)) out[k] = clampNum(r[k], lim, d[k]);
  out.slot = Math.round(out.slot); out.count = Math.round(out.count);
  for (const k of ['shockBolts', 'groundArcs', 'fires', 'chain', 'pierce', 'bounces', 'maxHeld', 'airJumps']) out[k] = Math.round(out[k]);
  return out;
}

export function normalizeElement(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = ELEMENT_DEFAULTS;
  const id = /^ce_[a-z0-9_]{1,40}$/.test(r.id) ? r.id : elementId(r.name);
  return { id, name: str(r.name, d.name, 24), icon: str(r.icon, d.icon, 8), color: hex(r.color, d.color), color2: hex(r.color2, d.color2) };
}

export function normalizePowerData(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const elements = [];
  for (const e of (Array.isArray(r.elements) ? r.elements : []).slice(0, MAX_ELEMENTS)) {
    const n = normalizeElement(e);
    if (!elements.some((x) => x.id === n.id)) elements.push(n);
  }
  const ids = [...BASE_ELEMENTS, ...elements.map((e) => e.id)];
  const powers = [];
  for (const p of (Array.isArray(r.powers) ? r.powers : []).slice(0, MAX_POWERS)) {
    const n = normalizePower(p, ids);
    if (!powers.some((x) => x.id === n.id)) powers.push(n);
  }
  return { elements, powers };
}

// "#rrggbb" → "r,g,b" (cores da barra de poderes)
export const rgbOf = (h, k = 1) => [1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(h.slice(i, i + 2), 16) * k))).join(',');

// poder pronto para começar a editar (com um rastro e uma explosão de partículas)
export function newPower(taken, element = 'fire', color = '#ff7a28') {
  return normalizePower({
    ...POWER_DEFAULTS, id: powerId('poder', taken), element, explosion: 'auto', impact: 'none',
    shader: { ...SHADER_DEFAULTS, colorB: color },
    light: color,
    emitters: [
      { ...EMITTER_DEFAULTS, name: 'Rastro', when: 'trail', rate: 120, life: 0.45, size0: 0.7, size1: 0.15, speed: 1, color1: color },
      { ...EMITTER_DEFAULTS, name: 'Explosão', when: 'impact', count: 60, life: 0.7, size0: 1.2, size1: 0.2, speed: 9, drag: 3, color1: color },
      { ...EMITTER_DEFAULTS, name: 'Carregando', when: 'charge', rate: 60, life: 0.3, size0: 0.5, size1: 0.05, speed: 0.6, dir: 'random', color1: color },
    ],
  }, [...BASE_ELEMENTS, element]);
}
