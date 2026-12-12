import { keyName } from '../input/keybinds.js';

// ---------------------------------------------------------------------------
// Guia de teclas no jogo. Monta tudo a partir do registro de teclas (input/keybinds.js),
// então qualquer ação registrada aparece aqui sozinha. Seções extras (ex.: combos das armas)
// entram por `sections()`.
//   createKeyGuide({ keybinds, sections: () => [{ title, html }] })
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #keyguide { position: fixed; inset: 0; z-index: 40; display: none; align-items: center; justify-content: center;
    background: rgba(6,8,12,.55); backdrop-filter: blur(4px); font-family: system-ui, sans-serif; color: #e6eaf1; }
  #keyguide.on { display: flex; }
  #keyguide .kg { width: min(980px, 94vw); max-height: 88vh; overflow: auto; background: rgba(18,21,27,.94); border: 1px solid rgba(255,255,255,.1);
    border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.5); padding: 18px 22px 20px; scrollbar-width: thin; }
  #keyguide h1 { margin: 0 0 4px; font-size: 18px; letter-spacing: .4px; }
  #keyguide .sub { opacity: .6; font-size: 12px; margin-bottom: 14px; }
  #keyguide .cols { columns: 3 270px; column-gap: 22px; }
  #keyguide section { break-inside: avoid; margin-bottom: 14px; }
  #keyguide h2 { font-size: 11px; text-transform: uppercase; letter-spacing: 1.2px; color: #8fc3ff; margin: 0 0 6px; }
  #keyguide .row { display: flex; align-items: center; gap: 10px; padding: 3px 0; font-size: 13px; }
  #keyguide .row .lbl { flex: 1; }
  #keyguide .row .hint { display: block; font-size: 11px; opacity: .55; }
  #keyguide kbd { display: inline-block; min-width: 18px; text-align: center; padding: 2px 6px; margin-left: 3px; border-radius: 5px; font: 600 11.5px system-ui, sans-serif;
    background: rgba(255,255,255,.09); border: 1px solid rgba(255,255,255,.16); border-bottom-width: 2px; white-space: nowrap; }
  #keyguide kbd.l { background: rgba(106,168,255,.22); border-color: rgba(106,168,255,.5); }
  #keyguide kbd.h { background: rgba(255,120,80,.22); border-color: rgba(255,120,80,.5); }
  #keyguide .combo { font-size: 12.5px; padding: 3px 0; }
  #keyguide .combo .n { opacity: .65; font-size: 11.5px; }
  #keyguide .close { float: right; background: none; border: 0; color: #aab; font-size: 20px; cursor: pointer; }
  #keyhint { position: fixed; left: 14px; bottom: 14px; z-index: 6; font: 600 11.5px system-ui, sans-serif; color: #dfe5ee; opacity: .75;
    background: rgba(10,12,16,.5); border: 1px solid rgba(255,255,255,.1); border-radius: 7px; padding: 4px 8px; pointer-events: none; }
  #keyhint kbd { padding: 0 5px; border-radius: 4px; background: rgba(255,255,255,.12); font: inherit; }
`;
document.head.appendChild(css);

export function createKeyGuide({ keybinds, sections = () => [] }) {
  const root = document.createElement('div');
  root.id = 'keyguide';
  document.body.appendChild(root);
  const hint = document.createElement('div');
  hint.id = 'keyhint';
  document.body.appendChild(hint);

  keybinds.define('ui.guide', { keys: ['KeyH', 'F1'], label: 'Mostrar / esconder este guia', group: 'Interface' });

  const keys = (codes) => codes.map((c) => `<kbd>${keyName(c)}</kbd>`).join('<span style="opacity:.4">/</span>');

  function render() {
    let html = `<button class="close" title="Fechar">×</button><h1>Guia de teclas</h1>
      <div class="sub">Aperte <kbd>${keyName(keybinds.keysOf('ui.guide')[0])}</kbd> para abrir e fechar. Clique na tela para travar o mouse (Esc solta).</div><div class="cols">`;
    for (const [group, rows] of keybinds.list()) {
      html += `<section><h2>${group}</h2>`;
      for (const r of rows) html += `<div class="row"><span class="lbl">${r.label}${r.hint ? `<span class="hint">${r.hint}</span>` : ''}</span><span>${keys(r.keys)}</span></div>`;
      html += '</section>';
    }
    for (const s of sections()) html += `<section><h2>${s.title}</h2>${s.html}</section>`;
    html += '</div>';
    root.innerHTML = `<div class="kg">${html}</div>`;
    root.querySelector('.close').onclick = () => toggle(false);
  }
  function toggle(on = !root.classList.contains('on')) {
    if (on) { render(); if (document.pointerLockElement) document.exitPointerLock(); }
    root.classList.toggle('on', on);
  }
  root.addEventListener('mousedown', (e) => { if (e.target === root) toggle(false); });
  keybinds.on('ui.guide', () => toggle());
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && root.classList.contains('on')) toggle(false); });
  hint.innerHTML = `<kbd>${keyName(keybinds.keysOf('ui.guide')[0])}</kbd> guia de teclas`;

  return { toggle, render, get open() { return root.classList.contains('on'); } };
}
