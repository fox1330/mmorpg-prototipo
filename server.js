// Servidor do jogo: arquivos do navegador + multiplayer (salas em /ws).
//   npm install   (uma vez: three e ws)
//   node server.js
// A senha de administrador fica em server/config.json (criada sozinha na primeira vez).
import './server/headless.js';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { loadServerConfig } from './server/admin.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const config = loadServerConfig();
const PORT = process.env.PORT || config.port || 5173;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
};
// só estas pastas vão para o navegador (server/, node_modules e a senha ficam de fora)
const PUBLIC = ['src', 'assets'];

// mundo: cada sala monta o seu (montagem fixa, igual à do navegador); aqui só confere que monta
const { buildWorldLayout } = await import('./src/world/layout.js');
const { createLobby } = await import('./server/rooms.js');
const t0 = performance.now();
const layout = buildWorldLayout();
console.log(`[mundo] ${layout.colliders.length} colisores montados em ${(performance.now() - t0).toFixed(0)} ms`);
const lobby = createLobby({ config });

// Configurações salvas pelo painel dev (botão Salvar): grava src/config.json.
// Só do próprio computador (modo solo) ou de host/admin conectados.
const CONFIG = path.join(ROOT, 'src', 'config.json');
// pelo túnel (cloudflared) tudo chega de 127.0.0.1: quem tem cabeçalho de encaminhamento veio de fora
const FORWARDED = ['cf-connecting-ip', 'x-forwarded-for', 'cf-ray', 'forwarded'];
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && !FORWARDED.some((h) => req.headers[h]);
function saveConfig(req, res) {
  if (!isLocal(req) && !lobby.canSaveConfig(req.headers['x-save-token'])) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: false, error: 'só o host ou um admin pode salvar' }));
  }
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 2e6) req.destroy(); });
  req.on('end', () => {
    try {
      const data = JSON.parse(body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('formato inválido');
      fs.writeFileSync(CONFIG, JSON.stringify(data, null, 2) + '\n');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, keys: Object.keys(data).length }));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  });
}

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  // a página pode vir de outro site (ex.: GitHub Pages): o painel salva aqui com o token de host/admin
  if (urlPath === '/__config') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-save-token');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (req.method === 'POST') return saveConfig(req, res);
  }
  if (urlPath === '/') urlPath = '/index.html';
  const top = urlPath.split('/')[1];
  if (urlPath !== '/index.html' && !PUBLIC.includes(top)) { res.writeHead(404); return res.end('404'); }
  const file = path.normalize(path.join(ROOT, urlPath));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', (ws) => lobby.connect(ws));

// porta ocupada (outro servidor já aberto): explica em vez de travar
const onListenError = (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\nA porta ${PORT} já está em uso: provavelmente já tem um servidor do jogo aberto (outra janela do terminal).`);
    console.error(`Feche o outro, ou use outra porta:  $env:PORT=5174; npm start\n`);
  } else console.error('Erro ao abrir o servidor:', e.message);
  process.exit(1);
};
server.on('error', onListenError);
wss.on('error', () => {}); // o mesmo erro chega aqui também; já foi tratado acima

server.listen(PORT, () => {
  console.log(`Servidor em http://localhost:${PORT}`);
  // endereços para os amigos na mesma rede
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  na rede: http://${a.address}:${PORT}`);
  }
  console.log(`  senha de admin: veja server/config.json`);
});
