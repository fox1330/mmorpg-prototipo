// ---------------------------------------------------------------------------
// HUD dos bosses: barra de vida grande no topo (aparece perto de um boss vivo), com rastro do
// dano, marca da fúria, e o letreiro no meio da tela (entrada, fúria, derrotado).
//   const hud = createBossHud({ bosses, getPos })   hud.update(dt)   hud.title(texto, sub, seg)
// ---------------------------------------------------------------------------
export function createBossHud({ bosses, getPos, health = null }) {
  const css = document.createElement('style');
  css.textContent = `
    #bossbar { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); width: min(640px, 70vw); z-index: 6; pointer-events: none;
      font-family: Georgia, 'Times New Roman', serif; color: #ffe6cc; text-align: center; opacity: 0; transition: opacity .5s; }
    #bossbar.on { opacity: 1; }
    #bossbar .nm { font-size: 17px; letter-spacing: 3px; text-transform: uppercase; text-shadow: 0 0 10px rgba(255,90,20,.7), 0 2px 3px #000; margin-bottom: 4px; }
    #bossbar .bar { position: relative; height: 14px; border-radius: 3px; background: rgba(10,6,4,.75); box-shadow: 0 0 0 1px rgba(255,160,90,.45), 0 0 18px rgba(255,70,10,.25); overflow: hidden; }
    #bossbar .bar i { position: absolute; inset: 0 auto 0 0; display: block; }
    #bossbar .trail { background: rgba(255,240,220,.85); }
    #bossbar .hp { background: linear-gradient(180deg, #ff9a4a, #c8300c 60%, #7a1404); box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
    #bossbar.rage .hp { background: linear-gradient(180deg, #ff5a3a, #b00c04 60%, #500000); animation: rageBar .5s infinite alternate; }
    @keyframes rageBar { to { filter: brightness(1.35); } }
    #bossbar .mark { position: absolute; top: -2px; bottom: -2px; width: 2px; background: #ffd9a0; box-shadow: 0 0 6px #ff8030; }
    #bossbar .num { font: 600 10px system-ui, sans-serif; opacity: .75; margin-top: 3px; }
    #bosstitle { position: fixed; left: 0; right: 0; top: 30%; z-index: 9; pointer-events: none; text-align: center; font-family: Georgia, serif; color: #fff0de;
      opacity: 0; transition: opacity .6s, transform .6s; transform: scale(1.08); }
    #bosstitle.on { opacity: 1; transform: scale(1); }
    #bosstitle b { display: block; font-size: clamp(30px, 6vw, 64px); letter-spacing: 8px; font-weight: 700;
      text-shadow: 0 0 24px rgba(255,80,10,.9), 0 0 60px rgba(255,40,0,.5), 0 3px 4px #000; }
    #bosstitle small { display: block; margin-top: 6px; font-size: clamp(13px, 2vw, 19px); letter-spacing: 4px; font-style: italic; opacity: .85; text-shadow: 0 2px 3px #000; }
    #bosstitle::before, #bosstitle::after { content: ''; display: block; height: 1px; width: min(520px, 70vw); margin: 10px auto; background: linear-gradient(90deg, transparent, #ffb070, transparent); }
  `;
  document.head.appendChild(css);
  const bar = document.createElement('div');
  bar.id = 'bossbar';
  bar.innerHTML = '<div class="nm"></div><div class="bar"><i class="trail"></i><i class="hp"></i><span class="mark"></span></div><div class="vbar rs"><div class="fill"></div></div><div class="num"></div>';
  document.body.appendChild(bar);
  const nm = bar.querySelector('.nm'), hpEl = bar.querySelector('.hp'), trailEl = bar.querySelector('.trail'), mark = bar.querySelector('.mark'), num = bar.querySelector('.num'), rs = bar.querySelector('.rs'), rsFill = rs.firstChild;
  const title = document.createElement('div');
  title.id = 'bosstitle';
  document.body.appendChild(title);

  let cur = null, trail = 1, trailHold = 0, lastK = 1, titleT = 0;

  function showTitle(text, sub = '', secs = 3.5) {
    title.innerHTML = `<b>${text}</b>${sub ? `<small>${sub}</small>` : ''}`;
    title.classList.add('on');
    titleT = secs;
  }

  function update(dt) {
    if (titleT > 0) { titleT -= dt; if (titleT <= 0) title.classList.remove('on'); }
    const b = bosses.settings.enabled ? bosses.nearest(getPos(), bosses.settings.hudRange) : null;
    bar.classList.toggle('on', !!b);
    if (!b) { cur = null; return; }
    const L = b.life, k = Math.max(0, L.hp / L.maxHp);
    if (b !== cur) { cur = b; trail = k; lastK = k; nm.textContent = b.def.name; }
    // rastro branco: segura um pouco e desce devagar (dá para ver o tamanho do golpe)
    if (k < lastK) trailHold = 0.6;
    lastK = k;
    if (trailHold > 0) trailHold -= dt; else trail += (k - trail) * Math.min(1, dt * 3);
    if (trail < k) trail = k;
    hpEl.style.width = `${k * 100}%`;
    trailEl.style.width = `${trail * 100}%`;
    mark.style.left = `${b.settings.enrageAt * 100}%`;
    mark.style.display = b.st.enraged ? 'none' : '';
    bar.classList.toggle('rage', b.st.enraged);
    const pf = health?.poise?.frac(L) ?? null; // barra de resistência (combat/poise.js)
    rs.style.display = pf == null ? 'none' : '';
    rs.classList.toggle('broken', pf != null && pf < 0);
    rsFill.style.width = `${Math.max(0, pf || 0) * 100}%`;
    num.textContent = `${Math.ceil(L.hp)} / ${Math.round(L.maxHp)}`;
  }

  return { update, title: showTitle };
}
