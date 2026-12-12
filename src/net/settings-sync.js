// ---------------------------------------------------------------------------
// Sincronização de configurações (painel dev) no multiplayer.
// Cada módulo registra o seu objeto de configurações com um nome; quem tem permissão
// (host ou admin) muda pelo painel, as mudanças viram "patches" e vão para todos.
// Funciona igual no navegador e no servidor.
//
//   const sync = createSettingsSync();
//   sync.register('combat', combat.settings);
//   sync.register('wind', wind, ['strength', 'direction', ...]);   // só essas chaves
//   const patches = sync.poll();      // mudanças locais desde a última vez: [{ n, p, v }]
//   sync.apply(patches);              // aplica mudanças vindas de fora (sem ecoar)
//   sync.snapshot() / sync.load(all)  // tudo de uma vez (quem entra na sala)
// ---------------------------------------------------------------------------

// cópia simples só com o que dá para mandar pela rede (números, textos, booleanos, listas, objetos simples)
function plain(v, depth = 0) {
  if (v === null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  if (depth > 6 || typeof v !== 'object') return undefined;
  if (v.isColor) return { $c: v.getHex() };
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
  if (Object.getPrototypeOf(v) !== Object.prototype) return undefined; // Vector3, Mesh, Map...
  const o = {};
  for (const k of Object.keys(v)) {
    if (k.startsWith('_')) continue;
    const p = plain(v[k], depth + 1);
    if (p !== undefined) o[k] = p;
  }
  return o;
}

// lista folhas: 'a.b.0.c' → valor
function leaves(v, prefix, out) {
  if (v && typeof v === 'object' && !('$c' in v)) {
    for (const k of Object.keys(v)) leaves(v[k], prefix ? prefix + '.' + k : k, out);
  } else out.set(prefix, v);
  return out;
}

function setPath(obj, path, value) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) {
    if (o == null) return false;
    o = o[ks[i]];
  }
  if (o == null || typeof o !== 'object') return false;
  const k = ks[ks.length - 1];
  if (!(k in o)) return false;
  const cur = o[k];
  if (cur && cur.isColor && value && typeof value === 'object' && '$c' in value) { cur.setHex(value.$c); return true; }
  if (cur !== null && typeof cur === 'object') return false; // só troca folhas
  if (typeof cur !== typeof value && cur !== undefined) return false;
  o[k] = value;
  return true;
}

export function createSettingsSync() {
  const reg = new Map();   // nome → { obj, keys }
  const last = new Map();  // nome → Map(caminho → valor)  (último estado conhecido)

  const view = (r) => {
    if (!r.keys) return plain(r.obj);
    const o = {};
    for (const k of r.keys) { const p = plain(r.obj[k]); if (p !== undefined) o[k] = p; }
    return o;
  };
  const same = (a, b) => (a && typeof a === 'object' && b && typeof b === 'object') ? a.$c === b.$c : a === b;

  return {
    names: () => [...reg.keys()],
    register(name, obj, keys = null) {
      const r = { obj, keys };
      reg.set(name, r);
      last.set(name, leaves(view(r), '', new Map()));
    },
    // mudanças locais desde a última chamada
    poll() {
      const out = [];
      for (const [n, r] of reg) {
        const now = leaves(view(r), '', new Map()), prev = last.get(n);
        for (const [p, v] of now) if (!prev.has(p) || !same(prev.get(p), v)) out.push({ n, p, v });
        last.set(n, now);
      }
      return out;
    },
    // aplica mudanças de fora; devolve quantas valeram
    apply(patches) {
      let ok = 0;
      for (const { n, p, v } of patches) {
        const r = reg.get(n);
        if (!r) continue;
        if (r.keys && !r.keys.includes(p.split('.')[0])) continue;
        if (setPath(r.obj, p, v)) { ok++; last.get(n)?.set(p, v); }
      }
      return ok;
    },
    // valor que mudou por fora (ex.: hora do dia vinda do servidor): não conta como mudança local
    touch(n, p, v) { last.get(n)?.set(p, v); },
    snapshot() {
      const o = {};
      for (const [n, r] of reg) o[n] = view(r);
      return o;
    },
    // carrega um estado completo (lista de patches de todas as folhas)
    load(all) {
      const patches = [];
      for (const n of Object.keys(all || {})) for (const [p, v] of leaves(all[n], '', new Map())) patches.push({ n, p, v });
      return this.apply(patches);
    },
  };
}

// guarda de patches no servidor: estado completo da sala, por nome
export function createSettingsStore() {
  const data = {};
  return {
    data,
    merge(all) { for (const n of Object.keys(all || {})) data[n] = { ...(data[n] || {}), ...structuredClone(all[n]) }; },
    patch(patches) {
      for (const { n, p, v } of patches) {
        data[n] ||= {};
        const ks = p.split('.');
        let o = data[n];
        for (let i = 0; i < ks.length - 1; i++) o = (o[ks[i]] && typeof o[ks[i]] === 'object') ? o[ks[i]] : (o[ks[i]] = {});
        o[ks[ks.length - 1]] = v;
      }
    },
  };
}
