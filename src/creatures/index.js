import { createCreature } from './sim.js';
import { normalizeCatalog, normalizeSpawns } from './defaults.js';

// ---------------------------------------------------------------------------
// Sistema de criaturas do catálogo (feitas no editor do admin).
//   const cr = createCreatureSystem({ colliders, health, targets, emit, remote, view })
//   cr.setCatalog(catalog) · cr.setSpawns(spawns)   (arquivos de assets/creatures/)
//   cr.spawnTest(id, pos, facing) · cr.clearTests() · cr.update(dt)
//   cr.netState() / cr.applyNet(A, B, k, dt) · cr.onEvent(ev) · cr.lifeById('C3') · cr.nearestBoss(pos)
// Pontos no mapa: cada ponto mantém `count` criaturas; morreu e sumiu → renasce depois de `respawn` s.
// cr.power = { cast(id, opts), release(caster, id) }  quem tem o sistema de poderes liga aqui (main.js / room-sim.js):
//   ataques kind 'power' lançam poderes elementais por ele. Sem isso, esses ataques não saem.
// view (só navegador): { make(def, c) → { update(dt), dispose() }, onEvent(ev, c), update(dt) }  (view.js)
// ---------------------------------------------------------------------------
export function createCreatureSystem({ colliders, health, targets = () => [], emit = () => {}, remote = false, view = null }) {
  const settings = { enabled: true, debug: false, sleepAt: 130 /* m: sem ninguém até essa distância, a criatura dorme */ };
  const defs = new Map();
  let catalog = normalizeCatalog(null), spawns = normalizeSpawns(null);
  const list = [];
  const points = new Map(); // id do ponto → { sp, key, slots: [{ c, wait }] }
  let nextId = 1;
  const hooks = { onEvent: [], onReward: [], onChange: [] };
  const power = { cast: null, release: null }; // ligado por quem tem o sistema de poderes

  const send = (ev) => { if (ev.e === 'die' && !remote) reward(ev); emit(ev); if (!remote) onEvent(ev); };
  const byId = (id) => list.find((c) => c.id === id) || null;

  // XP: quem estiver vivo perto na hora da morte
  function reward(ev) {
    const c = byId(ev.c);
    const xp = Math.max(0, Math.round(c?.def.stats.xp || 0));
    if (!c || !xp) return;
    ev.xp = xp; ev.to = [];
    for (const t of targets()) {
      if (!t.life?.alive || t.character.position.distanceTo(c.st.pos) > c.def.stats.xpRange) continue;
      ev.to.push(t.id);
      for (const f of hooks.onReward) f(t.id, xp, c);
    }
  }

  function add(def, pos, facing, { id = null, spawnId = null, home = null } = {}) {
    const cid = id ?? nextId++;
    if (id != null) nextId = Math.max(nextId, id + 1);
    const c = createCreature(def, { id: cid, colliders, health, emit: send, targets, position: pos, facing, remote, spawnId, home, power });
    c.view = view ? view.make(def, c) : null;
    list.push(c);
    return c;
  }
  function remove(c) {
    const i = list.indexOf(c);
    if (i >= 0) list.splice(i, 1);
    c.dispose();
    c.view?.dispose();
  }

  // a criatura reage a golpes (pausa, provocada, foge)
  // e chama as outras por perto para a luta (stats.callHelp)
  health.on('damage', (e, amount) => {
    if (e.kind !== 'creature') return;
    const c = list.find((x) => x.life === e);
    if (!c) return;
    c.onHurt(amount);
    const R = c.def.stats.callHelp;
    if (R > 0 && !remote) for (const o of list) if (o !== c && o.life.alive && o.st.pos.distanceTo(c.st.pos) <= R) o.alert();
  });

  // ---------- catálogo e pontos ----------
  function setCatalog(data) {
    const old = new Map(defs); // cópia: defs é limpo logo abaixo
    catalog = normalizeCatalog(data);
    const fresh = new Map(catalog.creatures.map((d) => [d.id, d]));
    const changed = (id) => JSON.stringify(old.get(id)) !== JSON.stringify(fresh.get(id));
    defs.clear();
    for (const [k, d] of fresh) defs.set(k, d);
    if (remote) { for (const c of [...list]) if (changed(c.def.id)) remove(c); } // volta na próxima foto, com o novo
    else {
      // quem mudou renasce já com o novo (os de teste no mesmo lugar)
      for (const c of [...list]) {
        if (!changed(c.def.id)) continue;
        const d = defs.get(c.def.id), at = c.st.pos.clone(), f = c.st.facing, sid = c.spawnId, home = c.st.home.clone();
        remove(c);
        if (!d) continue;
        if (sid) { const P = points.get(sid); const s = P?.slots.find((x) => x.c === c); if (s) s.c = add(d, at, f, { spawnId: sid, home }); }
        else add(d, at, f);
      }
      // pontos cuja criatura apareceu agora (estava faltando no catálogo)
      syncPoints();
    }
    for (const f of hooks.onChange) f('catalog');
  }
  function setSpawns(data) {
    spawns = normalizeSpawns(data);
    if (!remote) syncPoints();
    for (const f of hooks.onChange) f('spawns');
  }
  const pointKey = (sp) => [sp.creature, sp.x, sp.z, sp.facing, sp.count, sp.radius].join('|');
  function syncPoints() {
    const want = new Map(spawns.spawns.map((sp) => [sp.id, sp]));
    for (const [pid, P] of points) {
      const sp = want.get(pid);
      if (sp && pointKey(sp) === P.key && defs.has(sp.creature)) { P.sp = sp; continue; }
      for (const s of P.slots) if (s.c) remove(s.c);
      points.delete(pid);
    }
    for (const sp of spawns.spawns) {
      if (points.has(sp.id) || !defs.has(sp.creature)) continue;
      const P = { sp, key: pointKey(sp), slots: [] };
      for (let i = 0; i < sp.count; i++) P.slots.push({ c: spawnAt(sp, i), wait: 0 });
      points.set(sp.id, P);
    }
  }
  function spawnAt(sp, i) {
    const d = defs.get(sp.creature);
    if (!d) return null;
    // vários no mesmo ponto: espalhados no raio
    const a = i * 2.39996 + Math.random() * 0.5, r = sp.count > 1 ? sp.radius * Math.sqrt((i + 0.5) / sp.count) : 0;
    const pos = { x: sp.x + Math.sin(a) * r, z: sp.z + Math.cos(a) * r };
    return add(d, pos, sp.facing, { spawnId: sp.id, home: pos });
  }

  // ---------- invocação de teste ----------
  function spawnTest(defId, pos, facing = 0) {
    const d = defs.get(defId);
    return d ? add(d, pos, facing) : null;
  }
  function clearTests() { for (const c of [...list]) if (!c.spawnId) remove(c); }
  function respawnAll() {
    for (const P of points.values()) for (const s of P.slots) { if (s.c) remove(s.c); }
    points.clear();
    syncPoints();
  }

  // ---------- passo ----------
  function update(dt) {
    if (!settings.enabled && !remote) { if (list.length) { for (const c of [...list]) remove(c); points.clear(); } }
    else if (!remote) {
      if (!points.size && spawns.spawns.length) syncPoints();
      const T = targets(), awake = (c) => { const s = c.st; if (s.mode === 'dead' || s.attack || s.provoked > 0 || s.flingV || s.shots.length || !T.length) return true; for (const t of T) { const p = t.character.position; if (Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < settings.sleepAt) return true; } return false; };
      for (const c of [...list]) {
        if (!awake(c)) { c.st.speed = 0; continue; } // ninguém por perto: dorme (poupa o processador)
        c.update(dt);
        if (c.gone) {
          remove(c);
          const P = c.spawnId && points.get(c.spawnId);
          const s = P?.slots.find((x) => x.c === c);
          if (s) { s.c = null; const r = P.sp.respawn >= 0 ? P.sp.respawn : c.def.stats.respawn; s.wait = Math.max(0.5, r); }
        }
      }
      for (const P of points.values()) P.slots.forEach((s, i) => {
        if (s.c) return;
        s.wait -= dt;
        if (s.wait <= 0) s.c = spawnAt(P.sp, i);
      });
    }
    for (const c of list) c.view?.update(dt);
    view?.update(dt);
  }

  // ---------- rede ----------
  function netState() { return list.map((c) => [c.id, c.def.id, ...c.netState()]); }
  function applyNet(A, B, k, dt) {
    if (!B) return;
    const seen = new Set();
    for (const nb of B) {
      const [id, did] = nb;
      seen.add(id);
      let c = byId(id);
      if (!c) { const d = defs.get(did); if (!d) continue; c = add(d, { x: nb[2], z: nb[4] }, nb[5], { id }); }
      const na = A?.find((x) => x[0] === id) || nb;
      c.applyNet(na.slice(2), nb.slice(2), k, dt);
      const hp = nb[12], mh = nb[13];
      if (hp > 0 && !c.life.alive) health.revive(c.life);
      if (c.life.alive) { if (hp <= 0) health.kill(c.life, 'fall'); else health.setHp(c.life, hp, mh); }
    }
    for (const c of [...list]) if (!seen.has(c.id)) remove(c);
  }
  function onEvent(ev) {
    const c = byId(ev.c);
    view?.onEvent(ev, c);
    for (const f of hooks.onEvent) f(ev, c);
  }

  const lifeById = (netId) => byId(+String(netId).slice(1))?.life || null;
  function nearestBoss(pos, range = Infinity) {
    let best = null, bd = range;
    for (const c of list) {
      if (!c.def.boss.enabled || !c.life.alive) continue;
      const d = Math.hypot(c.st.pos.x - pos.x, c.st.pos.z - pos.z);
      if (d < Math.min(bd, c.def.boss.hudRange)) { bd = d; best = c; }
    }
    return best;
  }

  return { settings, list, hooks, power, get catalog() { return catalog; }, get spawns() { return spawns; }, defs,
    setCatalog, setSpawns, spawnTest, clearTests, respawnAll, update, netState, applyNet, onEvent, lifeById, nearestBoss, byId, remove };
}
