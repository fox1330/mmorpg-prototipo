import fs from 'fs';
import path from 'path';
import { normalizeTree, setSkillTree } from '../src/skilltree/core.js';

// ---------------------------------------------------------------------------
// Árvore de habilidades no servidor: lê/grava assets/skilltree/tree.json (vai junto ao publicar).
//   const store = createSkillTreeStore({ root, allowed(req), onChange(data) })
//   store.data (JSON como está no arquivo) · store.handle(req, res, urlPath)
// Rota: POST /__skilltree (JSON) — do próprio computador do servidor ou de host/admin conectado.
// A árvore em uso (src/skilltree/core.js) vale para todas as salas.
// ---------------------------------------------------------------------------
export function createSkillTreeStore({ root, allowed, onChange = () => {} }) {
  const file = path.join(root, 'assets', 'skilltree', 'tree.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const store = {
    data: read(),
    handle(req, res, urlPath) {
      if (urlPath !== '/__skilltree') return false;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-save-token');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
      if (req.method !== 'POST') { json(405, { ok: false }); return true; }
      if (!allowed(req)) { json(403, { ok: false, error: 'só o host ou um admin pode salvar' }); return true; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
      req.on('end', () => {
        try {
          const raw = JSON.parse(body);
          if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs)) throw new Error('formato inválido');
          const data = normalizeTree(raw);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
          fs.renameSync(file + '.tmp', file);
          store.data = data;
          setSkillTree(data);
          onChange(data);
          json(200, { ok: true, nodes: data.tabs.reduce((s, t) => s + t.nodes.length, 0) });
        } catch (e) { json(400, { ok: false, error: e.message }); }
      });
      return true;
    },
  };
  setSkillTree(store.data);
  return store;
}
