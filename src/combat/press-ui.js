import { pressClick } from './press.js';

// ---------------------------------------------------------------------------
// Aviso "RESISTA!" para o jogador esmagado por um poder (press.js): clicar (ou tocar) em qualquer
// lugar da tela enche a barra; ela cai sozinha, então tem que insistir.
//   const ui = createPressUI({ life, settings, send })    ui.update(dt)    ui.active()
// send: multiplayer, cada clique vira um comando { t: 'resist' } (o servidor conta de verdade)
// ---------------------------------------------------------------------------
export function createPressUI({ life, settings, send = null }) {
  const css = document.createElement('style');
  css.textContent = `
    #press { position: fixed; inset: 0; z-index: 8; pointer-events: none; display: none; font-family: system-ui, sans-serif; color: #fff; text-align: center; }
    #press.on { display: block; }
    #press .vig { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, transparent 38%, rgba(70,20,150,.42) 82%, rgba(30,5,80,.72) 100%); }
    #press .box { position: absolute; left: 50%; top: 63%; transform: translateX(-50%); width: min(420px, 84vw); }
    #press h3 { margin: 0; font: 900 italic clamp(30px, 5.4vw, 46px)/1 system-ui, sans-serif; letter-spacing: 3px; text-shadow: 0 0 18px #a458ff, 0 0 40px #7a3cff, 0 3px 0 #2a0a5c; animation: pressBeat .32s infinite alternate; }
    @keyframes pressBeat { from { transform: scale(1); } to { transform: scale(1.06); } }
    #press p { margin: 7px 0 10px; font: 700 14px system-ui, sans-serif; text-shadow: 0 1px 4px #000; display: flex; gap: 8px; align-items: center; justify-content: center; }
    #press .sub { margin: -6px 0 9px; font-weight: 500; font-size: 12px; opacity: .85; }
    #press .ms { width: 15px; height: 22px; border: 2px solid #fff; border-radius: 8px; position: relative; box-sizing: border-box; }
    #press .ms::before { content: ''; position: absolute; left: 0; top: 0; width: 5px; height: 8px; border-radius: 6px 0 0 0; background: #c79bff; animation: pressClk .24s infinite alternate; }
    @keyframes pressClk { from { opacity: .15; } to { opacity: 1; } }
    #press .bar { position: relative; height: 16px; border-radius: 9px; background: rgba(12,4,30,.75); box-shadow: 0 0 0 1px rgba(200,160,255,.65), 0 0 18px rgba(140,70,255,.55); overflow: hidden; }
    #press .bar i { position: absolute; inset: 0 auto 0 0; background: linear-gradient(180deg, #fff, #d2b0ff 35%, #8a3cff); box-shadow: 0 0 14px #b070ff; }
    #press .left { height: 3px; margin-top: 5px; border-radius: 2px; background: rgba(255,255,255,.55); transform-origin: 50% 50%; }
    #press.hit .box { animation: pressHit .09s; }
    @keyframes pressHit { 50% { transform: translateX(-50%) scale(1.04) rotate(-.6deg); } }
  `;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.id = 'press';
  el.innerHTML = '<div class="vig"></div><div class="box"><h3>RESISTA!</h3><p><span class="ms"></span>Clique várias vezes na tela para se livrar</p><p class="sub">Resistir também gasta a essência de quem te prende</p><div class="bar"><i></i></div><div class="left"></div></div>';
  document.body.appendChild(el);
  const fill = el.querySelector('i'), left = el.querySelector('.left');
  let shown = 0, hook = send;
  const active = () => !!life.press && life.alive;
  addEventListener('pointerdown', () => {
    if (!active()) return;
    pressClick(life, settings); // no multiplayer é só a previsão: o valor certo volta do servidor
    hook?.({ t: 'resist' });
    el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
  }, true);
  return {
    active, setSend(fn) { hook = fn; },
    update(dt) {
      const p = active() ? life.press : null;
      el.classList.toggle('on', !!p);
      if (!p) { shown = 0; return; }
      shown += (p.v - shown) * (1 - Math.exp(-dt * 18));
      fill.style.width = `${Math.min(100, shown)}%`;
      left.style.visibility = p.max > 0 ? '' : 'hidden'; // sem limite de tempo: dura enquanto o outro segurar
      left.style.transform = `scaleX(${Math.max(0, Math.min(1, p.max > 0 ? p.left / p.max : 0))})`;
    },
  };
}
