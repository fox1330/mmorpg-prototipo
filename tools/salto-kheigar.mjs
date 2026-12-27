// Teste sem tela do Kheigar (o mesmo código do servidor): alcança telhados? salta de longe? voa com poderes? arremessa longe?
//   node tools/salto-kheigar.mjs [telhado|longe|poder|arremesso]   (sem nada: todos)
import { RoomSim } from '../server/room-sim.js';
import { floorAt, topOf } from '../src/collision.js';
import { terrainHeight } from '../src/terrain.js';
import { readFileSync } from 'node:fs';
const map = JSON.parse(readFileSync(new URL('../assets/map/map.json', import.meta.url))), creatures = { map };
const which = process.argv[2], DT = 1 / 30;
function sala(x, z, y = null) {
  const sim = new RoomSim({ creatures, emit: (e) => sim.ev?.push(e) }); sim.ev = []; sim.addPlayer('p1', 'Teste');
  const p = sim.players.get('p1'), P = p.character.position; sim.health.settings.playerHp = 1e6; p.life.hp = 1e6;
  P.set(x, y ?? terrainHeight(x, z) + 1, z); let s = 0;
  sim.go = (n, f = () => {}, i = {}) => { for (let k = 0; k < n; k++) { sim.input('p1', { s: ++s, dt: DT, f: 0, r: 0, yaw: 0, ...i }); sim.tick(DT); p.life.hp = 1e6; if (f(k * DT) === false) return k * DT; } return null; };
  sim.kheigars.settings.intro = false; return { sim, p, P };
}
const h = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
if (!which || which === 'telhado') {
  const { sim, p, P } = sala(60, 60), cols = p.character.colliders;
  // telhados de alturas diferentes: o ponto mais alto no meio de caixas grandes do mapa
  const roofs = []; for (let x = -200; x <= 260; x += 7) for (let z = 300; z <= 590; z += 7) { const t = floorAt(cols, x, z, 1e4), H = t - terrainHeight(x, z); if (H > 4 && [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => Math.abs(floorAt(cols, x + a, z + b, 1e4) - t) < 0.3)) roofs.push({ x, z, t, H }); }
  for (const c of cols) { if (c.type !== 'box' || c.body || c.ramp || c.hx < 2.5 || c.hz < 2.5) continue; const t = topOf(c), H = t - terrainHeight(c.x, c.z); if (H < 4 || Math.abs(floorAt(cols, c.x, c.z, 1e4) - t) > 0.05) continue; roofs.push({ x: c.x, z: c.z, t, H }); }
  roofs.sort((a, b) => a.H - b.H); const pick = [0.05, 0.15, 0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.93, 0.96, 0.98, 1].map((q) => roofs[Math.min(roofs.length - 1, Math.floor(q * roofs.length))]);
  console.log('telhados no mapa:', roofs.length); let ok = 0;
  for (const r of pick) {
    sim.kheigars.clear(); p.fighter.interrupt(); P.set(r.x, r.t + 0.1, r.z); p.character.velocity.set(0, 0, 0); sim.go(15); if (p.life.safe) { console.log(`  altura ${r.H.toFixed(1)} m: torre protegida, ele não ataca`); ok++; continue; }
    const y0 = P.y, k = sim.kheigars.spawn({ x: r.x + 26, z: r.z + 9 }, 0), K = k.character.position; let tent = 0, was = null;
    const t = sim.go(30 * 20, () => { if (k.plan?.type === 'jump' && was !== k.plan) tent++; was = k.plan; P.x = r.x; P.z = r.z; if (Math.abs(P.y - y0) > 3) return false; return !(k.character.grounded && Math.abs(K.y - y0) < 1.5 && h(K, P) < 8); });
    const T = t; let fica = true; if (t != null) sim.go(75, () => { P.x = r.x; P.z = r.z; }); fica = Math.abs(K.y - y0) < 3 || k.plan;
    const fine = T != null && fica && Math.abs(P.y - y0) < 3; ok += fine; console.log(`  altura ${r.H.toFixed(1).padStart(5)} m (${r.x.toFixed(0)}, ${r.z.toFixed(0)}): ${fine ? 'alcançou em ' + t.toFixed(1) + ' s' : 'NÃO alcançou (ele em y ' + (K.y - y0).toFixed(1) + ', dist ' + h(K, P).toFixed(1) + ', jogador mexeu ' + (P.y - y0).toFixed(1) + ')'} · saltos ${tent}`);
  }
  console.log(`  ${ok}/${pick.length} telhados`);
}
if (!which || which === 'longe') for (const d of [16, 25, 45, 65]) {
  let n = 0, tt = 0; for (let i = 0; i < 6; i++) { const { sim, P } = sala(20, 60); sim.go(20); const k = sim.kheigars.spawn({ x: P.x - d, z: P.z }, Math.PI / 2); let j = false; k.cds.jump = 0; const t = sim.go(300, () => { j ||= k.plan?.type === 'jump'; P.x = 20; P.z = 60; return h(k.character.position, P) > 5; }); n += j; tt += t ?? 10; }
  console.log(`longe ${d} m: saltou em ${n}/6, chegou em ${(tt / 6).toFixed(1)} s`);
}
if (!which || which === 'poder') for (const id of ['fireball', 'firepalm', 'shockwave', 'explosao']) {
  const { sim, P } = sala(20, 60); sim.go(20); const k = sim.kheigars.spawn({ x: P.x, z: P.z + 6 }, Math.PI), K = k.character.position; sim.kheigars.settings.knockResist = 0.48; k.director.update = () => ({ input: { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 }, camYaw: 0, face: Math.PI });
  sim.go(20); const a = K.clone(), y = K.y; let top = 0;
  if (id === 'explosao') for (let i = 0; i < 4; i++) { sim.powers.ctx?.hit?.({ center: P.clone(), radius: 14, power: 30, force: 30, damage: 0, sphere: true, exclude: p0(sim) }); sim.go(6, () => { top = Math.max(top, K.y - y); }); }
  else sim.cmd ? sim.cmd('p1', { c: 'cast', id, aim: [K.x, K.y + 1.4, K.z], dir: [0, 0, 1] }) : null;
  // empurrão bruto, igual ao que um poder forte manda (4 seguidos)
  for (let i = 0; i < 4; i++) { k.life.knock(0, 20, 30); sim.go(8, () => { top = Math.max(top, K.y - y); }); }
  sim.go(60, () => { top = Math.max(top, K.y - y); }); console.log(`poder ${id}: andou ${h(K, a).toFixed(1)} m, subiu ${top.toFixed(1)} m`); break;
}
function p0(sim) { return sim.players.get('p1').life; }
if (!which || which === 'arremesso') for (const [x, z] of [[20, 60], [150, 235], [-40, 100]]) {
  const { sim, p, P } = sala(x, z); sim.go(20); sim.kheigars.settings.throwOften = 1; const k = sim.kheigars.spawn({ x: P.x, z: P.z - 1.8 }, 0); const up = k.director.update; k.director.update = () => ({ input: { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 }, camYaw: Math.PI, face: 0 }); sim.go(6); k.fighter.grabCd = 0; k.character.facing = 0; const pego = k.fighter.startGrab(); sim.go(60, () => !k.fighter.grab?.life); k.director.update = up; if (!k.fighter.grab?.life) console.log('  agarrão falhou', pego, h(k.character.position, P).toFixed(1));
  let from = null, far = 0, hp = 0, nome = [], tr = null, alc = null; p.life.hp = 1e6;
  sim.go(180, (t) => { const n = k.plan?.type || k.director.name; if (nome.at(-1) !== n) nome.push(n); if (!from && sim.ev.some((e) => e.e === 'hurl')) { from = k.character.position.clone(); tr = t; } if (from) { if (!alc) far = Math.max(far, h(P, from)); if (!alc && t - tr > 0.6 && h(k.character.position, P) < 4) { alc = t - tr; return false; } } });
  console.log(`arremesso em (${x}, ${z}): ${from ? 'jogou a ' + far.toFixed(0) + ' m, alcançou de novo em ' + (alc ?? NaN).toFixed(1) + ' s' : 'não agarrou'} · ${nome.join(' > ')}`);
}
process.exit(0);
