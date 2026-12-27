// ---------------------------------------------------------------------------
// Desfazer / refazer do construtor do mapa. Não precisa avisar "antes" de cada edição: guarda o último estado
// confirmado de cada objeto e compara quando commit() é chamado (map-builder.js: saveSoon).
//   const H = createHistory({ map, terrain })
//   H.rebase()        o estado de agora vira o ponto de partida (ao entrar no modo mundo)
//   H.commit()        o que mudou desde o último commit vira um passo (várias mudanças juntas = um passo só)
//   H.push(passo)     passo do terreno: { terr: { r, h0, g0, h1, g1 } }
//   H.undo() / H.redo()  → { ids, terr } do que mudou, ou null se não há mais passos
// ---------------------------------------------------------------------------
const MAX = 150;
export function createHistory({ map, terrain }) {
  let base = new Map(), baseF = '[]', data = null;
  const undo = [], redo = [];
  const folders = () => JSON.stringify(map.data.folders || []);
  function rebase() { data = map.data; base = new Map(map.data.objects.map((o) => [o.id, JSON.stringify(o)])); baseF = folders(); }
  function push(step) { undo.push(step); if (undo.length > MAX) undo.shift(); redo.length = 0; }
  function commit() {
    if (map.data !== data) { rebase(); return false; } // o mapa foi trocado por fora (outro administrador salvou)
    const objs = [], seen = new Set();
    for (const o of map.data.objects) { const now = JSON.stringify(o), was = base.get(o.id) ?? null; seen.add(o.id); if (now !== was) { objs.push([o.id, was, now]); base.set(o.id, now); } }
    if (seen.size !== base.size) for (const [id, was] of [...base]) if (!seen.has(id)) { objs.push([id, was, null]); base.delete(id); }
    const f = folders(), step = {}; if (objs.length) step.objs = objs; if (f !== baseF) { step.folders = [baseF, f]; baseF = f; }
    if (!step.objs && !step.folders) return false;
    push(step); return true;
  }
  function apply(step, k) { // k = 0: como era antes · 1: como ficou depois
    const ids = [];
    if (step.folders) { map.data.folders = JSON.parse(step.folders[k]); baseF = step.folders[k]; }
    for (const [id, a, b] of step.objs || []) {
      const want = k ? b : a, o = map.byId(id);
      if (want == null) { if (o) map.remove(id); base.delete(id); continue; }
      const v = JSON.parse(want); ids.push(id); base.set(id, want);
      if (o) { for (const q of Object.keys(o)) if (!(q in v)) delete o[q]; Object.assign(o, v); map.refresh(o); } else map.add(v);
    }
    if (step.terr) terrain(step.terr, k);
    return { ids, terr: !!step.terr };
  }
  const go = (from, to, k) => { commit(); const s = from.pop(); if (!s) return null; to.push(s); return apply(s, k); };
  return { rebase, commit, push, undo: () => go(undo, redo, 0), redo: () => (redo.length ? go(redo, undo, 1) : null), get canUndo() { return undo.length; }, get canRedo() { return redo.length; } };
}
