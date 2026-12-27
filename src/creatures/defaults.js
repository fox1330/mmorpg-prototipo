// ---------------------------------------------------------------------------
// Criaturas do catálogo (feitas no editor): o formato salvo e os valores padrão.
// Este arquivo é puro (sem three.js, sem navegador): o servidor usa igual.
//
// Catálogo (assets/creatures/catalog.json):
//   { version: 1, creatures: [ criatura, ... ] }
// Pontos no mapa (assets/creatures/spawns.json):
//   { version: 1, spawns: [ { id, creature, x, z, facing, count, radius, respawn }, ... ] }
//
// Uma criatura:
//   id, name, title (letreiro de boss), model (arquivo em assets/creatures/models/), animFiles (animações extras)
//   look:   altura, rotação do modelo, ajuste de altura, travar deslocamento das animações
//   anims:  qual animação do modelo é parada / andar / correr / dano / morte / alerta (+ velocidades)
//   loops:  { 'nome da animação': true (repete em loop) | false (toca uma vez e para no fim) }
//           sem entrada = automático (parado/andar/correr repetem; dano, morte, alerta e ataques uma vez)
//   body:   raio e altura do corpo (onde leva golpes), se bloqueia a passagem
//   stats:  vida, velocidades, visão, comportamento, XP, renascer...
//   boss:   é boss? (barra de vida grande, letreiro, fúria)
//   attacks:[ { id, name, anim, kind: 'melee' | 'projectile' | 'power', dur, speed, damage, ..., hitboxes: [...] } ]
//           kind 'power': lança um poder elemental do jogo (Bola de Fogo, Tornado, poderes do Criador de poder...)
//           pelo id (power), no momento fireAt, mirando no alvo. O dano do poder é multiplicado por stats.damage.
//
// Tempos dos golpes (hitbox e disparo) são FRAÇÕES do ataque (0 = começo, 1 = fim): mudar a
// velocidade da animação não desalinha o golpe.
// ---------------------------------------------------------------------------

export const BEHAVIORS = { aggressive: 'Agressivo (ataca quem chegar perto)', neutral: 'Neutro (só revida)', passive: 'Passivo (foge quando apanha)' };
export const ANIM_SLOTS = { idle: 'Parado', walk: 'Andando', run: 'Correndo', hurt: 'Levando dano', death: 'Morrendo', alert: 'Alerta (viu um alvo)' };

export const LOOK_DEFAULTS = {
  height: 2,          // altura do modelo (m)
  yaw: 0,             // correção da frente do modelo (graus)
  offsetY: 0,         // sobe/desce o modelo (m)
  inPlace: true,      // tira o deslocamento das animações (anda no lugar; quem move é a IA)
  tint: '',           // cor por cima (vazio = cor original), ex.: #ff8080
  shape: '',          // forma pronta desenhada por código (src/creatures/shapes.js), quando não há modelo
};

export const ANIM_DEFAULTS = {
  idle: '', walk: '', run: '', hurt: '', death: '', alert: '',
  walkSpeed: 1,       // velocidade da animação de andar (x)
  runSpeed: 1,        // velocidade da animação de correr (x)
  fade: 0.2,          // transição entre animações (s)
};

export const BODY_DEFAULTS = {
  radius: 0.6,        // raio do corpo (m): onde leva golpes e colide
  height: 2,          // altura do corpo (m)
  solid: true,        // jogadores não atravessam
};

export const STATS_DEFAULTS = {
  hp: 200,
  behavior: 'aggressive',
  walkSpeed: 2.2,      // m/s passeando
  runSpeed: 5,         // m/s perseguindo
  turnRate: 4,         // rad/s
  aggroRange: 18,      // vê alvos até essa distância (m)
  leashRange: 45,      // longe assim de casa: desiste, volta e se cura
  stopDistance: 1.6,   // para de andar a essa distância do alvo (m)
  wander: 6,           // passeia até essa distância do ponto de origem (0 = fica parado)
  wanderPause: 4,      // segundos parado entre passeios
  restTime: 0.6,       // pausa entre ataques (s)
  damage: 1,           // multiplicador de dano de todos os ataques
  attackSpeed: 1,      // velocidade de todos os ataques (x)
  knockResist: 0.3,    // quanto ignora empurrões (0..1)
  str: 3, res: 2, tech: 2,      // atributos: Força e Resistência (barra de resistência, combat/poise.js)
  hurtStun: 0.35,      // tempo travado ao levar um golpe (s; 0 = não para)
  xp: 20,              // XP dado a quem matar (quem estiver perto)
  xpRange: 60,
  respawn: 30,         // segundos para renascer (pontos fixos no mapa)
  corpseTime: 6,       // segundos caído antes de sumir
  fleeHp: 0,           // foge com essa fração de vida (0 = nunca)
  // inteligência (IA)
  keepDistance: 0,     // mantém essa distância do alvo (m): recua se chegar perto (bom para quem usa poderes). 0 = encosta
  strafe: 0.5,         // enquanto espera a recarga perto do alvo, anda de lado em volta dele (0 = nunca, 1 = sempre)
  dodge: 0.25,         // chance de pular para o lado quando o alvo começa um golpe perto (0..1)
  lead: 0.7,           // mira adiantada nos projéteis e poderes: prevê para onde o alvo vai (0 = mira onde ele está)
  callHelp: 12,        // ao ser atacada, chama as criaturas até essa distância (m) para a luta (0 = luta sozinha)
  smartPick: true,     // escolhe o ataque que combina com a distância (senão: só pela chance)
};

export const BOSS_DEFAULTS = {
  enabled: false,      // é boss?
  title: '',           // letreiro ao começar a luta (ex.: "O Devorador")
  hudRange: 80,        // barra de vida aparece até essa distância
  enrageAt: 0.4,       // fúria com essa fração de vida (0 = nunca)
  enrageSpeed: 1.3,    // na fúria: anda e ataca mais rápido (x)
  enrageDamage: 1.3,   // na fúria: dano (x)
  cameraPull: 4,       // câmera se afasta perto dele (m)
};

export const HITBOX_DEFAULTS = {
  x: 0, y: 1, z: 1.2,  // posição relativa à criatura (m): x = direita, y = cima, z = frente
  r: 0.9,              // raio (m)
  from: 0.35, to: 0.55,// quando fica ativa (fração do ataque)
  sweep: false,        // anda até (x2, y2, z2) durante a janela (golpe em arco)
  x2: 0, y2: 1, z2: 1.2,
};

export const ATTACK_DEFAULTS = {
  id: '', name: 'Ataque',
  anim: '',            // animação do modelo
  kind: 'melee',       // 'melee' (hitboxes) | 'projectile' (dispara uma bola) | 'power' (poder elemental do jogo)
  power: '',           // id do poder (kind 'power'), ex.: 'fireball', 'tornado', 'cp_...'
  enabled: true,
  dur: 1.2,            // duração (s) com velocidade 1 (vem da animação)
  speed: 1,            // velocidade da animação (x)
  damage: 12,
  cooldown: 2,         // segundos até poder repetir
  minRange: 0,         // usa com o alvo entre minRange e maxRange (m)
  maxRange: 2.5,
  weight: 1,           // chance relativa entre os ataques possíveis
  knock: 8,            // empurrão (m/s)
  up: 3,               // levanta (m/s)
  stun: 0.4,           // atordoa o alvo (s)
  lunge: 0,            // avança para frente (m/s) durante a janela abaixo
  lungeFrom: 0.2, lungeTo: 0.45,
  trackUntil: 0.3,     // vira para o alvo até essa fração (depois trava a direção)
  hitOnce: true,       // cada alvo leva no máximo um golpe por ataque
  hitboxes: [],
  // projétil
  fireAt: 0.5,         // quando dispara (fração)
  from: { x: 0, y: 1.4, z: 0.8 }, // de onde sai (relativo à criatura)
  projSpeed: 22,       // m/s
  projRadius: 0.7,     // raio da bola (m)
  blast: 2,            // raio da explosão ao bater (m; 0 = só acerta quem tocar)
  projRange: 40,       // some depois de voar isso (m)
  color: '#ff7a30',
};

export const CREATURE_DEFAULTS = {
  id: '', name: 'Criatura nova',
  model: '',           // arquivo em assets/creatures/models/
  animFiles: [],       // arquivos extras só com animações (ex.: um FBX por animação do Mixamo)
  look: LOOK_DEFAULTS, anims: ANIM_DEFAULTS, body: BODY_DEFAULTS, stats: STATS_DEFAULTS, boss: BOSS_DEFAULTS,
  attacks: [],
};

export const SPAWN_DEFAULTS = { id: '', creature: '', x: 0, z: 0, facing: 0, count: 1, radius: 3, respawn: -1 /* -1 = o da criatura */ };

// ---------- normalização (arquivo velho, campo faltando, valor errado) ----------
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
// copia só os campos conhecidos, com o tipo do padrão
function pick(def, src) {
  const out = {};
  for (const [k, v] of Object.entries(def)) {
    const s = isObj(src) ? src[k] : undefined;
    if (typeof v === 'number') out[k] = Number.isFinite(+s) && s !== '' && s !== null ? +s : v;
    else if (typeof v === 'boolean') out[k] = typeof s === 'boolean' ? s : v;
    else if (typeof v === 'string') out[k] = typeof s === 'string' ? s.slice(0, 200) : v;
    else if (Array.isArray(v)) out[k] = Array.isArray(s) ? s : [];
    else if (isObj(v)) out[k] = pick(v, s);
  }
  return out;
}
export const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const safeFile = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);

export function normalizeHitbox(h) { return pick(HITBOX_DEFAULTS, h); }
export function normalizeAttack(a, i = 0) {
  const o = pick(ATTACK_DEFAULTS, a);
  o.id = slug(o.id) || 'atk' + (i + 1);
  o.kind = ['projectile', 'power'].includes(o.kind) ? o.kind : 'melee';
  o.power = String(o.power || '').replace(/[^\w-]/g, '').slice(0, 60);
  o.hitboxes = (Array.isArray(a?.hitboxes) ? a.hitboxes : []).slice(0, 8).map(normalizeHitbox);
  o.dur = Math.max(0.1, o.dur); o.speed = Math.max(0.05, o.speed);
  return o;
}
export function normalizeCreature(c) {
  const o = pick(CREATURE_DEFAULTS, c);
  o.id = slug(o.id || o.name) || 'criatura';
  o.model = safeFile(o.model);
  o.animFiles = (Array.isArray(c?.animFiles) ? c.animFiles : []).map(safeFile).filter(Boolean).slice(0, 40);
  if (!BEHAVIORS[o.stats.behavior]) o.stats.behavior = 'aggressive';
  // loop de cada animação (marcado no editor)
  o.loops = {};
  if (isObj(c?.loops)) for (const [k, v] of Object.entries(c.loops).slice(0, 200)) if (typeof v === 'boolean') o.loops[String(k).slice(0, 120)] = v;
  // duração de cada animação (s): o servidor não abre o modelo, então o editor grava aqui
  o.clips = {};
  if (isObj(c?.clips)) for (const [k, v] of Object.entries(c.clips).slice(0, 200)) if (Number.isFinite(+v) && +v > 0) o.clips[String(k).slice(0, 120)] = +(+v).toFixed(3);
  const ids = new Set();
  o.attacks = (Array.isArray(c?.attacks) ? c.attacks : []).slice(0, 16).map((a, i) => {
    const n = normalizeAttack(a, i);
    while (ids.has(n.id)) n.id += '_';
    ids.add(n.id);
    return n;
  });
  o.body.radius = Math.max(0.1, o.body.radius); o.body.height = Math.max(0.2, o.body.height);
  o.stats.hp = Math.max(1, o.stats.hp);
  return o;
}
export function normalizeCatalog(data) {
  const list = Array.isArray(data?.creatures) ? data.creatures : [];
  const ids = new Set();
  const creatures = [];
  for (const c of list.slice(0, 300)) {
    const n = normalizeCreature(c);
    while (ids.has(n.id)) n.id += '-2';
    ids.add(n.id);
    creatures.push(n);
  }
  return { version: 1, creatures };
}
export function normalizeSpawns(data) {
  const list = Array.isArray(data?.spawns) ? data.spawns : [];
  return { version: 1, spawns: list.slice(0, 500).map((s, i) => {
    const o = pick(SPAWN_DEFAULTS, s);
    o.id = slug(o.id) || 's' + (i + 1);
    o.creature = slug(o.creature);
    o.count = Math.max(1, Math.min(20, Math.round(o.count)));
    return o;
  }).filter((s) => s.creature) };
}
// criatura nova com os padrões
export const newCreature = (name = 'Criatura nova') => normalizeCreature({ name, id: slug(name) });
export const newAttack = (i = 0) => normalizeAttack({ id: 'atk' + (i + 1), name: 'Ataque ' + (i + 1), hitboxes: [{}] }, i);
