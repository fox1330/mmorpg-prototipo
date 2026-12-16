import { TL_CSS } from './timeline.js';

// Aparência e lista de atalhos do editor de cutscenes.
export const HELP = [
  ['Espaço', 'tocar / pausar'], ['Home / End', 'começo / fim'], ['← →', 'um quadro (Shift: 1 s)'], [', .', 'keyframe anterior / seguinte'],
  ['K', 'keyframe na agulha (trilha selecionada)'], ['C', 'ver pela câmera da cena / câmera livre'], ['Shift+C', 'guardar a visão atual na câmera'],
  ['V / R', 'setas de mover / girar'], ['F', 'focar no selecionado'], ['Tab', 'tela limpa'], ['Delete', 'apagar o selecionado'],
  ['Ctrl+Z / Ctrl+Y', 'desfazer / refazer'], ['Ctrl+C / X / V', 'copiar / cortar / colar na agulha'], ['Ctrl+D', 'duplicar'], ['Ctrl+A', 'selecionar tudo da trilha'],
  ['Botão direito', 'olhar em volta + WASD/Q/E voa (Shift rápido, rodinha muda a velocidade)'], ['Botão do meio', 'arrastar a câmera'], ['Ctrl + rodinha', 'zoom (na cena ou na linha do tempo)'], ['Alt', 'arrastar sem encaixe'],
];
export const CSS = `
  #cuted { position: fixed; inset: 0; z-index: 66; display: none; pointer-events: none; font: 13px system-ui, sans-serif; color: #e6edf5; }
  #cuted > div { position: absolute; pointer-events: auto; background: rgba(12,18,26,.97); box-sizing: border-box; }
  #cuted .ce-top { left: 0; right: 0; top: 0; height: 42px; display: flex; align-items: center; gap: 5px; padding: 0 10px; border-bottom: 1px solid rgba(255,255,255,.1); white-space: nowrap; overflow: hidden; }
  #cuted .ce-left { left: 0; top: 42px; width: 236px; overflow: auto; padding: 8px 10px; border-right: 1px solid rgba(255,255,255,.1); }
  #cuted .ce-right { right: 0; top: 42px; width: 316px; overflow: auto; padding: 8px 12px 20px; border-left: 1px solid rgba(255,255,255,.1); }
  #cuted .ce-bot { left: 0; right: 0; bottom: 0; display: flex; flex-direction: column; border-top: 1px solid rgba(255,255,255,.15); }
  #cuted .ce-size { height: 6px; cursor: ns-resize; background: rgba(255,255,255,.06); flex: 0 0 6px; }
  #cuted .ce-bar { display: flex; align-items: center; gap: 5px; padding: 4px 10px; border-bottom: 1px solid rgba(255,255,255,.08); flex: 0 0 auto; overflow: hidden; white-space: nowrap; }
  #cuted.clean .ce-left, #cuted.clean .ce-right, #cuted.clean .ce-bot, #cuted.clean .ce-top { display: none; }
  #cuted h4 { margin: 12px 0 5px; font-size: 11px; color: #8fc3ff; text-transform: uppercase; letter-spacing: .7px; }
  #cuted h3 { margin: 2px 0 6px; font-size: 14px; }
  #cuted .ed-row { display: flex; align-items: center; gap: 6px; padding: 2px 0; } #cuted .ed-lbl { width: 112px; flex-shrink: 0; color: #b9c6d6; font-size: 12px; }
  #cuted .ed-ctl { flex: 1; display: flex; align-items: center; gap: 5px; min-width: 0; } #cuted input[type=number] { width: 64px; }
  #cuted input[type=number], #cuted input[type=text], #cuted select { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.13); border-radius: 6px; color: #fff; padding: 3px 5px; font: 12px system-ui, sans-serif; min-width: 0; outline: none; }
  #cuted input:focus, #cuted select:focus, #cuted textarea:focus { border-color: #6aa8ff !important; outline: none; }
  #cuted input[type=text], #cuted select { flex: 1; } #cuted select option, #cuted select optgroup { background: #1a2029; } #cuted input[type=range] { flex: 1; min-width: 40px; accent-color: #6aa8ff; }
  #cuted .ed-btn { cursor: pointer; border: 0; border-radius: 7px; padding: 5px 9px; font: 600 12px system-ui, sans-serif; color: #fff; background: rgba(255,255,255,.09); }
  #cuted .ed-btn:hover { filter: brightness(1.3); } #cuted .ed-btn:disabled { opacity: .35; cursor: default; } #cuted .ed-btn.on, #cuted .ed-btn.pri { background: #2f6fd6; } #cuted .ed-btn.go { background: #3c8d4a; } #cuted .ed-btn.bad { background: #8a3030; }
  #cuted .ed-hint { display: inline-block; margin-left: 4px; width: 13px; height: 13px; line-height: 13px; text-align: center; border-radius: 50%; background: rgba(255,255,255,.12); font-size: 9px; cursor: help; }
  #cuted .ed-sub { font-size: 11px; opacity: .6; } #cuted .ed-note { font-size: 11px; opacity: .65; margin: 2px 0 7px; line-height: 1.4; }
  #cuted .ed-mini { cursor: pointer; border: 0; border-radius: 5px; padding: 2px 6px; font-size: 11px; color: #fff; background: rgba(255,255,255,.1); }
  #cuted .ce-act { display: flex; align-items: center; gap: 6px; padding: 5px 7px; border-radius: 7px; cursor: pointer; } #cuted .ce-act:hover { background: rgba(255,255,255,.06); } #cuted .ce-act.on { background: rgba(110,170,255,.22); }
  #cuted .ce-act span { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #cuted .ce-grid { display: flex; flex-wrap: wrap; gap: 4px; } #cuted .ce-grid .ed-btn { padding: 4px 7px; font-size: 11.5px; }
  #cuted .ce-help { left: 50%; top: 60px; transform: translateX(-50%); width: 560px; max-height: 70vh; overflow: auto; padding: 14px 18px; border: 1px solid rgba(106,168,255,.4); border-radius: 12px; z-index: 5; }
  #cuted .ce-help div { display: flex; gap: 10px; padding: 3px 0; } #cuted .ce-help b { width: 150px; flex-shrink: 0; color: #ffd76a; }
  #cuted ::-webkit-scrollbar { width: 10px; height: 10px; } #cuted ::-webkit-scrollbar-thumb { background: rgba(255,255,255,.16); border-radius: 5px; }
${TL_CSS}`;
