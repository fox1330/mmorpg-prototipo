// Servidor SÓ DE LEITURA usado pela gravação do trailer: entrega o jogo e as páginas do trailer.
// Nenhuma rota grava nada do projeto (assim a gravação nunca mexe nos arquivos do jogo).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.fbx': 'application/octet-stream', '.glb': 'model/gltf-binary' };

// extras: { '/quadros/': pasta } para servir os quadros gravados
export function iniciarServidor(extras = {}) {
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET') { res.writeHead(403); return res.end(); }
    let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/') url = '/index.html';
    let base = RAIZ, rel = url.slice(1);
    const extra = Object.keys(extras).find((p) => url.startsWith(p));
    if (extra) { base = extras[extra]; rel = url.slice(extra.length); }
    else if (!/^(index\.html$|src\/|assets\/|trailer\/)/.test(rel)) { res.writeHead(404); return res.end(); }
    const file = path.join(base, path.normalize(rel));
    if (!file.startsWith(path.normalize(base))) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}
