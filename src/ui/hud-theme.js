import * as THREE from 'three';
import { buildModel } from '../player.js';
import { applyCharacterLook } from '../character/look.js';
import { undress } from '../wardrobe/dress.js';
import { LAKES } from '../terrain.js';
import { MOUNTS, CITY_ZONES } from '../world/relief.js';
import { FOREST, TRAILS } from '../world/wilds.js';
import { keyName } from '../input/keybinds.js';
import { onRemap } from '../input/remap.js';
import { options } from '../settings/options.js';

// ---------------------------------------------------------------------------
// Visual da interface: retrato em losango, barras inclinadas, minimapa redondo com a bússola, cartões de quest,
// quadrados de poder escuros e a lista de teclas. As peças continuam sendo criadas pelos módulos delas (hud.js,
// progress-ui.js, quests/ui.js, powers/index.js...): aqui só entram o estilo, o retrato e o mapa.
//   const theme = createHudTheme({ renderer, keybinds, getPos, getFacing, getMarks, village, mapObjects })
//   theme.setCharacter(personagem, settings)   refaz o retrato e o nome
//   theme.update(dt)                           minimapa (10 vezes por segundo)
// ---------------------------------------------------------------------------
const CSS = `
  html body { --gold: #d9b45c; --gold2: #f3dc9a; --ink: rgba(13,15,20,.78); }
  html body #vitals { left: 20px; top: 16px; width: 330px; padding-left: 104px; box-sizing: border-box; min-height: 104px; }
  #portrait { position: absolute; left: 12px; top: 10px; width: 68px; height: 68px; transform: rotate(45deg); border: 2px solid var(--gold); background: linear-gradient(135deg, #39424f, #12151b); box-shadow: 0 0 0 3px rgba(10,12,16,.8), 0 0 0 4px rgba(217,180,92,.45), 0 4px 16px rgba(0,0,0,.5); overflow: hidden; }
  #portrait canvas { position: absolute; left: 50%; top: 50%; width: 104px; height: 104px; transform: translate(-50%, -50%) rotate(-45deg); }
  html body #vitals .nm { margin: 2px 0 5px 0; justify-content: flex-start; align-items: baseline; gap: 8px; letter-spacing: 0; }
  #vitals .nm .lv2 { font: 700 18px 'Segoe UI', system-ui, sans-serif; color: #fff; text-shadow: 0 1px 4px #000; }
  html body #vitals .nm span { font-weight: 600; font-size: 12.5px; opacity: .82; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  html body #vitals .vbar { border-radius: 3px; transform: skewX(-20deg); background: rgba(8,10,14,.66); box-shadow: 0 0 0 1px rgba(255,255,255,.2), 0 2px 8px rgba(0,0,0,.4); overflow: hidden; }
  html body #vitals .vbar .val { transform: skewX(20deg); font: 700 11.5px 'Segoe UI', system-ui, sans-serif; }
  html body #vitals .hp { height: 17px; }
  html body #vitals .hp .fill { background: linear-gradient(180deg, #a6e65c 0%, #63bd2b 48%, #3f8f1b 100%); }
  html body #vitals .es { height: 14px; width: 88%; margin: 5px 0 0 -7px; }
  html body #vitals .es .fill { background: linear-gradient(180deg, #6ec4ff 0%, #2b83e2 50%, #1c5cb4 100%); }
  html body #vitals .es .val { font-size: 10px; }
  html body #vitals .es.deny, html body #vitals .hp.deny { animation: esDeny2 .35s; }
  @keyframes esDeny2 { 0%,100% { transform: skewX(-20deg); } 25% { transform: translateX(-4px) skewX(-20deg); } 75% { transform: translateX(4px) skewX(-20deg); } }
  html body #lvbar { width: 80%; margin: 6px 0 0 -13px; }
  html body #lvbar .lv, html body #lvbar .txt { display: none; }
  html body #lvbar .xp { height: 4px; border-radius: 2px; transform: skewX(-20deg); }
  html body #lvbar .xp b { background: linear-gradient(90deg, #b98a2c, #ffe39a); }
  html body #lvbar .money { position: absolute; right: 2px; top: 5px; margin: 0; color: var(--gold2); font: 700 12.5px 'Segoe UI', system-ui, sans-serif; }
  html body #vitals #weaponchip { margin: 8px 0 0 -14px !important; background: none; border: 0; padding: 0; display: flex !important; gap: 6px; align-items: center; font: 600 11.5px 'Segoe UI', system-ui, sans-serif; }
  html body #weaponchip b, html body #weaponchip .esc { background: var(--ink); border: 1px solid rgba(217,180,92,.38); border-radius: 4px; padding: 2px 8px; margin: 0; }
  html body #vitals .hint { position: absolute; left: 104px; top: 132px; white-space: nowrap; }

  #minimap { position: fixed; right: 24px; top: 20px; width: 168px; height: 168px; z-index: 6; pointer-events: none; }
  #minimap .m { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; }
  #minimap::before { content: ''; position: absolute; inset: -5px; border-radius: 50%; border: 3px solid var(--gold); box-shadow: 0 0 0 1px rgba(0,0,0,.7), inset 0 0 0 2px rgba(10,12,16,.85), inset 0 0 14px rgba(0,0,0,.6), 0 4px 18px rgba(0,0,0,.5); z-index: 1; }
  #minimap i { position: absolute; z-index: 2; font: 700 12.5px Georgia, serif; color: #fff; background: #14171d; border: 1px solid var(--gold); width: 19px; height: 19px; border-radius: 50%; display: grid; place-items: center; transform: translate(-50%, -50%); }
  #bigmap { position: fixed; inset: 0; z-index: 35; display: none; place-items: center; background: rgba(6,8,12,.66); backdrop-filter: blur(5px); }
  #bigmap.on { display: grid; }
  #bigmap .b { position: relative; width: min(82vh, 92vw); height: min(82vh, 92vw); border: 2px solid var(--gold); box-shadow: 0 0 0 4px rgba(10,12,16,.9), 0 20px 60px rgba(0,0,0,.6); border-radius: 6px; overflow: hidden; }
  #bigmap canvas { width: 100%; height: 100%; }
  #bigmap h3 { position: absolute; left: 0; right: 0; top: 10px; margin: 0; text-align: center; font: 700 20px Georgia, serif; color: var(--gold2); text-shadow: 0 2px 6px #000; pointer-events: none; }

  html body:not(.touch) #qtrack { right: 20px; top: 214px; transform: none; width: 262px; font-family: 'Segoe UI', system-ui, sans-serif; }
  html body #qtrack .q { position: relative; background: linear-gradient(100deg, rgba(16,18,24,.88), rgba(16,18,24,.62)); border: 1px solid rgba(217,180,92,.42); border-radius: 5px; padding: 9px 12px 10px 38px; box-shadow: 0 4px 16px rgba(0,0,0,.35); }
  html body #qtrack .q::before { content: ''; position: absolute; left: 13px; top: 14px; width: 9px; height: 9px; transform: rotate(45deg); background: linear-gradient(135deg, #ffe9a6, #c78b22); box-shadow: 0 0 0 2px #17191f, 0 0 0 3px var(--gold), 0 0 10px rgba(255,205,90,.6); }
  html body #qtrack .t { color: var(--gold2); font-size: 13.5px; }
  html body #qtrack .o { padding-left: 0; } html body #qtrack .tip { padding-left: 12px; } html body #qtrack .ready { padding-left: 0; }
  html body #qtrack .hd { background: none; padding: 0 2px 2px; color: #e8e2d2; opacity: .8; font-size: 12px; }

  html body:not(.touch) #powerbar { gap: 9px; bottom: 22px; }
  html body:not(.touch) #powerbar .slot { width: 64px; height: 64px; }
  html body #powerbar .slot { border-radius: 4px; background: linear-gradient(180deg, rgba(30,33,41,.92), rgba(10,11,15,.94)); border: 1px solid rgba(214,220,232,.42); box-shadow: 0 0 0 2px rgba(8,9,12,.75), 0 6px 16px rgba(0,0,0,.45), inset 0 0 14px rgba(0,0,0,.7); }
  html body #powerbar .slot.ready { border-color: rgba(233,226,206,.72); }
  html body #powerbar .slot::after { content: ''; position: absolute; inset: 2px; border: 1px solid rgba(255,255,255,.08); border-radius: 2px; pointer-events: none; }
  html body #powerbar .slot .pic { width: 100%; height: 100%; display: block; filter: drop-shadow(0 0 5px var(--gl)); }
  html body #powerbar .slot .emo { font-size: 30px; filter: drop-shadow(0 0 7px var(--gl)); }
  html body #powerbar .slot .key { left: 6px; top: 3px; font: 700 13px 'Segoe UI', system-ui, sans-serif; color: #fff; text-shadow: 0 0 4px #000, 0 1px 2px #000; z-index: 2; }
  html body #powerbar .slot .nm { display: none; }
  html body #powerbar .slot .t { font-size: 19px; z-index: 2; }
  html body #powerbar .slot:not(.ready):not(.pu) .pic { opacity: .5; }
  html body #powerbar .slot.fire:not(.lightning):not(.wind) { transform: none; }
  html body #powerbar .slot.cast { transform: translateY(-4px) scale(1.07) !important; border-color: #fff; box-shadow: 0 0 0 2px rgba(8,9,12,.75), 0 0 22px rgba(255,220,150,.65); }
  html body #powerbar .slot.pu { margin-left: 8px; border-color: rgba(217,180,92,.7); background: linear-gradient(180deg, rgba(40,33,18,.92), rgba(14,11,6,.94)); }
  html body:not(.touch) #powerel { bottom: 96px; }
  html body #powerel { background: none; font: 600 12.5px 'Segoe UI', system-ui, sans-serif; color: #efe7d2; text-shadow: 0 1px 4px #000, 0 0 3px #000; }
  #sktree .ic .pic { width: 40px; height: 40px; border-radius: 4px; background: #0d0f14; } #sktree .ic .emo { font-size: 26px; } #pwnew .big .pic { width: 84px; height: 84px; border-radius: 6px; }
  html body #crosshair { width: 5px; height: 5px; background: rgba(255,255,255,.9); }

  html body #keyhint { left: 22px; bottom: 20px; background: none; border: 0; padding: 0; opacity: .95; font: 500 12.5px/1 'Segoe UI', system-ui, sans-serif; color: #f2efe6; text-shadow: 0 1px 3px #000, 0 0 2px #000; }
  html body #keyhint div { display: flex; align-items: center; gap: 9px; margin-top: 6px; }
  html body #keyhint kbd { min-width: 19px; box-sizing: border-box; text-align: center; padding: 4px 5px; border-radius: 3px; background: rgba(13,15,20,.82); border: 1px solid rgba(232,226,210,.5); font: 700 10.5px/1 'Segoe UI', system-ui, sans-serif; text-shadow: none; }
  html body:not(.touch) #bagbar { left: 22px; bottom: 190px; }
  html body #bagbar .it { border-radius: 4px; background: var(--ink); border-color: rgba(217,180,92,.45); }
  html body:not(.touch) #edbtn { left: auto; right: 20px; bottom: 50px; }
  html body #edbtn { border-radius: 4px; background: var(--ink); opacity: .7; }
  html body #perf { top: 160px; }
  body.touch #minimap { width: 88px; height: 88px; right: auto; left: calc(50% + 40px); top: 12px; } body.touch #minimap i { display: none; }
  @media (orientation: portrait) { body.touch #minimap { left: auto; right: 74px; top: 14px; } }
  body.touch #edbtn { display: none; } body.touch #qtrack .tip { display: none; } html body.touch #qtrack { width: 190px; top: 118px; }
  body.touch #vitals { transform: scale(.82); transform-origin: 0 0; }
  /* janela baixa: tudo um pouco menor */
  @media (max-height: 640px) {
    body:not(.touch) #minimap { width: 112px; height: 112px; } body:not(.touch) #minimap i { width: 15px; height: 15px; font-size: 10px; }
    html body:not(.touch) #qtrack { top: 150px; width: 220px; } html body:not(.touch) #qtrack .tip { display: none; }
    html body:not(.touch) #powerbar .slot { width: 50px; height: 50px; } html body:not(.touch) #powerbar { bottom: 12px; gap: 6px; } html body:not(.touch) #powerel { bottom: 70px; }
    html body:not(.touch) #vitals { transform: scale(.85); transform-origin: 0 0; } html body:not(.touch) #keyhint { transform: scale(.85); transform-origin: 0 100%; }
  }
  * { scrollbar-color: rgba(217,180,92,.5) transparent; scrollbar-width: thin; }
  body.cs-nohud #minimap, body.cs-nohud #keyhint { display: none; }
`;

const M = 1260, HALF = M / 2; // o mapa cobre M × M metros em volta do centro (1 m = 1 pixel)

export function createHudTheme({ renderer, keybinds, getPos, getFacing, getMarks, village, mapObjects, trees = [] }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const settings = { minimap: true, zoom: 1.35 };

  // ---------- retrato: a cabeça do personagem desenhada uma vez ----------
  const box = document.createElement('div'); box.id = 'portrait';
  const pc = document.createElement('canvas'); pc.width = pc.height = 208; box.append(pc);
  const vit = document.getElementById('vitals'); vit?.prepend(box);
  function setCharacter(c, s) {
    const nm = vit?.querySelector('.nm span'); if (nm && c?.name) nm.textContent = c.name;
    if (!c) return;
    const S = 416, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 5), m = buildModel(); applyCharacterLook(m, c, s);
    const key = new THREE.DirectionalLight(0xfff0dc, 3.2), rim = new THREE.DirectionalLight(0x9cc4ff, 2.4); key.position.set(-1, 1.2, 2); rim.position.set(2, 1, -1.4);
    scene.add(new THREE.HemisphereLight(0xe6eefc, 0x6a5a50, 1.7), key, rim, m.root); m.torso.rotation.y = 0.32; m.root.updateMatrixWorld(true);
    cam.position.set(0, 1.72, 1.33); cam.lookAt(0, 1.695, 0);
    const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear;
    const px = new Float32Array(S * S * 4), im = new ImageData(S, S);
    try { renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, px); }
    finally { renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; rt.dispose(); }
    const f = (v) => 255 * Math.pow(Math.min(1, v / (v * 0.32 + 0.72)), 1 / 2.2);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = (x + (S - 1 - y) * S) * 4, b = (x + y * S) * 4; im.data[b] = f(Math.max(0, px[a])); im.data[b + 1] = f(Math.max(0, px[a + 1])); im.data[b + 2] = f(Math.max(0, px[a + 2])); im.data[b + 3] = Math.min(1, px[a + 3]) * 255; }
    const t = document.createElement('canvas'); t.width = t.height = S; t.getContext('2d').putImageData(im, 0, 0);
    const g = pc.getContext('2d'); g.clearRect(0, 0, 208, 208); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, 208, 208);
    undress(m); for (const k of Object.values(m.mats)) k.dispose(); m.head.userData.hairMat?.dispose(); // as geometrias são compartilhadas
  }

  // ---------- mapa (desenhado uma vez; refeito quando os objetos do mapa mudam) ----------
  const base = document.createElement('canvas'); base.width = base.height = M;
  let drawn = null;
  function drawBase() {
    drawn = mapObjects?.data;
    const g = base.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#56733c'; g.fillRect(0, 0, M, M);
    let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) { g.fillStyle = ['rgba(76,104,52,.5)', 'rgba(110,132,72,.4)', 'rgba(108,104,160,.28)'][i % 3]; g.beginPath(); g.ellipse(r() * M, r() * M, 6 + r() * 26, 4 + r() * 14, r() * 3, 0, 7); g.fill(); }
    g.setTransform(1, 0, 0, 1, HALF, HALF);
    for (const l of LAKES) { g.fillStyle = '#c9b98a'; g.beginPath(); g.arc(l.x, l.z, l.r * 1.06, 0, 7); g.fill(); g.fillStyle = '#3f86ad'; g.beginPath(); g.arc(l.x, l.z, l.r * 0.98, 0, 7); g.fill(); }
    g.lineCap = 'round'; g.strokeStyle = '#b59a6c';
    for (const q of village.clearSegs) { g.lineWidth = q.halfWidth * 2 + 0.6; g.beginPath(); g.moveTo(q.ax, q.az); g.lineTo(q.bx, q.bz); g.stroke(); }
    g.fillStyle = '#b8a27a'; g.beginPath(); g.arc(village.nav.cx, village.nav.cz, village.nav.plaza, 0, 7); g.fill();
    const rect = (x, z, w, d, ry, c, e) => { g.save(); g.translate(x, z); g.rotate(-ry); g.fillStyle = c; g.fillRect(-w / 2, -d / 2, w, d); if (e) { g.strokeStyle = e; g.lineWidth = 0.8; g.strokeRect(-w / 2, -d / 2, w, d); } g.restore(); };
    for (const c of village.colliders) if (c.house) rect(c.x, c.z, c.hx * 2, c.hz * 2, c.rot || 0, '#8a4b35', '#4d2a1e');
    // montanhas (curvas de altura), mata, trilhas e bairros
    for (const m of MOUNTS) for (const [k, c] of [[0.95, '#6d7a45'], [0.74, '#82805a'], [0.52, '#968f78'], [0.3, '#aea99c'], [0.13, '#dcdad4']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, s = Math.sin(a), o = Math.cos(a), r = m.r * k * (1 + 0.12 * s * (3 - 4 * s * s) + 0.07 * o * (4 * o * o - 3) * s); g.lineTo(m.x + o * r, m.z + s * r); } g.fill(); }
    g.fillStyle = 'rgba(46,82,34,.55)'; for (const p of FOREST.parts) { g.beginPath(); g.ellipse(p.x, p.z, p.rx, p.rz, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#b59a6c'; g.lineJoin = 'round'; for (const T of TRAILS) { g.lineWidth = T.w + 0.6; g.beginPath(); for (const p of T.pts) g.lineTo(p[0], p[1]); g.stroke(); }
    CITY_ZONES.forEach((c, i) => { g.fillStyle = ['#3d4148', '#6f8f4a', '#6b5a48'][i] || '#3d4148'; g.fillRect(c.x0, c.z0, c.x1 - c.x0, c.z1 - c.z0); });
    const O = [...(drawn?.objects || [])].map((o) => [o, (o.y || 0) + (o.h || 0)]).sort((a, b) => a[1] - b[1]);
    for (const [o, top] of O) {
      if (/^peca-arv|^peca-arb/.test(o.look)) { g.fillStyle = '#3f6a2c'; g.beginPath(); g.arc(o.x, o.z, o.look === 'peca-arbusto' ? 1 : 2.6, 0, 7); g.fill(); continue; }
      if (/^peca-(?!arco|pedra)|^int-|vitrine|faixa|zebra|letreiro/.test(o.look) || Math.max(o.w, o.d) < 1.2) continue;
      const c = new THREE.Color(o.color || '#999'), k = top > 3 ? 1.1 : 1, col = o.look === 'asfalto' ? '#3d4148' : o.look === 'calcada' ? '#8b8d90' : o.look === 'vidro' ? '#5f7c93' : '#' + c.multiplyScalar(k).lerp(new THREE.Color('#8a8d92'), 0.35).getHexString();
      if (o.type === 'cylinder') { g.fillStyle = col; g.beginPath(); g.arc(o.x, o.z, o.w / 2, 0, 7); g.fill(); } else rect(o.x, o.z, o.w, o.d, ((o.ry || 0) * Math.PI) / 180, col, top > 5 ? 'rgba(20,24,30,.8)' : null);
    }
    g.fillStyle = '#3f6a2c'; for (const t of trees) { g.beginPath(); g.arc(t.x, t.z, 2.8, 0, 7); g.fill(); }
  }
  const mini = document.createElement('div'); mini.id = 'minimap';
  const mc = document.createElement('canvas'); mc.className = 'm'; mc.width = mc.height = 336; mini.append(mc);
  for (const [t, x, y] of [['N', 50, -3], ['L', 103, 50], ['S', 50, 103], ['O', -3, 50]]) { const e = document.createElement('i'); e.textContent = t; e.style.left = x + '%'; e.style.top = y + '%'; mini.append(e); }
  document.body.append(mini);
  const big = document.createElement('div'); big.id = 'bigmap'; big.innerHTML = '<div class="b"><canvas width="1100" height="1100"></canvas><h3>Mapa</h3></div>'; document.body.append(big);
  const bc = big.querySelector('canvas');
  big.addEventListener('mousedown', (e) => { if (e.target === big) toggle(false); });
  const toggle = (on = !big.classList.contains('on')) => { big.classList.toggle('on', on); if (on) { document.pointerLockElement && document.exitPointerLock?.(); paint(bc, 1.0, -22, 48, 3.4); } };
  keybinds.define('ui.map', { keys: ['KeyM'], label: 'Mapa', group: 'Interface' });
  keybinds.on('ui.map', (e) => { if (!e?.repeat) toggle(); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape') toggle(false); });

  const COL = { place: '#e9f1ff', unknown: '#7f8b9c', trial: '#ff9b3a', '!': '#ffd23a', '?': '#ffd23a', '💬': '#ffe9a0', goal: '#ffb020', player: '#58b8ff', foe: '#ff5a46' };
  function paint(cv, z, cx, cz, k) { // z: pixels por metro; k: tamanho dos sinais
    const g = cv.getContext('2d'), W = cv.width, p = getPos();
    if (drawn !== mapObjects?.data) drawBase();
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#4d6836'; g.fillRect(0, 0, W, W);
    g.setTransform(z, 0, 0, z, W / 2 - cx * z, W / 2 - cz * z); g.drawImage(base, -HALF, -HALF);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const R = W / 2 - 16, at = (x, y) => { let dx = (x - cx) * z, dy = (y - cz) * z; const d = Math.hypot(dx, dy), round = cv === mc; if (round && d > R) { dx *= R / d; dy *= R / d; } return [W / 2 + dx, W / 2 + dy, d > R]; };
    for (const m of getMarks()) {
      const [x, y, off] = at(m.x, m.z); if (m.kind === 'unknown' && cv === mc) continue; if (off && !(m.kind in { '!': 1, '?': 1, '💬': 1, goal: 1, player: 1 })) continue;
      g.fillStyle = COL[m.kind] || '#fff'; g.strokeStyle = '#14161b'; g.lineWidth = 2.4;
      if (m.kind === 'place' || m.kind === 'unknown' || m.kind === 'trial') { g.beginPath(); g.arc(x, y, 3.1 * k, 0, 7); g.fill(); g.stroke(); const t = m.kind === 'unknown' ? '?' : m.kind === 'trial' ? '⚑' : ''; if (t) { g.fillStyle = '#14161b'; g.font = `800 ${4.6 * k}px Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 0.3 * k); } if (m.name && cv !== mc) { g.font = '700 14px Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(16,20,28,.85)'; g.fillStyle = '#fff'; g.strokeText(m.name, x, y + 3.6 * k); g.fillText(m.name, x, y + 3.6 * k); } continue; }
      if (m.kind === 'player' || m.kind === 'foe') { g.beginPath(); g.arc(x, y, 2.6 * k, 0, 7); g.fill(); g.stroke(); continue; }
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); const s = 4.4 * k * (off ? 0.8 : 1); g.fillRect(-s, -s, s * 2, s * 2); g.strokeRect(-s, -s, s * 2, s * 2); g.restore();
      if (m.kind !== 'goal') { g.fillStyle = '#241a08'; g.font = `800 ${7.6 * k}px Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.kind === '💬' ? '…' : m.kind, x, y + 0.4 * k); }
    }
    const [x, y] = at(p.x, p.z); g.save(); g.translate(x, y); g.rotate(Math.PI - getFacing()); g.fillStyle = '#ffc93c'; g.strokeStyle = '#1b2430'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -5.4 * k); g.lineTo(3.8 * k, 4.4 * k); g.lineTo(0, 2.2 * k); g.lineTo(-3.8 * k, 4.4 * k); g.closePath(); g.fill(); g.stroke(); g.restore();
  }

  // ---------- lista de teclas ----------
  const hint = document.getElementById('keyhint');
  const drawHint = () => { if (hint) hint.innerHTML = [['ui.menu', 'Menu'], ['ui.guide', 'Teclas'], ['ui.map', 'Mapa'], ['ui.bag', 'Bolsa'], ['ui.closet', 'Roupas'], ['ui.bagPowers', 'Poderes'], ['ui.powers', 'Habilidades'], ['ui.attrs', 'Atributos']].map(([id, t]) => { const k = keybinds.keysOf(id)?.[0]; return k ? `<div><kbd>${keyName(k)}</kbd>${t}</div>` : ''; }).join(''); };
  drawHint(); onRemap(drawHint);

  let t = 9;
  return {
    settings, setCharacter, drawKeys: drawHint, toggleMap: toggle, get mapOpen() { return big.classList.contains('on'); },
    update(dt) {
      if ((t += dt) < 0.1) return; t = 0;
      const on = settings.minimap && options.ui.minimap; if ((mini.style.display !== 'none') !== on) mini.style.display = on ? '' : 'none';
      const p = getPos();
      if (big.classList.contains('on')) paint(bc, 1.0, -22, 48, 3.4); else if (on) paint(mc, settings.zoom * 2 * options.ui.mapZoom, p.x, p.z, 3);
    },
  };
}
