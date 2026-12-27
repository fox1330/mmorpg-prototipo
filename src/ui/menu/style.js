// Visual do menu. Mesma família do resto da interface (hud-theme.js): tinta escura, ouro e o losango do retrato.
// Três formatos: computador (folha à esquerda, o jogo aparece à direita), celular deitado (coluna de ícones) e em pé (abas embaixo).
const css = document.createElement('style');
css.textContent = `
  #menu { --gold: #d9b45c; --gold2: #f3dc9a; --ink: #11141a; --ink2: #191d25; --line: rgba(217,180,92,.2); --txt: #ece6d6; --dim: #a7a392;
    --sl: env(safe-area-inset-left, 0px); --sr: env(safe-area-inset-right, 0px); --sb: env(safe-area-inset-bottom, 0px); --st: env(safe-area-inset-top, 0px);
    position: fixed; inset: 0; z-index: 64; display: none; font: 14px/1.4 'Segoe UI', system-ui, sans-serif; color: var(--txt); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
  #menu.on { display: block; }
  #menu * { box-sizing: border-box; }
  #menu button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  #menu :focus-visible { outline: 2px solid var(--gold2); outline-offset: 2px; }
  #menu .mi { width: 22px; height: 22px; flex: none; display: block; }
  #menu .scrim { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(8,10,14,.55) 55%, rgba(8,10,14,.12)); }
  #menu .sheet { position: absolute; inset: 0 auto 0 0; width: min(920px, 68vw); display: grid; grid-template-columns: 212px minmax(0, 1fr); background: var(--ink); border-right: 1px solid var(--gold); box-shadow: 0 0 0 4px rgba(10,12,16,.7), 24px 0 70px rgba(0,0,0,.5); }
  #menu.on .sheet { animation: mn-in .22s cubic-bezier(.2,.8,.25,1); }
  @keyframes mn-in { from { transform: translateX(-28px); opacity: 0; } }
  #menu.peek .sheet, #menu.peek .scrim { opacity: .001; transition: opacity .12s; }
  #menu.nogame .scrim { background: rgba(8,8,18,.6); } #menu.nogame .sheet { inset: 4vh auto 4vh 50%; width: min(980px, 94vw); transform: translateX(-50%); animation: none; border: 1px solid var(--gold); }

  #menu .rail { display: flex; flex-direction: column; gap: 2px; padding: calc(26px + var(--st)) 0 18px var(--sl); background: linear-gradient(180deg, #1b2029, #13161d); border-right: 1px solid var(--line); overflow: auto; }
  #menu .rail h1 { margin: 0 20px 20px; font: 700 23px/1.1 Georgia, serif; color: var(--gold2); }
  #menu .rail button { position: relative; display: flex; align-items: center; gap: 13px; min-height: 46px; padding: 0 18px 0 22px; color: var(--dim); font-weight: 600; text-align: left; }
  #menu .rail button:hover { color: var(--txt); background: rgba(255,255,255,.035); }
  #menu .rail button.on { color: var(--gold2); background: linear-gradient(90deg, rgba(217,180,92,.17), transparent); }
  #menu .rail button.on::before { content: ''; position: absolute; left: -5px; top: 50%; width: 10px; height: 10px; margin-top: -5px; background: var(--gold); transform: rotate(45deg); }
  #menu .rail .go { margin-top: auto; }

  #menu .main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  #menu .top { display: flex; align-items: center; gap: 6px; padding: calc(20px + var(--st)) 16px 12px 28px; }
  #menu .top h2 { flex: 1; margin: 0; font: 700 26px/1.15 Georgia, serif; color: #fff8e6; }
  #menu .ib { width: 44px; height: 44px; display: grid; place-items: center; color: var(--dim); border-radius: 4px; } #menu .ib:hover { color: var(--gold2); background: rgba(255,255,255,.05); }
  #menu .body { flex: 1; min-height: 0; overflow: hidden auto; padding: 4px 28px 32px; overscroll-behavior: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; }
  #menu .body:focus { outline: 0; }
  #menu .body * { touch-action: pan-y; } #menu * { scrollbar-width: thin; scrollbar-color: rgba(217,180,92,.5) transparent; }

  #menu section { margin-top: 26px; } #menu section:first-child { margin-top: 4px; }
  #menu .sec { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 40px; margin-bottom: 2px; font: 700 17px Georgia, serif; color: var(--gold2); text-align: left; }
  #menu .sec::after { content: ''; flex: 1; height: 1px; background: var(--line); }
  #menu button.sec .mi { width: 16px; height: 16px; transition: transform .15s; transform: rotate(90deg); order: 2; color: var(--dim); } #menu .shut button.sec .mi { transform: none; }
  #menu .shut .rows { display: none; }
  #menu .note { margin: 2px 0 10px; color: var(--dim); font-size: 13px; max-width: 62ch; }

  #menu .row { display: grid; grid-template-columns: minmax(0, 1fr) 256px; align-items: center; gap: 4px 22px; min-height: 58px; padding: 9px 0; border-bottom: 1px solid rgba(255,255,255,.055); }
  #menu .row:last-child { border-bottom: 0; } #menu .row.flag { grid-template-columns: minmax(0, 1fr) auto; }
  #menu .row b { font-weight: 600; font-size: 14.5px; } #menu .row small { display: block; margin-top: 1px; font-size: 12.5px; line-height: 1.35; color: var(--dim); }
  #menu .row.off { opacity: .4; } #menu .row.off .ct { pointer-events: none; }
  #menu .cost { display: inline-flex; gap: 4px; margin-left: 9px; vertical-align: 2px; } #menu .cost i { width: 6px; height: 6px; transform: rotate(45deg); background: rgba(255,255,255,.15); }
  #menu .cost.c1 i:nth-child(-n+1) { background: #86c06a; } #menu .cost.c2 i:nth-child(-n+2) { background: #e0b04c; } #menu .cost.c3 i { background: #e0704a; }

  #menu .sl { display: flex; align-items: center; gap: 12px; } #menu .sl output { width: 66px; text-align: right; font-weight: 700; font-size: 13.5px; font-variant-numeric: tabular-nums; color: var(--gold2); white-space: nowrap; }
  #menu input[type=range] { -webkit-appearance: none; appearance: none; flex: 1; min-width: 0; width: 100%; height: 40px; margin: 0; background: none; cursor: pointer; }
  #menu input[type=range]::-webkit-slider-runnable-track { height: 4px; background: linear-gradient(90deg, var(--gold) var(--f, 50%), rgba(255,255,255,.17) var(--f, 50%)); }
  #menu input[type=range]::-moz-range-track { height: 4px; background: linear-gradient(90deg, var(--gold) var(--f, 50%), rgba(255,255,255,.17) var(--f, 50%)); }
  #menu input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6px; border: 2px solid var(--gold); background: #fff6dc; transform: rotate(45deg); box-shadow: 0 0 0 3px var(--ink); }
  #menu input[type=range]::-moz-range-thumb { width: 13px; height: 13px; border: 2px solid var(--gold); border-radius: 0; background: #fff6dc; transform: rotate(45deg); box-shadow: 0 0 0 3px var(--ink); }

  #menu .st { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; height: 44px; background: var(--ink2); border: 1px solid rgba(255,255,255,.09); border-radius: 4px; }
  #menu .st button { height: 100%; display: grid; place-items: center; color: var(--gold); } #menu .st button:hover:not(:disabled) { background: rgba(217,180,92,.13); } #menu .st button:disabled { opacity: .22; cursor: default; }
  #menu .st .v { text-align: center; font-weight: 700; font-size: 13.5px; line-height: 1.2; } #menu .st .pips { display: flex; justify-content: center; gap: 4px; margin-top: 5px; } #menu .st .pips i { width: 14px; height: 2px; background: rgba(255,255,255,.16); } #menu .st .pips i.on { background: var(--gold); }

  #menu .sw { position: relative; width: 58px; height: 44px; } #menu .sw::before { content: ''; position: absolute; left: 4px; right: 4px; top: 12px; height: 20px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.22); border-radius: 3px; transition: background .15s, border-color .15s; }
  #menu .sw::after { content: ''; position: absolute; left: 10px; top: 16px; width: 12px; height: 12px; background: #b9b5a6; transform: rotate(45deg); transition: left .15s, background .15s; }
  #menu .sw[aria-checked=true]::before { background: rgba(217,180,92,.42); border-color: var(--gold); } #menu .sw[aria-checked=true]::after { left: 36px; background: #fff6dc; }

  #menu .btn { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 44px; padding: 0 18px; font-weight: 700; border: 1px solid rgba(255,255,255,.18); border-radius: 4px; background: var(--ink2); }
  #menu .btn:hover { border-color: var(--gold); color: var(--gold2); } #menu .btn .mi { width: 18px; height: 18px; }
  #menu .btn.pri { background: linear-gradient(180deg, #ecc96f, #c99a35); border-color: #f3dc9a; color: #221803; } #menu .btn.pri:hover { filter: brightness(1.08); color: #221803; }
  #menu .btn.warn { border-color: #d0603e; color: #ffb49c; } #menu .btns { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }

  #menu .live { display: grid; grid-template-columns: auto minmax(70px, 1fr) minmax(0, auto); align-items: center; gap: 18px; padding: 10px 16px; background: var(--ink2); border: 1px solid var(--line); border-radius: 4px; }
  #menu .live .fps { font: 700 30px/1 Georgia, serif; color: #fff8e6; font-variant-numeric: tabular-nums; min-width: 86px; } #menu .live .fps small { margin-left: 5px; font: 600 12px 'Segoe UI', system-ui, sans-serif; color: var(--dim); }
  #menu .live canvas { width: 100%; height: 34px; display: block; } #menu .live p { margin: 0; font-size: 12.5px; line-height: 1.4; color: var(--dim); text-align: right; } #menu .live p b { display: block; color: var(--txt); font-weight: 600; }

  #menu .presets { display: grid; grid-template-columns: repeat(auto-fill, minmax(152px, 1fr)); gap: 12px; margin-top: 14px; }
  #menu .pc { position: relative; text-align: left; background: var(--ink2); border: 1px solid rgba(255,255,255,.12); border-radius: 4px; overflow: hidden; display: flex; flex-direction: column; transition: border-color .12s; }
  #menu .pc svg { width: 100%; height: 78px; display: block; filter: saturate(.75) brightness(.8); transition: filter .15s; } #menu .pc:hover { border-color: rgba(217,180,92,.6); } #menu .pc:hover svg, #menu .pc.on svg { filter: none; }
  #menu .pc span { padding: 8px 11px 10px; } #menu .pc b { display: block; font-size: 14px; } #menu .pc small { display: block; font-size: 12px; line-height: 1.3; color: var(--dim); }
  #menu .pc.on { border-color: var(--gold); box-shadow: 0 0 0 1px var(--gold); } #menu .pc.on b { color: var(--gold2); }
  #menu .pc.on::after { content: ''; position: absolute; right: 11px; top: 11px; width: 11px; height: 11px; background: var(--gold); border: 2px solid #14171d; transform: rotate(45deg); }

  #menu .hero { display: flex; align-items: center; gap: 24px; padding: 8px 0 22px 14px; } #menu .hero .face { flex: none; width: 74px; height: 74px; transform: rotate(45deg); overflow: hidden; border: 2px solid var(--gold); background: linear-gradient(135deg, #39424f, #12151b); }
  #menu .hero canvas { width: 112px; height: 112px; margin: -21px; transform: rotate(-45deg); display: block; } #menu .hero h3 { margin: 0; font: 700 22px/1.2 Georgia, serif; color: #fff8e6; overflow-wrap: anywhere; } #menu .hero p { margin: 2px 0 9px; color: var(--dim); }
  #menu .hero .xp { width: min(280px, 100%); height: 5px; background: rgba(255,255,255,.13); } #menu .hero .xp i { display: block; height: 100%; background: linear-gradient(90deg, #b98a2c, #ffe39a); } #menu .hero > div:last-child { flex: 1; min-width: 0; }
  #menu .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 10px; }
  #menu .tile { display: flex; align-items: center; gap: 13px; min-height: 58px; padding: 8px 14px; background: var(--ink2); border: 1px solid rgba(255,255,255,.1); border-radius: 4px; font-weight: 600; text-align: left; line-height: 1.25; } #menu .tile .mi { color: var(--gold); }
  #menu .tile:hover { border-color: var(--gold); } #menu .tile span { flex: 1; } #menu kbd { min-width: 24px; padding: 3px 7px; text-align: center; font: 700 12px 'Segoe UI', system-ui, sans-serif; color: var(--dim); background: rgba(0,0,0,.35); border: 1px solid rgba(232,226,210,.25); border-radius: 3px; white-space: nowrap; }

  #menu .keys { columns: 2 280px; column-gap: 28px; } #menu .kr { display: flex; align-items: center; gap: 12px; min-height: 46px; break-inside: avoid; border-bottom: 1px solid rgba(255,255,255,.055); } #menu .kr span { flex: 1; font-size: 13.5px; line-height: 1.25; }
  #menu .kr button { min-width: 92px; min-height: 36px; padding: 0 10px; font-weight: 700; font-size: 13px; background: var(--ink2); border: 1px solid rgba(232,226,210,.28); border-radius: 3px; } #menu .kr button:hover { border-color: var(--gold); color: var(--gold2); }
  #menu .kr button.mod { border-color: var(--gold); color: var(--gold2); } #menu .kr button.wait { background: rgba(217,180,92,.22); border-color: var(--gold2); color: #fff; }

  #menu .pad { position: relative; height: 168px; margin: 6px 0 8px; overflow: hidden; border: 1px solid var(--line); border-radius: 4px; background: linear-gradient(180deg, #7ea6c8 0 42%, #6c9150 42%, #48692f); } #menu .pad i { position: absolute; border-radius: 50%; border: 2px solid rgba(255,255,255,.45); background: rgba(14,18,16,.5); display: grid; place-items: center; font-style: normal; color: #fff; }
  #menu .toast { position: absolute; left: 50%; bottom: calc(20px + var(--sb)); transform: translate(-50%, 12px); max-width: 86%; padding: 11px 18px; background: #232936; border: 1px solid var(--gold); border-radius: 4px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity .16s, transform .16s; z-index: 3; text-align: center; } #menu .toast.on { opacity: 1; transform: translate(-50%, 0); }

  /* telas médias: a folha ocupa tudo */
  @media (max-width: 1080px) { #menu .sheet { width: 100%; border-right: 0; } #menu.nogame .sheet { inset: 0; width: 100%; transform: none; border: 0; } }
  /* celular deitado: coluna estreita de ícones */
  @media (max-width: 1080px) and (max-height: 540px) {
    #menu .sheet { grid-template-columns: calc(78px + var(--sl)) minmax(0, 1fr); } #menu .rail { padding: calc(4px + var(--st)) 0 calc(4px + var(--sb)) var(--sl); gap: 0; scrollbar-width: none; } #menu .rail h1 { display: none; }
    #menu .rail button { flex: 1 0 46px; flex-direction: column; justify-content: center; gap: 2px; padding: 0 2px; font-size: 11px; line-height: 1.1; } #menu .rail button .mi { width: 20px; height: 20px; } #menu .rail .go { margin: 0; }
    #menu .top { padding: calc(6px + var(--st)) calc(8px + var(--sr)) 2px 20px; } #menu .top h2 { font-size: 20px; } #menu .body { padding: 2px calc(20px + var(--sr)) calc(18px + var(--sb)) 20px; }
    #menu .presets { grid-template-columns: repeat(3, 1fr); gap: 10px; } #menu .pc svg { height: 62px; } #menu .hero { padding-bottom: 14px; } #menu .hero .face { width: 58px; height: 58px; } #menu .hero canvas { width: 88px; height: 88px; margin: -17px; }
    #menu section { margin-top: 18px; }
  }
  /* celular em pé: abas embaixo, controles largos */
  @media (max-width: 640px) and (orientation: portrait) {
    #menu .sheet { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } #menu .main { grid-row: 1; } #menu .rail { grid-row: 2; flex-direction: row; gap: 0; padding: 0 4px var(--sb); border: 0; border-top: 1px solid var(--line); overflow: visible; } #menu .rail h1, #menu .rail .go { display: none; }
    #menu .rail button { flex: 1 1 0; min-width: 0; min-height: 58px; flex-direction: column; justify-content: center; gap: 4px; padding: 0; font-size: 11px; line-height: 1; } #menu .rail button.on { background: linear-gradient(0deg, transparent, rgba(217,180,92,.16)); }
    #menu .rail button.on::before { left: 50%; top: -5px; margin: 0 0 0 -5px; } #menu .top { padding: calc(12px + var(--st)) 8px 8px 18px; } #menu .top h2 { font-size: 23px; } #menu .body { padding: 2px 18px 28px; }
    #menu .row:not(.flag) { grid-template-columns: minmax(0, 1fr); padding: 12px 0; } #menu .presets { grid-template-columns: 1fr 1fr; gap: 10px; } #menu .live { grid-template-columns: auto minmax(0, 1fr); } #menu .live p { grid-column: 1 / -1; text-align: left; } #menu .live p b { display: inline; margin-right: 6px; }
    #menu .tiles { grid-template-columns: 1fr 1fr; } #menu .tile { padding: 8px 10px; gap: 10px; font-size: 13.5px; } #menu .btns .btn { flex: 1 1 auto; } #menu .keys { columns: 1; }
  }
  @media (pointer: coarse) { #menu input[type=range] { height: 46px; } #menu input[type=range]::-webkit-slider-thumb { width: 20px; height: 20px; margin-top: -8px; } #menu input[type=range]::-moz-range-thumb { width: 17px; height: 17px; } }
  @media (prefers-reduced-motion: reduce) { #menu *, #menu { animation: none !important; transition: none !important; } }

  /* interface do jogo: tamanho e peças que o jogador escolheu esconder */
  html body #vitals, html body #minimap, html body #qtrack, html body #powerbar, html body #powerel, html body #keyhint, html body #bagbar, html body #bossbar { zoom: var(--hud, 1); }
  body.no-quests #qtrack, body.no-hints #keyhint { display: none !important; }
  /* guia de teclas (H) e desempenho (F3) na mesma família */
  html body #keyguide .kg { background: #11141a; border: 1px solid #d9b45c; border-radius: 4px; } html body #keyguide h1 { font: 700 23px Georgia, serif; color: #f3dc9a; } html body #keyguide h2 { font: 700 15px Georgia, serif; letter-spacing: 0; text-transform: none; color: #f3dc9a; }
  html body #keyguide .close { width: 44px; height: 44px; margin: -8px -10px 0 0; }
  html body #perf { background: rgba(17,20,26,.93); border: 1px solid rgba(217,180,92,.5); border-radius: 4px; font-family: 'Segoe UI', system-ui, sans-serif; } html body #perf h3 { font: 700 15px Georgia, serif; letter-spacing: 0; text-transform: none; color: #f3dc9a; } html body #perf button { border-radius: 3px; border-color: rgba(217,180,92,.6); padding: 6px 11px; }
`;
document.head.appendChild(css);
