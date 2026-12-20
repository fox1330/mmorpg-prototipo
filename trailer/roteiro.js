// ---------------------------------------------------------------------------
// Edição do trailer: ordem dos cortes e textos. Tempo em BATIDAS da música (128 BPM, 64 = 30 s).
//   cena: id de cenas.js · de: segundo inicial na gravação · vel: velocidade (0.5 = câmera lenta)
//   zoom: [início, fim] · luz: brilho · entrada: 'flash' | 'chicote' | 'glitch' | 'escuro'
// ---------------------------------------------------------------------------
export const BPM = 128, FPS = 30, BATIDAS = 64;

export const CORTES = [
  { cena: 'vila', batidas: 8, de: 0, vel: 0.8, zoom: [1.0, 1.08], entrada: 'escuro' },
  { cena: 'heroi', batidas: 3, de: 0.3, vel: 1, zoom: [1.04, 1.12], entrada: 'flash' },
  { cena: 'voo', batidas: 3, de: 0.2, vel: 1.2, zoom: [1.1, 1.0], luz: 1.2, entrada: 'chicote' },
  { cena: 'lobo', batidas: 2, de: 1.0, vel: 1, zoom: [1.0, 1.25], luz: 1.6, entrada: 'escuro' },
  // ---- virada ----
  { cena: 'combo', batidas: 4, de: 0.08, vel: 1.1, zoom: [1.06, 1.14], entrada: 'flash' },
  { cena: 'aereo', batidas: 4, de: 0.3, vel: 1.3, zoom: [1.12, 1.02], entrada: 'chicote' },
  { cena: 'fogo', batidas: 2.5, de: 0.25, vel: 1.1, zoom: [1.0, 1.1], luz: 1.1, entrada: 'glitch' },
  { cena: 'raio', batidas: 2.5, de: 1.33, vel: 0.8, zoom: [1.05, 1.15], luz: 1.15, entrada: 'flash' },
  { cena: 'buraco', batidas: 3, de: 0.6, vel: 1.2, zoom: [1.0, 1.18], luz: 1.25, entrada: 'chicote' },
  { cena: 'tornado', batidas: 4, de: 1.3, vel: 1.4, zoom: [1.12, 1.0], entrada: 'glitch' },
  { cena: 'transforma', batidas: 1.5, de: 0.3, vel: 1.2, zoom: [1.0, 1.15], luz: 1.1, entrada: 'escuro' },
  { cena: 'transforma', batidas: 2.5, de: 1.85, vel: 0.9, zoom: [1.06, 1.18], luz: 1.15, entrada: 'flash' },
  { cena: 'kheigar', batidas: 6, de: 0.1, vel: 1, zoom: [1.04, 1.14], entrada: 'flash' },
  { cena: 'colosso', batidas: 3, de: 0.4, vel: 1, zoom: [1.15, 1.0], luz: 1.45, entrada: 'escuro' },
  { cena: 'colosso2', batidas: 5, de: 1.9, vel: 1.1, zoom: [1.0, 1.1], luz: 1.35, entrada: 'flash' },
  // ---- metralhadora de cortes ----
  { cena: 'combo', batidas: 0.5, de: 0.95, vel: 0.7, zoom: [1.3, 1.35], entrada: 'flash' },
  { cena: 'buraco', batidas: 0.5, de: 1.6, vel: 1, zoom: [1.35, 1.4], luz: 1.25 },
  { cena: 'aereo', batidas: 0.5, de: 0.6, vel: 1, zoom: [1.3, 1.35] },
  { cena: 'fogo', batidas: 0.5, de: 0.95, vel: 1, zoom: [1.2, 1.25], luz: 1.1 },
  { cena: 'kheigar', batidas: 0.5, de: 0.5, vel: 1, zoom: [1.3, 1.35], entrada: 'glitch' },
  { cena: 'raio', batidas: 0.5, de: 1.15, vel: 1, zoom: [1.2, 1.25] },
  { cena: 'tornado', batidas: 0.5, de: 2.6, vel: 1, zoom: [1.3, 1.35] },
  { cena: 'transforma', batidas: 0.5, de: 1.7, vel: 1, zoom: [1.2, 1.3] },
  { cena: 'final', batidas: 6, de: 0.3, vel: 0.9, zoom: [1.0, 1.08], entrada: 'flash' },
];

// textos grandes (batida inicial e duração)
export const TEXTOS = [
  { em: 1.5, dur: 5.5, texto: 'UM MUNDO VIVO', tamanho: 110, fino: true },
  { em: 8, dur: 3, texto: 'EXPLORE' },
  { em: 11, dur: 3, texto: 'VOE' },
  { em: 16, dur: 3.5, texto: 'LUTE', tamanho: 230 },
  { em: 24, dur: 5, texto: 'DOMINE OS ELEMENTOS', tamanho: 118 },
  { em: 32.5, dur: 3.5, texto: 'DESTRUA TUDO' },
  { em: 37.5, dur: 2.5, texto: 'TRANSFORME-SE', tamanho: 140 },
  { em: 46, dur: 4, texto: 'ENFRENTE GIGANTES', tamanho: 128 },
];

export const FIM = { em: 58, titulo: 'MMORPG', sub: 'PROTÓTIPO', chamada: 'JOGUE NO NAVEGADOR  •  SOZINHO OU COM AMIGOS' };

// efeitos sonoros presos ao que aparece na tela (cena + segundo da gravação)
export const SONS = [
  { cena: 'combo', t: 0.17, som: 'soco' }, { cena: 'combo', t: 0.42, som: 'soco' }, { cena: 'combo', t: 0.75, som: 'soco' },
  { cena: 'combo', t: 1.15, som: 'soco' }, { cena: 'combo', t: 1.85, som: 'soco' },
  { cena: 'aereo', t: 0.6, som: 'soco' }, { cena: 'aereo', t: 1.2, som: 'soco' }, { cena: 'aereo', t: 1.55, som: 'soco' }, { cena: 'aereo', t: 2.55, som: 'soco' },
  { cena: 'fogo', t: 0.95, som: 'explosao' }, { cena: 'raio', t: 1.4, som: 'trovao' }, { cena: 'buraco', t: 0.7, som: 'explosao' },
  { cena: 'transforma', t: 1.87, som: 'explosao' }, { cena: 'kheigar', t: 0.3, som: 'soco' }, { cena: 'kheigar', t: 1.5, som: 'soco' }, { cena: 'kheigar', t: 2.9, som: 'soco' },
  { cena: 'colosso2', t: 2.45, som: 'trovao' }, { cena: 'colosso2', t: 3.8, som: 'explosao' },
];
