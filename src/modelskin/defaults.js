// ---------------------------------------------------------------------------
// Modelo importado para NPCs e criaturas do jogo — dados puros (jogo, servidor e editor).
//   look = { useModel, model, animFiles[], height (m), yaw (°), offsetY (m), inPlace, tint, fade (s),
//            anims: { estado: nome da animação }, speeds: { estado: velocidade (×) } }
// Os arquivos ficam em assets/creatures/models/ (os mesmos do editor de criaturas e do jogador).
//
// Criaturas do jogo (não são do catálogo): assets/creatures/game-models.json
//   → { version: 1, models: { cow: look, ox: look, sheep: look, werewolf: look, 'boss:colossus': look, kheigar: look } }
// ---------------------------------------------------------------------------
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const file = (s) => String(s || '').replace(/^.*[\\/]/, '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
const HEX = /^#[0-9a-fA-F]{6}$/;

// estados de cada tipo de corpo (o que o editor mostra para escolher a animação)
export const NPC_SLOTS = { idle: 'Parado', walk: 'Andando', run: 'Correndo', talk: 'Conversando', brace: 'Segurando-se no vento', air: 'No ar (arremessado)', down: 'Caído', death: 'Morrendo' };
export const ANIMAL_SLOTS = { idle: 'Parado', walk: 'Andando', run: 'Correndo (assustado)', graze: 'Pastando', air: 'No ar (pulo / arremessado)', death: 'Morrendo' };
export const WOLF_SLOTS = { idle: 'Parado', walk: 'Andando', run: 'Correndo', attack: 'Atacando', air: 'No ar (arremessado)', death: 'Morrendo' };
export const BOSS_SLOTS = { idle: 'Parado', walk: 'Andando', attack: 'Atacando', intro: 'Entrada (rugido)', death: 'Morrendo' };
export const FIGHTER_SLOTS = { idle: 'Parado', walk: 'Andando', run: 'Correndo', jump: 'No ar', attack: 'Golpe', hurt: 'Levando dano', death: 'Morrendo' };

// estado sem animação escolhida → usa o próximo da lista
export const SLOT_FALLBACK = {
  run: ['walk', 'idle'], walk: ['idle'], talk: ['idle'], brace: ['idle'], air: ['jump', 'idle'], jump: ['air', 'idle'],
  down: ['death', 'idle'], death: ['down'], graze: ['idle'], attack: ['idle'], hurt: ['idle'], intro: ['attack', 'idle'], alert: ['idle'],
};
// estados que tocam uma vez e param no fim (os outros repetem)
export const SLOT_ONCE = new Set(['death', 'hurt', 'down']);

// procura a animação pelo nome do arquivo/clipe (botão "✨ adivinhar")
export const SLOT_GUESS = {
  idle: /idle|stand|breath|parad|espera/i, walk: /walk|andar|caminh/i, run: /run|sprint|gallop|corr/i,
  talk: /talk|speak|convers|fala/i, brace: /brace|wind|cover|proteg/i, air: /fall|air|jump|cair|queda|pulo/i, jump: /jump|air|pulo/i,
  down: /lying|down|ground|knock|deitad|caid/i, death: /death|die|dead|dying|morr/i, graze: /eat|graze|grass|comer|past/i,
  attack: /attack|atk|bite|slash|punch|swipe|claw|smash|ataq|golpe|mord|soco/i, hurt: /hit|hurt|damage|dano|react/i,
  intro: /roar|taunt|shout|intro|rug|grit|howl/i,
};

export const MODEL_LOOK_DEFAULTS = { useModel: false, model: '', animFiles: [], height: 1.8, yaw: 0, offsetY: 0, inPlace: true, tint: '', fade: 0.2, anims: {}, speeds: {} };

export function normalizeModelLook(o, height = 1.8) {
  const anims = {}, speeds = {};
  for (const [k, v] of Object.entries(o?.anims && typeof o.anims === 'object' ? o.anims : {})) if (/^\w{1,20}$/.test(k) && v) anims[k] = String(v).slice(0, 120);
  for (const [k, v] of Object.entries(o?.speeds && typeof o.speeds === 'object' ? o.speeds : {})) if (/^\w{1,20}$/.test(k) && Number.isFinite(+v)) speeds[k] = clamp(+v, 0.1, 4);
  return {
    useModel: !!o?.useModel,
    model: file(o?.model),
    animFiles: (Array.isArray(o?.animFiles) ? o.animFiles : []).map(file).filter(Boolean).slice(0, 40),
    height: clamp(num(o?.height, height), 0.1, 40),
    yaw: clamp(num(o?.yaw, 0), -180, 180),
    offsetY: clamp(num(o?.offsetY, 0), -10, 10),
    inPlace: o?.inPlace !== false,
    tint: HEX.test(String(o?.tint || '')) ? String(o.tint).toLowerCase() : '',
    fade: clamp(num(o?.fade, 0.2), 0, 1.5),
    anims, speeds,
  };
}
// usa o modelo? (marcado e com arquivo)
export const usesModel = (look) => !!(look && look.useModel && look.model);

// criaturas do jogo que podem trocar de modelo (id → nome, estados, altura padrão)
export const GAME_MODEL_KINDS = {
  cow: { name: '🐄 Vaca', slots: ANIMAL_SLOTS, height: 1.5 },
  ox: { name: '🐂 Boi', slots: ANIMAL_SLOTS, height: 1.6 },
  sheep: { name: '🐑 Ovelha', slots: ANIMAL_SLOTS, height: 1.0 },
  werewolf: { name: '🐺 Lobisomem', slots: WOLF_SLOTS, height: 2.7 },
  'boss:colossus': { name: '👹 Colosso (boss)', slots: BOSS_SLOTS, height: 12 },
  kheigar: { name: '🐯 Kheigar (boss)', slots: FIGHTER_SLOTS, height: 2.4 },
};
export const GAME_MODELS_FILE = 'assets/creatures/game-models.json';

export function normalizeGameModels(data) {
  const src = data?.models && typeof data.models === 'object' ? data.models : {};
  const models = {};
  for (const [id, k] of Object.entries(GAME_MODEL_KINDS)) if (src[id]) models[id] = normalizeModelLook(src[id], k.height);
  return { version: 1, models };
}
