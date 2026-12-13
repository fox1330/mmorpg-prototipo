import fs from 'fs';
import path from 'path';
import { normalizeQuests } from '../src/quests/core.js';

// ---------------------------------------------------------------------------
// Quests no servidor: lê/grava assets/quests/quests.json (vai junto ao publicar).
//   const store = createQuestStore({ root, allowed(req), onChange(data) })
//   store.data (JSON como está no arquivo) · store.reload() · store.handle(req, res, urlPath)
// Rota: POST /__quests (JSON) — do próprio computador do servidor ou de host/admin conectado.
// ---------------------------------------------------------------------------
export function createQuestStore({ root, allowed, onChange = () => {} }) {
  const file = path.join(root, 'assets', 'quests', 'quests.json');
  const read = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { version: 1, quests: [] }; } };
  const store = {
    data: read(),
    reload() { store.data = read(); onChange(store.data); return store.data; },
    handle(req, res, urlPath) {
      if (urlPath !== '/__quests') return false;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-save-token');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
      if (req.method !== 'POST') { json(405, { ok: false }); return true; }
      if (!allowed(req)) { json(403, { ok: false, error: 'só o host ou um admin pode salvar' }); return true; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
      req.on('end', () => {
        try {
          const data = JSON.parse(body);
          if (!data || typeof data !== 'object') throw new Error('formato inválido');
          const n = normalizeQuests(data).length;
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
          fs.renameSync(file + '.tmp', file);
          store.data = data;
          onChange(data);
          json(200, { ok: true, quests: n });
        } catch (e) { json(400, { ok: false, error: e.message }); }
      });
      return true;
    },
  };
  return store;
}
