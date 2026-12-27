import fs from 'fs';
import path from 'path';
import { normalizeCatalog, normalizeSpawns, safeFile } from '../src/creatures/defaults.js';
import { normalizePlayerDef } from '../src/playerdef/defaults.js';
import { normalizeMap } from '../src/map/defaults.js';
import { setTerrain } from '../src/world/terrain-edits.js';
import { normalizePowerData } from '../src/powers/custom/defaults.js';
import { normalizeNpcs } from '../src/npcdata/index.js';
import { normalizeBandits } from '../src/bandits/defaults.js';
import { normalizeCutscenes } from '../src/cutscene/defaults.js';
import { normalizeGameModels } from '../src/modelskin/defaults.js';

// ---------------------------------------------------------------------------
// Catálogo de criaturas no servidor: lê/grava assets/creatures/ (pasta do projeto: vai junto
// quando publicar) e recebe os modelos enviados pelo editor.
//   const store = createCreatureStore({ root, allowed(req), onChange(data) })
//   store.data → { catalog, spawns }   store.handle(req, res, urlPath) → true se era dele
// Rotas (só do próprio computador do servidor ou de um admin conectado — allowed):
//   GET  /__creatures/access   → { allowed }
//   GET  /__creatures/files    → { files: [...] } modelos que já estão no servidor
//   POST /__creatures/catalog  (JSON)    POST /__creatures/spawns (JSON)    POST /__creatures/player (JSON)
//   POST /__creatures/map (JSON) → assets/map/map.json (objetos do mapa: greybox e modelos)
//   POST /__creatures/npcs (JSON) → assets/creatures/npcs.json (aldeões: aparência, movimento, falas e quests)
//   POST /__creatures/bandits (JSON) → assets/creatures/bandits.json (tipos de bandido e onde cada um fica)
//   POST /__creatures/powers (JSON) → assets/powers/powers.json (poderes e elementos do Criador de poder)
//   POST /__creatures/models (JSON) → assets/creatures/game-models.json (modelo importado das criaturas do jogo)
//   POST /__creatures/cutscenes (JSON) → assets/cutscenes/cutscenes.json (editor de cutscenes)
//   GET  /__creatures/audio → { files } · POST /__creatures/audio?name=x.mp3 (bytes) → assets/cutscenes/audio/
//   POST /__creatures/file?name=x.glb   (bytes do arquivo)
// ---------------------------------------------------------------------------
const MODEL_EXT = ['glb', 'gltf', 'fbx', 'obj', 'bin'];
const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'tga'];
const AUDIO_EXT = ['mp3', 'ogg', 'wav', 'm4a', 'webm'];
const MAX_FILE = 80 * 1024 * 1024;

export function createCreatureStore({ root, allowed, onChange = () => {} }) {
  const dir = path.join(root, 'assets', 'creatures');
  const models = path.join(dir, 'models');
  const textures = path.join(models, 'textures');
  const CAT = path.join(dir, 'catalog.json'), SPAWNS = path.join(dir, 'spawns.json'), PLAYER = path.join(dir, 'player.json');
  const MAPF = path.join(root, 'assets', 'map', 'map.json');
  const BANDITS = path.join(dir, 'bandits.json'), NPCS = path.join(dir, 'npcs.json'), GMODELS = path.join(dir, 'game-models.json');
  const POWERS = path.join(root, 'assets', 'powers', 'powers.json');
  const CUTS = path.join(root, 'assets', 'cutscenes', 'cutscenes.json'), audio = path.join(root, 'assets', 'cutscenes', 'audio');
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const data = { cutscenes: normalizeCutscenes(readJson(CUTS)), catalog: normalizeCatalog(readJson(CAT)), spawns: normalizeSpawns(readJson(SPAWNS)), player: normalizePlayerDef(readJson(PLAYER)), map: normalizeMap(readJson(MAPF)), powers: normalizePowerData(readJson(POWERS)), npcs: normalizeNpcs(readJson(NPCS)), bandits: normalizeBandits(readJson(BANDITS)), models: normalizeGameModels(readJson(GMODELS)) };

  setTerrain(data.map.terrain); // chão mudado no editor: vale para todas as salas

  const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  function readBody(req, max, cb) {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => { size += c.length; if (size > max) { req.destroy(); return; } chunks.push(c); });
    req.on('end', () => cb(Buffer.concat(chunks)));
  }
  function writeJson(file, obj) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n');
    fs.renameSync(tmp, file);
  }
  const listFiles = () => {
    try { return fs.readdirSync(models).filter((f) => MODEL_EXT.includes(f.split('.').pop().toLowerCase())); } catch { return []; }
  };

  function handle(req, res, urlPath) {
    if (!urlPath.startsWith('/__creatures/')) return false;
    // a página pode estar em outro site (GitHub Pages) e salvar aqui pelo túnel
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-save-token');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true; }
    const route = urlPath.slice('/__creatures/'.length);
    const ok = allowed(req);
    if (route === 'access') { json(res, 200, { allowed: ok }); return true; }
    if (!ok) { json(res, 403, { ok: false, error: 'só o administrador pode editar criaturas' }); return true; }

    if (route === 'files' && req.method === 'GET') { json(res, 200, { files: listFiles() }); return true; }
    if ((route === 'catalog' || route === 'spawns' || route === 'player' || route === 'map' || route === 'powers' || route === 'npcs' || route === 'bandits' || route === 'cutscenes' || route === 'models') && req.method === 'POST') {
      readBody(req, 8e6, (buf) => {
        try {
          const raw = JSON.parse(buf.toString('utf8'));
          if (route === 'catalog') { data.catalog = normalizeCatalog(raw); writeJson(CAT, data.catalog); }
          else if (route === 'models') { data.models = normalizeGameModels(raw); writeJson(GMODELS, data.models); }
          else if (route === 'npcs') { data.npcs = normalizeNpcs(raw); writeJson(NPCS, { version: 1, npcs: data.npcs }); }
          else if (route === 'bandits') { data.bandits = normalizeBandits(raw); writeJson(BANDITS, { version: 1, types: Object.fromEntries(Object.entries(data.bandits.types).map(([k, { look, ...t }]) => [k, t])), spawns: data.bandits.spawns }); }
          else if (route === 'powers') { data.powers = normalizePowerData(raw); writeJson(POWERS, data.powers); }
          else if (route === 'cutscenes') { data.cutscenes = normalizeCutscenes(raw); writeJson(CUTS, data.cutscenes); }
          else if (route === 'map') { data.map = normalizeMap(raw); writeJson(MAPF, data.map); setTerrain(data.map.terrain); }
          else if (route === 'player') { data.player = normalizePlayerDef(raw); writeJson(PLAYER, data.player); }
          else { data.spawns = normalizeSpawns(raw); writeJson(SPAWNS, data.spawns); }
          onChange(data, route);
          json(res, 200, { ok: true, [route]: data[route] });
        } catch (e) { json(res, 400, { ok: false, error: e.message }); }
      });
      return true;
    }
    if (route === 'audio' && req.method === 'GET') {
      let files = [];
      try { files = fs.readdirSync(audio).filter((f) => AUDIO_EXT.includes(f.split('.').pop().toLowerCase())); } catch { /* pasta ainda não existe */ }
      json(res, 200, { files }); return true;
    }
    if ((route === 'file' || route === 'audio') && req.method === 'POST') {
      const name = safeFile(new URL(req.url, 'http://x').searchParams.get('name'));
      const ext = name.split('.').pop().toLowerCase();
      const isImg = IMAGE_EXT.includes(ext);
      if (!name || (route === 'audio' ? !AUDIO_EXT.includes(ext) : !MODEL_EXT.includes(ext) && !isImg)) { json(res, 400, { ok: false, error: 'tipo de arquivo não aceito: .' + ext }); return true; }
      if (+req.headers['content-length'] > MAX_FILE) { json(res, 413, { ok: false, error: 'arquivo grande demais (máx. 80 MB)' }); return true; }
      readBody(req, MAX_FILE, (buf) => {
        try {
          const to = route === 'audio' ? audio : isImg ? textures : models;
          fs.mkdirSync(to, { recursive: true });
          fs.writeFileSync(path.join(to, name), buf);
          json(res, 200, { ok: true, name, size: buf.length });
        } catch (e) { json(res, 500, { ok: false, error: e.message }); }
      });
      return true;
    }
    json(res, 404, { ok: false, error: 'rota desconhecida' });
    return true;
  }

  return { data, handle };
}
