// Junta os quadros de prévia numa folha de contato (uma imagem) para conferir o enquadramento.
//   node trailer/previa.mjs saida.jpg cena1 cena2 ...
import fs from 'node:fs';
import path from 'node:path';
import { abrirChrome } from './chrome.mjs';
import { iniciarServidor } from './servidor.mjs';
import { QUADROS } from './pastas.mjs';

const [saida, ...cenas] = process.argv.slice(2);
const srv = await iniciarServidor({ '/quadros/': QUADROS });
const c = await abrirChrome();
await c.enviar('Page.navigate', { url: srv.url + '/assets/quests/quests.json' });
await new Promise((r) => setTimeout(r, 500));
const linhas = cenas.map((id) => {
  const f = fs.readdirSync(path.join(QUADROS, id)).sort();
  const n = Math.min(5, f.length);
  return { id, urls: Array.from({ length: n }, (_, i) => `/quadros/${id}/${f[Math.round(i * (f.length - 1) / Math.max(1, n - 1))]}`) };
});
const url = await c.avaliar(`(async () => {
  const linhas = ${JSON.stringify(linhas)}, W = 384, H = 216;
  const cv = new OffscreenCanvas(W * 5, H * linhas.length), x = cv.getContext('2d');
  for (let l = 0; l < linhas.length; l++) {
    for (let i = 0; i < linhas[l].urls.length; i++) x.drawImage(await createImageBitmap(await (await fetch(linhas[l].urls[i])).blob()), i * W, l * H, W, H);
    x.font = '700 20px sans-serif'; x.fillStyle = '#000'; x.fillRect(0, l * H, 150, 26); x.fillStyle = '#ff0'; x.fillText(linhas[l].id, 6, l * H + 20);
  }
  const b = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
})()`);
fs.writeFileSync(saida, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
await c.fechar();
srv.server.close();
