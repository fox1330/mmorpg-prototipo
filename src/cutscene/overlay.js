import { keyText } from '../ui/keytext.js';

// ---------------------------------------------------------------------------
// O que fica por cima da imagem durante uma cutscene: faixas pretas, tela escurecida, falas,
// legendas, letreiros e o aviso de pular. Enquanto a cena toca, o HUD do jogo some.
//   const ov = createCutsceneOverlay()
//   ov.show({ hideHud })  ov.hide()
//   ov.set({ bars, fade, color, texts: [{ key, k: valor prog 0..1, local, left }], waiting, skip })
//   ov.el  (o editor põe o quadro da câmera dentro de uma área: ov.frame(retângulo | null))
// ---------------------------------------------------------------------------
const css = `
  #cutscene { position: fixed; left: 0; top: 0; width: 100vw; height: 100vh; z-index: 60; pointer-events: none; display: none; overflow: hidden; font-family: system-ui, sans-serif; color: #fff; container-type: size; }
  #cutscene.on { display: block; }
  #cutscene .cs-bar { position: absolute; left: 0; right: 0; background: #000; }
  #cutscene .cs-fade { position: absolute; inset: 0; }
  #cutscene .cs-dlg { position: absolute; left: 50%; bottom: calc(var(--bar) + 3cqh); transform: translateX(-50%); width: min(80cqw, 900px); box-sizing: border-box; background: linear-gradient(rgba(10,14,20,.82), rgba(6,9,14,.92)); border: 1px solid rgba(255,255,255,.16);
    border-radius: 14px; padding: 1.1em 1.4em; font-size: calc(max(13px, 2.4cqh) * var(--sz)); line-height: 1.45; white-space: pre-wrap; box-shadow: 0 10px 40px rgba(0,0,0,.5); }
  #cutscene .cs-dlg b { display: block; color: #ffd76a; font-size: .85em; letter-spacing: .5px; margin-bottom: .25em; }
  #cutscene .cs-sub { position: absolute; left: 50%; bottom: max(3cqh, calc(var(--bar) * .25)); transform: translateX(-50%); max-width: 84cqw; text-align: center; font-size: calc(max(13px, 2.7cqh) * var(--sz)); font-weight: 600; line-height: 1.35; white-space: pre-wrap;
    text-shadow: 0 2px 4px #000, 0 0 12px rgba(0,0,0,.9); }
  #cutscene .cs-title { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%) scale(var(--grow)); width: 90cqw; text-align: center; font-size: calc(max(20px, 9cqh) * var(--sz)); font-weight: 900; letter-spacing: .08em; white-space: pre-wrap; text-shadow: 0 4px 30px rgba(0,0,0,.8); }
  #cutscene .cs-title small { display: block; font-size: .3em; font-weight: 600; letter-spacing: .25em; opacity: .85; margin-top: .6em; }
  #cutscene .cs-cap { position: absolute; left: 5cqw; bottom: calc(var(--bar) + 4cqh); font-size: calc(max(14px, 4cqh) * var(--sz)); font-weight: 800; letter-spacing: .05em; white-space: pre-wrap; text-shadow: 0 2px 10px #000; border-left: .12em solid currentColor; padding-left: .5em; }
  #cutscene .cs-cap small { display: block; font-size: .55em; font-weight: 500; opacity: .85; }
  #cutscene .cs-next { position: absolute; right: 5cqw; bottom: calc(var(--bar) + 2cqh); font: 700 13px system-ui, sans-serif; opacity: .85; animation: cs-blink 1s infinite alternate; }
  @keyframes cs-blink { to { opacity: .25; } }
  #cutscene .cs-skip { position: absolute; right: 18px; top: 14px; pointer-events: auto; cursor: pointer; font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(0,0,0,.45); border: 1px solid rgba(255,255,255,.25); border-radius: 8px; padding: 6px 12px; overflow: hidden; }
  #cutscene .cs-skip i { position: absolute; left: 0; bottom: 0; height: 3px; background: #ffd76a; width: calc(var(--k) * 100%); }
  body:is(.cs-nohud, .cs-edit) > *:not(canvas):not(.cs-keep):not(#cutscene):not(script):not(style) { visibility: hidden !important; }
  body:is(.cs-nohud, .cs-edit) > *:not(canvas):not(.cs-keep):not(#cutscene) * { visibility: hidden !important; }
`;
const E = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e; };

export function createCutsceneOverlay({ onSkip = () => {} } = {}) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
  const el = E('cs-keep'); el.id = 'cutscene';
  const fade = E('cs-fade'), texts = E('cs-texts'), top = E('cs-bar'), bot = E('cs-bar'), next = E('cs-next'), skip = E('cs-skip', 'button');
  top.style.top = '0'; bot.style.bottom = '0';
  next.textContent = 'Espaço ▸';
  skip.innerHTML = '<span></span><i></i>';
  skip.addEventListener('click', (e) => { e.stopPropagation(); onSkip(); });
  el.append(fade, top, bot, texts, next, skip);
  document.body.appendChild(el);
  const nodes = new Map(); // id do item → elemento
  const touch = 'ontouchstart' in window;

  function textNode(k) {
    let n = nodes.get(k.id);
    if (!n || n.dataset.style !== k.style) {
      n?.remove();
      n = E({ dialogue: 'cs-dlg', subtitle: 'cs-sub', title: 'cs-title', caption: 'cs-cap' }[k.style]);
      n.dataset.style = k.style;
      n.b = document.createElement('b'); n.s = document.createElement('span'); n.r = document.createElement('span'); n.m = document.createElement('small');
      n.r.style.opacity = 0; // o resto do texto já ocupa o lugar (a caixa não cresce enquanto escreve)
      n.append(n.b, n.s, n.r, n.m);
      nodes.set(k.id, n); texts.append(n);
    }
    return n;
  }
  return {
    el,
    show({ hideHud = true } = {}) { el.classList.add('on'); document.body.classList.toggle('cs-nohud', !!hideHud); },
    hide() { el.classList.remove('on'); document.body.classList.remove('cs-nohud'); texts.textContent = ''; nodes.clear(); },
    // o editor encolhe a cena: a tela da cutscene acompanha o quadro
    frame(r) { Object.assign(el.style, r ? { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' } : { left: '0', top: '0', width: '100vw', height: '100vh' }); },
    set({ bars = 0, fade: f = 0, color = '#000', items = [], waiting = false, skip: sk = null }) {
      const b = `${(Math.max(0, bars) * 100).toFixed(2)}cqh`;
      top.style.height = bot.style.height = b;
      el.style.setProperty('--bar', b);
      fade.style.background = color; fade.style.opacity = f; fade.style.display = f > 0.001 ? '' : 'none';
      const seen = new Set();
      for (const { k, local } of items) {
        const n = textNode(k);
        seen.add(k.id);
        const tin = Math.min(0.35, k.d * 0.25), left = k.d - local;
        n.style.opacity = waiting ? 1 : Math.max(0, Math.min(1, local / tin, left / tin));
        n.style.color = k.color;
        n.style.setProperty('--sz', k.size);
        n.style.setProperty('--grow', 1 + 0.05 * Math.min(1, local / k.d));
        n.b.textContent = k.style === 'dialogue' ? k.who : '';
        n.b.style.display = n.b.textContent ? '' : 'none';
        const typing = k.type && (k.style === 'dialogue' || k.style === 'subtitle');
        const text = keyText(k.text); // {light}, {dodge}... viram as teclas
        const len = typing ? Math.min(text.length, Math.floor(Math.max(0, local - 0.15) * Math.max(28, text.length / Math.max(0.3, k.d * 0.75)))) : text.length;
        if (n.dataset.len !== len + '|' + text) { n.dataset.len = len + '|' + text; n.s.textContent = text.slice(0, len); n.r.textContent = text.slice(len); }
        n.m.textContent = k.style === 'title' || k.style === 'caption' ? k.sub : '';
        n.m.style.display = n.m.textContent ? '' : 'none';
      }
      for (const [id, n] of nodes) if (!seen.has(id)) { n.remove(); nodes.delete(id); }
      next.style.display = waiting ? '' : 'none';
      next.textContent = touch ? 'Toque ▸' : 'Espaço ▸';
      skip.style.display = sk === null ? 'none' : '';
      if (sk !== null) { skip.firstChild.textContent = touch ? 'Pular ▸▸' : 'Pular ▸▸ (segure Espaço)'; skip.style.setProperty('--k', sk); }
    },
  };
}
