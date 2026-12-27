// Luta de teste sem tela (o mesmo código do servidor): um lutador automático contra o Kheigar.
//   node tools/luta-kheigar.mjs [segundos=90] [nível do lutador 0..1 =0.5] [vida=500] [boss=kheigar|colossus] [fração inicial da vida=1]
// Mostra a linha do tempo dos padrões, quanto tempo ele passa em cada coisa e os números da luta.
import { RoomSim } from '../server/room-sim.js';
import { createFighterBrain, brainSettings } from '../src/combat/ai.js';
const [, , secs = 90, skill = 0.5, hp = 500, which = 'kheigar', from = 1] = process.argv, SK = +skill;
const ev = []; let now = 0;
const sim = new RoomSim({ emit: (e) => ev.push({ t: now, ...e }) });
sim.loadSettings?.({});
sim.addPlayer('p1', 'Teste');
const p = sim.players.get('p1'); sim.health.settings.playerHp = +hp; p.life.hp = +hp;
const isK = which === 'kheigar', P = p.character.position; P.set(20, 0, 60); p.character.position.y = 40;
for (let i = 0; i < 60; i++) sim.tick(1 / 30);
let k = null, boss = null;
if (isK) k = sim.kheigars.spawn({ x: P.x + 14, z: P.z + 14 }, Math.PI * 1.25); else boss = sim.world.bosses.spawn(which, { x: P.x + 24, z: P.z + 24 }, 0);
const L = k ? k.life : boss.life;
if (+from < 1) L.hp = L.maxHp * +from;
const brain = createFighterBrain(p.fighter, brainSettings({ mode: 'duelo', dodgeChance: 0.75 * SK, parryChance: 0.2 * SK, aggression: 0.6, escapeChance: 0.5, reaction: 0.16 }), () => (k ? k.fighter : { life: L, character: { position: L.pos }, state: 'free' }));
let s = 0, name = '', since = 0, spent = {}, line = [], deaths = 0, dealt = 0, taken = 0, lastL = L.hp, lastP = +hp, maxHurt = 0, hurtT = 0, speeds = [], seenEv = {}, idle = 0, dist = [];
const dt = 1 / 30;
while (now < +secs && L.alive) {
  now += dt;
  const b = brain.update(dt), i = b.input; let f = i.forward, r = i.right, yaw = b.camYaw, run = i.run || (k && Math.random() < 0.3 && f > 0);
  // foge dos avisos no chão
  const z = sim.kheigars.zones.find((z) => z.t < 0.9 && Math.hypot(P.x - z.x, P.z - z.z) < z.r + 0.8);
  if (z && Math.random() < 0.4 + 0.6 * SK) { yaw = Math.atan2(z.x - P.x, z.z - P.z); f = 1; r = 0; run = true; if (z.t < 0.25 && Math.random() < SK * 0.4) p.fighter.dodge(P.x - z.x, P.z - z.z); }
  sim.input('p1', { s: ++s, dt, f, r, run, yaw }); sim.tick(dt);
  if (!p.life.alive) { deaths++; p.life.alive = true; p.life.hp = +hp; lastP = +hp; p.fighter.interrupt(); P.set(k ? k.character.position.x + 16 : L.pos.x + 22, 3, k ? k.character.position.z : L.pos.z); }
  dealt += Math.max(0, lastL - L.hp); lastL = L.hp; taken += Math.max(0, lastP - p.life.hp); lastP = p.life.hp; if (p.life.hp < hp) p.life.hp = Math.min(+hp, p.life.hp + dt * 2), lastP = p.life.hp;
  if (p.fighter.state === 'hurt' || p.fighter.grabbedBy) { hurtT += dt; maxHurt = Math.max(maxHurt, hurtT); } else hurtT = 0;
  const nm = k ? (k.plan ? '«' + k.plan.type + '»' : k.fighter.state === 'grab' ? 'agarrando' : k.fighter.state === 'hurt' ? 'ATORDOADO' : k.director.name) + (k.fighter.move ? ':' + k.fighter.moveId : '') : (boss.st.attack ? boss.st.attack.def.id : 'anda');
  if (nm !== name) { if (name) line.push(name + ' ' + (now - since).toFixed(1)); name = nm; since = now; }
  const key = nm.split(':')[0]; spent[key] = (spent[key] || 0) + dt;
  dist.push(Math.hypot(P.x - L.pos.x, P.z - L.pos.z)); if (k) speeds.push(Math.hypot(k.character.velocity.x, k.character.velocity.z));
}
for (const e of ev) if (e.k === 'kh' || e.k === 'boss') seenEv[e.e] = (seenEv[e.e] || 0) + 1;
const pct = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([a, b]) => a + ' ' + Math.round(b / now * 100) + '%').join(' · ');
console.log(line.join(' | ').slice(0, 6000)); console.log('\nTEMPO:', pct(spent)); console.log('EVENTOS:', JSON.stringify(seenEv));
speeds.sort((a, b) => a - b); dist.sort((a, b) => a - b); const q = (a, x) => a[Math.floor(a.length * x)]?.toFixed(1);
console.log(`\n${now.toFixed(0)} s · vida do boss ${Math.round(L.hp)}/${L.maxHp} · mortes do jogador ${deaths} · dano por segundo: boss ${(taken / now).toFixed(1)}, jogador ${(dealt / now).toFixed(1)} · maior tempo preso ${maxHurt.toFixed(1)} s · velocidade p50/p90/max ${q(speeds, .5)}/${q(speeds, .9)}/${q(speeds, .999)} · distância p10/p50/p90 ${q(dist, .1)}/${q(dist, .5)}/${q(dist, .9)}`);
process.exit(0);
