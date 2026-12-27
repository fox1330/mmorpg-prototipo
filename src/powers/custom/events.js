import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Eventos dos poderes do editor (def.events): "quando acontecer X, faça Y".
//   const E = createEvents(P)      P = api do poder (power.js): def, ctx, s, fx, vis, ...
//   E.fire('ground', pos, { victim })   dispara os eventos desse gatilho
//   E.update(dt, pos)                   eventos "a cada X segundos" e ações com atraso
//   E.net(d)                            mensagem do servidor para um poder lançado por evento
// Gatilhos e ações: EVENT_TRIGGERS e ACTION_TYPES em defaults.js (o editor monta os campos por lá).
// O visual roda em todos os navegadores; dano, puxão, lentidão e cura só onde o jogo decide
// (servidor, ou o próprio navegador no modo solo).
// Ação nova: acrescente em ACTION_TYPES e aqui em RUN.
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const MAX_DEPTH = 2; // poder que lança poder que lança poder...

export function createEvents(P) {
  const { def, ctx, fx, vis } = P;
  const list = def.events.map((ev, i) => ({ ev, i, t: 0, done: false })).filter((x) => x.ev.on && x.ev.actions.length);
  const by = new Map();
  for (const x of list) { if (!by.has(x.ev.trigger)) by.set(x.ev.trigger, []); by.get(x.ev.trigger).push(x); }
  const waiting = []; // { t, x, pos, info }
  const children = []; // poderes lançados por eventos
  const R = (a) => a.radius * (a.grow ? P.grow() : 1);
  const color = (a) => new THREE.Color(a.color).multiplyScalar(a.glow);

  // seres vivos num raio (menos quem lançou)
  function around(pos, r, fn) {
    for (const e of ctx.world.health?.entities || []) {
      if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active()) || P.skips(e)) continue;
      _d.set(e.pos.x - pos.x, e.pos.y + (e.height || 1.8) * 0.5 - pos.y, e.pos.z - pos.z);
      const d = _d.length();
      if (d <= r + (e.radius || 0.4)) fn(e, d, _d);
    }
  }

  function place(a, pos) {
    switch (a.at) {
      case 'caster': return P.body.position.clone().add({ x: 0, y: 1, z: 0 });
      case 'hand': return P.castPoint(new THREE.Vector3());
      case 'aim': return ctx.aim().clone();
      case 'ground': { const p = pos.clone(); p.y = P.ground(p.x, p.z) + 0.05; return p; }
      default: return pos.clone();
    }
  }

  const RUN = {
    emit(a, at) { for (const x of P.emitters(a.ref)) P.emit(x, Math.round(x.em.count * a.amount * P.quality()), (o) => o.copy(at), P.look, at); },
    layer(a, at) { if (vis) P.layers().spawn('event', at, P.size(), a.ref || '', P.look); },
    explode(a, at) { ctx.explode?.(at, { radius: R(a), element: a.element === 'auto' || a.element === 'none' ? P.exElement : a.element, power: a.amount }); },
    damage(a, at) {
      ctx.hit({ center: at, radius: R(a), power: a.power * P.dmgK(), force: a.force, damage: P.s.damage, status: a.status === 'none' ? null : a.status, burn: a.status !== 'none', burnTime: a.time, sphere: true,
        element: { fire: 'fire', shock: 'shock' }[a.status] || 'wind' });
    },
    pull(a, at) { if (!P.mirror) around(at, R(a), (e, d, v) => { const k = -a.force / Math.max(0.5, d); e.knock?.(v.x * k, a.up + 1, v.z * k); }); },
    slow(a, at) { if (!P.mirror) around(at, R(a), (e) => P.slow(e, a.slowK, a.time)); },
    wind(a, at) { ctx.blast({ x: at.x, y: at.y, z: at.z, radius: R(a), strength: a.strength, speed: 40, duration: a.time, width: 6 }); },
    shake(a, at) { ctx.shake(a.strength, at); },
    sound(a, at) { if (vis) ctx.sound?.(a.src, { volume: a.volume, pitch: a.pitch, pos: at }); },
    flash(a) { if (vis) fx.screenFlash?.(Math.min(1, a.amount), a.time, a.color); },
    shell(a, at) { if (vis) fx.shell?.(at, R(a), a.time, color(a)); },
    implode(a, at) { if (vis) fx.shell?.(at, R(a), a.time, color(a), { implode: true, power: 2 }); },
    ring(a, at) { if (vis) fx.ring?.(at, R(a), a.time, color(a)); },
    bolts(a, at) {
      if (!vis) return;
      for (let i = 0; i < Math.min(40, a.n); i++) fx.bolt?.(at, at.clone().add(_p.set(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize().multiplyScalar(R(a) * rnd(0.5, 1))), { width: 0.08, glow: 6, dur: rnd(0.15, 0.4), branches: 2, jag: 0.16, seg: 0.4 });
    },
    sky(a, at) { if (vis) fx.bolt?.(at.clone().add({ x: rnd(-3, 3), y: a.height, z: rnd(-3, 3) }), at, { width: 0.35, glow: a.glow * 3, dur: 0.4, branches: 5, jag: 0.12, seg: 1.2 }); },
    scorch(a, at) { ctx.scorch?.(at.x, at.z, R(a)); },
    fires(a, at) { ctx.groundFires?.(at, R(a), Math.min(40, a.n), { duration: a.time }); },
    light(a, at) { if (vis) fx.light?.(at, new THREE.Color(a.color).getHex(), a.strength * 10, R(a), a.time); },
    heal(a) { const L = ctx.self; if (!P.mirror && L?.alive && a.n > 0) L.hp = Math.min(L.maxHp, L.hp + a.n); },
    essence(a) { const L = ctx.self; if (L?.alive && a.n > 0 && (!P.mirror || L === ctx.world.playerLife)) L.essence = Math.min(L.maxEssence || 0, (L.essence || 0) + a.n); },
    dash(a) { if (!P.mirror || ctx.self === ctx.world.playerLife) { const b = P.body; if (b.velocity) { b.velocity.x += P.look.x * a.force; b.velocity.z += P.look.z * a.force; b.velocity.y += a.up; } } },
    cast(a, at, x, ai) { castChild(a, at, `${x.i}.${ai}`); },
    end() { P.finish(); },
  };

  // outro poder saindo do ponto (um corpo de mentira no lugar: quem lançou não é interrompido)
  function castChild(a, at, key) {
    const p = ctx.power?.(a.ref), depth = ctx.depth || 0;
    if (!p || p.id === def.id || depth >= MAX_DEPTH || children.length >= 12) return;
    const from = at.clone(); if (a.at === 'point') from.y = Math.max(P.ground(at.x, at.z), at.y - 1.2);
    const body = { position: from, velocity: new THREE.Vector3(), facing: P.body.facing || 0, action: null, selfCollider: null,
      playAction(x) { this.action = { t: 0, ...x }; }, handPos(side, out = new THREE.Vector3()) { return out.copy(this.position).add({ x: 0, y: 1.2, z: 0 }); } };
    const inst = p.cast({ ...ctx, self: ctx.self, player: a.at === 'caster' ? P.body : body, depth: depth + 1, net: (d) => ctx.net({ c: key, d }), drain: () => true }, { ...p.settings });
    if (inst) children.push({ inst, key, t: 0, dur: Math.min(12, p.settings.duration || 6) });
  }

  function run(x, pos, info) {
    x.ev.actions.forEach((a, ai) => {
      const at = place(a, pos);
      try { RUN[a.type]?.(a, at, x, ai, info); } catch (e) { console.warn('[poder] evento', x.ev.name, a.type, e); }
    });
  }
  return {
    has: (trigger) => by.has(trigger),
    fire(trigger, pos, info = {}) {
      for (const x of by.get(trigger) || []) {
        if (x.done || (x.ev.chance < 1 && Math.random() > x.ev.chance)) continue;
        if (x.ev.once) x.done = true;
        if (x.ev.delay > 0) waiting.push({ t: x.ev.delay, x, pos: pos.clone(), info }); else run(x, pos, info);
      }
    },
    net(d) { for (let i = children.length - 1; i >= 0; i--) if (children[i].key === d.c) { children[i].inst.onNet?.(d.d); return; } },
    release() { for (const c of children) c.inst.release?.(); },
    get liveAim() { return children.some((c) => c.inst.liveAim); },
    get busy() { return waiting.length > 0 || children.length > 0; },
    update(dt, pos, running) {
      if (running) for (const x of by.get('tick') || []) { x.t += dt; if (x.t >= x.ev.every) { x.t = 0; if (!x.done && Math.random() <= x.ev.chance) { if (x.ev.once) x.done = true; run(x, pos, {}); } } }
      for (let i = waiting.length - 1; i >= 0; i--) { const w = waiting[i]; if ((w.t -= dt) <= 0) { waiting.splice(i, 1); run(w.x, w.pos, w.info); } }
      for (let i = children.length - 1; i >= 0; i--) {
        const c = children[i];
        c.t += dt;
        if (c.t > c.dur || !running) c.inst.release?.(); // seguráveis não têm tecla: soltam sozinhos
        if (!c.inst.update(dt)) children.splice(i, 1);
      }
    },
  };
}
