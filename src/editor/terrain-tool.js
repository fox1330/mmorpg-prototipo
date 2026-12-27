import * as THREE from 'three';
import { el, num, check, button } from './form.js';
import { terrainHeight, baseHeight } from '../terrain.js';
import { T, startEdit, changed, region, canShape } from '../world/terrain-edits.js';

// ---------------------------------------------------------------------------
// Editor de terreno (dentro do construtor do mapa, botão ⛰ Terreno): pincel redondo no chão.
//   Elevar · Abaixar · Planificar · Suavizar · Grama · Tirar grama · Restaurar
//   Shift = efeito contrário (elevar ↔ abaixar, grama ↔ tirar grama)
//   const tool = createTerrainTool({ scene, groundAt, onStroke(passo), say })
//   tool.set(on) · tool.down(e) · tool.move(e) · tool.up() · tool.update(dt) · tool.panel() · tool.apply(passo, k)
// Quem guarda os pontos é src/world/terrain-edits.js; a torre e a borda do mundo não mudam de altura.
// ---------------------------------------------------------------------------
export const TERRAIN_TOOLS = {
  up: ['▲ Elevar', 'Segure o botão esquerdo e passe: o chão sobe.', '#7dff9a'],
  down: ['▼ Abaixar', 'O chão desce.', '#ffb07d'],
  flat: ['▬ Planificar', 'Deixa plano na altura do ponto onde você clicou (ou na altura escolhida).', '#8fc3ff'],
  smooth: ['≈ Suavizar', 'Tira os degraus e as pontas.', '#d3b8ff'],
  grass: ['🌿 Grama', 'Põe grama, até em cima do chão da cidade e de terra batida.', '#5dff5a'],
  bare: ['✂ Tirar grama', 'Tira a grama e deixa a terra.', '#e0b070'],
  reset: ['↺ Restaurar', 'Volta ao terreno original.', '#ffffff'],
};
const INV = { up: 'down', down: 'up', grass: 'bare', bare: 'grass' };
const N = T.n;

export function createTerrainTool({ scene, groundAt, onStroke, say }) {
  const S = { on: false, tool: 'up', size: 8, force: 5, fixed: false, height: 0 };
  let stroke = null, at = null, last = null, info = null; const btns = {};
  const SEG = 72, ringGeo = new THREE.BufferGeometry(); ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEG * 2 * 3), 3));
  const ring = new THREE.LineSegments(ringGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false }));
  ring.frustumCulled = false; ring.renderOrder = 60; ring.visible = false; scene.add(ring);

  function drawRing(name) {
    ring.visible = S.on && !!at; if (!ring.visible) return;
    const p = ringGeo.attributes.position, pt = (i, k) => { const a = (i / SEG) * Math.PI * 2, x = at.x + Math.cos(a) * S.size, z = at.z + Math.sin(a) * S.size; p.setXYZ(k, x, terrainHeight(x, z) + 0.12, z); };
    for (let i = 0; i < SEG; i++) { pt(i, i * 2); pt(i + 1, i * 2 + 1); }
    p.needsUpdate = true; ring.material.color.set(TERRAIN_TOOLS[name][2]);
    if (info) info.textContent = `Altura do chão no pincel: ${terrainHeight(at.x, at.z).toFixed(2).replace('.', ',')} m`;
  }
  const active = () => (last?.shiftKey && INV[S.tool]) || S.tool;

  function dab(dt) {
    const { H, G } = startEdit(), R = S.size, i0 = Math.max(0, Math.ceil((at.x - R - T.x0) / T.step)), i1 = Math.min(N - 1, Math.floor((at.x + R - T.x0) / T.step)), j0 = Math.max(0, Math.ceil((at.z - R - T.z0) / T.step)), j1 = Math.min(N - 1, Math.floor((at.z + R - T.z0) / T.step));
    const tool = active(), f = S.force, near = 1 - Math.exp(-dt * f * 1.4), soft = tool === 'smooth' ? new Map() : null; let blocked = false;
    const lim = (v) => Math.max(-60, Math.min(60, v));
    if (soft) for (let j = Math.max(0, j0 - 1); j <= Math.min(N - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(N - 1, i1 + 1); i++) { const k = j * N + i; soft.set(k, baseHeight(T.x0 + i * T.step, T.z0 + j * T.step) + H[k]); }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = T.x0 + i * T.step, z = T.z0 + j * T.step, d = Math.hypot(x - at.x, z - at.z) / R; if (d >= 1) continue;
      const k = j * N + i, w = (1 - d * d) ** 2, wide = d < 0.65 ? 1 : 1 - THREE.MathUtils.smoothstep(d, 0.65, 1);
      if (tool === 'grass') G[k] = Math.min(1, G[k] + dt * f * wide);
      else if (tool === 'bare') G[k] = Math.max(-1, G[k] - dt * f * wide);
      else if (!canShape(i, j)) { blocked = true; if (tool === 'reset') G[k] *= 1 - near * wide; }
      else if (tool === 'up') H[k] = lim(H[k] + dt * f * w);
      else if (tool === 'down') H[k] = lim(H[k] - dt * f * w);
      else if (tool === 'flat') { const go = stroke.level - baseHeight(x, z); H[k] = lim(H[k] + (go - H[k]) * near * wide); if (Math.abs(go - H[k]) < 0.01) H[k] = lim(go); }
      else if (tool === 'reset') { H[k] *= 1 - near * wide; G[k] *= 1 - near * wide; if (Math.abs(H[k]) < 0.01) H[k] = 0; if (Math.abs(G[k]) < 0.02) G[k] = 0; }
      else { let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const v = soft.get((j + b) * N + i + a); if (v !== undefined) { s += v; n++; } } H[k] = lim(H[k] + (s / n - soft.get(k)) * Math.min(1, near * 1.6) * wide); }
    }
    if (blocked && !stroke.warned) { stroke.warned = true; say('Embaixo da Torre Áurea e na borda do mundo o chão não muda de altura.', 'err'); }
    const q = stroke.r; q.i0 = Math.min(q.i0, i0); q.j0 = Math.min(q.j0, j0); q.i1 = Math.max(q.i1, i1); q.j1 = Math.max(q.j1, j1);
    if (i1 >= i0 && j1 >= j0) changed(region(i0, j0, i1, j1, true));
  }
  const cut = (A, r) => { const w = r.i1 - r.i0 + 1, out = new Float32Array(w * (r.j1 - r.j0 + 1)); for (let j = r.j0; j <= r.j1; j++) out.set(A.subarray(j * N + r.i0, j * N + r.i1 + 1), (j - r.j0) * w); return out; };
  const paste = (A, r, v) => { const w = r.i1 - r.i0 + 1; for (let j = r.j0; j <= r.j1; j++) A.set(v.subarray((j - r.j0) * w, (j - r.j0 + 1) * w), j * N + r.i0); };

  function up() {
    if (!stroke) return; const { h, g, r } = stroke; stroke = null; if (r.i1 < r.i0 || r.j1 < r.j0) return;
    const reg = region(r.i0, r.j0, r.i1, r.j1), step = { r: reg, h0: cut(h, reg), g0: cut(g, reg), h1: cut(T.H, reg), g1: cut(T.G, reg) };
    if (!step.h0.some((v, i) => v !== step.h1[i]) && !step.g0.some((v, i) => v !== step.g1[i])) return;
    // os objetos se apoiam na altura do ponto mais perto: um vértice de folga em volta
    changed(region(r.i0 - 1, r.j0 - 1, r.i1 + 1, r.j1 + 1)); onStroke(step);
  }
  return {
    S,
    set(on) { S.on = on; if (!on) { up(); ring.visible = false; at = null; } },
    down(e) { last = e; at = groundAt(e); if (!at) return; const { H, G } = startEdit(); stroke = { h: H.slice(), g: G.slice(), r: { i0: N, j0: N, i1: -1, j1: -1 }, level: S.fixed ? S.height : terrainHeight(at.x, at.z) }; },
    move(e) { last = e; at = groundAt(e); },
    shift(v) { if (last && last.shiftKey !== v) last = { clientX: last.clientX, clientY: last.clientY, shiftKey: v }; },
    up,
    update(dt) { if (!S.on) return; if (stroke && at) { dab(Math.min(0.05, dt)); at = groundAt(last) || at; } drawRing(active()); },
    // desfazer / refazer
    apply(step, k) { startEdit(); paste(T.H, step.r, k ? step.h1 : step.h0); paste(T.G, step.r, k ? step.g1 : step.g0); const r = step.r; changed(region(r.i0 - 1, r.j0 - 1, r.i1 + 1, r.j1 + 1)); },
    get painting() { return !!stroke; },
    panel() {
      const note = el('div', { class: 'ed-sub', style: 'margin:6px 0;line-height:1.45' }), pick = (t) => { S.tool = t; for (const [k, b] of Object.entries(btns)) b.classList.toggle('on', k === t); note.textContent = TERRAIN_TOOLS[t][1]; };
      const grid = el('div', { style: 'display:flex;flex-wrap:wrap;gap:4px' }, Object.entries(TERRAIN_TOOLS).map(([k, [label]]) => (btns[k] = button(label, () => pick(k)))));
      info = el('div', { class: 'ed-sub' }, 'Altura do chão no pincel: —'); pick(S.tool);
      return [grid, note,
        num(S, 'size', 'Pincel (m)', { min: 3, max: 60, step: 1, hint: 'Raio do círculo. Também com [ e ].' }), num(S, 'force', 'Força', { min: 0.5, max: 25, step: 0.5, hint: 'Metros por segundo ao elevar e abaixar.' }),
        el('h4', {}, 'Planificar'), check(S, 'fixed', 'Altura escolhida', { hint: 'Desligado: usa a altura do ponto onde você clicou.' }), num(S, 'height', 'Altura (m)', { min: -20, max: 60, step: 0.1, hint: 'O chão da cidade fica em 0,5.' }), info,
        el('div', { class: 'ed-sub', style: 'margin-top:8px;line-height:1.45' }, 'Shift: efeito contrário · Ctrl+Z desfaz · Ctrl+Shift+Z refaz. Objetos do mapa, árvores e pedras acompanham o chão. As casas da vila se ajustam quando o jogo é aberto de novo. Na cidade, rua e calçada são peças do mapa: cada uma sobe inteira.')];
    },
  };
}
