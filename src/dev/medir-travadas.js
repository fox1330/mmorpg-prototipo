// ---------------------------------------------------------------------------
// Medição de travadas, para rodar no console do navegador com o jogo aberto (F12):
//   const m = await import('/src/dev/medir-travadas.js');
//   m.hold();                              para o laço normal: os quadros passam a ser desenhados um a um
//   m.table(await m.sweeps());             gira 360° em vários lugares e mostra o pior quadro de cada um
//   m.table(await m.casts());              cada poder duas vezes: 1ª e 2ª vez
//   m.table(await m.presets());            troca de qualidade
//   m.release();                           volta ao normal
// Cada quadro é medido até a placa de vídeo TERMINAR (lê 1 pixel): funciona com a aba escondida.
// ---------------------------------------------------------------------------
const G = () => window.__game;
let raf = null, held = [];
export function hold() {
  if (raf) return;
  raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (f) => { if (f.name === 'frame') { held = [f]; return 0; } return raf.call(window, f); };
}
export function release() { if (!raf) return; window.requestAnimationFrame = raf; raf = null; for (const f of held) requestAnimationFrame(f); held = []; }
const px = new Uint8Array(4);
let nProg = 0;
export const novos = []; // shaders criados depois de começar a medir
export function step(finish = true) {
  const g = G(), pr = g.renderer.info.programs; if (!nProg) nProg = pr.length; for (; nProg < pr.length; nProg++) novos.push(pr[nProg].name + ' ' + pr[nProg].cacheKey.slice(-160));
  const gl = g.renderer.getContext(), t0 = performance.now();
  g.frame();
  const t1 = performance.now();
  if (finish) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t2 = performance.now(), c = { ...g.glWatch.now(), stages: { ...g.glWatch.now().stages } };
  c.ms = t2 - t0; c.js = t1 - t0; c.readMs = 0;
  return c;
}
// (canal de mensagem: com a aba escondida o setTimeout espera 1 s)
const ch = new MessageChannel(), waiting = []; ch.port1.onmessage = () => waiting.shift()?.();
const tick = () => new Promise((r) => { waiting.push(r); ch.port2.postMessage(0); });
export const pause = async (ms = 0) => { const t = performance.now(); do await tick(); while (performance.now() - t < ms); };
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] || 0;
export function sum(label, list, tags = []) {
  const ms = list.map((c) => c.ms), i = ms.indexOf(Math.max(...ms)), w = list[i], f = (n) => Math.round(n * 10) / 10;
  const tot = (k) => list.reduce((s, c) => s + c[k], 0);
  return { local: label, pior: f(ms[i]), mediana: f(med(ms)), onde: tags[i] ?? i, js: f(w.js), jsMed: f(med(list.map((c) => c.js))), draws: med(list.map((c) => c.calls)), ktri: Math.round(med(list.map((c) => c.tris)) / 1000), links: tot('link'), linkMs: f(tot('linkMs')), novos: tot('use'), texMpx: f(tot('texPx') / 1e6), texMs: f(tot('texMs')), MB: f(tot('bufKB') / 1024), rt: tot('rt'), acima50: ms.filter((x) => x > 50).length, causa: G().glWatch.explain(w), etapas: Object.entries(w.stages).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + ' ' + f(v)).join(' ') };
}
export const table = (rows) => { console.table(rows); return rows; };
export const line = (rows) => rows.map((r) => Object.values(r).join(' | ')).join('\n');
export function put(x, z, y = null) {
  const g = G(), p = g.player; p.position.set(x, y ?? p.position.y, z); p.velocity.set(0, 0, 0);
  if (y == null) p.position.y = p.groundAt?.(x, z) ?? 1;
}
export const PLACES = { vila: [0, 0], vilaCampo: [20, 60], estrada: [0, 250], avenida: [-5, 400], torre: [-5, 470], bairro: [90, 450] };
export async function sweep(label, [x, z, y], n = 24, pitch = null) {
  const g = G(), list = [], tags = [];
  put(x, z, y ?? g.THREE.MathUtils.clamp(0, 0, 0) + 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2; g.tpc.yaw = a; if (pitch != null) g.tpc.pitch = pitch;
    g.tpc.update(1, g.player.object.position);
    list.push(step()); tags.push(Math.round((a * 180) / Math.PI) + 'g');
    if (i % 8 === 7) await pause();
  }
  return sum(label, list, tags);
}
export async function sweeps(rounds = 2, places = PLACES) {
  const out = []; for (const [k, v] of Object.entries(places)) for (let r = 0; r < rounds; r++) out.push(await sweep(`${k} ${r + 1}ª`, v)); return out;
}
export async function run(label, fn, frames = 60, gap = 0) {
  const list = []; await fn?.(); for (let i = 0; i < frames; i++) { list.push(step()); if (gap || i % 10 === 9) await pause(gap); } return sum(label, list);
}
export async function casts(rounds = 2, frames = 70, filter = () => true) {
  const g = G(), out = [], p = g.player;
  for (const pw of g.powers.list.filter(filter)) for (let r = 0; r < rounds; r++) {
    const f = [Math.sin(g.tpc.yaw + Math.PI), 0, Math.cos(g.tpc.yaw + Math.PI)];
    out.push(await run(`${pw.id} ${r + 1}ª`, () => g.powers.castRemote(pw.id, { caster: p, casterLife: g.me, aim: [p.position.x + f[0] * 18, p.position.y, p.position.z + f[2] * 18], dir: f }), frames, 0));
    for (const a of g.powers.active) a.inst.release?.();
    for (let i = 0; i < 400 && g.powers.active.length; i++) g.powers.update(0.1); g.powers.fx.clearParticles?.();
  }
  return out;
}
export async function presets(order = ['Simples', 'Equilibrado', 'Cinematográfico', 'Mínimo', 'Cinematográfico', 'Simples'], frames = 50) {
  const g = G(), out = [];
  for (const p of order) { const list = []; const t = performance.now(); g.perf.set ? g.perf.set(p) : g.gfx.applyPreset(p); const ms = performance.now() - t; for (let i = 0; i < frames; i++) { list.push(step()); await pause(4); } list[0].ms += ms; out.push(sum('→ ' + p, list)); }
  return out;
}

// média de cada etapa em n quadros parado, olhando para o ângulo (graus). 0 = norte da bússola (-z); 180 = cidade
export async function stages(x, z, deg, n = 30) {
  const g = G(), T = {}; put(x, z, 2); g.tpc.yaw = deg * Math.PI / 180; g.tpc.update(1, g.player.object.position);
  for (let i = 0; i < 10; i++) step();
  let js = 0, ms = 0, c; for (let i = 0; i < n; i++) { c = step(); js += c.js; ms += c.ms; for (const k in c.stages) T[k] = (T[k] || 0) + c.stages[k]; if (i % 10 === 9) await pause(); }
  return `(${x},${z}) ${deg}g total ${(ms / n).toFixed(1)} js ${(js / n).toFixed(1)} draws ${c.calls} ktri ${Math.round(c.tris / 1000)} | ` + Object.entries(T).map(([k, v]) => k + ' ' + (v / n).toFixed(1)).join(' · ');
}
// onde o JavaScript gasta tempo (precisa do cabeçalho Document-Policy: js-profiling no servidor de teste)
// fn: o que rodar; devolve as funções mais caras (tempo próprio e total, em % das amostras)
export async function profile(fn, top = 28) {
  const p = new Profiler({ sampleInterval: 1, maxBufferSize: 60000 }); await fn(); const t = await p.stop();
  const self = {}, tot = {}; let n = 0;
  const nm = (f) => { const r = t.resources[f.resourceId]; return (f.name || '?') + '@' + (r ? r.split('/').pop().split('?')[0] : '') + ':' + (f.line || ''); };
  for (const s of t.samples) { if (s.stackId === undefined) continue; n++; let k = t.stacks[s.stackId]; self[nm(t.frames[k.frameId])] = (self[nm(t.frames[k.frameId])] || 0) + 1; const seen = new Set(); while (k) { const q = nm(t.frames[k.frameId]); if (!seen.has(q)) { seen.add(q); tot[q] = (tot[q] || 0) + 1; } k = k.parentId === undefined ? null : t.stacks[k.parentId]; } }
  const f = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => ((v / n) * 100).toFixed(1) + '% ' + k).join('\n');
  return n + ' amostras\nPRÓPRIO\n' + f(self) + '\nTOTAL\n' + f(tot);
}
// outras ações que já travaram: chefes, transformação, cena, noite, prédios por dentro, loja, destruição, mochila, telas
export async function actions(rounds = 2, frames = 40, only = null) {
  const g = G(), out = [], at = (x, z, y = 2) => put(x, z, y), z0 = g.interiors.zones;
  const L = {
    'chefe colosso': [() => { at(20, 60); g.bosses.actions.spawn('colossus'); }, () => g.bosses.actions.clear()],
    'chefe Kheigar': [() => { at(20, 60); g.bosses.kheigar.actions.spawn(); }, () => g.bosses.kheigar.actions.clear()],
    'forma tigre': [() => { at(20, 60); g.forms.actions.test('tiger'); }, () => g.forms.actions.revert()],
    'power up': [() => g.powerUp.start(g.player), () => g.powerUp.cancel(g.player)],
    'cena': [() => { const s = g.cutscenes.data.scenes[0]; if (s) g.cutscenes.play(s.id); }, () => g.cutscenes.stop?.()],
    'noite na vila': [() => { at(0, 0); g.dayNight.settings.time = 22; }, () => { g.dayNight.settings.time = 10; }],
    'noite na cidade': [() => { at(-5, 400); g.dayNight.settings.time = 22; }, () => { g.dayNight.settings.time = 10; }],
    'dentro da torre': [() => { const z = z0[0]; at((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, z.y + 0.2); }, () => at(0, 0)],
    'dentro de loja/prédio baixo': [() => { const z = [...z0].sort((a, b) => a.y - b.y)[0]; at((z.x0 + z.x1) / 2, (z.z0 + z.z1) / 2, z.y + 0.2); }, () => at(0, 0)],
    'mochila': [() => g.shop.ui.openBag(), () => g.shop.ui.close()],
    'casa destruída': [() => { at(0, 0); const h = g.village.houses[0]; g.destruction.damageAt(h.x, h.z, 6, 1); }, () => { g.destruction.rebuild(); }],
    'prédio atingido': [() => { at(-5, 400); const o = [...g.mapObjects.data.objects].filter((q) => q.type === 'box' && q.h > 8 && q.w > 5).sort((a, b) => Math.hypot(a.x + 5, a.z - 400) - Math.hypot(b.x + 5, b.z - 400))[0]; g.mapObjects.hit(new g.THREE.Vector3(o.x, 4, o.z - o.d / 2), 5, {}); }, () => g.mapObjects.rebuild()],
  };
  for (const [k, [a, b]] of Object.entries(L)) { if (only && !only.includes(k)) continue; for (let r = 0; r < rounds; r++) { try { out.push(await run(`${k} ${r + 1}ª`, a, frames)); out.push(await run(`  fim`, b, 12)); } catch (e) { out.push({ local: k + ' ERRO ' + e.message }); } } }
  return out;
}
