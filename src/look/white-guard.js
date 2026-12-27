import { showNotice } from '../ui/notice.js';

// ---------------------------------------------------------------------------
// Guarda da imagem: algumas placas de celular erram algum efeito e a tela fica toda branca (ou toda preta) com os botões
// por cima. A guarda olha 5 linhas do quadro de tempos em tempos; se a tela continuar apagada, desliga efeitos por
// etapas até a imagem voltar, guarda a etapa que funcionou neste navegador e avisa o jogador.
//   const guard = createWhiteGuard({ renderer, gfx, on })   on: começa ligada (celular)
//   guard.frame(dt)  todo quadro desenhado          guard.state { step, reads, last, history }  (tela F3 e console)
//   guard.settings { every, need, watch, days }     guard.reset()  volta aos gráficos completos
// Endereço: ?guarda=1 liga no PC · ?guarda=0 desliga · ?grafico=N começa na etapa N (0 = completo)
// ---------------------------------------------------------------------------
export const SAFE_STEPS = [
  { name: 'completo', gfx: {} },
  { name: 'sem brilho nem raios de sol', gfx: { bloom: false, godRays: false } },
  { name: 'sem nuvens volumosas, sombra de contato e lente', gfx: { bloom: false, godRays: false, ao: false, lens: false, msaa: 0, wetReflections: false }, clouds: { mode: 'Simples' } },
  { name: 'sem reflexo do céu', gfx: { bloom: false, godRays: false, ao: false, lens: false, msaa: 0, wetReflections: false }, clouds: { mode: 'Simples' }, env: false },
  { name: 'mínimo', gfx: { bloom: false, godRays: false, ao: false, lens: false, msaa: 0, wetReflections: false, shadows: false, grading: false, fxLights: 0, lampLights: false }, clouds: { mode: 'Simples' }, env: false },
];
const KEY = 'mmorpg.guarda-imagem';
// amostra RGBA (bytes): 'branca' | 'preta' | 'ok'
export function judge(px) {
  let hi = 0, lo = 0; const n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) { const a = Math.min(px[i], px[i + 1], px[i + 2]), b = Math.max(px[i], px[i + 1], px[i + 2]); if (a >= 236) hi++; if (b <= 2) lo++; }
  return hi / n > 0.96 ? 'branca' : lo / n > 0.995 ? 'preta' : 'ok';
}
export function createWhiteGuard({ renderer, gfx, on = false }) {
  const q = new URLSearchParams(globalThis.location?.search || '');
  const settings = { every: 0.8, need: 4, watch: 90, days: 14 }; // lê a cada `every` s; `need` leituras seguidas ruins mudam a etapa; vigia os primeiros `watch` s depois de cada mudança
  const state = { step: 0, reads: 0, last: '', history: [] };
  let live = q.get('guarda') === '1' || (on && q.get('guarda') !== '0'), acc = 0, left = settings.watch, bad = 0, busy = false;
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* sem armazenamento */ }
  const save = () => { try { if (state.step) localStorage.setItem(KEY, JSON.stringify({ step: state.step, at: Date.now(), history: state.history.slice(-6) })); else localStorage.removeItem(KEY); } catch { /* idem */ } };
  function set(n) { state.step = Math.max(0, Math.min(SAFE_STEPS.length - 1, n)); gfx.setSafe(SAFE_STEPS[state.step]); bad = 0; acc = -1.2; left = settings.watch; }
  if (q.has('grafico')) set(+q.get('grafico') || 0); else if (saved && Date.now() - saved.at < settings.days * 864e5) set(saved.step);
  async function look() {
    busy = true; state.reads++;
    try {
      const v = judge(await gfx.thumb()); state.last = v; bad = v === 'ok' ? 0 : bad + 1;
      if (bad >= settings.need && state.step < SAFE_STEPS.length - 1) {
        state.history.push({ de: state.step, tela: v }); set(state.step + 1); save();
        console.warn('[imagem] tela', v, '→ etapa', state.step, SAFE_STEPS[state.step].name);
        showNotice('A placa de vídeo deste aparelho falhou em um efeito. Ajustei os gráficos: ' + SAFE_STEPS[state.step].name + '.');
      }
    } catch (e) { live = false; console.warn('[imagem] guarda desligada:', e.message); }
    busy = false;
  }
  // placa reiniciada pelo sistema (memória cheia, tela apagada muito tempo): o desenho não volta sozinho por inteiro
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (on) { state.step = Math.min(SAFE_STEPS.length - 1, state.step + 2); state.history.push({ perdeu: true }); save(); }
    showNotice('A placa de vídeo do aparelho parou. Recarregue para continuar' + (on ? ' com gráficos mais leves.' : '.'), { button: 'Recarregar', act: () => location.reload(), stay: true });
  });
  return {
    settings, state, steps: SAFE_STEPS,
    frame(dt) { if (!live || busy || left <= 0 || document.hidden) return; acc += dt; left -= dt; if (acc >= settings.every) { acc = 0; look(); } },
    reset() { set(0); state.history.length = 0; save(); },
  };
}
