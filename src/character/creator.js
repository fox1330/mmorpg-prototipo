import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { buildModel } from '../player.js';
import { elementInfo } from '../powers/elements.js';
import { CHARACTER_DEFAULTS, HAIR_STYLES, HAIR_COLORS, EYE_COLORS, SKIN_TONES, normalizeCharacter, rollElement } from './defaults.js';
import { applyCharacterLook } from './look.js';

// ---------------------------------------------------------------------------
// Tela de criação de personagem (só navegador): nome, cabelo, olhos, pele e a roleta do elemento.
//   const personagem = await openCharacterCreator({ settings, name })
// A roleta gira uma vez só: o elemento sorteado é o único que o personagem vai usar.
// A prévia é um boneco igual ao do jogo (buildModel + look.js), girando; arrastar gira à mão.
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #charc { position: fixed; inset: 0; z-index: 61; display: flex; align-items: center; justify-content: center; font-family: system-ui, sans-serif; color: #e8edf4;
    background: radial-gradient(ellipse at 50% 30%, rgba(60,50,40,.55), rgba(6,8,12,.94)), #0b0f15; }
  #charc .box { width: min(980px, 96vw); max-height: 94vh; overflow: auto; background: rgba(18,22,29,.96); border: 1px solid rgba(255,255,255,.1); border-radius: 16px;
    box-shadow: 0 30px 80px rgba(0,0,0,.55); padding: 22px 26px; display: grid; grid-template-columns: 300px 1fr 300px; gap: 22px; }
  #charc h1 { grid-column: 1 / -1; margin: 0; font: 800 24px Georgia, serif; color: #ffe2a0; }
  #charc h1 small { display: block; font: 13px system-ui, sans-serif; color: #e8edf4; opacity: .55; margin-top: 3px; }
  #charc .prev { background: radial-gradient(circle at 50% 40%, #2a3342, #12161d); border-radius: 12px; border: 1px solid rgba(255,255,255,.08); cursor: grab; position: relative; }
  #charc .prev canvas { display: block; width: 300px; height: 400px; }
  #charc .prev .nm { position: absolute; left: 0; right: 0; bottom: 10px; text-align: center; font: 700 15px Georgia, serif; color: #ffe7b8; text-shadow: 0 1px 3px #000; }
  #charc label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #8fc3ff; margin: 12px 0 6px; }
  #charc label:first-child { margin-top: 0; }
  #charc input { width: 100%; box-sizing: border-box; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); border-radius: 8px; color: #fff;
    padding: 9px 11px; font: 15px system-ui, sans-serif; outline: none; }
  #charc input:focus { border-color: #6aa8ff; }
  #charc .opts { display: flex; flex-wrap: wrap; gap: 6px; }
  #charc .opt { cursor: pointer; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.05); color: #e8edf4; border-radius: 8px; padding: 6px 10px; font: 600 12.5px system-ui; }
  #charc .opt.on { border-color: #ffd27a; background: rgba(255,210,122,.16); color: #ffe7b8; }
  #charc .sw { width: 30px; height: 30px; border-radius: 50%; cursor: pointer; border: 2px solid rgba(255,255,255,.15); box-sizing: border-box; }
  #charc .sw.on { border-color: #ffd27a; box-shadow: 0 0 0 2px rgba(255,210,122,.4); }
  #charc .fixed { font-size: 12px; opacity: .55; margin-top: 12px; }
  #charc .wheel { display: flex; flex-direction: column; align-items: center; gap: 10px; }
  #charc .wheel .wrap { position: relative; width: 260px; height: 260px; }
  #charc .wheel canvas { width: 260px; height: 260px; display: block; }
  #charc .wheel .pin { position: absolute; left: 50%; top: -6px; transform: translateX(-50%); width: 0; height: 0;
    border-left: 13px solid transparent; border-right: 13px solid transparent; border-top: 24px solid #ffd27a; filter: drop-shadow(0 2px 3px #000); }
  #charc .res { min-height: 46px; text-align: center; font: 800 20px Georgia, serif; color: #ffe7b8; }
  #charc .res small { display: block; font: 12px system-ui, sans-serif; color: #e8edf4; opacity: .6; margin-top: 2px; }
  #charc button.go { cursor: pointer; border: 0; border-radius: 9px; padding: 11px 18px; font: 700 14px system-ui, sans-serif; color: #fff; background: #c06a2a; width: 100%; }
  #charc button.go.start { background: #3c8d4a; }
  #charc button.go:disabled { opacity: .4; cursor: default; }
  #charc .msg { min-height: 16px; font-size: 12.5px; color: #ff9a8a; text-align: center; }
  @media (max-width: 900px) { #charc .box { grid-template-columns: 1fr; } #charc .prev canvas { margin: 0 auto; } }
`;
document.head.appendChild(css);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rgb = (s) => `rgb(${s})`;

export function openCharacterCreator({ settings = CHARACTER_DEFAULTS, name = '' } = {}) {
  return new Promise((resolve) => {
    const pool = settings.pool?.length ? settings.pool : ['fire'];
    const ch = { name: name || '', hair: 'curto', hairColor: HAIR_COLORS[1], eyes: EYE_COLORS[0], skin: SKIN_TONES[1], element: '' };

    const root = document.createElement('div');
    root.id = 'charc';
    root.innerHTML = `<div class="box">
      <h1>Crie seu personagem<small>Escolha a aparência e gire a roleta: ela decide o seu elemento, para sempre.</small></h1>
      <div class="prev"><canvas width="600" height="800"></canvas><div class="nm"></div></div>
      <div>
        <label>Nome do personagem</label>
        <input id="cc-name" maxlength="20" placeholder="Como vão te chamar" value="${esc(ch.name)}">
        <label>Cabelo</label><div class="opts" id="cc-hair"></div>
        <label>Cor do cabelo</label><div class="opts" id="cc-hcol"></div>
        <label>Cor dos olhos</label><div class="opts" id="cc-eyes"></div>
        <label>Cor da pele</label><div class="opts" id="cc-skin"></div>
        <div class="fixed">Camisa branca e calça preta: o uniforme de todo aprendiz.</div>
      </div>
      <div class="wheel">
        <label>Elemento</label>
        <div class="wrap"><canvas width="520" height="520"></canvas><div class="pin"></div></div>
        <div class="res" id="cc-res"><small>Gire a roleta para descobrir</small></div>
        <button class="go" id="cc-spin">🎲 Girar a roleta</button>
        <button class="go start" id="cc-start" disabled>Começar a aventura ▶</button>
        <div class="msg" id="cc-msg"></div>
      </div>
    </div>`;
    document.body.appendChild(root);
    const $ = (id) => root.querySelector('#' + id);
    const nameIn = $('cc-name');

    // ---------- prévia 3D ----------
    const pcv = root.querySelector('.prev canvas');
    const renderer = new THREE.WebGLRenderer({ canvas: pcv, antialias: true, alpha: true }), gl = smoothGL(renderer);
    renderer.setPixelRatio(1);
    renderer.setSize(600, 800, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(30, 600 / 800, 0.1, 50);
    cam.position.set(0, 1.2, 4.15); cam.lookAt(0, 0.94, 0);
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x403528, 1.6));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.2); key.position.set(2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.2); rim.position.set(-3, 2, -3); scene.add(rim);
    const model = buildModel();
    model.armL.rotation.z = -0.12; model.armR.rotation.z = 0.12;
    scene.add(model.root);
    let yaw = 0.1, drag = null, idle = 0;
    pcv.addEventListener('pointerdown', (e) => { drag = e.clientX; pcv.setPointerCapture(e.pointerId); });
    pcv.addEventListener('pointermove', (e) => { if (drag != null) { yaw += (e.clientX - drag) * 0.012; drag = e.clientX; idle = 0; } });
    pcv.addEventListener('pointerup', () => { drag = null; });

    const refresh = () => {
      applyCharacterLook(model, { ...ch, element: ch.element || pool[0] }, settings);
      root.querySelector('.prev .nm').textContent = nameIn.value.trim();
      canStart();
    };

    // ---------- escolhas ----------
    const optRow = (id, items, field, mk) => {
      const box = $(id);
      box.innerHTML = '';
      for (const it of items) {
        const el = mk(it);
        el.onclick = () => { ch[field] = it.id ?? it; mark(); refresh(); };
        el.dataset.v = it.id ?? it;
        box.appendChild(el);
      }
      const mark = () => box.querySelectorAll('[data-v]').forEach((el) => el.classList.toggle('on', el.dataset.v === ch[field]));
      mark();
    };
    const sw = (c) => { const d = document.createElement('div'); d.className = 'sw'; d.style.background = c; return d; };
    optRow('cc-hair', HAIR_STYLES, 'hair', (h) => { const b = document.createElement('button'); b.className = 'opt'; b.textContent = h.name; return b; });
    optRow('cc-hcol', HAIR_COLORS, 'hairColor', sw);
    optRow('cc-eyes', EYE_COLORS, 'eyes', sw);
    optRow('cc-skin', SKIN_TONES, 'skin', sw);
    nameIn.addEventListener('input', refresh);

    // ---------- roleta ----------
    const wcv = root.querySelector('.wheel canvas'), g = wcv.getContext('2d');
    const N = pool.length, seg = (Math.PI * 2) / N;
    let ang = 0, spin = null;
    function drawWheel() {
      const R = 250, c = 260;
      g.clearRect(0, 0, 520, 520);
      g.save(); g.translate(c, c); g.rotate(ang);
      pool.forEach((id, i) => {
        const E = elementInfo(id);
        // fatia i centrada no ângulo i·seg (0 = em cima)
        const a0 = i * seg - seg / 2 - Math.PI / 2, a1 = a0 + seg;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a1); g.closePath();
        const gr = g.createRadialGradient(0, 0, 20, 0, 0, R);
        gr.addColorStop(0, rgb(E.bg)); gr.addColorStop(1, rgb(E.border));
        g.fillStyle = gr; g.fill();
        g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.45)'; g.stroke();
        g.save(); g.rotate(i * seg);
        g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6;
        g.font = '64px system-ui'; g.fillText(E.icon, 0, -R * 0.58);
        g.font = '800 30px Georgia, serif'; g.fillText(E.name, 0, -R * 0.33);
        g.restore();
      });
      g.restore();
      g.beginPath(); g.arc(c, c, 34, 0, Math.PI * 2); g.fillStyle = '#1b1f27'; g.fill();
      g.lineWidth = 5; g.strokeStyle = '#ffd27a'; g.stroke();
    }
    drawWheel();

    $('cc-spin').onclick = () => {
      if (spin || ch.element) return;
      const id = rollElement(settings), i = pool.indexOf(id);
      // gira várias voltas e para com a fatia sorteada embaixo do ponteiro (com um desvio dentro dela)
      const jitter = (Math.random() - 0.5) * seg * 0.6;
      const target = -i * seg + jitter;
      const turns = 6 + Math.floor(Math.random() * 3), TAU = Math.PI * 2;
      // ângulo final: igual ao alvo (a menos de voltas inteiras), pelo menos "turns" voltas antes de onde está
      const from = ang, to = target - TAU * Math.ceil((target - (from - TAU * turns)) / TAU);
      spin = { t: 0, dur: Math.max(1, settings.spinTime || 4), from, to, id };
      $('cc-spin').disabled = true;
      $('cc-res').innerHTML = '<small>Girando...</small>';
    };

    function canStart() {
      const ok = !!nameIn.value.trim() && !!ch.element;
      $('cc-start').disabled = !ok;
      $('cc-msg').textContent = !nameIn.value.trim() ? 'Dê um nome ao personagem.' : !ch.element ? 'Falta girar a roleta.' : '';
    }
    $('cc-start').onclick = () => {
      const c = normalizeCharacter({ ...ch, name: nameIn.value }, settings);
      if (!c || !ch.element) { canStart(); return; }
      stop = true;
      renderer.dispose(); renderer.forceContextLoss?.();
      root.remove();
      resolve(c);
    };

    // ---------- laço ----------
    let stop = false, last = performance.now();
    function loop(now) {
      if (stop) return;
      const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
      if (drag == null && (idle += dt) > 1.5) yaw += dt * 0.5;
      model.root.rotation.y = yaw;
      // respira devagar
      model.torso.position.y = (model.hipY ?? 0.82) + Math.sin(now / 600) * 0.006;
      if (gl.ready(scene, cam)) renderer.render(scene, cam);
      if (spin) {
        spin.t += raw; // tempo real: termina na hora certa mesmo com poucos quadros
        const u = Math.min(1, spin.t / spin.dur), k = 1 - Math.pow(1 - u, 4); // desacelera no fim
        ang = spin.from + (spin.to - spin.from) * k;
        drawWheel();
        if (u >= 1) {
          ch.element = spin.id;
          const E = elementInfo(spin.id);
          $('cc-res').innerHTML = `${E.icon} ${esc(E.name)}<small>Esse é o seu elemento</small>`;
          spin = null;
          refresh();
        }
      }
      requestAnimationFrame(loop);
    }
    refresh();
    requestAnimationFrame(loop);
    nameIn.focus();
  });
}
