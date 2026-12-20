// Monta o MP4 a partir dos quadros gravados.
//   node trailer/montar.mjs                       → trailer/trailer.mp4
//   node trailer/montar.mjs --leve                → trailer/trailer-leve.mp4 (menor)
//   node trailer/montar.mjs --folha saida.jpg     → só uma folha com quadros da edição (conferência)
import fs from 'node:fs';
import path from 'node:path';
import { abrirChrome } from './chrome.mjs';
import { iniciarServidor, RAIZ } from './servidor.mjs';
import { QUADROS } from './pastas.mjs';

const i = process.argv.indexOf('--folha');
const folha = i > 0 ? process.argv[i + 1] : null;
const leve = process.argv.includes('--leve'); // cópia menor (< 30 MB) para enviar
const totais = Object.fromEntries(fs.readdirSync(QUADROS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .map((d) => [d.name, fs.readdirSync(path.join(QUADROS, d.name)).length]));
const srv = await iniciarServidor({ '/quadros/': QUADROS });
const c = await abrirChrome();
try {
  await c.enviar('Page.navigate', { url: srv.url + '/assets/quests/quests.json' });
  await new Promise((r) => setTimeout(r, 500));
  const amostras = folha ? Array.from({ length: 40 }, (_, k) => 0.12 + k * 0.75) : null;
  const info = await c.avaliar(`import('/trailer/editor.js').then(async (m) => {
    const r = await m.montar(${JSON.stringify(totais)}, ${JSON.stringify({ amostras, bitrate: leve ? 7e6 : 14e6 })});
    window.__saida = new Uint8Array(await r.blob.arrayBuffer());
    return { tamanho: window.__saida.length, quadros: r.quadros, pico: r.pico };
  })`);
  // traz o arquivo em pedaços
  const partes = [];
  for (let o = 0; o < info.tamanho; o += 3 << 20) {
    partes.push(Buffer.from(await c.avaliar(`(() => { const p = window.__saida.subarray(${o}, ${o + (3 << 20)}); let s = ''; for (let i = 0; i < p.length; i += 32768) s += String.fromCharCode.apply(null, p.subarray(i, i + 32768)); return btoa(s); })()`), 'base64'));
  }
  const destino = folha || path.join(RAIZ, 'trailer', leve ? 'trailer-leve.mp4' : 'trailer.mp4');
  fs.writeFileSync(destino, Buffer.concat(partes));
  console.log(destino, (info.tamanho / 1e6).toFixed(1) + ' MB', info.quadros ? info.quadros + ' quadros' : '');
} finally {
  await c.fechar();
  srv.server.close();
}
