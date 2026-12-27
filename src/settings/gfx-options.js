// ---------------------------------------------------------------------------
// Opções gráficas do menu: cada uma sabe ler e escrever nos ajustes do jogo.
// T = { gfx, clouds, grass, lakes, leaves, dust } — os "settings" de verdade (jogando) ou uma cópia (tela inicial).
//   steps(id, grupo, nome, dica, peso, [[rótulo, { 'gfx.shadows': true, ... }], ...])   escolha em passos
//   range(id, grupo, nome, dica, peso, 'gfx.x', min, max, passo, formato)                número
//   flag(id, grupo, nome, dica, peso, 'gfx.x')                                            ligado / desligado
// peso: 0 nada · 1 leve · 2 médio · 3 pesado (bolinhas no menu). REGRA de graphics.js: nada aqui muda a estrutura
// dos shaders, então nenhuma troca trava o jogo.
// ---------------------------------------------------------------------------
import { maxDpr } from './gfx-presets.js';

const at = (T, path) => { const [a, b] = path.split('.'); return T[a]?.[b]; };
const put = (T, path, v) => { const [a, b] = path.split('.'); if (T[a]) T[a][b] = v; };
const pct = (v) => Math.round(v * 100) + '%';

// passo mais parecido com o que está valendo (predefinições têm valores intermediários)
function nearest(T, list) {
  let best = 0, bd = Infinity;
  list.forEach(([, patch], i) => {
    let d = 0;
    for (const [p, v] of Object.entries(patch)) {
      const c = at(T, p);
      if (typeof v === 'number' && typeof c === 'number') d += Math.abs(c - v) / Math.max(1e-6, Math.abs(c) + Math.abs(v)); else if (c !== v) d += 4;
    }
    if (d < bd - 1e-9) { bd = d; best = i; }
  });
  return best;
}
const steps = (id, group, label, hint, cost, list, extra) => ({ id, group, label, hint, cost, kind: 'steps', labels: list.map((l) => l[0]), get: (T) => nearest(T, list),
  set: (T, i) => { for (const [p, v] of Object.entries(list[Math.max(0, Math.min(list.length - 1, i | 0))][1])) put(T, p, v); }, ...extra });
const range = (id, group, label, hint, cost, path, min, max, step, fmt = pct, extra) => ({ id, group, label, hint, cost, kind: 'range', min, max, step, fmt, get: (T) => at(T, path), set: (T, v) => put(T, path, Math.max(min, Math.min(max, +v))), ...extra });
const flag = (id, group, label, hint, cost, path, extra) => ({ id, group, label, hint, cost, kind: 'flag', get: (T) => !!at(T, path), set: (T, v) => put(T, path, !!v), ...extra });

const shadowsOn = (T) => T.gfx.shadows;
export const GFX_GROUPS = [['image', 'Imagem'], ['light', 'Luz e sombra'], ['world', 'Mundo'], ['effects', 'Efeitos']];
export const GFX_OPTIONS = [
  // ---------- imagem ----------
  range('resolution', 'image', 'Resolução de desenho', 'O que mais pesa na placa de vídeo. Menor = mais fluido e menos nítido.', 3, 'gfx.pixelRatio', 0.3, 1.5, 0.05, pct, {
    get: (T) => T.gfx.pixelRatio / maxDpr(), set: (T, v) => { T.gfx.pixelRatio = Math.max(0.3, Math.min(1.5, +v)) * maxDpr(); } }),
  steps('msaa', 'image', 'Antisserrilhado', 'Suaviza as bordas. Com sombra de contato ou nuvens volumétricas o mínimo é 2x.', 2, [['Desligado', { 'gfx.msaa': 0 }], ['2x', { 'gfx.msaa': 2 }], ['4x', { 'gfx.msaa': 4 }]]),
  // ---------- luz e sombra ----------
  steps('shadows', 'light', 'Sombras', 'Nitidez das sombras do sol e da lua.', 3, [
    ['Desligadas', { 'gfx.shadows': false }], ['Baixas', { 'gfx.shadows': true, 'gfx.shadowRes': 1024 }], ['Médias', { 'gfx.shadows': true, 'gfx.shadowRes': 2048 }],
    ['Altas', { 'gfx.shadows': true, 'gfx.shadowRes': 4096 }], ['Ultra', { 'gfx.shadows': true, 'gfx.shadowRes': 8192 }]]),
  range('shadowDistance', 'light', 'Distância das sombras', 'Até onde as sombras aparecem em volta de você. Mais longe = menos nítidas.', 2, 'gfx.shadowDistance', 15, 80, 5, (v) => Math.round(v) + ' m', { on: shadowsOn }),
  steps('shadowEvery', 'light', 'Atualização das sombras', 'Refazer a sombra em menos quadros alivia PCs fracos.', 1, [['Econômica', { 'gfx.shadowEvery': 3 }], ['Média', { 'gfx.shadowEvery': 2 }], ['Todo quadro', { 'gfx.shadowEvery': 1 }]], { on: shadowsOn }),
  flag('softShadows', 'light', 'Sombras suaves', 'Borda da sombra mais macia.', 1, 'gfx.softShadows', { on: shadowsOn }),
  steps('ao', 'light', 'Sombra de contato', 'Escurece cantos e a base das coisas: dá volume ao mundo.', 2, [['Desligada', { 'gfx.ao': false }], ['Suave', { 'gfx.ao': true, 'gfx.aoStrength': 0.5 }], ['Normal', { 'gfx.ao': true, 'gfx.aoStrength': 0.95 }], ['Forte', { 'gfx.ao': true, 'gfx.aoStrength': 1.4 }]]),
  flag('godRays', 'light', 'Raios de sol', 'Luz atravessando árvores e prédios contra o sol.', 1, 'gfx.godRays'),
  steps('fxLights', 'light', 'Luz dos poderes', 'Quantas explosões e poderes iluminam o cenário ao mesmo tempo.', 2, [0, 1, 2, 3, 4].map((n) => [n ? String(n) : 'Desligada', { 'gfx.fxLights': n }])),
  flag('lampLights', 'light', 'Lampiões à noite', 'Luz de verdade dos lampiões da praça.', 1, 'gfx.lampLights'),
  // ---------- mundo ----------
  steps('drawDistance', 'world', 'Distância de visão', 'Até onde casas, pedras e pessoas são desenhadas.', 2, [['Curta', { 'gfx.drawDistance': 110 }], ['Média', { 'gfx.drawDistance': 180 }], ['Longa', { 'gfx.drawDistance': 400 }], ['Muito longa', { 'gfx.drawDistance': 800 }], ['Máxima', { 'gfx.drawDistance': 2000 }]]),
  steps('terrain', 'world', 'Detalhe do terreno', 'Suavidade dos morros e buracos.', 1, [['Baixo', { 'gfx.terrainDetail': 160 }], ['Médio', { 'gfx.terrainDetail': 240 }], ['Alto', { 'gfx.terrainDetail': 480 }]]),
  steps('grass', 'world', 'Grama', 'Quantidade e detalhe das lâminas.', 3, [
    ['Desligada', { 'grass.enabled': false }],
    ['Baixa', { 'grass.enabled': true, 'grass.quality': 'Leve', 'grass.segments': 1, 'grass.width': 2.2, 'grass.density': 6, 'grass.height': 0.66 }],
    ['Média', { 'grass.enabled': true, 'grass.quality': 'Leve', 'grass.segments': 1, 'grass.width': 1.7, 'grass.density': 8, 'grass.height': 0.7 }],
    ['Alta', { 'grass.enabled': true, 'grass.quality': 'Alta', 'grass.segments': 2, 'grass.width': 1.2, 'grass.density': 12, 'grass.height': 0.7 }],
    ['Ultra', { 'grass.enabled': true, 'grass.quality': 'Alta', 'grass.segments': 2, 'grass.width': 1, 'grass.density': 15, 'grass.height': 0.7 }]]),
  range('grassDistance', 'world', 'Distância da grama', 'Raio de grama em volta de você.', 3, 'grass.distance', 16, 48, 2, (v) => Math.round(v) + ' m', { on: (T) => T.grass.enabled }),
  range('flowers', 'world', 'Flores', 'Quantidade de flores no campo.', 0, 'grass.flowers', 0, 1, 0.1, pct, { on: (T) => T.grass.enabled }),
  steps('grassShadow', 'world', 'Sombra na grama', 'Recebe a sombra das árvores e casas; completa: a grama também faz sombra.', 2, [['Desligada', { 'grass.shadows': false, 'grass.castShadows': false }], ['Recebe', { 'grass.shadows': true, 'grass.castShadows': false }], ['Completa', { 'grass.shadows': true, 'grass.castShadows': true }]], { on: (T) => T.grass.enabled && T.gfx.shadows }),
  steps('clouds', 'world', 'Nuvens', 'Volumétricas: dá para voar por dentro delas.', 3, [
    ['Poucas', { 'clouds.mode': 'Simples', 'clouds.simpleCount': 40 }], ['Simples', { 'clouds.mode': 'Simples', 'clouds.simpleCount': 110 }],
    ['Volumétricas', { 'clouds.mode': 'Volumétrica', 'clouds.steps': 28, 'clouds.lightSteps': 2, 'clouds.resolution': 0.33 }],
    ['Densas', { 'clouds.mode': 'Volumétrica', 'clouds.steps': 40, 'clouds.lightSteps': 3, 'clouds.resolution': 0.33 }],
    ['Ultra', { 'clouds.mode': 'Volumétrica', 'clouds.steps': 56, 'clouds.lightSteps': 3, 'clouds.resolution': 0.5 }]]),
  steps('lakes', 'world', 'Reflexo nos lagos', 'O lago mais perto espelha o mundo.', 2, [['Só o céu', { 'lakes.reflections': false }], ['Baixo', { 'lakes.reflections': true, 'lakes.resolution': 0.25 }], ['Médio', { 'lakes.reflections': true, 'lakes.resolution': 0.33 }], ['Alto', { 'lakes.reflections': true, 'lakes.resolution': 0.5 }]]),
  steps('wet', 'world', 'Rua molhada', 'O asfalto espelha a cidade.', 3, [['Sem reflexo', { 'gfx.wetReflections': false }], ['Baixo', { 'gfx.wetReflections': true, 'gfx.wetResolution': 0.2 }], ['Médio', { 'gfx.wetReflections': true, 'gfx.wetResolution': 0.33 }], ['Alto', { 'gfx.wetReflections': true, 'gfx.wetResolution': 0.5 }]]),
  range('leaves', 'world', 'Folhas ao vento', 'Folhas voando quando venta forte.', 1, 'leaves.count', 0, 5000, 250, (v) => (v ? pct(v / 5000) : 'Nenhuma')),
  // ---------- efeitos ----------
  range('particles', 'effects', 'Partículas dos poderes', 'Faíscas, fogo e fumaça dos poderes.', 2, 'gfx.particles', 0.2, 1, 0.05, pct, { set: (T, v) => { T.gfx.particles = T.gfx.maxParticles = Math.max(0.2, Math.min(1, +v)); } }),
  range('dust', 'effects', 'Poeira e destroços', 'Nuvens de poeira dos desabamentos e do vento.', 1, 'dust.burst', 0.2, 1, 0.1, pct, { set: (T, v) => { T.dust.burst = T.dust.dirtRate = Math.max(0.2, Math.min(1, +v)); } }),
  flag('lens', 'effects', 'Distorção da imagem', 'O buraco negro e o calor entortam o que está atrás.', 1, 'gfx.lens'),
  range('bloom', 'effects', 'Brilho', 'Luz que vaza do fogo, dos raios e do sol.', 1, 'gfx.bloomStrength', 0, 1, 0.05, (v) => (v ? pct(v) : 'Desligado'), {
    get: (T) => (T.gfx.bloom ? T.gfx.bloomStrength : 0), set: (T, v) => { T.gfx.bloom = v > 0; if (v > 0) T.gfx.bloomStrength = Math.min(1, +v); } }),
  flag('grading', 'effects', 'Tratamento de cor', 'Cores de anime. Desligado, os ajustes de cor abaixo (menos a claridade) não têm efeito.', 0, 'gfx.grading'),
];
export const GFX_BY_ID = Object.fromEntries(GFX_OPTIONS.map((o) => [o.id, o]));

// cor da tela: gosto do jogador, vale com qualquer predefinição (inclusive no automático)
const signed = (v) => (v > 0 ? '+' : '') + Math.round(v * 100);
export const LOOK_OPTIONS = [
  { id: 'exposure', label: 'Claridade', hint: 'Clareia ou escurece o jogo inteiro.', min: 0.6, max: 1.6, step: 0.02, base: 1.02, fmt: (v) => Math.round((v / 1.02) * 100) + '%' },
  { id: 'saturation', label: 'Saturação', hint: 'Força das cores.', min: 0, max: 1.8, step: 0.02, base: 1.1, fmt: (v) => Math.round((v / 1.1) * 100) + '%', graded: true },
  { id: 'contrast', label: 'Contraste', hint: 'Diferença entre claro e escuro.', min: 0.8, max: 1.4, step: 0.01, base: 1.13, fmt: (v) => Math.round((v / 1.13) * 100) + '%', graded: true },
  { id: 'warmth', label: 'Temperatura', hint: 'Fria (azulada) ou quente (dourada).', min: -1, max: 1, step: 0.05, base: 0.3, fmt: signed, graded: true },
  { id: 'vignette', label: 'Bordas escuras', hint: 'Escurece os cantos da tela, como no cinema.', min: 0, max: 0.8, step: 0.05, base: 0.35, fmt: pct, graded: true },
];
