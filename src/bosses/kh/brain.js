import { terrainHeight } from '../../terrain.js';

// ---------------------------------------------------------------------------
// Cabeça do Kheigar: decide O QUE fazer. Cada padrão é um pequeno roteiro (função geradora: um passo por quadro),
// então ele pode fintar, trocar de lado, emendar golpes, caçar galopando e respirar, em vez de "anda e bate".
//   fase 1  caçador: rodeia, finta, garras, bote
//   fase 2  chamas despertas: fenda no chão, sopro de fogo, chamas que brotam sob o alvo
//   fase 3  fúria: lâmina solar, quase sem pausa, Sol Negro (dá para interromper batendo nele)
// Roda igual no jogo solo e no servidor. Usa os comandos do lutador (golpes de moves.js) e avisa os efeitos por eventos.
//   const D = createDirector(k, env)   ·   D.update(dt, alvo) → { input, camYaw }   ·   D.stop()   ·   D.play(nome)
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a), PI = Math.PI;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// nomes dos ataques (painel → Bosses → Kheigar → "Quanto usa cada ataque" e "Testar um ataque")
export const KH_PATTERNS = {
  fury: 'Sequência de garras', quick: 'Garras rápidas', ripper: 'Rasgar com as duas mãos', feint: 'Finta', stepBack: 'Recua e volta no bote', hammer: 'Martelada no chão', whirl: 'Giro',
  kickAway: 'Chute que afasta', upper: 'Soco ascendente', grab: 'Agarrão', lunge: 'Bote', prowlIn: 'Rodeia e ataca', flank: 'Corre pelo lado', snatch: 'Dash que agarra', palm: 'Palma de Fogo', hunt: 'Caçada nas quatro patas',
  volley: 'Bola de Fogo', meteor: 'Salto Meteoro', farJump: 'Salto até o alvo', rend: 'Rasga o chão (fase 2)', breath: 'Sopro de fogo (fase 2)', erupt: 'Erupções (fase 2)', aura: 'Aura de Fogo (fase 2)', charge: 'Power Up (fase 2)',
  blade: 'Espada: sequência (fúria)', bladeDance: 'Espada: dança (fúria)', pierce: 'Espada: estocada (fúria)', sheathe: 'Guarda a espada (fúria)', unsheathe: 'Saca a espada (fúria)', finale: 'Espada: crava e abre a terra em leque (fúria)', nova: 'Sol Negro (fúria)',
};
export function createDirector(k, env) {
  const { S, cast, crowd, airborne, floorOf, startPlan, emit, zone, cone, health, sealed, pinned } = env;
  const ch = k.character, f = k.fighter, cd = k.cds, L = k.life;
  const I = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
  let seq = null, name = '', tg = null, dt = 0, move = null, face = null, busy = false, recent = [], side = 1, react = null, stalkT = 0, clock = 0;
  const own = {}; // recarga de cada padrão
  const phase = () => (k.enraged ? 3 : k.awakened ? 2 : 1);
  const pos = ch.position;
  const dist = () => (tg ? Math.hypot(tg.character.position.x - pos.x, tg.character.position.z - pos.z) : 99);
  const toT = () => (tg ? Math.atan2(tg.character.position.x - pos.x, tg.character.position.z - pos.z) : ch.facing);
  const behind = () => Math.abs(wrap(toT() - ch.facing)) > 1.9;
  // o alvo está noutro andar (telhado, laje, ou lá embaixo e ele em cima)? Subida de morro não conta
  const level = () => {
    if (!tg || !S.climb || tg.character.flying) return false;
    const q = tg.character.position, y = floorOf(tg); if (Math.abs(y - pos.y) < 2.4) return false;
    return y - terrainHeight(q.x, q.z) > 2 || pos.y - terrainHeight(pos.x, pos.z) > 2;
  };
  const reach = () => 2.05 * S.reach;
  const pace = () => S.pace * (phase() === 3 ? 0.55 : phase() === 2 ? 0.8 : 1);
  // onde o alvo vai estar daqui a t segundos
  const ahead = (t) => { const p = tg.character.position, v = tg.character.velocity, m = Math.min(1, 9 / (Math.hypot(v.x, v.z) || 1)); return { x: p.x + v.x * m * t, z: p.z + v.z * m * t }; };

  // ---------- peças dos roteiros ----------
  function* wait(t) { while (t > 0) { t -= dt; yield; } }
  // corre até ficar a `to` metros (longe: galopa)
  function* chase(to, max, boost = 1) {
    let t = 0, ask = 0;
    while (tg && dist() > to && t < max) {
      // longe: em vez de só correr, salta até a presa
      if ((ask -= dt) <= 0) { ask = 0.8; if (S.jump && cd.jump <= 0 && dist() > S.jumpMin && ch.grounded && Math.random() < S.jumpOften) { k.boost = 1; yield* plan('jump'); return dist() <= to + 0.6; } }
      t += dt; move = toT(); I.run = true; k.boost = dist() > 9 ? boost * S.gallopSpeed : boost; yield; }
    k.boost = 1; return dist() <= to + 0.6;
  }
  // espreita: anda de lado, baixo, sem tirar os olhos da presa
  function* stalk(t, keep = 6) {
    const t0 = clock;
    while (tg && t > 0) {
      t -= dt; stalkT -= dt; if (stalkT <= 0) { stalkT = rnd(0.9, 2); if (Math.random() < 0.5) side = -side; }
      const d = dist(), a = toT(), pull = clamp((d - keep) * 0.35, -0.8, 1);
      move = a + side * (PI / 2) * (1 - Math.abs(pull) * 0.75) + (pull < 0 ? side * (PI / 2) * Math.abs(pull) * 0.7 : 0); face = a;
      if (d > keep + 7) { const c0 = clock; yield* chase(keep + 1, 1.5); t -= clock - c0; continue; }
      if (d < 2.6 && cd.breath <= 0 && clock - t0 > 0.6) return; // entrou na boca do tigre
      // a presa parou para carregar um poder ou se curar: bote na hora
      if (t < 0.8 && tg.character.action && !tg.character.action.clip && d < 14) return;
      yield;
    }
  }
  // golpe do conjunto atual; emenda no anterior quando ele já pode ser cancelado. Devolve se acertou alguém
  let swap = 0, tired = false;
  const LONG = new Set(['pounce', 'thrust', 'draw']);
  function* hit(id, { until = null } = {}) {
    let w = 0;
    // não bate no vento: alvo longe demais → bote/estocada (ou desiste da sequência)
    if (tg && dist() > 5.4 && !LONG.has(id)) { if (swap > clock || Math.random() < 0.35) return false; swap = clock + 2.5; id = C() ? 'pounce' : 'thrust'; }
    while (!(f.state === 'free' && (!ch.action || ch.action.combat)) && !(f.state === 'attack' && f.move && f.u >= f.move.cancel)) { w += dt; if (w > 1.4) return false; yield; }
    if (!tg || (cd.breath > 0 && k.enemy?.state === 'hurt')) return false; // ele já apanhou bastante seguido: dá uma brecha
    f.tempo = phase() === 3 && f.weapons.def.moves[id]?.kind === 'light' ? S.rageTempo : 1; // fúria: golpes leves mais rápidos (os pesados mantêm o peso)
    f.target = tg.life; if (!f.startMove(id)) return false;
    const m = f.move, end = until ?? m.cancel; let got = false; tired = !!m.finisher && until == null;
    do { yield; if (f.moveAct && !m.spin && f.u > m.hits[0].at[0] - 0.07) f.moveAct.turn = 1.6; got ||= f.hitDone?.some((s) => s.size > 0) && f.moveId === id; } while (f.state === 'attack' && f.move === m && f.u < end);
    return got;
  }
  function* combo(...ids) { let any = false; for (const id of ids) { if (!tg || (any === false && dist() > 7)) return any; any = (yield* hit(id)) || any; } return any; }
  // animação própria (rugido, sopro...): each(u, dt) roda a cada quadro. Devolve false se foi interrompido
  function* act(clip, dur, { turn = 6, aim = true, each = null } = {}) {
    while (f.state !== 'free') yield;
    let a = ch.facing; const A = f.animator.play(clip, { dur, lockMove: true, blendIn: 0.08, blendOut: 0.12, face: () => a, turn: 40 });
    if (!A) return false;
    busy = true; let t = 0;
    while (t < dur) { if (aim && tg) a += clamp(wrap(toT() - a), -turn * dt, turn * dt); each?.(t / dur, a, t); yield; t += dt; if (ch.action !== A && t < dur - 0.15) { busy = false; return false; } }
    busy = false; return true;
  }
  function* plan(type, data) { startPlan(k, type, data); while (k.plan || f.state === 'grab') yield; }
  function* hop(dir) { // esquiva: 'back' | 'side'
    let w = 0; while (f.state !== 'free') { w += dt; if (w > 1) return; yield; }
    const a = toT() + (dir === 'back' ? PI + side * 0.35 : side * 1.35); if (!f.dodge(Math.sin(a), Math.cos(a))) return;
    yield; while (f.state === 'dodge') yield;
  }

  // ---------- fogo ----------
  function fissure(a, n, dmg = S.fissureDamage, grp = new Set()) { // fenda que corre pelo chão
    for (let i = 0; i < n; i++) { const d = 2.6 + i * 2.1; zone({ x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d, r: 1.7, delay: 0.42 + i * 0.055, dmg, up: 9, knock: 6, stun: 0.7, kind: 'crack', grp }); }
  }
  const ring = (n, r, d0, dmg = S.eruptionDamage) => { for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + d0; zone({ x: pos.x + Math.sin(a) * r, z: pos.z + Math.cos(a) * r, r: 2.1, delay: 0.75, dmg, up: 10, knock: 7, stun: 0.7 }); } };
  // chamas brotam embaixo do alvo, uma atrás da outra (é preciso continuar andando)
  function* eruptions(n, gap) {
    let i = 0, t = 0;
    yield* act('khRoar', 0.9 + n * gap * 0.6, { turn: 3, each: (u) => { t += dt; if (tg && u > 0.25 && i < n && t > gap) { t = 0; i++; const q = ahead(0.35); zone({ x: q.x, z: q.z, r: 2.5, delay: S.eruptionDelay, dmg: S.eruptionDamage, up: 12, knock: 5, stun: 0.8 }); } } });
  }
  function* rend(n = 1) { // crava as garras e rasga o chão
    let done = false;
    yield* act('khFissure', 1.25, { turn: 5, each: (u, a) => {
      if (u < 0.5 || done) return; done = true;
      emit({ k: 'kh', e: 'rend', a: k.netId });
      const grp = new Set(); for (let i = 0; i < n; i++) fissure(a + (i - (n - 1) / 2) * 0.5, 8, S.fissureDamage, grp);
    } });
  }
  function* finale() { // só na fúria: crava a lâmina no chão e a terra abre em leque
    let done = false; emit({ k: 'kh', e: 'upper', a: k.netId });
    yield* act('khSl3', 1.5, { turn: 5, each: (u, a) => { if (u < 0.56 || done) return; done = true; emit({ k: 'kh', e: 'rend', a: k.netId }); const grp = new Set(); for (let i = -2; i <= 2; i++) fissure(a + i * 0.42, 7, S.fissureDamage, grp); } });
  }
  function* breath() { // sopro varrido: corra para o lado contrário ou para trás dele
    const dur = 2.5, s = Math.random() < 0.5 ? 1 : -1; let next = 0.34, on = false, base = null;
    emit({ k: 'kh', e: 'inhale', a: k.netId });
    let a = ch.facing; const A = f.animator.play('khBreath', { dur, lockMove: true, blendIn: 0.1, blendOut: 0.15, face: () => a, turn: 40 });
    if (!A) return; busy = true; let t = 0;
    while (t < dur) {
      const u = t / dur;
      if (u < 0.3) a += clamp(wrap(toT() + s * 0.65 - a), -5 * dt, 5 * dt);
      else { base ??= a; if (!on) { on = true; emit({ k: 'kh', e: 'breath', a: k.netId, d: +(dur * 0.52).toFixed(2) }); } a = base - s * 1.5 * clamp((u - 0.34) / 0.5, 0, 1); }
      if (u >= next && u < 0.85) { next += 0.075; cone(ch.facing, S.breathRange, 42, S.breathDamage, { knock: 3, up: 1, stun: 0.22, burn: 1.5 }); }
      yield; t += dt; if (ch.action !== A && t < dur - 0.2) break;
    }
    if (on && t < dur - 0.4) emit({ k: 'kh', e: 'hush', a: k.netId });
    busy = false;
  }
  function* nova() { // Sol Negro: enche o campo de fogo. Tirar vida suficiente dele no meio quebra a carga
    const dur = 4, R = S.novaRadius, hp0 = L.hp; let done = false, broke = false;
    if (dist() < 5) yield* hop('back');
    health.poise?.fill(L); emit({ k: 'kh', e: 'nova', a: k.netId, d: +(dur * 0.79).toFixed(2), r: R });
    let hot = 0; // enquanto carrega, o chão explode sob quem tenta só andar para fora
    const it = act('khNova', dur, { turn: 2, each: (u) => { if (S.eruptions && tg && u > 0.3 && hot < 3 && u > 0.3 + hot * 0.15) { hot++; const q = ahead(0.5); zone({ x: q.x, z: q.z, r: 2.6, delay: S.eruptionDelay, dmg: S.eruptionDamage, up: 6, knock: 5, stun: 0.5 }); } if (!done && u >= 0.79) { done = true; zone({ x: pos.x, z: pos.z, r: R, delay: 0, dmg: S.novaDamage, up: 14, knock: 22, stun: 1.2, kind: 'nova' }); } } });
    while (!it.next().done) {
      if (!done && hp0 - L.hp > L.maxHp * S.novaBreak) { broke = true; break; }
      yield;
    }
    busy = false;
    if (broke) { emit({ k: 'kh', e: 'novaBreak', a: k.netId }); ch.action = null; health.poise?.hit?.(L, 1e4, null); yield* act('knockdown', 2.8, { aim: false }); cd.breath = 0.4; }
  }

  // ---------- padrões ----------
  // ph fases, d [min,max] distância, w peso (número ou função), cd recarga (s)
  const near = [0, 5], C = () => f.weapons.id !== 'khblade', B = () => !C();
  const fin = (...a) => a[Math.floor(Math.random() * a.length)];
  const P = {
    fury: { d: near, w: 3, if: C, *run() { yield* chase(reach(), 0.8); const h = yield* combo('clawR', 'backR', 'clawL'); if (phase() > 1 || Math.random() < 0.5) yield* hit('backL'); yield* hit(h ? fin('cross', 'slam', 'rip') : fin('spin', 'cross')); } },
    quick: { d: near, w: 2, if: C, *run() { yield* chase(reach(), 0.8); yield* combo('clawL', 'backL'); yield* hop('side'); yield* hit(fin('clawR', 'cross')); } },
    ripper: { d: near, w: 2, cd: 5, if: C, *run() { yield* chase(reach(), 0.8); yield* combo('clawR', 'backR'); if (yield* hit('rip')) k.chaseT = 1.6; } },
    feint: { d: [0, 7], w: 2, cd: 4, *run() { // ameaça, some para o lado e entra pelo outro
      yield* chase(reach() + 0.8, 0.8); yield* hit(C() ? 'clawR' : 'slash1', { until: 0.34 }); f.interrupt(); yield* hop('side'); side = -side; yield* hit(C() ? 'cross' : 'thrust'); if (phase() > 1) yield* hit(C() ? 'slam' : 'spin'); } },
    stepBack: { d: [0, 4], w: 1.6, cd: 5, *run() { yield* hop('back'); yield* wait(rnd(0.12, 0.45) * pace()); yield* hit(C() ? 'pounce' : 'thrust'); if (phase() > 1 && dist() < 4) yield* hit('spin'); } },
    hammer: { d: near, w: 1.4, cd: 4, if: C, *run() { yield* chase(reach(), 0.8); yield* hit('slam'); if (phase() > 1) ring(phase() === 3 ? 9 : 7, 5.4, rnd(0, 1)); yield* wait(0.35 * pace()); } },
    whirl: { d: [0, 4], w: () => (behind() || crowd(k) > 1 ? 6 : 0.8), cd: 3, *run() { yield* hit('spin'); if (dist() < 4 && phase() > 1) yield* hit('slam'); } },
    kickAway: { d: [0, 3.6], w: 1.3, cd: 8, *run() { const h = yield* hit('kick'); if (h) { yield* wait(0.25); if (phase() > 1 && S.fissure) yield* rend(); else if (S.fireball) yield* fire('fireball'); else yield* hunt(); } } },
    upper: { d: [0, 1.8 * S.reach + 0.6], w: 1.4, own: () => S.upper && cd.upper <= 0 && tg.character.grounded, *run() { yield* plan('upper', { hold: rnd(0.4, 0.7) }); } },
    grab: { d: [0, 3], w: 1.6, own: () => cd.grab <= 0 && S.grab > 0 && f.grabCd <= 0, *run() { yield* chase(1.7, 0.6); if (tg && f.state === 'free' && f.startGrab()) while (f.state === 'grab') yield; } },
    // de médio alcance
    lunge: { d: [4, 13], w: 3, if: C, *run() { yield* hit('pounce'); if (dist() < 4) yield* combo('clawL', fin('cross', 'spin')); } },
    prowlIn: { d: [4, 11], w: 2, *run() { yield* stalk(rnd(0.4, 0.9) * pace(), 5); yield* chase(reach(), 1.1, 1.15); yield* (C() ? combo('clawL', 'backL', fin('cross', 'rip', 'slam')) : combo('slash1', 'slash2', fin('slam', 'spin'))); } },
    flank: { d: [4, 12], w: 2, cd: 5, *run() { // corre em arco para o lado e ataca pelas costas
      const s = side; let t = 0; while (tg && t < 0.85) { t += dt; move = toT() + s * clamp(1.5 - dist() * 0.02, 1, 1.5); I.run = true; k.boost = S.gallopSpeed; yield; } k.boost = 1; yield* hit(C() ? 'pounce' : 'thrust'); if (dist() < 4) yield* hit(C() ? 'clawL' : 'slash2'); } },
    snatch: { get d() { return [S.dashGrabMin, S.dashGrabMax]; }, w: 1.3, own: () => S.dashGrab && cd.dgrab <= 0 && cd.grab <= 0 && f.grabCd <= 0, *run() { cd.dgrab = S.dashGrabCd * rnd(0.8, 1.2); ch.facing = toT(); if (f.startGrab(true)) while (f.state === 'grab') yield; } },
    palm: { d: [1.8, 5.5], w: 1, magic: 1, own: () => S.firepalm && cd.power <= 0, *run() { yield* fire('firepalm'); } },
    // de longe
    hunt: { d: [9, 90], w: 3.5, *run() { yield* hunt(); } },
    volley: { d: [8, 40], w: 1.6, magic: 1, own: () => S.fireball && cd.power <= 0, *run() { const n = phase() + (Math.random() < 0.5 ? 0 : 1); for (let i = 0; i < n && tg; i++) { yield* fire('fireball'); if (i < n - 1) yield* hop('side'); } } },
    meteor: { d: [8, 24], w: 1.6, magic: 1, own: () => S.leap && cd.leap <= 0, *run() { yield* plan('leap'); } },
    farJump: { get d() { return [S.jumpMin, 200]; }, w: () => (dist() > 30 ? 7 : 4) * S.jumpOften / 0.75, own: () => S.jump && cd.jump <= 0, *run() { yield* plan('jump'); yield* follow(); } },
    // fase 2: chamas despertas
    rend: { ph: 2, d: [3, 18], w: 2.6, cd: 6, magic: 1, own: () => S.fissure, *run() { if (dist() < 4.5) yield* hop('back'); yield* rend(phase() === 3 ? 3 : 1); if (Math.random() < 0.6) yield* hunt(); } },
    breath: { ph: 2, d: [0, 9], w: 2.2, cd: 12, magic: 1, own: () => S.breath, *run() { if (dist() < 3) yield* hop('back'); yield* breath(); } },
    erupt: { ph: 2, d: [5, 30], w: 2, cd: 13, magic: 1, own: () => S.eruptions, *run() { yield* eruptions(phase() === 3 ? 6 : 4, 0.42); if (Math.random() < 0.7) yield* hunt(); } },
    aura: { ph: 2, d: [0, 5], w: () => (crowd(k) > 1 ? 3 : 0.7), cd: 10, magic: 1, own: () => S.fireaura && cd.power <= 0, *run() { yield* fire('fireaura'); } },
    charge: { ph: 2, d: [11, 60], w: 1.2, cd: 30, magic: 1, own: () => S.powerUp && !env.scaleOf(ch), *run() { yield* plan('powerup', { hold: rnd(1.4, 2) }); yield* hunt(); } },
    // fase 3: lâmina solar
    blade: { ph: 3, d: [0, 6], w: 4, if: B, *run() { yield* chase(reach() + 0.8, 0.8, 1.2); yield* combo('slash1', 'slash2', 'slash1', fin('slam', 'spin')); } },
    bladeDance: { ph: 3, d: [0, 7], w: 2.6, cd: 8, if: B, *run() { yield* hit('spin'); yield* hop('side'); yield* hit('thrust'); if (dist() < 5) yield* combo('slash2', 'slam'); if (S.fissure && !sealed(L)) yield* finale(); } },
    finale: { ph: 3, d: [0, 14], w: 1.6, cd: 11, magic: 1, if: B, own: () => S.fissure, *run() { yield* finale(); } },
    pierce: { ph: 3, d: [4, 14], w: 3.5, cd: 3, if: B, *run() { yield* hit('thrust'); yield* hit('slash2'); yield* hit('thrust'); } },
    sheathe: { ph: 3, d: [0, 30], w: 0.8, cd: 14, if: B, *run() { f.weapons.set('khclaws'); yield* hit('pounce'); } },
    unsheathe: { ph: 3, d: [0, 30], w: 3, cd: 9, if: C, own: () => S.sword, *run() { yield* draw(); } },
    nova: { ph: 3, d: [0, 30], w: 1.6, cd: 38, magic: 1, own: () => S.nova && L.hp < L.maxHp * Math.min(0.3, S.enrageAt), *run() { yield* nova(); } },
  };
  function* follow() { // caiu perto da presa: emenda
    if (!tg || level()) return;
    if (dist() > 4.4) { if (dist() < 13) yield* hit(C() ? 'pounce' : 'thrust'); } else yield* combo(C() ? 'clawL' : 'slash1', C() ? fin('cross', 'slam') : fin('slam', 'spin'));
  }
  function* hunt() { // galopa e dá o bote no fim da corrida
    yield* chase(phase() === 3 ? 10 : 8.5, 3.2); if (tg && dist() < 14) yield* hit(C() ? 'pounce' : 'thrust'); if (dist() < 3.6) yield* hit(C() ? fin('clawL', 'spin') : 'slash2');
  }
  function* fire(id) { let w = 0; while (f.state !== 'free' || (ch.action && !ch.action.combat)) { w += dt; if (w > 1.2) return; yield; } if (!tg || sealed(L) || !cast(k, id, tg.character.position)) return; cd.power = S.powerCd * (phase() === 3 ? 0.6 : 1) * rnd(0.8, 1.3); busy = true; yield; while (ch.action && !ch.action.combat) yield; busy = false; }
  function* draw() { f.weapons.set('khblade'); yield* hit('draw'); if (dist() < 6) yield* combo('slash2', 'slam'); }

  function* climb() { yield* plan('jump'); yield* follow(); }

  function pick() {
    const d = dist(), ph = phase(), seal = sealed(L), all = [];
    if (airborne(tg)) { // no ar: vai buscar
      if ((S.airGrab || S.airKick) && cd.air <= 0 && d <= S.airRange && (k.chaseT > 0 || Math.random() < 0.7)) return { id: 'air', run: () => plan('air', { mode: S.airGrab && (!S.airKick || (cd.grab <= 0 && Math.random() < 0.5)) ? 'grab' : 'kick' }) };
      if (!seal && S.fireball && cd.power <= 0) return { id: 'volley', run: () => fire('fireball') };
      return null;
    }
    if (level()) { // noutro andar: salta até lá; esperando a recarga, cospe fogo
      if (cd.climb <= 0) return { id: 'climb', run: climb };
      if (!seal && S.fireball && cd.power <= 0) return { id: 'volley', run: () => fire('fireball') };
      return null;
    }
    let sum = 0;
    for (const id in P) {
      const p = P[id];
      if ((p.ph || 1) > ph || d < p.d[0] || d > p.d[1] || own[id] > clock || (p.magic && seal) || recent.includes(id) || (p.if && !p.if()) || (p.own && !p.own())) continue;
      const w = (typeof p.w === 'function' ? p.w() : p.w) * (S.moves?.[id] ?? 1); if (w > 0) all.push([id, p, w]); sum += w;
    }
    let r = Math.random() * sum;
    for (const [id, p, w] of all) if ((r -= w) <= 0) { own[id] = clock + (p.cd || 0) * rnd(0.8, 1.2); recent = [id, ...recent].slice(0, 2); return { id, run: p.run }; }
    return null;
  }

  function* fight() {
    for (;;) {
      if (!tg) { name = 'parado'; yield; continue; }
      const ph = phase(), n = ph === 1 ? 1 + (Math.random() < S.pressure * 0.6) : ph === 2 ? 3 + (Math.random() < S.pressure * 0.5) : 3 + (Math.random() < S.pressure);
      for (let i = 0; i < n && tg; i++) {
        const p = pick();
        if (!p) { name = 'aproxima'; yield* chase(3.2, 0.7); yield; continue; }
        name = p.id; yield* p.run(); k.boost = 1;
        if (cd.breath > 0) break;
        yield* wait(rnd(0.05, 0.22) * pace());
      }
      // golpe pesado deixou ele travado: brecha de verdade para quem está perto
      if (tg && tired && S.opening > 0 && (ph < 3 || Math.random() < 0.4)) { name = 'ofegante'; while (f.state !== 'free' && f.state !== 'hurt') yield; let t = S.opening * (ph === 1 ? 1 : ph === 2 ? 0.55 : 0.6); if (f.state === 'free') yield* act(C() ? 'khPant' : 'khPantS', t, { aim: false }); }
      tired = false;
      // respira rodeando a presa; às vezes provoca
      name = 'espreita';
      // fúria: quase nunca rodeia. No lugar da pausa, provoca de perto ou corta para o lado
      if (tg && ph === 3 && cd.breath <= 0 && Math.random() < 0.72) {
        if (dist() < 7) { yield* hop('side'); if (dist() < 6) yield* hit(C() ? fin('clawL', 'clawR') : fin('slash2', 'slash1')); } else if (Math.random() < 0.35) yield* act('khTaunt', 0.9); else yield* hunt();
        yield; continue;
      }
      if (tg && ph < 3 && dist() > 4.5 && Math.random() < 0.22) yield* act('khTaunt', 1.5);
      // colado no alvo e precisando dar uma brecha: salta para trás antes de rodear
      if (tg && cd.breath > 0 && dist() < 3) yield* hop('back');
      yield* stalk(Math.max(cd.breath, rnd(0.9, 1.9) * pace()), rnd(4.6, 7));
      yield; // sempre passa pelo menos um quadro por volta
    }
  }
  // ---------- cenas da luta ----------
  const scenes = {
    *intro() { emit({ k: 'kh', e: 'roar', a: k.netId }); yield* act('khRoar', 2.2); yield* stalk(1.2, 9); yield* fight(); },
    *awake() { // as chamas despertam: explode o chão em volta e ruge
      f.interrupt(); health.poise?.fill(L); yield* act('khCharge', 0.5);
      if (S.powerUp) yield* plan('powerup', { hold: 1.7 });
      if (S.eruptions) { ring(6, 4, 0); ring(10, 8, 0.3); } emit({ k: 'kh', e: 'roar', a: k.netId }); yield* act('khRoar', 1.5); if (S.fissure) yield* rend(3); yield* fight();
    },
    *rage() { // salta para longe, saca a lâmina solar e volta com tudo
      f.interrupt(); health.poise?.fill(L); yield* hop('back'); emit({ k: 'kh', e: 'roar', a: k.netId }); yield* act('khRoar', 1.9, { turn: 9 });
      if (S.sword) { f.weapons.set('khblade'); yield* hit('draw'); yield* hit('thrust'); yield* hit('spin'); } else yield* hunt(); yield* fight();
    },
    *recover() { // levou uma surra: abre espaço na força
      side = Math.random() < 0.5 ? 1 : -1; const r = Math.random();
      if (r < 0.4) yield* hit('spin'); else if (r < 0.75) { yield* hop('back'); yield* wait(0.2); yield* hit(C() ? 'pounce' : 'thrust'); } else if (dist() < 4) yield* hit('kick'); yield* fight();
    },
    *counter() { yield* hit(dist() > 4.2 ? (C() ? 'pounce' : 'thrust') : C() ? 'clawL' : 'slash2'); if (dist() < 4.5) yield* hit(C() ? 'cross' : 'spin'); yield* fight(); },
    *climb() { yield* climb(); yield* fight(); },
    *pursue() { // acabou de arremessar: encara onde a presa vai cair e salta em cima
      yield* wait(0.16); if (tg && dist() > 6) yield* plan('jump'); yield* follow(); yield* fight();
    },
    *over() { yield* plan('jump'); yield* fight(); }, // preso numa parede ou obstáculo: salta por cima até o alvo
    *test(id) { yield* P[id].run(); yield* fight(); },
  };
  const go = (id, ...a) => { seq = scenes[id](...a); name = id; busy = false; k.boost = 1; };
  if (S.intro) go('intro'); else seq = fight();
  let levelT = 0, blockT = 0, bx = 0, bz = 0, wasDown = false, seen1 = k.awakened, seen2 = k.enraged, wasDodge = false;

  function update(step, target) {
    dt = step; tg = target; clock += dt; k.boost ??= 1;
    I.forward = I.right = 0; I.run = false; move = null; face = null;
    // esquiva e apara lendo os golpes do jogador (a mesma leitura dos outros lutadores)
    k.brain.state.rest = 9; k.brain.state.comboLeft = 0;
    if (!busy) k.brain.update(dt);
    const down = f.state === 'hurt' || !!f.grabbedBy || pinned(L);
    if (down) { if (!wasDown && busy && name === 'breath') emit({ k: 'kh', e: 'hush', a: k.netId }); wasDown = true; seq = null; busy = false; k.boost = 1; }
    else {
      if (wasDown) { wasDown = false; go('recover'); }
      if (!seen2 && k.enraged) { seen1 = seen2 = true; go('rage'); } else if (!seen1 && k.awakened) { seen1 = true; go('awake'); }
      // esquivou de um golpe por conta própria: troco imediato
      if (f.state === 'dodge' && !wasDodge && name === 'espreita') react = 'counter';
      wasDodge = f.state === 'dodge'; if (react && f.state === 'free') { react = null; if (Math.random() < 0.75) go('counter'); }
      // foi para as costas dele enquanto rodeava: gira
      if (name === 'espreita' && dist() < 2.8 && behind() && Math.random() < dt * 6) go('recover');
      if (k.threw && f.state === 'free') { k.threw = false; if (tg) go('pursue'); }
      // a presa subiu num prédio (ou desceu): larga o que está fazendo e salta
      levelT = f.state === 'free' && !busy && ch.grounded && cd.climb <= 0 && level() ? levelT + dt : 0;
      if (levelT > 0.3 && name !== 'climb' && name !== 'pursue') { levelT = 0; go('climb'); }
      if (!seq) seq = fight();
      try { if (seq.next().done) seq = fight(); } catch (e) { console.error('[Kheigar]', name, e); seq = fight(); busy = false; }
    }
    // correndo sem sair do lugar: tem algo no caminho
    if (move != null && I.run && tg) { blockT += dt; if (blockT > 0.55) { if (Math.hypot(pos.x - bx, pos.z - bz) < 1.4 && dist() > 5) { go('over'); I.run = false; } blockT = 0; bx = pos.x; bz = pos.z; } } else { blockT = 0; bx = pos.x; bz = pos.z; }
    const a = move ?? toT(); if (move != null) I.forward = 1;
    return { input: I, camYaw: a + PI, face: face ?? move ?? (tg ? toT() : null) };
  }
  return { update, stop() { seq = null; busy = false; k.boost = 1; }, play(id) { if (scenes[id]) go(id); else if (P[id]) go('test', id); }, patterns: Object.keys(P), get name() { return name; }, get phase() { return phase(); }, get busy() { return busy; } };
}
