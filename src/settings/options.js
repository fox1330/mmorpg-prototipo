// ---------------------------------------------------------------------------
// Preferências DESTE jogador, salvas neste navegador (menu de configurações: src/ui/menu/).
// Não mudam o config.json (que é de quem hospeda o jogo): entram por cima, só aqui.
//   options.audio.master                       lê
//   setOption('audio', 'master', 0.5)          muda, salva e avisa
//   onOption((grupo, chave, valor) => ...)     ouve (devolve a função que desliga)
//   resetOptions('audio')                      volta ao padrão
// null = usa o valor escolhido por quem hospeda (painel dev).
// Os gráficos ficam em quality.js; as teclas trocadas, em input/remap.js.
// ---------------------------------------------------------------------------
const STORE = 'mmorpg.options';

export const OPTION_DEFAULTS = {
  audio: { master: 1, powers: 1, scenes: 1, ui: 0.5, muteHidden: true },
  camera: { sensX: 1, sensY: 1, invertX: false, invertY: false, zoom: 1, fov: null, shake: 1, dashFov: true },
  touch: { size: 1, opacity: null, camSpeed: null, invertY: null, runAt: null, vibrate: true },
  ui: { scale: 1, minimap: true, mapZoom: 1, quests: true, hints: true, damage: true, bars: true, hurt: true, crosshair: true, fps: false, escMenu: true, pause: true },
};

const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
const saved = read();
export const options = {};
for (const [g, d] of Object.entries(OPTION_DEFAULTS)) {
  options[g] = { ...d };
  for (const [k, v] of Object.entries(saved[g] || {})) if (k in d && (d[k] === null || typeof v === typeof d[k])) options[g][k] = v;
}

const subs = new Set();
function persist() {
  const out = {};
  for (const [g, d] of Object.entries(OPTION_DEFAULTS)) for (const k of Object.keys(d)) if (options[g][k] !== d[k]) (out[g] ||= {})[k] = options[g][k];
  try { localStorage.setItem(STORE, JSON.stringify(out)); } catch { /* sem espaço */ }
}
export function setOption(group, key, value) {
  if (!(key in (OPTION_DEFAULTS[group] || {})) || options[group][key] === value) return;
  options[group][key] = value; persist();
  for (const f of subs) f(group, key, value);
}
export function resetOptions(group) { for (const [k, v] of Object.entries(OPTION_DEFAULTS[group])) setOption(group, k, v); }
export function onOption(fn) { subs.add(fn); return () => subs.delete(fn); }
