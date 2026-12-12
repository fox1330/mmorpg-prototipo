// ---------------------------------------------------------------------------
// Abre o jogo na internet:  npm run online
//   1) liga o servidor (ou usa o que já está aberto nesta porta)
//   2) abre um túnel seguro do cloudflared (https/wss, sem mexer no roteador)
//   3) mostra o link para mandar aos amigos:
//        página do GitHub (package.json → homepage) + ?servidor=<túnel>
// O endereço do túnel muda cada vez que roda: mande o link novo.
// Ctrl+C fecha tudo.
// ---------------------------------------------------------------------------
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
let port = Number(process.env.PORT) || 5173;
try { port = Number(process.env.PORT) || JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'config.json'), 'utf8')).port || port; } catch { /* sem config ainda */ }

const children = [];
const quit = () => { for (const c of children) c.kill(); process.exit(0); };
process.on('SIGINT', quit);
process.on('SIGTERM', quit);

// já tem servidor nesta porta?
const busy = () => new Promise((res) => {
  const s = net.connect(port, '127.0.0.1');
  s.once('connect', () => { s.end(); res(true); });
  s.once('error', () => res(false));
});

// cloudflared: no PATH ou na pasta padrão da instalação (winget)
function findCloudflared() {
  const cands = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'cloudflared', 'cloudflared.exe'),
  ];
  return cands.find((c) => fs.existsSync(c)) || 'cloudflared';
}

if (await busy()) console.log(`[online] Já tem um servidor na porta ${port}: vou usar ele.`);
else {
  console.log(`[online] Ligando o servidor na porta ${port}...`);
  const srv = spawn(process.execPath, [path.join(ROOT, 'server.js')], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, PORT: String(port) } });
  children.push(srv);
  srv.on('exit', (code) => { console.log(`[online] O servidor fechou (${code}).`); quit(); });
  for (let i = 0; i < 50 && !(await busy()); i++) await new Promise((r) => setTimeout(r, 200));
}

console.log('[online] Abrindo o túnel seguro (cloudflared)...');
const cf = spawn(findCloudflared(), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { cwd: ROOT });
children.push(cf);
cf.on('error', () => {
  console.error('\n[online] Não achei o cloudflared. Instale com:  winget install --id Cloudflare.cloudflared\n');
  quit();
});
cf.on('exit', (code) => { console.log(`[online] O túnel fechou (${code}).`); quit(); });

let shown = false;
const onOut = (buf) => {
  const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(String(buf));
  if (!m || shown) return;
  shown = true;
  const host = new URL(m[0]).host;
  const page = pkg.homepage ? `${pkg.homepage.replace(/\/?$/, '/')}?servidor=${host}` : null;
  console.log('\n==================================================================');
  if (page) console.log(`  Link para os amigos:  ${page}`);
  console.log(`  ${page ? 'Ou direto pelo túnel' : 'Link para os amigos'}:  ${m[0]}`);
  console.log('  (o túnel leva alguns segundos para funcionar da primeira vez)');
  console.log('  Deixe esta janela aberta. Ctrl+C fecha o servidor e o túnel.');
  console.log('==================================================================\n');
};
cf.stdout.on('data', onOut);
cf.stderr.on('data', onOut);
