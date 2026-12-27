// ---------------------------------------------------------------------------
// Tela de carregamento: aparece depois da tela inicial e fica até o jogo terminar de preparar tudo
// (mundo, seres, cidade e o aquecimento dos efeitos dos poderes).
//   const L = showLoading()
//   await L.step('Criando o mundo', 0.2)   texto + barra; espera a tela desenhar
//   L.toward(0.7, 6)                        barra anda sozinha até 70% em ~6 s (trechos que travam o
//                                            navegador: a animação roda na placa de vídeo)
//   L.say('Texto', 0.9)                    texto + barra sem esperar
//   L.done()                                some com um fade
// Enquanto carrega, o teclado não chega no jogo (nada roda pela metade).
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #loading { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; overflow: clip;
    font-family: system-ui, sans-serif; color: #e8edf4; transition: opacity .6s ease;
    background: radial-gradient(ellipse at 50% 110%, #3a2a55 0%, #161a2e 45%, #07090f 100%); }
  #loading.out { opacity: 0; pointer-events: none; }
  #loading .stars { position: absolute; inset: -50%; background-image:
      radial-gradient(1.5px 1.5px at 20% 30%, #fff8, transparent), radial-gradient(1px 1px at 70% 20%, #fff6, transparent),
      radial-gradient(1.5px 1.5px at 40% 70%, #fff5, transparent), radial-gradient(1px 1px at 85% 60%, #fff7, transparent),
      radial-gradient(1px 1px at 10% 80%, #fff5, transparent), radial-gradient(1.5px 1.5px at 55% 45%, #fff4, transparent);
    background-size: 340px 340px; animation: ld-drift 60s linear infinite; opacity: .7; }
  @keyframes ld-drift { to { transform: translate3d(340px, 170px, 0); } }
  #loading .orb { position: relative; width: 118px; height: 118px; }
  #loading .orb i { position: absolute; inset: 0; border-radius: 50%; border: 3px solid transparent; }
  #loading .orb i:nth-child(1) { border-top-color: #ffb347; border-right-color: #ffb34755; animation: ld-spin 1.1s linear infinite; }
  #loading .orb i:nth-child(2) { inset: 14px; border-bottom-color: #8fc3ff; border-left-color: #8fc3ff55; animation: ld-spin 1.6s linear infinite reverse; }
  #loading .orb i:nth-child(3) { inset: 30px; border-top-color: #9ef0cf; animation: ld-spin .8s linear infinite; }
  #loading .orb b { position: absolute; inset: 44px; border-radius: 50%; background: radial-gradient(circle, #fff 0%, #ffd27a 40%, #ff7a3a00 72%); animation: ld-pulse 1.4s ease-in-out infinite; }
  @keyframes ld-spin { to { transform: rotate(360deg); } }
  @keyframes ld-pulse { 50% { transform: scale(1.35); opacity: .7; } }
  #loading h2 { margin: 0; font: 800 30px Georgia, serif; letter-spacing: 2px; color: #ffe2a0; text-shadow: 0 0 24px #ff9a3a66; }
  #loading .bar { width: min(420px, 78vw); height: 8px; border-radius: 99px; background: rgba(255,255,255,.09); overflow: hidden; box-shadow: inset 0 1px 3px #0008; }
  #loading .bar div { height: 100%; width: 100%; transform-origin: 0 50%; transform: scaleX(0); border-radius: 99px;
    background: linear-gradient(90deg, #ff8a3a, #ffd27a, #9ef0cf); transition: transform .35s ease; }
  #loading .lbl { font-size: 13px; opacity: .75; min-height: 18px; letter-spacing: .3px; }
  #loading .tip { position: absolute; bottom: 34px; left: 0; right: 0; text-align: center; font-size: 13px; opacity: .55; padding: 0 20px; }
`;
document.head.appendChild(css);

const TIPS = [
  'Dica: H mostra o guia de teclas.',
  'Dica: K abre a árvore de técnicas do seu elemento.',
  'Dica: segure Z para o Power Up.',
  'Dica: na cidade, os vendedores aceitam as moedas dos bandidos.',
  'Dica: Q troca o elemento dos poderes (quando liberado).',
  'Dica: prédios da cidade podem ser destruídos pelos poderes.',
];

// espera a tela desenhar (com limite: aba em segundo plano não desenha)
const paint = () => new Promise((r) => {
  let done = false; const go = () => { if (!done) { done = true; setTimeout(r, 0); } };
  requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 80);
});

export function showLoading({ title = 'MMORPG' } = {}) {
  const root = document.createElement('div');
  root.id = 'loading';
  root.innerHTML = `<div class="stars"></div><div class="orb"><i></i><i></i><i></i><b></b></div>
    <h2></h2><div class="bar"><div></div></div><div class="lbl"></div><div class="tip"></div>`;
  root.querySelector('h2').textContent = title;
  root.querySelector('.tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  document.body.appendChild(root);
  const fill = root.querySelector('.bar div'), lbl = root.querySelector('.lbl');
  let at = 0;
  const set = (f, secs = 0.35) => { at = Math.max(at, Math.min(1, f)); fill.style.transition = `transform ${secs}s ${secs > 1 ? 'cubic-bezier(.2,.6,.3,1)' : 'ease'}`; fill.style.transform = `scaleX(${at})`; };
  // teclado não chega no jogo enquanto carrega (primeiro na fila: fase de captura da janela)
  const block = (e) => { if (root.isConnected && !root.classList.contains('out')) { e.stopImmediatePropagation(); } };
  for (const t of ['keydown', 'keyup']) addEventListener(t, block, true);
  return {
    async step(label, f) { performance.mark('ld:' + label); lbl.textContent = label; set(f); await paint(); },
    say(label, f) { lbl.textContent = label; set(f); }, // texto e barra sem esperar o desenho
    async toward(f, secs) { set(f, secs); await paint(); },
    done() {
      set(1);
      setTimeout(() => {
        root.classList.add('out');
        for (const t of ['keydown', 'keyup']) removeEventListener(t, block, true);
        setTimeout(() => root.remove(), 700);
      }, 250);
    },
  };
}
