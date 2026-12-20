// ---------------------------------------------------------------------------
// Cutscenes: o formato salvo, os tipos de trilha e os valores padrão.
// Arquivo puro (sem three.js, sem navegador): o servidor usa igual para conferir o que grava.
//
// Arquivo: assets/cutscenes/cutscenes.json → { version: 1, scenes: [ cena, ... ] }
//
// Uma cena:
//   id, name, duration (s), fps (encaixe da linha do tempo), bars (faixas pretas, 0..0.3)
//   hideHud, skippable, freeze (o mundo para), protect (não leva dano), hideNpcs, hideCreatures
//   after: onde o jogador fica no fim ('back' | 'actor' | 'point'), next: cena que toca em seguida
//   trigger: quando ela começa no jogo (ver TRIGGERS)
//   actors: [ { id, name, kind, ref, x, y, z, ry, scale, ground, ... } ]   (ver ACTOR_KINDS)
//   tracks: [ { id, type, actor, name, mute, lock, smooth, keys: [ { id, t, ease, ...campos } ] } ]
//
// Trilhas (TRACKS) têm 3 jeitos (mode):
//   'value'  o valor é interpolado entre os keyframes (câmera, movimento, luz do dia...)
//   'span'   cada item dura `d` segundos e vale enquanto está tocando (animação, partículas, texto, som...)
//   'event'  dispara uma vez quando a linha do tempo passa por ele (poder, explosão...)
// Para criar um tipo novo: descreva os campos aqui e o que ele faz em runtime.js (HANDLERS). O editor
// monta o formulário sozinho a partir de `fields`.
// ---------------------------------------------------------------------------

export const EASES = {
  linear: 'Constante', smooth: 'Suave', in: 'Acelera', out: 'Freia', inout: 'Acelera e freia',
  back: 'Passa e volta', elastic: 'Elástico', bounce: 'Quica', hold: 'Corte (segura até o próximo)',
};
const P = Math.PI;
export function ease(kind, k) {
  switch (kind) {
    case 'hold': return 0;
    case 'linear': return k;
    case 'in': return k * k * k;
    case 'out': return 1 - (1 - k) ** 3;
    case 'inout': return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    case 'back': return 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
    case 'elastic': return k <= 0 ? 0 : k >= 1 ? 1 : 2 ** (-10 * k) * Math.sin((k * 10 - 0.75) * (2 * P) / 3) + 1;
    case 'bounce': {
      const n = 7.5625, d = 2.75;
      if (k < 1 / d) return n * k * k;
      if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
      if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
      return n * (k -= 2.625 / d) * k + 0.984375;
    }
    default: return k * k * (3 - 2 * k); // smooth
  }
}

export const ACTOR_KINDS = {
  player: { icon: '🧍', name: 'Jogador (dublê)', hint: 'Uma cópia do seu personagem: mesmo modelo, arma e forma. O de verdade fica escondido durante a cena.' },
  human: { icon: '🧑', name: 'Boneco', hint: 'Personagem humano com as cores que você escolher. Aceita todos os golpes e poses.' },
  npc: { icon: '👨‍🌾', name: 'Aldeão (NPC)', hint: 'Cópia de um aldeão da aba NPCs.' },
  creature: { icon: '🐉', name: 'Criatura / boss', hint: 'Criatura do catálogo, com as animações do modelo dela.' },
  model: { icon: '📦', name: 'Modelo importado', hint: 'Arquivo 3D que já está no servidor (com as animações que ele tiver).' },
  shape: { icon: '🧊', name: 'Forma simples', hint: 'Caixa, esfera ou cilindro colorido (objeto de cena, portal, plataforma).' },
  point: { icon: '📍', name: 'Ponto invisível', hint: 'Não aparece: serve de alvo para a câmera, os poderes e os efeitos.' },
};

export const TRIGGERS = {
  manual: 'Só manual (painel, editor ou outra cena)', start: 'Ao entrar no jogo', key: 'Ao apertar uma tecla',
  area: 'Ao entrar numa área', talk: 'Depois de falar com um aldeão', kill: 'Ao derrotar uma criatura', quest: 'Ao concluir uma quest',
};
export const REPEATS = { session: 'Uma vez por partida', once: 'Uma vez só (guarda neste navegador)', always: 'Sempre' };

// ---------- campos ----------
// n = número, s = lista, t = texto, b = liga/desliga, c = cor; show(k): quando o campo aparece
const n = (k, label, def, min, max, step = 0.1, extra = {}) => ({ k, label, type: 'num', def, min, max, step, ...extra });
const s = (k, label, def, opts, extra = {}) => ({ k, label, type: 'select', def, opts, ...extra });
const t = (k, label, def = '', extra = {}) => ({ k, label, type: 'text', def, ...extra });
const b = (k, label, def, extra = {}) => ({ k, label, type: 'bool', def, ...extra });
const c = (k, label, def, extra = {}) => ({ k, label, type: 'color', def, ...extra });
// posição (x, y, z) no mundo ou em relação a um ator
const pos = (hint = '', show = null) => [
  { k: 'x', label: 'X (m)', type: 'num', def: 0, step: 0.1, group: 'pos', hint, show },
  { k: 'y', label: 'Y (m)', type: 'num', def: 0, step: 0.1, group: 'pos', show },
  { k: 'z', label: 'Z (m)', type: 'num', def: 0, step: 0.1, group: 'pos', show },
];
const actorF = (k, label, extra = {}) => ({ k, label, type: 'actor', def: '', ...extra });
// "onde": num ponto do mundo ou preso num ator
const WHERE = [
  actorF('at', 'Preso em', { none: 'Ponto do mundo', hint: 'Escolha um ator para o efeito sair dele (X/Y/Z viram a distância até ele).' }),
  s('part', 'Parte do corpo', 'body', [['body', 'Pés + distância abaixo'], ['handR', 'Mão direita'], ['handL', 'Mão esquerda'], ['head', 'Cabeça']], { show: (o) => !!o.at }),
  ...pos('Ponto do mundo: Y é a altura no mundo. Preso num ator: distância até ele (Z = frente dele).'),
];

export const FX_KINDS = [
  ['explosion', '💥 Explosão completa'], ['flash', '✨ Clarão'], ['ring', '⭕ Anel no chão'], ['shell', '🫧 Onda de choque (esfera)'], ['implode', '🌀 Implosão (esfera que fecha)'],
  ['light', '💡 Luz'], ['fire', '🔥 Pegar fogo'], ['groundfire', '🔥 Focos de fogo no chão'], ['shock', '⚡ Eletrocutar'], ['electric', '⚡ Explosão elétrica'],
  ['bolt', '🌩️ Raio (do ponto até o alvo)'], ['sky', '🌩️ Relâmpago do céu'], ['arcs', '⚡ Arcos no chão'], ['charge', '⚡ Carga elétrica no lugar'], ['sparks', '🎇 Faíscas'],
  ['scorch', '⚫ Marca de queimado'], ['dust', '🌫️ Poeira'], ['wind', '💨 Onda de vento (grama e árvores)'],
  ['bag', '🥊 Balançar saco de pancada perto'], ['striker', '🤺 Boneco de treino ataca o ponto'],
];
const fxIs = (...a) => (o) => a.includes(o.kind);
const fxNot = (...a) => (o) => !a.includes(o.kind);

export const PARTICLE_PRESETS = {
  fire: { name: 'Fogo', system: 'fire', ramp: 'fire', rate: 60, speed: 2, spread: 0.6, up: 1, life: 0.8, size0: 0.8, size1: 1.8, alpha: 0.25, buoy: 4, turb: 3, drag: 1.5 },
  smoke: { name: 'Fumaça', system: 'smoke', ramp: 'smoke', rate: 14, speed: 1.2, spread: 0.6, up: 1, life: 3, size0: 1, size1: 4, alpha: 0.4, buoy: 1.2, turb: 1.5, drag: 1 },
  ember: { name: 'Brasas', system: 'embers', ramp: 'ember', rate: 30, speed: 3, spread: 1, up: 1, life: 1.6, size0: 0.12, size1: 0.04, alpha: 1, buoy: 2, turb: 3, drag: 0.8 },
  sparks: { name: 'Faíscas elétricas', system: 'sparks', ramp: 'spark', rate: 60, speed: 6, spread: 1, up: 0, life: 0.5, size0: 0.1, size1: 0.03, alpha: 1, buoy: -6, turb: 0, drag: 1.5 },
  plasma: { name: 'Plasma', system: 'fire', ramp: 'plasma', rate: 50, speed: 1.5, spread: 0.7, up: 0.5, life: 0.9, size0: 0.6, size1: 1.4, alpha: 0.3, buoy: 1, turb: 4, drag: 1.5 },
  wind: { name: 'Vento mágico', system: 'embers', ramp: 'wind', rate: 40, speed: 3, spread: 1, up: 0.3, life: 1.2, size0: 0.12, size1: 0.05, alpha: 1, buoy: 1, turb: 6, drag: 0.6 },
  steam: { name: 'Vapor / neblina', system: 'smoke', ramp: 'steam', rate: 16, speed: 0.8, spread: 1, up: 0.2, life: 4, size0: 2, size1: 6, alpha: 0.16, buoy: 0.2, turb: 1, drag: 1 },
};

// efeitos sonoros prontos (feitos na hora em sound.js, sem arquivo)
export const SOUNDS = {
  boom: 'Explosão', impact: 'Impacto', whoosh: 'Vento rápido (whoosh)', thunder: 'Trovão', rumble: 'Tremor grave', riser: 'Tensão subindo', heartbeat: 'Coração',
  bell: 'Sino', drone: 'Som sombrio (fundo)', wind: 'Vento (fundo)', magic: 'Magia', hit: 'Golpe',
};

// ---------- tipos de trilha ----------
export const TRACKS = {
  camera: {
    name: 'Câmera', icon: '🎥', color: '#6aa8ff', group: 'Câmera e tela', mode: 'value', single: true, path: true,
    fields: [
      actorF('attach', 'Segue o ator', { none: 'Não (ponto do mundo)', hint: 'A posição vira a distância até o ator: a câmera anda junto com ele.' }),
      b('turn', 'Gira junto com ele', false, { show: (o) => !!o.attach, hint: 'Ligado: "atrás do ator" continua atrás quando ele vira.' }),
      ...pos(''),
      actorF('look', 'Olha para', { none: 'Direção fixa (giro abaixo)' }),
      n('lookY', 'Altura do olhar', 1.3, -5, 20, 0.05, { show: (o) => !!o.look }),
      n('yaw', 'Giro (°)', 0, -180, 180, 1, { show: (o) => !o.look }),
      n('pitch', 'Inclinação (°)', 0, -89, 89, 1, { show: (o) => !o.look }),
      n('roll', 'Tombo (°)', 0, -180, 180, 1),
      n('fov', 'Zoom (campo de visão °)', 50, 5, 120, 1, { hint: 'Menor = mais perto (teleobjetiva). Maior = mais aberto.' }),
      n('sway', 'Câmera na mão', 0, 0, 3, 0.05, { hint: 'Balanço leve, como alguém segurando a câmera.' }),
    ],
  },
  shake: {
    name: 'Tremor da câmera', icon: '📳', color: '#8aa0ff', group: 'Câmera e tela', mode: 'span', dur: 0.6,
    fields: [n('amount', 'Força', 0.8, 0, 5, 0.05), b('fade', 'Vai sumindo', true)],
  },
  screen: {
    name: 'Tela (escurecer, faixas)', icon: '⬛', color: '#9aa4b2', group: 'Câmera e tela', mode: 'value', single: true,
    fields: [n('fade', 'Cobrir a tela', 0, 0, 1, 0.01, { hint: '0 = normal, 1 = só a cor.' }), c('color', 'Cor', '#000000'), n('bars', 'Faixas pretas', 0.11, 0, 0.3, 0.005)],
  },
  flash: {
    name: 'Clarão na tela', icon: '⚡', color: '#e8f0ff', group: 'Câmera e tela', mode: 'event',
    fields: [n('opacity', 'Força', 0.8, 0, 1, 0.01), n('time', 'Duração (s)', 0.35, 0.02, 5, 0.01), c('color', 'Cor', '#ffffff'), b('dark', 'Escurecer em vez de clarear', false)],
  },
  grade: {
    name: 'Cores da imagem', icon: '🎨', color: '#d58aff', group: 'Câmera e tela', mode: 'value', single: true, capture: 'grade',
    fields: [n('exposure', 'Exposição', 0.9, 0, 4, 0.01), n('saturation', 'Saturação', 1.1, 0, 3, 0.01, { hint: '0 = preto e branco.' }), n('contrast', 'Contraste', 1.06, 0, 2, 0.01),
      n('warmth', 'Temperatura', 0.3, -2, 2, 0.01), n('vignette', 'Bordas escuras', 0.35, 0, 2, 0.01), n('bloomStrength', 'Brilho (bloom)', 0.35, 0, 3, 0.01)],
  },
  text: {
    name: 'Texto e falas', icon: '💬', color: '#ffd76a', group: 'Câmera e tela', mode: 'span', dur: 3,
    fields: [
      s('style', 'Tipo', 'dialogue', [['dialogue', 'Fala (caixa com nome)'], ['subtitle', 'Legenda'], ['title', 'Letreiro no meio'], ['caption', 'Texto no canto (lugar, data)']]),
      t('who', 'Quem fala', '', { show: (o) => o.style === 'dialogue', hint: 'Vazio = sem nome.' }),
      t('text', 'Texto', 'Escreva aqui', { long: true }),
      t('sub', 'Linha menor', '', { show: (o) => o.style === 'title' || o.style === 'caption' }),
      c('color', 'Cor', '#ffffff'),
      n('size', 'Tamanho (x)', 1, 0.3, 4, 0.05),
      b('type', 'Escrever letra por letra', true, { show: (o) => o.style === 'dialogue' || o.style === 'subtitle' }),
      b('wait', 'Esperar a pessoa apertar', false, { hint: 'No fim do texto a cena pausa até apertar Enter, E ou clicar.' }),
    ],
  },

  move: {
    name: 'Movimento', icon: '🚶', color: '#7be08a', group: 'Atores', mode: 'value', actor: true, path: true,
    fields: [
      ...pos('Ator no chão: Y é a altura acima do terreno (0 = pisando).'),
      n('ry', 'Virado para (°)', 0, -180, 180, 1, { show: (o) => o.face !== 'path' }),
      s('face', 'Para onde olha', 'path', [['path', 'Para onde está andando'], ['fixed', 'Direção fixa (giro acima)'], ['actor', 'Para outro ator']]),
      actorF('faceTo', 'Ator que ele olha', { show: (o) => o.face === 'actor' }),
      s('pose', 'Jeito de se mover', 'auto', [['auto', 'Automático (anda, corre, cai)'], ['fly', 'Voando'], ['slide', 'Deslizar (sem andar)']], { hint: 'Automático escolhe andar ou correr pela velocidade entre os keyframes.' }),
    ],
  },
  anim: {
    name: 'Animação', icon: '🤸', color: '#ffb15a', group: 'Atores', mode: 'span', actor: true, dur: 1, exclusive: true,
    fields: [
      { k: 'anim', label: 'Animação', type: 'anim', def: 'clip:jab' },
      n('speed', 'Velocidade (x)', 1, 0.05, 8, 0.05),
      n('offset', 'Começa em (s)', 0, 0, 60, 0.05, { hint: 'Pula o começo da animação.' }),
      b('loop', 'Repetir até acabar', false),
      b('fit', 'Esticar para caber', true, { hint: 'A animação toca inteira dentro da duração do bloco.', show: (o) => !o.loop }),
    ],
  },
  power: {
    name: 'Poder', icon: '🔥', color: '#ff7a4a', group: 'Atores', mode: 'event', actor: true,
    fields: [
      { k: 'power', label: 'Poder', type: 'power', def: 'fireball' },
      s('aim', 'Mira', 'forward', [['forward', 'Para a frente do ator'], ['actor', 'Em outro ator'], ['point', 'Num ponto do mundo']]),
      actorF('target', 'Alvo', { show: (o) => o.aim === 'actor' }),
      n('dist', 'Distância da mira (m)', 20, 1, 200, 0.5, { show: (o) => o.aim === 'forward' }),
      ...pos('Onde o poder acerta.', (o) => o.aim === 'point'),
      n('size', 'Tamanho (x)', 1, 0.1, 8, 0.05),
      n('hold', 'Segurar por (s)', 1, 0, 30, 0.05, { hint: 'Para poderes que se seguram: solta depois desse tempo.' }),
      b('world', 'Estraga as casas', false, { hint: 'Só vale quando a cena toca no jogo, não na prévia do editor.' }),
    ],
  },
  powerup: {
    name: 'Power Up (aura)', icon: '🌟', color: '#ffd23a', group: 'Atores', mode: 'span', actor: true, dur: 2, resume: true,
    fields: [{ k: 'element', label: 'Elemento', type: 'element', def: 'fire' }, n('level', 'Nível ao soltar', 0.6, 0, 1, 0.05), b('explode', 'Explode no fim', false)],
  },
  form: {
    name: 'Transformação', icon: '🐯', color: '#ff9a40', group: 'Atores', mode: 'event', actor: true, state: true,
    fields: [{ k: 'form', label: 'Forma', type: 'form', def: 'tiger' }, b('quiet', 'Sem efeitos', false)],
  },
  weapon: {
    name: 'Arma na mão', icon: '🗡️', color: '#c8d4e8', group: 'Atores', mode: 'event', actor: true, state: true,
    fields: [{ k: 'weapon', label: 'Arma', type: 'weapon', def: 'sword' }],
  },
  look: {
    name: 'Aparecer, tamanho e giro', icon: '👁️', color: '#b8f0c0', group: 'Atores', mode: 'value', actor: true,
    fields: [b('visible', 'Visível', true), n('scale', 'Tamanho (x)', 1, 0.01, 20, 0.01), n('tilt', 'Tombar para frente (°)', 0, -360, 360, 1), n('roll', 'Tombar de lado (°)', 0, -360, 360, 1), n('spin', 'Girar (°)', 0, -3600, 3600, 1, { hint: 'Soma ao giro do movimento. 360 = uma volta.' })],
  },

  fx: {
    name: 'Efeito', icon: '💥', color: '#ff5a7a', group: 'Efeitos', mode: 'event',
    fields: [
      s('kind', 'Efeito', 'explosion', FX_KINDS),
      { k: 'element', label: 'Elemento', type: 'element', def: 'fire', show: fxIs('explosion') },
      ...WHERE,
      n('radius', 'Tamanho / raio (m)', 5, 0.1, 80, 0.1, { show: fxNot('bolt', 'sparks') }),
      n('power', 'Força (x)', 1, 0.05, 10, 0.05, { show: fxIs('explosion', 'light', 'electric', 'sparks', 'dust', 'wind', 'bolt', 'sky', 'bag') }),
      n('time', 'Duração (s)', 0.6, 0.05, 60, 0.05, { show: fxIs('flash', 'ring', 'shell', 'implode', 'light', 'fire', 'groundfire', 'shock', 'bolt', 'sky', 'charge', 'scorch') }),
      c('color', 'Cor', '#ff9a50', { show: fxIs('flash', 'ring', 'shell', 'implode', 'light', 'bolt', 'sky') }),
      actorF('to', 'Raio vai até', { none: 'Ponto abaixo', show: fxIs('bolt') }),
      { k: 'tx', label: 'Alvo X', type: 'num', def: 0, step: 0.1, show: (o) => o.kind === 'bolt' && !o.to },
      { k: 'ty', label: 'Alvo Y', type: 'num', def: 0, step: 0.1, show: (o) => o.kind === 'bolt' && !o.to },
      { k: 'tz', label: 'Alvo Z', type: 'num', def: 0, step: 0.1, show: (o) => o.kind === 'bolt' && !o.to },
      n('shake', 'Treme a câmera', 0, 0, 5, 0.05),
    ],
  },
  particles: {
    name: 'Partículas', icon: '🎆', color: '#ff8ad0', group: 'Efeitos', mode: 'span', dur: 2, resume: true,
    fields: [
      s('preset', 'Começar de um pronto', 'fire', Object.entries(PARTICLE_PRESETS).map(([k, v]) => [k, v.name]), { preset: true, hint: 'Troca todos os valores abaixo pelos do pronto.' }),
      ...WHERE,
      s('shape', 'Sai de', 'sphere', [['sphere', 'Esfera (todo lado)'], ['cone', 'Jato (para cima / frente)'], ['ring', 'Anel no chão'], ['rain', 'Chuva (cai de cima)'], ['inward', 'Puxadas para o centro'], ['spiral', 'Espiral subindo']]),
      n('area', 'Tamanho da área (m)', 0.5, 0, 60, 0.05),
      n('rate', 'Quantidade por segundo', 60, 1, 1500, 1),
      n('speed', 'Velocidade (m/s)', 2, 0, 60, 0.1), n('spread', 'Abertura do jato', 0.6, 0, 2, 0.05), n('up', 'Empurra para cima', 1, -3, 3, 0.05),
      n('life', 'Vida (s)', 0.8, 0.05, 15, 0.05), n('size0', 'Tamanho no começo', 0.8, 0.01, 20, 0.01), n('size1', 'Tamanho no fim', 1.8, 0.01, 30, 0.01),
      n('alpha', 'Opacidade', 0.25, 0.01, 1, 0.01), n('buoy', 'Sobe (+) ou cai (−)', 4, -30, 30, 0.5), n('turb', 'Turbulência', 3, 0, 20, 0.1), n('drag', 'Freio do ar', 1.5, 0, 10, 0.1),
      s('system', 'Textura', 'fire', [['fire', 'Fogo (brilha)'], ['smoke', 'Fumaça (opaca)'], ['embers', 'Brasa (ponto brilhante)'], ['sparks', 'Faísca']]),
      s('ramp', 'Cores', 'fire', [['fire', 'Fogo'], ['fireHot', 'Fogo quente'], ['ember', 'Brasa'], ['spark', 'Elétrico'], ['plasma', 'Plasma'], ['smoke', 'Fumaça escura'], ['wind', 'Vento'], ['steam', 'Vapor branco'], ['custom', 'Minhas cores']]),
      c('c0', 'Cor no começo', '#ffd080', { show: (o) => o.ramp === 'custom' }), c('c1', 'Cor no meio', '#ff6020', { show: (o) => o.ramp === 'custom' }), c('c2', 'Cor no fim', '#400800', { show: (o) => o.ramp === 'custom' }),
      n('glow', 'Brilho (x)', 2, 0, 10, 0.1, { show: (o) => o.ramp === 'custom' }),
    ],
  },
  sound: {
    name: 'Som e música', icon: '🔊', color: '#7ad0e0', group: 'Efeitos', mode: 'span', dur: 2, resume: true,
    fields: [
      { k: 'src', label: 'Som', type: 'sound', def: 'synth:boom' },
      n('volume', 'Volume', 0.8, 0, 2, 0.01), n('pitch', 'Tom / velocidade (x)', 1, 0.1, 4, 0.01),
      n('fadeIn', 'Entra em (s)', 0, 0, 20, 0.05), n('fadeOut', 'Some em (s)', 0.2, 0, 20, 0.05), b('loop', 'Repetir até acabar', false),
    ],
  },

  time: {
    name: 'Hora do dia', icon: '🌅', color: '#ffb84a', group: 'Mundo', mode: 'value', single: true, capture: 'time',
    fields: [n('hour', 'Hora', 12, 0, 48, 0.1, { hint: '6 nasce, 12 no alto, 18 se põe, 0 meia-noite. Acima de 24 = dia seguinte (para passar da meia-noite).' })],
  },
  weather: {
    name: 'Clima', icon: '🌩️', color: '#8fb8d8', group: 'Mundo', mode: 'value', single: true, capture: 'weather',
    fields: [n('storm', 'Tempestade', 0, 0, 1, 0.01), n('wind', 'Força do vento', 1, 0, 8, 0.05), n('windDir', 'Direção do vento (°)', 20, -180, 360, 1), n('clouds', 'Nuvens', 0.5, 0, 1, 0.01), n('fog', 'Neblina (x)', 1, 0.5, 60, 0.1, { hint: '1 = normal. Maior = mais fechada.' })],
  },
  speed: {
    name: 'Câmera lenta / velocidade', icon: '⏱️', color: '#a8ffea', group: 'Mundo', mode: 'value', single: true,
    fields: [n('v', 'Velocidade (x)', 1, 0.02, 4, 0.01, { hint: '0,2 = câmera lenta. Afeta tudo: atores, efeitos e a própria linha do tempo.' })],
  },
  world: {
    name: 'Ação no jogo', icon: '🎲', color: '#c0a0ff', group: 'Mundo', mode: 'event', game: true,
    fields: [
      s('action', 'O que acontece', 'spawn', [['spawn', 'Surgir uma criatura de verdade'], ['boss', 'Surgir um boss de verdade'], ['destroy', 'Destruir casas na área'], ['rebuild', 'Reconstruir o vilarejo'], ['heal', 'Curar o jogador'], ['xp', 'Dar XP ao jogador'], ['money', 'Dar moedas ao jogador']],
        { hint: 'Só acontece quando a cena toca no jogo (na prévia do editor, não). Criaturas e bosses surgem quando a cena acaba (no multiplayer, para todos).' }),
      { k: 'ref', label: 'Criatura', type: 'creature', def: '', show: (o) => o.action === 'spawn' },
      { k: 'boss', label: 'Boss', type: 'boss', def: '', show: (o) => o.action === 'boss' },
      n('count', 'Quantas', 1, 1, 20, 1, { show: (o) => o.action === 'spawn' || o.action === 'boss', hint: 'Mais de uma: aparecem espalhadas em volta do ponto.' }),
      n('spread', 'Espalhar (m)', 2.5, 0, 40, 0.5, { show: (o) => (o.action === 'spawn' || o.action === 'boss') && o.count > 1 }),
      actorF('at', 'No lugar do ator', { none: 'Ponto do mundo', show: (o) => ['spawn', 'boss', 'destroy'].includes(o.action), hint: 'O ator some e a criatura de verdade fica no lugar dele.' }),
      ...pos('', (o) => !o.at && ['spawn', 'boss', 'destroy'].includes(o.action)),
      n('radius', 'Raio (m)', 8, 1, 80, 0.5, { show: (o) => o.action === 'destroy' }),
      n('amount', 'Quantidade', 50, 1, 100000, 1, { show: (o) => ['heal', 'xp', 'money'].includes(o.action) }),
    ],
  },
};
export const GROUPS = ['Câmera e tela', 'Atores', 'Efeitos', 'Mundo'];

// ---------- valores novos ----------
let seq = 0;
export const uid = (p = 'k') => p + Date.now().toString(36).slice(-5) + (seq = (seq + 1) % 46656).toString(36) + Math.floor(Math.random() * 1296).toString(36);
export const slug = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export const SCENE_DEFAULTS = {
  id: '', name: 'Cutscene nova', duration: 10, fps: 30, bars: 0.11,
  hideHud: true, skippable: true, freeze: true, protect: true, hideNpcs: false, hideCreatures: true,
  after: 'back', ax: 0, az: 0, ary: 0, next: '',
};
export const TRIGGER_DEFAULTS = { type: 'manual', key: 'KeyL', x: 0, z: 0, r: 5, ref: '', repeat: 'session', delay: 0 };
export const ACTOR_DEFAULTS = {
  id: '', name: 'Ator', kind: 'human', ref: '', x: 0, y: 0, z: 0, ry: 0, scale: 1, ground: true, hidden: false,
  skin: '#f0c9a0', cloth: '#8a3030', pants: '#2a2a35', weapon: 'fists',
  shape: 'box', color: '#8a94a8', w: 1, h: 1, d: 1, glow: 0, size: 2, yaw: 0,
};

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const fin = (v, d) => (v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && Number.isFinite(+v) ? +v : d);
const round = (v) => Math.round(v * 1e4) / 1e4;
function pick(def, src) {
  const out = {};
  for (const [k, v] of Object.entries(def)) {
    const x = isObj(src) ? src[k] : undefined;
    if (typeof v === 'number') out[k] = round(fin(x, v));
    else if (typeof v === 'boolean') out[k] = typeof x === 'boolean' ? x : v;
    else out[k] = typeof x === 'string' ? x.slice(0, 200) : v;
  }
  return out;
}
const safeId = (v, p) => String(v || '').replace(/[^\w-]/g, '').slice(0, 40) || uid(p);

// um keyframe / item de uma trilha, só com os campos conhecidos
export function normalizeKey(type, src) {
  const T = TRACKS[type], o = { id: safeId(src?.id, 'k'), t: Math.max(0, round(fin(src?.t, 0))) };
  if (T.mode === 'value') o.ease = EASES[src?.ease] ? src.ease : 'smooth';
  if (T.mode === 'span') o.d = Math.max(0.02, round(fin(src?.d, T.dur || 1)));
  for (const f of T.fields) {
    const v = src?.[f.k];
    if (f.type === 'num') {
      let x = round(fin(v, f.def));
      if (f.min > 0 || f.k === 'rate') x = Math.max(f.min ?? x, x); // sem teto (o máximo é só a escala do controle)
      o[f.k] = x;
    } else if (f.type === 'bool') o[f.k] = typeof v === 'boolean' ? v : f.def;
    else if (f.type === 'color') o[f.k] = /^#[0-9a-f]{6}$/i.test(v) ? v : f.def;
    else if (f.type === 'select') o[f.k] = f.opts.some(([x]) => x === v) ? v : f.def;
    else o[f.k] = typeof v === 'string' ? v.slice(0, f.long ? 2000 : 200) : f.def;
  }
  return o;
}
export function newKey(type, time = 0, over = {}) {
  const base = type === 'particles' ? { ...PARTICLE_PRESETS[over.preset || 'fire'] } : {};
  delete base.name;
  return normalizeKey(type, { ...base, ...over, id: uid('k'), t: time });
}
export function newTrack(type, actor = '', over = {}) {
  return normalizeTrack({ id: uid('t'), type, actor, keys: [], ...over });
}
function normalizeTrack(src) {
  if (!TRACKS[src?.type]) return null;
  const T = TRACKS[src.type];
  return {
    id: safeId(src.id, 't'), type: src.type, actor: T.actor ? String(src.actor || '').slice(0, 40) : '', name: typeof src.name === 'string' ? src.name.slice(0, 60) : '',
    mute: !!src.mute, lock: !!src.lock, smooth: T.path ? src.smooth !== false : false,
    keys: (Array.isArray(src.keys) ? src.keys : []).slice(0, 2000).map((k) => normalizeKey(src.type, k)).sort((x, y) => x.t - y.t),
  };
}
export function normalizeActor(src) {
  const o = pick(ACTOR_DEFAULTS, src);
  o.id = safeId(src?.id, 'a');
  if (!ACTOR_KINDS[o.kind]) o.kind = 'human';
  o.name = o.name.slice(0, 60) || ACTOR_KINDS[o.kind].name;
  return o;
}
export function normalizeScene(src) {
  const o = pick(SCENE_DEFAULTS, src);
  o.id = slug(o.id || o.name) || 'cena';
  o.duration = Math.min(3600, Math.max(0.5, o.duration));
  o.fps = Math.min(120, Math.max(1, Math.round(o.fps)));
  if (!['back', 'actor', 'point'].includes(o.after)) o.after = 'back';
  o.trigger = pick(TRIGGER_DEFAULTS, src?.trigger);
  if (!TRIGGERS[o.trigger.type]) o.trigger.type = 'manual';
  if (!REPEATS[o.trigger.repeat]) o.trigger.repeat = 'session';
  const ids = new Set();
  o.actors = (Array.isArray(src?.actors) ? src.actors : []).slice(0, 60).map((a) => { const x = normalizeActor(a); while (ids.has(x.id)) x.id += '_'; ids.add(x.id); return x; });
  const tids = new Set();
  o.tracks = (Array.isArray(src?.tracks) ? src.tracks : []).slice(0, 300).map(normalizeTrack).filter(Boolean).map((x) => { while (tids.has(x.id)) x.id += '_'; tids.add(x.id); return x; });
  return o;
}
export function normalizeCutscenes(data) {
  const ids = new Set();
  const scenes = (Array.isArray(data?.scenes) ? data.scenes : []).slice(0, 200).map((x) => {
    const sc = normalizeScene(x);
    while (ids.has(sc.id)) sc.id += '-2';
    ids.add(sc.id);
    return sc;
  });
  return { version: 1, scenes };
}
export const newScene = (name = 'Cutscene nova', over = {}) => normalizeScene({ name, id: slug(name), ...over });

// ---------- leitura das trilhas ----------
// par de keyframes em volta do tempo: { a, b, k } (k já com a suavização do keyframe da esquerda)
export function segment(keys, time) {
  if (!keys.length) return null;
  if (time <= keys[0].t) return { a: keys[0], b: keys[0], k: 0, i: 0 };
  let i = keys.length - 1;
  while (i > 0 && keys[i].t > time) i--;
  const a1 = keys[i], b1 = keys[i + 1];
  if (!b1) return { a: a1, b: a1, k: 0, i };
  const raw = (time - a1.t) / Math.max(1e-6, b1.t - a1.t);
  return { a: a1, b: b1, k: ease(a1.ease, raw), raw, i };
}
const lerp = (x, y, k) => x + (y - x) * k;
const hex = (v) => [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
export function mixColor(x, y, k) {
  const A = hex(x), B = hex(y);
  return '#' + A.map((v, i) => Math.max(0, Math.min(255, Math.round(lerp(v, B[i], k)))).toString(16).padStart(2, '0')).join('');
}
// valor interpolado de todos os campos de uma trilha 'value' (posição e giro da câmera são feitos no runtime)
export function sampleTrack(track, time) {
  const g = segment(track.keys, time);
  if (!g) return null;
  const out = {};
  for (const f of TRACKS[track.type].fields) {
    const va = g.a[f.k], vb = g.b[f.k];
    out[f.k] = f.type === 'num' ? lerp(va, vb, g.k) : f.type === 'color' ? mixColor(va, vb, Math.max(0, Math.min(1, g.k))) : va;
  }
  return out;
}
// curva que passa pelos pontos (Catmull-Rom): valor do campo em k entre os keyframes i e i+1
export function splineAt(keys, i, k, f) {
  const p1 = keys[i][f], p2 = keys[Math.min(i + 1, keys.length - 1)][f];
  const t1 = keys[i].t, t2 = keys[Math.min(i + 1, keys.length - 1)].t, dt = Math.max(1e-6, t2 - t1);
  const K0 = keys[i - 1], K3 = keys[i + 2];
  // um corte ('hold') ou a ponta do caminho: sem inclinação vinda do outro lado
  const m1 = K0 && K0.ease !== 'hold' ? (p2 - K0[f]) / Math.max(1e-6, t2 - K0.t) * dt : (p2 - p1);
  const m2 = K3 && keys[i + 1].ease !== 'hold' ? (K3[f] - p1) / Math.max(1e-6, K3.t - t1) * dt : (p2 - p1);
  const k2 = k * k, k3 = k2 * k;
  return (2 * k3 - 3 * k2 + 1) * p1 + (k3 - 2 * k2 + k) * m1 + (-2 * k3 + 3 * k2) * p2 + (k3 - k2) * m2;
}
