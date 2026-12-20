// Abre o Chrome (ou Edge) escondido e conversa com ele pelo protocolo de depuração (CDP).
// Sem dependências: usa o WebSocket do próprio Node.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATOS = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);

export async function abrirChrome({ largura = 1920, altura = 1080 } = {}) {
  const exe = CANDIDATOS.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Chrome/Edge não encontrado (defina a variável CHROME)');
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'trailer-chrome-')); // perfil vazio: não usa o seu
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, `--window-size=${largura},${altura}`,
    '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force_high_performance_gpu', '--hide-scrollbars', '--mute-audio',
    '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
  const arqPorta = path.join(perfil, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !fs.existsSync(arqPorta); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 300));
  const porta = fs.readFileSync(arqPorta, 'utf8').split('\n')[0];
  const alvos = await (await fetch(`http://127.0.0.1:${porta}/json`)).json();
  const ws = new WebSocket(alvos.find((a) => a.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
  let id = 0;
  const pendentes = new Map(), ouvintes = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { const p = pendentes.get(m.id); pendentes.delete(m.id); m.error ? p.erro(new Error(m.error.message)) : p.ok(m.result); }
    else for (const f of ouvintes) f(m.method, m.params);
  };
  const enviar = (method, params = {}) => new Promise((ok, erro) => { pendentes.set(++id, { ok, erro }); ws.send(JSON.stringify({ id, method, params })); });
  // roda código na página e devolve o valor
  const avaliar = async (expression) => {
    const r = await enviar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const fechar = async () => {
    try { await enviar('Browser.close'); } catch { /* já fechou */ }
    ws.close(); proc.kill();
    await new Promise((r) => setTimeout(r, 500));
    try { fs.rmSync(perfil, { recursive: true, force: true }); } catch { /* o Windows ainda segura algum arquivo */ }
  };
  await enviar('Runtime.enable'); await enviar('Page.enable');
  await enviar('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
  return { enviar, avaliar, fechar, ouvir: (f) => ouvintes.push(f) };
}
