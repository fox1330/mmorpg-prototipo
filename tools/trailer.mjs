// Estúdio do trailer: abre o jogo num Chrome próprio (invisível) e grava quadro a quadro.
//   node tools/trailer.mjs abrir <pasta>        servidor só de leitura + Chrome (fica aberto até Ctrl+C)
//   node tools/trailer.mjs js "<código>"        roda no jogo aberto e mostra a resposta
// Só lê a pasta do jogo: nada é salvo em assets/ nem no config.json. O que a página manda vai para <pasta>.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.TPORT || 5230), DBG = PORT + 1000;
const [cmd, arg] = process.argv.slice(2);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

if (cmd === 'abrir') {
  const out = path.resolve(arg); fs.mkdirSync(out, { recursive: true });
  http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
    if (p.startsWith('/__out/')) {
      const f = path.join(out, path.basename(p));
      if (q.method === 'POST') { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => { fs.writeFileSync(f, Buffer.concat(b)); r.end('ok'); }); return; }
      if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      return fs.createReadStream(f).pipe(r);
    }
    if (q.method !== 'GET') { r.writeHead(403); return r.end(); }
    const f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || /server[\\/]config\.json$/.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    if (p === '/') return r.end(fs.readFileSync(f, 'utf8').replaceAll('https://cdn.jsdelivr.net/npm/three@0.170.0/', '/node_modules/three/'));
    fs.createReadStream(f).pipe(r);
  }).listen(PORT, '127.0.0.1');
  const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
  const ch = spawn(chrome, ['--headless=new', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', '--window-size=1920,1080', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(out, 'chrome' + PORT)}`, 'about:blank'], { stdio: 'ignore' });
  const end = () => { ch.kill(); process.exit(); };
  process.on('SIGINT', end); process.on('SIGTERM', end); ch.on('exit', () => process.exit());
  console.log('aberto', PORT);
} else if (cmd === 'js') {
  const list = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json(), t = list.find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(), logs = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); else if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }); else if (d.method === 'Runtime.exceptionThrown') logs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  if (arg.startsWith('ir ')) {
    await send('Runtime.evaluate', { expression: 'window.__leaving = true' }); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://localhost:${PORT}/${arg.slice(3)}` }); await new Promise((r) => setTimeout(r, 1500));
  } else {
    const code = fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg;
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${/\breturn\b/.test(code) ? code : 'return (' + code + ')'}\n})()`, awaitPromise: true, returnByValue: true, userGesture: true });
    const x = r.result?.exceptionDetails; console.log(x ? 'ERRO ' + (x.exception?.description || x.text) : typeof r.result.result.value === 'string' ? r.result.result.value : JSON.stringify(r.result.result.value));
  }
  ws.close();
}
