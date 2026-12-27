// Luta de teste no navegador, com o jogo aberto (F12):
//   const L = await import('/src/dev/luta.js');
//   L.kheigar({ dist: 12, hp: 1 })      invoca (hp = fração da vida: .69 abre a fase 2, .39 a fúria)
//   L.boss('colossus')                  outro boss
//   L.bot(true, { skill: .6 })          o jogador luta sozinho
//   L.god(true)                         o jogador não morre
//   L.filme({ s: 3, n: 12, cols: 4, cam: 'perto'|'lado'|'costas'|'frente' })   roda s segundos e monta uma folha com n quadros
//   L.golpe('rend')                     força um padrão do Kheigar (nomes em kh/brain.js)
//   filme aceita também: zoom (1.6 = mais perto), foco: 'boss' (só ele no quadro), ang (graus: gira a câmera em volta)
//   L.turno({ s: .6, ir: 'perto'|'longe'|'esq'|'dir'|null, corre: true, faz: [[0.1, 'esquiva'], ...], folha: true })
//        joga um pedaço da luta com as suas ordens e conta o que aconteceu. faz: 'leve' | 'pesado' | 'esquiva' | 'apara' | 'pulo' | 'poder1'..'poder3'
//   L.fecha()                           tira a folha da tela
import { createFighterBrain, brainSettings } from '../combat/ai.js';
const G = () => window.__game, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const real0 = Performance.prototype.now.bind(performance);
let botOn = null, god = false, sheet = null, log = [];
export const k = () => G().kheigars?.list[0];
const foe = () => { const g = G(); const x = k(); if (x?.life.alive) return { life: x.life, pos: x.character.position, f: x.fighter }; const b = g.bosses.list.find((b) => b.life.alive); return b ? { life: b.life, pos: b.st.pos } : null; };
export function kheigar({ dist = 12, hp = 1, intro = true } = {}) {
  const g = G(), p = g.player.position, f = g.player.facing; g.kheigars.clear(); g.kheigars.settings.intro = intro;
  const x = g.kheigars.spawn({ x: p.x + Math.sin(f) * dist, z: p.z + Math.cos(f) * dist }, f + Math.PI); if (hp < 1) x.life.hp = x.life.maxHp * hp; return x.life.hp;
}
export function boss(id, dist = 20) { const g = G(), p = g.player.position, f = g.player.facing; g.bosses.clear?.(); return g.bosses.spawn(id, { x: p.x + Math.sin(f) * dist, z: p.z + Math.cos(f) * dist }, f + Math.PI)?.id; }
export const golpe = (id) => { const x = k(); if (x) return x.director.play(id); const b = G().bosses.list.find((b) => b.life.alive); return b?.force(id); };
export const godMode = (on) => { god = on; };
export { godMode as god };
export function bot(on, { skill = 0.6 } = {}) {
  const g = G(), kb = g.keyboard; if (!kb) return 'sem teclado';
  kb._read ||= kb.read; if (!on) { kb.read = kb._read; botOn = null; return; }
  const pf = g.playerFighter;
  const br = createFighterBrain(pf, brainSettings({ mode: 'duelo', dodgeChance: 0.8 * skill, parryChance: 0.25 * skill, aggression: 0.7, escapeChance: 0.5, reaction: 0.15 }), () => { const e = foe(); return e ? e.f || { life: e.life, character: { position: e.pos }, state: 'free' } : null; });
  botOn = { br, pf }; let last = 0;
  kb.read = () => { const base = { forward: 0, right: 0, run: false, jump: false, jumpHeld: false, flyToggle: false, up: 0, down: 0 }; if (!foe() || !g.me.alive) return base;
    const o = br.update(1 / 60), a0 = o.camYaw; let dir = null, i = o.input; if (i.forward || i.right) dir = Math.atan2(-Math.sin(a0) * i.forward + Math.cos(a0) * i.right, -Math.cos(a0) * i.forward - Math.sin(a0) * i.right);
    const z = g.kheigars?.zones?.find((z) => z.t < 0.9 && Math.hypot(g.player.position.x - z.x, g.player.position.z - z.z) < z.r + 0.8); if (z) dir = Math.atan2(g.player.position.x - z.x, g.player.position.z - z.z);
    if (dir == null) return base; const y = g.tpc.yaw, d = dir - (y + Math.PI); return { ...base, forward: Math.cos(d), right: -Math.sin(d), run: !!z || i.run }; };
}
let cam = null, side = null;
// 'perto': câmera de cinema de lado, enquadrando os dois
let opt = { zoom: 1, foco: null, ang: 0 };
function cinema() {
  const g = G(), t = g.tpc; if (t._up) return; t._up = t.update;
  t.update = function (...a) { const r = t._up.apply(t, a), e = foe(); if (cam !== 'perto' || !e) return r; const p = g.player.position, dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz) || 1, w = opt.foco === 'boss' ? 0 : Math.min(1, 7 / d), mx = e.pos.x - dx * 0.5 * w, mz = e.pos.z - dz * 0.5 * w; let a0 = Math.atan2(dx, dz) + Math.PI / 2 - 0.35 + opt.ang * Math.PI / 180; side = side == null ? a0 : side + Math.atan2(Math.sin(a0 - side), Math.cos(a0 - side)) * 0.06;
    const big = e.f ? 1 : 3.1, R = (9 + Math.min(4, d * 0.3)) * (e.f ? 1 : 2.4) / opt.zoom, y = e.pos.y; g.camera.position.set(mx + Math.sin(side) * R, y + 2.4 * (e.f ? 1 : 2), mz + Math.cos(side) * R); g.camera.lookAt(mx, y + 1.5 * big, mz); g.camera.updateMatrixWorld(); return r; };
}
function aimCam() { const g = G(), e = foe(); if (!cam || !e) return; const p = g.player.position, a = Math.atan2(e.pos.x - p.x, e.pos.z - p.z); g.tpc.yaw = a + (cam === 'lado' ? Math.PI / 2 : cam === 'frente' ? 0 : Math.PI + 0.35); g.tpc.pitch = 0.16; }
export async function filme({ s = 3, n = 12, cols = 4, cam: c = 'perto', dt = 1 / 60, w = 1360, zoom = 1, foco = null, ang = 0 } = {}) {
  opt = { zoom, foco, ang };
  const M = await import('/src/dev/medir-travadas.js'), g = G(), cv = g.renderer.domElement; M.hold(); cam = c; side = null; cinema(); await M.pause(30);
  const rows = Math.ceil(n / cols), cw = Math.floor(w / cols), chh = Math.floor(cw * cv.height / cv.width); sheet ||= document.createElement('canvas'); sheet.width = cw * cols; sheet.height = chh * rows; const x = sheet.getContext('2d');
  const now0 = performance.now.bind(performance); let fake = now0(); performance.now = () => (fake += 0.004); // anda um tiquinho a cada leitura (há tarefas que esperam o relógio passar)
  log = [];
  try { for (let i = 0, k2 = 0, N = Math.round(s / dt); i <= N; i++) { fake += dt * 1000; aimCam(); if (god) { g.me.hp = Math.max(g.me.hp, g.me.maxHp * 0.6); } M.step(false); ordem?.(); const bb = g.bosses.list[0]?.st, nm = k()?.director.name || bb && (bb.attack?.def.id || bb.mode); if (nm && log[log.length - 1] !== nm) log.push(nm);
    if (i >= k2 * N / (n - 1)) { const c0 = k2 % cols * cw, r0 = Math.floor(k2 / cols) * chh; x.drawImage(cv, c0, r0, cw, chh); x.fillStyle = '#fff'; x.font = '12px sans-serif'; x.fillText((i * dt).toFixed(2) + ' ' + (k()?.fighter.moveId || nm || ''), c0 + 5, r0 + 14); k2++; } } } finally { const off = Math.max(0, fake - real0()); performance.now = () => real0() + off; } // o relógio nunca volta (passo negativo joga todo mundo longe)
  Object.assign(sheet.style, { display: '', position: 'fixed', left: 0, top: 0, width: '100vw', height: 'auto', zIndex: 99999, background: '#000' }); document.body.append(sheet); return { padroes: log.join(' > '), vida: Math.round(foe()?.life.hp || 0), eu: Math.round(g.me.hp) };
}
// ---------- jogar por turnos ----------
let ordem = null;
export async function turno({ s = 0.6, ir = null, corre = false, faz = [], folha = false, dt = 1 / 60, cam: c = 'perto', n = 8, cols = 4 } = {}) {
  const g = G(), kb = g.keyboard, pf = g.playerFighter; kb._read ||= kb.read; let t = 0; const fila = [...faz].sort((a, b) => a[0] - b[0]), linha = []; let ult = '', hp0 = g.me.hp, b0 = foe()?.life.hp || 0;
  kb.read = () => { const base = { forward: 0, right: 0, run: false, jump: false, jumpHeld: false, flyToggle: false, up: 0, down: 0 }, e = foe(); if (!e) return base;
    t += dt; const p = g.player.position, a = Math.atan2(e.pos.x - p.x, e.pos.z - p.z);
    while (fila.length && t >= fila[0][0]) { const o = fila.shift()[1], esc = ir === 'longe' ? a + Math.PI : ir === 'esq' ? a + Math.PI / 2 : ir === 'dir' ? a - Math.PI / 2 : a + Math.PI / 2; let ok;
      if (o === 'esquiva') ok = pf.dodge(Math.sin(esc), Math.cos(esc)); else if (o === 'pulo') base.jump = base.jumpHeld = ok = true; else if (o === 'apara') ok = pf.parry(); else if (o === 'leve' || o === 'pesado') { g.player.facing = a; pf[o === 'leve' ? 'light' : 'heavy'](); ok = true; } else if (o.startsWith('poder')) { g.tpc.yaw = a + Math.PI; const code = 'Digit' + o.slice(5); for (const k of ['keydown', 'keyup']) setTimeout(() => dispatchEvent(new KeyboardEvent(k, { code, key: o.slice(5), bubbles: true })), 0); ok = 'tecla'; }
      linha.push(t.toFixed(2) + 's EU ' + o + (ok === false ? ' (não deu)' : '')); }
    const dir = ir === 'perto' ? a : ir === 'longe' ? a + Math.PI : ir === 'esq' ? a + Math.PI / 2 : ir === 'dir' ? a - Math.PI / 2 : null; if (dir == null) return base;
    const d = dir - (g.tpc.yaw + Math.PI); return { ...base, forward: Math.cos(d), right: -Math.sin(d), run: corre };
  };
  const olha = () => { const e = foe(); if (!e) return; const x = k(), b = g.bosses.list.find((q) => q.life.alive)?.st, nm = x ? (x.plan ? x.plan.type : x.director.name) + (x.fighter.move ? ' → ' + x.fighter.moveId : '') + (x.fighter.state === 'hurt' ? ' ATORDOADO' : '') : b ? (b.attack ? b.attack.def.id + ' ' + b.attack.t.toFixed(1) + '/' + b.attack.dur.toFixed(1) : b.mode) : '';
    const p = g.player.position, avisos = x ? g.kheigars.zones.filter((z) => Math.hypot(p.x - z.x, p.z - z.z) < z.r).length : 0, tx = nm.replace(/ \d.*/, '') + '|' + pf.state + '|' + avisos; if (tx !== ult) { ult = tx; linha.push(`${t.toFixed(2)}s ${nm} · distância ${Math.hypot(p.x - e.pos.x, p.z - e.pos.z).toFixed(1)} m · eu: ${pf.state} ${Math.round(g.me.hp)}${avisos ? ' · ESTOU EM CIMA DE UM AVISO' : ''}`); } };
  ordem = olha; try { await filme({ s, n: folha ? n : 2, cols, dt, cam: c }); } finally { ordem = null; kb.read = botOn ? kb.read : kb._read; }
  if (!folha) sheet.style.display = 'none'; else sheet.style.display = '';
  const e = foe(); return { linha, meuDano: Math.round(b0 - (e?.life.hp || 0)), danoLevado: Math.round(hp0 - g.me.hp), minhaVida: Math.round(g.me.hp) + '/' + Math.round(g.me.maxHp), vidaDele: e ? Math.round(e.life.hp) + '/' + Math.round(e.life.maxHp) : 'morto', vivo: g.me.alive, distancia: e ? +Math.hypot(g.player.position.x - e.pos.x, g.player.position.z - e.pos.z).toFixed(1) : null };
}
export const fecha = () => { sheet?.remove(); cam = null; };
