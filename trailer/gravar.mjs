// Grava as cenas do trailer (cenas.js) em quadros JPEG.
//   node trailer/gravar.mjs                → todas as cenas
//   node trailer/gravar.mjs colosso fogo   → só essas
//   node trailer/gravar.mjs --previa fogo  → guarda só 1 quadro a cada 30 (para conferir enquadramento)
// Os quadros vão para a pasta temporária do sistema (TRAILER_QUADROS muda o lugar).
import fs from 'node:fs';
import { QUADROS } from './pastas.mjs';
import path from 'node:path';
import { abrirChrome } from './chrome.mjs';
import { iniciarServidor } from './servidor.mjs';
import { RELOGIO } from './diretor.js';

export { QUADROS };
const args = process.argv.slice(2);
const previa = args.includes('--previa');
const pedidas = args.filter((a) => !a.startsWith('--'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = await iniciarServidor();
const c = await abrirChrome();
const erros = [];
c.ouvir((method, p) => {
  if (method === 'Runtime.exceptionThrown') erros.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
  if (method === 'Runtime.consoleAPICalled' && p.type === 'error') erros.push(p.args.map((a) => a.value || a.description).join(' '));
});
await c.enviar('Page.addScriptToEvaluateOnNewDocument', { source: RELOGIO });

// carrega o jogo do zero (cada cena começa limpa)
async function carregar() {
  await c.enviar('Page.navigate', { url: srv.url + '/index.html' });
  for (let i = 0; i < 300; i++) { await espera(100); if (await c.avaliar(`!!document.querySelector('#lb-solo')`).catch(() => false)) break; }
  await c.avaliar(`document.querySelector('#lb-solo').click()`);
  for (let i = 0; i < 1200; i++) { await espera(100); if (await c.avaliar(`!!window.__game && window.__temQuadro()`).catch(() => false)) return; }
  throw new Error('o jogo não carregou: ' + erros.join('\n'));
}

try {
  await carregar();
  const lista = await c.avaliar(`import('/trailer/cenas.js').then((m) => m.CENAS.map((x) => ({ id: x.id, seg: x.seg, fps: x.fps || 30 })))`);
  const rodar = pedidas.length ? lista.filter((x) => pedidas.includes(x.id)) : lista;
  let primeira = true;
  for (const cena of rodar) {
    if (!primeira) await carregar();
    primeira = false;
    const t0 = Date.now(), dir = path.join(QUADROS, cena.id);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await c.avaliar(`import('/trailer/cenas.js').then((m) => m.preparar('${cena.id}'))`);
    const total = Math.round(cena.seg * cena.fps);
    for (let i = 0; i < total; i++) {
      const guardar = !previa || i % 30 === 14;
      const url = await c.avaliar(`window.__quadro(${i}, ${guardar})`);
      if (guardar) fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.jpg'), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    }
    console.log(`${cena.id}: ${total} quadros em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  if (erros.length) console.log('avisos da página:', [...new Set(erros)].slice(0, 8).join('\n'));
} finally {
  await c.fechar();
  srv.server.close();
}
