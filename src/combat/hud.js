import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Interface do combate: marcador do alvo travado, contador de acertos seguidos,
// textos rápidos no mundo ("Esquivou!", "Choque!") e a arma em uso.
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #lockmark { position: fixed; left: 0; top: 0; width: 34px; height: 34px; margin: -17px 0 0 -17px; pointer-events: none; z-index: 6; display: none; }
  #lockmark::before, #lockmark::after { content: ''; position: absolute; inset: 0; border: 2px solid rgba(255,255,255,.9); border-radius: 50%;
    box-shadow: 0 0 8px rgba(255,90,60,.8); }
  #lockmark::after { inset: 12px; background: #ff5a3c; border: 0; box-shadow: 0 0 10px #ff5a3c; }
  #lockmark.pulse::before { animation: lockp .25s ease-out; }
  @keyframes lockp { from { transform: scale(1.8); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  #combo { position: fixed; right: 26px; top: 42%; z-index: 6; pointer-events: none; text-align: right; font: 900 italic 44px system-ui, sans-serif;
    color: #fff; text-shadow: 0 3px 0 #b8321c, 0 0 18px rgba(255,120,60,.6); opacity: 0; transition: opacity .25s; }
  #combo small { display: block; font: 800 italic 14px system-ui, sans-serif; letter-spacing: 3px; color: #ffd2a8; text-shadow: 0 2px 0 #000; }
  #combo.on { opacity: 1; }
  #combo.bump { animation: cbump .12s ease-out; }
  @keyframes cbump { from { transform: scale(1.25); } to { transform: scale(1); } }
  .cpop { position: fixed; z-index: 6; pointer-events: none; font: 900 16px system-ui, sans-serif; color: #fff; transform: translate(-50%, -50%);
    text-shadow: 0 2px 0 rgba(0,0,0,.6), 0 0 10px rgba(0,0,0,.4); white-space: nowrap; }
  #weaponchip { position: fixed; left: 14px; top: 74px; z-index: 6; pointer-events: none; font: 700 12px system-ui, sans-serif; color: #e8edf4;
    background: rgba(10,12,16,.55); border: 1px solid rgba(255,255,255,.12); border-radius: 8px; padding: 4px 9px; }
  #weaponchip b { color: #ffd27a; }
  #weaponchip .esc { margin-left: 8px; color: #9fe0ff; }
  #weaponchip .esc.cd { color: #8a929c; }
  #grabhint { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 6; pointer-events: none; display: none;
    font: 700 13px system-ui, sans-serif; color: #fff; background: rgba(10,12,16,.6); border: 1px solid rgba(255,255,255,.15); border-radius: 8px; padding: 5px 12px; }
  #grabhint b { color: #ffd27a; }
`;
document.head.appendChild(css);

export function createCombatHUD(camera) {
  const mark = document.createElement('div'); mark.id = 'lockmark'; document.body.appendChild(mark);
  const combo = document.createElement('div'); combo.id = 'combo'; document.body.appendChild(combo);
  const chip = document.createElement('div'); chip.id = 'weaponchip'; document.body.appendChild(chip);
  const ghint = document.createElement('div'); ghint.id = 'grabhint'; document.body.appendChild(ghint);
  let lastHint = '';
  const pops = [];
  const v = new THREE.Vector3();
  let lastStreak = 0, comboHide = 0;

  function toScreen(p, out) {
    v.copy(p).project(camera);
    if (v.z > 1) return null;
    out.x = (v.x * 0.5 + 0.5) * innerWidth; out.y = (-v.y * 0.5 + 0.5) * innerHeight;
    return out;
  }

  return {
    settings: { comboCounter: true, popups: true, weaponChip: true },
    // texto rápido num ponto do mundo
    pop(pos, text, color = '#fff') {
      if (!this.settings.popups) return;
      const el = document.createElement('div');
      el.className = 'cpop'; el.textContent = text; el.style.color = color;
      document.body.appendChild(el);
      pops.push({ el, pos: pos.clone(), t: 0 });
    },
    lockPulse() { mark.classList.remove('pulse'); void mark.offsetWidth; mark.classList.add('pulse'); },
    update(dt, { lockPos, lockHeight, streak, weaponName, weaponIcon, escapeCd = 0, escapeOn = true, grabbing = null, mash = null, throwCharge = null, launch = null }) {
      // marcador do alvo
      const s = { x: 0, y: 0 };
      if (lockPos && toScreen(v.copy(lockPos).setY(lockPos.y + (lockHeight || 1.7) * 0.62), s)) {
        mark.style.display = 'block';
        mark.style.transform = `translate(${s.x}px, ${s.y}px)`;
      } else mark.style.display = 'none';
      // contador de acertos
      if (this.settings.comboCounter && streak >= 2) {
        if (streak !== lastStreak) {
          combo.innerHTML = `${streak}<small>ACERTOS</small>`;
          combo.classList.remove('bump'); void combo.offsetWidth; combo.classList.add('bump');
        }
        combo.classList.add('on'); comboHide = 1.2;
      } else {
        comboHide -= dt;
        if (comboHide <= 0) combo.classList.remove('on');
      }
      lastStreak = streak;
      // arma
      chip.style.display = this.settings.weaponChip ? 'block' : 'none';
      // escape (esquiva apanhando): pronto ou recarregando
      const esc = !escapeOn ? '' : escapeCd > 0 ? `<span class="esc cd">⟲ Escape ${escapeCd.toFixed(1)}s</span>` : '<span class="esc">⟲ Escape pronto</span>';
      chip.innerHTML = `${weaponIcon || ''} <b>${weaponName}</b>${esc}`;
      // segurando alguém: o que cada tecla faz
      const hint = launch != null ? `Soco ascendente: ${Math.round(launch * 100)}% · solte para golpear`
        : throwCharge != null ? `Arremesso: ${Math.round(throwCharge * 100)}% · solte o botão direito`
        : mash ? `<b>C</b> várias vezes para escapar! ${'▮'.repeat(Math.min(mash[0], mash[1]))}${'▯'.repeat(Math.max(0, mash[1] - mash[0]))}`
        : grabbing === 'hold' ? '<b>G</b> levantar pelo pescoço · <b>Clique</b> jogar no chão · <b>Botão direito</b> arremessar · <b>C</b> soltar'
        : grabbing === 'lift' ? '<b>Clique</b> socar · <b>G</b> esmagar no chão · <b>Botão direito</b> arremessar · <b>C</b> soltar' : '';
      if (hint !== lastHint) { ghint.innerHTML = hint; ghint.style.display = hint ? 'block' : 'none'; lastHint = hint; }
      // textos
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.t += dt;
        p.pos.y += dt * 1.2;
        if (p.t > 0.9 || !toScreen(p.pos, s)) { p.el.remove(); pops.splice(i, 1); continue; }
        p.el.style.left = s.x + 'px'; p.el.style.top = s.y + 'px';
        p.el.style.opacity = String(Math.min(1, (0.9 - p.t) / 0.3));
        p.el.style.transform = `translate(-50%, -50%) scale(${1 + Math.max(0, 0.15 - p.t) * 3})`;
      }
    },
  };
}
