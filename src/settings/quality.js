// ---------------------------------------------------------------------------
// Qualidade gráfica deste computador (salva no navegador, vale por cima do config.json de quem hospeda).
// Funciona antes de o jogo carregar (tela inicial): aí mexe só no que está salvo; attach() liga nos ajustes de verdade.
//   quality.attach({ gfx, targets: { gfx, clouds, grass, lakes, leaves, dust }, gpu, mobile })   quality.apply()
//   quality.choose('auto' | predefinição | 'mine')
//   quality.value(id) / setValue(id, v)          opção de gfx-options.js (vira "Personalizado")
//   quality.look(id) / setLook(id, v)            cor da tela: vale com qualquer predefinição
//   quality.saveMine()                           guarda o que está valendo como "Minha"
//   quality.setExtra('limit' | 'dynamic' | 'target', v)
// Salvo: { preset: 'auto' | nome | 'mine' | 'custom', base, set: { opção: valor }, look, mine, limit, dynamic, target, auto }
// ---------------------------------------------------------------------------
import { createAutoQuality } from '../gfx-auto.js';
import { LEVELS, gfxPresets, maxDpr } from './gfx-presets.js';
import { GFX_BY_ID, LOOK_OPTIONS } from './gfx-options.js';

const STORE = 'mmorpg.gfx', DAY = 864e5;
const clone = (o) => JSON.parse(JSON.stringify(o));

function createQuality() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();
  // versão antiga (tela F3): só predefinição + resolução
  if (saved.scale) { saved.set = { ...(saved.set || {}), resolution: saved.scale }; saved.base = saved.preset; if (LEVELS.includes(saved.preset)) saved.preset = 'custom'; delete saved.scale; }
  if (!saved.preset || (saved.preset !== 'auto' && saved.preset !== 'custom' && !(saved.preset === 'mine' && saved.mine) && !LEVELS.includes(saved.preset))) saved.preset = 'auto';
  if (saved.preset === 'custom' && !LEVELS.includes(saved.base)) saved.base = 'Equilibrado';
  const mobileHere = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches || new URLSearchParams(globalThis.location?.search || '').get('touch') === '1';

  let live = null, auto = null; // live: { gfx, targets, gpu, mobile }
  const subs = new Set();
  const tell = () => { for (const f of subs) f(); };
  const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* sem espaço */ } };

  // ajustes de mentira para a tela inicial: a predefinição escolhida + as trocas do jogador
  let draft = null;
  const base = () => (saved.preset === 'auto' ? live?.gfx.settings.preset : null) || (LEVELS.includes(saved.preset) ? saved.preset : saved.base) || (mobileHere() ? 'Equilibrado' : 'Cinematográfico');
  const setNow = () => (saved.preset === 'custom' ? saved.set : saved.preset === 'mine' ? saved.mine.set : null) || {};
  function buildDraft() {
    draft = clone(gfxPresets()[LEVELS.includes(base()) ? base() : 'Equilibrado']);
    draft.gfx = { aoStrength: 0.95, bloomStrength: 0.35, wetResolution: 0.5, shadowRes: 2048, ...draft.gfx };
    draft.lakes = { resolution: 0.4, ...draft.lakes };
    for (const [id, v] of Object.entries(setNow())) GFX_BY_ID[id]?.set(draft, v);
  }
  const T = () => { if (live) return live.targets; if (!draft) buildDraft(); return draft; };

  // ---------- aplicar ----------
  function autoStart() {
    const { gfx, gpu, mobile } = live;
    if (mobile) { gfx.applyPreset(mobile); if (saved.dynamic) auto.holdScale(1 / maxDpr()); return; } // celular: nível fixo
    const cur = 'Cinematográfico';
    const cap = gpu.software ? LEVELS[0] : gpu.integrated ? 'Equilibrado' : cur;
    // o nível que o automático precisou usar vale por um dia: já entra nele (v 2: antes da otimização de 12/2026 ele baixava à toa)
    const last = saved.auto?.v === 2 && Date.now() - saved.auto.at < DAY && LEVELS.includes(saved.auto.level) ? saved.auto.level : cur;
    auto.start([cap, cur, last].reduce((a, b) => (LEVELS.indexOf(b) < LEVELS.indexOf(a) ? b : a)));
  }
  function target() { const t = saved.target || 55, l = saved.limit || 0; auto.settings.targetFps = l ? Math.min(t, l * 0.92) : t; }
  function apply() {
    draft = null;
    if (!live) { tell(); return; }
    const { gfx, targets } = live;
    auto.stop(); target();
    for (const o of LOOK_OPTIONS) delete gfx.look[o.id];
    Object.assign(gfx.look, saved.look || {});
    if (!('exposure' in gfx.look)) gfx.settings.exposure = hostExposure; // as outras cores vêm da predefinição
    if (saved.preset === 'auto') autoStart();
    else {
      gfx.applyPreset(LEVELS.includes(saved.preset) ? saved.preset : saved.preset === 'mine' ? saved.mine.base : saved.base);
      const set = Object.entries(setNow());
      for (const [id, v] of set) GFX_BY_ID[id]?.set(targets, v);
      if (set.length) { gfx.settings.preset = 'Personalizado'; gfx.apply(); }
      if (saved.dynamic) auto.holdScale(gfx.settings.pixelRatio / maxDpr());
    }
    tell();
  }
  let hostExposure = 1.02;

  const api = {
    levels: LEVELS,
    attach(ctx) {
      live = ctx; hostExposure = ctx.gfx.settings.exposure;
      auto = createAutoQuality({ gfx: ctx.gfx, levels: LEVELS });
      auto.hooks.onLevel = (level) => { saved.auto = { level, at: Date.now(), v: 2 }; persist(); tell(); };
      return auto;
    },
    apply,
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    get live() { return !!live; }, get auto() { return auto; }, get gpu() { return live?.gpu || null; },
    get mode() { return saved.preset; },                    // 'auto' | nome | 'mine' | 'custom'
    get base() { return base(); },                          // predefinição por baixo
    get level() { return saved.preset === 'auto' ? (live ? live.gfx.settings.preset : null) : base(); },
    get hasMine() { return !!saved.mine; },
    choose(mode) {
      if (mode === 'mine' && !saved.mine) return;
      saved.preset = mode; delete saved.set; delete saved.base;
      if (mode === 'auto') delete saved.auto; // escolher de novo = tentar de novo do melhor nível
      persist(); apply();
    },
    // ---------- opções ----------
    value: (id) => GFX_BY_ID[id].get(T()),
    enabled: (id) => GFX_BY_ID[id].on?.(T()) !== false,
    setValue(id, v) {
      if (saved.preset !== 'custom') {
        // sai da predefinição (ou do automático) levando o que está na tela agora
        const from = saved.preset, lv = from === 'auto' ? (LEVELS.includes(live?.gfx.settings.preset) ? live.gfx.settings.preset : base()) : from === 'mine' ? saved.mine.base : from;
        saved.set = from === 'mine' ? { ...saved.mine.set } : {};
        if (from === 'auto' && auto?.state.on) saved.set.resolution = auto.state.scale;
        saved.base = lv; saved.preset = 'custom'; auto?.stop();
        if (live && saved.dynamic) auto.holdScale(live.gfx.settings.pixelRatio / maxDpr());
      }
      (saved.set ||= {})[id] = v; persist();
      GFX_BY_ID[id].set(T(), v);
      if (live) {
        live.gfx.settings.preset = 'Personalizado'; live.gfx.apply();
        if (id === 'resolution' && saved.dynamic) auto.holdScale(v);
      }
      tell();
    },
    saveMine() {
      const b = base(), lv = LEVELS.includes(b) ? b : saved.base || 'Equilibrado';
      saved.mine = { base: lv, set: { ...setNow() } };
      if (saved.preset === 'auto' && auto?.state.on) saved.mine.set.resolution = auto.state.scale;
      saved.preset = 'mine'; delete saved.set; delete saved.base; persist(); apply();
    },
    // ---------- cor da tela ----------
    look(id) {
      const o = LOOK_OPTIONS.find((x) => x.id === id);
      return saved.look?.[id] ?? (live ? live.gfx.settings[id] : draft?.gfx?.[id]) ?? o.base;
    },
    get graded() { return !!T().gfx.grading; },
    setLook(id, v) { (saved.look ||= {})[id] = v; persist(); if (live) { live.gfx.look[id] = v; live.gfx.settings[id] = v; live.gfx.apply(); } tell(); },
    resetLook() { delete saved.look; persist(); apply(); },
    // ---------- fluidez ----------
    get limit() { return saved.limit || 0; }, get dynamic() { return !!saved.dynamic; }, get target() { return saved.target || 55; },
    setExtra(k, v) { if (v) saved[k] = v; else delete saved[k]; persist(); if (k === 'dynamic') apply(); else { if (auto) target(); tell(); } },
  };
  return api;
}
export const quality = createQuality();

// Limite de quadros: devolve true quando este quadro deve ser pulado (o relógio continua certo)
let lastT = 0;
export function skipFrame(now) {
  const l = quality.limit;
  if (!l) return false;
  const step = 1000 / l, d = now - lastT;
  if (d < step - 1.5) return true;
  lastT = d > step * 3 ? now : lastT + step; // sem acumular atraso
  return false;
}
