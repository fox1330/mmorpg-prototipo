// ---------------------------------------------------------------------------
// Ajudantes dos geradores de mapa (treino.mjs, bairros.mjs, natureza.mjs).
//   const m = abre('dj', 'treino')     dj = prefixo dos ids; 'treino' = nome do backup (map.antes-treino.json, só na 1ª vez)
//   m.folder = 'Cidade/...'            pasta das próximas peças
//   m.add(nome, acabamento, x, z, y, w, h, d, opções)   m.wall(nome, acab, x0, x1, z0, z1, y0, y1, cor, opções)
//   m.prop('banco', x, z, y, giro, { s, sx, sy, sz })   peça pronta de src/look/props*.js
//   m.gente(id, nome, x, z, giro, { ... })  NPC         m.tira(id | (o) => true)   apaga do mapa (só o que foi pedido)
//   m.grava()   troca SÓ as peças com o prefixo; o resto do mapa (terreno, edições suas) fica como está
// NPC que já existe: só entra de novo com { troca: true }; assim edições feitas no editor não se perdem.
// ---------------------------------------------------------------------------
import fs from 'node:fs';
import { PROP_SIZE } from '../src/look/prop-size.js';
export const MF = 'assets/map/map.json', NF = 'assets/creatures/npcs.json';
export const NS = { solid: false };
export const r2 = (v) => +(+v).toFixed(3);
export function sorteio(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
export function abre(pre, nome) {
  for (const f of [MF, NF]) { const b = f.replace('.json', `.antes-${nome}.json`); if (!fs.existsSync(b)) fs.copyFileSync(f, b); }
  const map = JSON.parse(fs.readFileSync(MF, 'utf8')), out = [], npc = [], tirar = []; let n = 0;
  const m = {
    map, out, folder: 'Mapa',
    add(name, look, x, z, y, w, h, d, o = {}) { const { sub, ...rest } = o; out.push({ id: pre + (++n), name, type: 'box', x: r2(x), z: r2(z), y: r2(y), ry: 0, w: r2(w), h: r2(h), d: r2(d), color: '#ffffff', grid: false, solid: true, look, folder: sub ? m.folder + '/' + sub : m.folder, ...rest }); return out.at(-1); },
    wall: (name, look, x0, x1, z0, z1, y0, y1, color, o = {}) => m.add(name, look, (x0 + x1) / 2, (z0 + z1) / 2, y0, x1 - x0, y1 - y0, z1 - z0, { color, ...o }),
    prop(id, x, z, y = 0, ry = 0, o = {}) { const { s = 1, sx = 1, sy = 1, sz = 1, name, ...rest } = o, S = PROP_SIZE['peca-' + id]; if (!S) throw Error('peça ' + id); return m.add(name || id.replace('int-', '').replace(/^./, (c) => c.toUpperCase()), 'peca-' + id, x, z, y, S[0] * s * sx, S[1] * s * sy, S[2] * s * sz, { ry: r2(ry), ...rest }); },
    gente: (id, name, x, z, giro, o) => npc.push({ id, name, mode: 'fixed', firm: true, x: r2(x), z: r2(z), facing: r2((giro * Math.PI) / 180), skin: '#d9a87a', cloth: '#2a2d34', pants: '#1e2028', hair: '#2a1c12', ...o }),
    tira: (q) => tirar.push(typeof q === 'function' ? q : (o) => o.id === q),
    grava() {
      const re = new RegExp('^' + pre + '\\d+$'), antes = map.objects.length;
      map.objects = map.objects.filter((o) => !re.test(o.id) && !tirar.some((f) => f(o))).concat(out);
      if (map.objects.length > 11900) throw Error('objetos demais: ' + map.objects.length);
      fs.writeFileSync(MF, JSON.stringify(map, null, 2) + '\n');
      if (npc.length) {
        const N = JSON.parse(fs.readFileSync(NF, 'utf8')); let novos = 0;
        for (const { troca, ...p } of npc) { const i = N.npcs.findIndex((x) => x.id === p.id); if (i < 0) { N.npcs.push(p); novos++; } else if (troca) N.npcs[i] = p; }
        fs.writeFileSync(NF, JSON.stringify(N, null, 2)); console.log('NPCs novos', novos, '· total', N.npcs.length);
      }
      console.log(nome + ': peças', out.length, '· mapa', antes, '→', map.objects.length);
    },
  };
  return m;
}
