import * as THREE from 'three';
import { el, num, button, isolateKeys } from './form.js';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Aba Mapa do editor: objetos do cenário (map-builder.js) e pontos fixos onde as criaturas do
// catálogo nascem (e renascem).
//   • lista dos pontos (quantidade, raio, tempo de renascer, direção) — muda e salva sozinho;
//   • "Colocar no mapa": fecha o editor, mostra um fantasma no chão; clique coloca o ponto.
//     Rodinha gira a direção · botão direito arrastando gira a câmera · WASD anda · Esc termina.
//   • marcadores no mundo (só com o editor aberto ou colocando).
// Salva em assets/creatures/spawns.json no servidor.
// ---------------------------------------------------------------------------
const MAX_RAY = 900;

export function createMapTab(E) {
  const { creatures, api, say, camera, scene, player, tpc } = E;
  const page = el('div', { style: 'flex-direction:column;padding:14px 18px;overflow:auto' });
  let placing = null; // { id, facing }
  let saveTimer = 0, markersOn = false;

  // ---------- salvar ----------
  let spawns = () => creatures.spawns.spawns;
  async function saveNow(list) {
    try {
      const saved = await api.saveSpawns({ version: 1, spawns: list });
      creatures.setSpawns(saved);
      say('Pontos do mapa salvos ✓', 'ok');
    } catch (e) { say('Erro ao salvar os pontos: ' + e.message, 'err'); }
  }
  // edição nos campos: espera parar de mexer
  function saveSoon() { clearTimeout(saveTimer); say('Alterado...'); saveTimer = setTimeout(() => saveNow(working), 700); }
  let working = [];

  // ---------- lista ----------
  const nameOf = (id) => creatures.defs.get(id)?.name || `${id} (não existe mais)`;
  function render() {
    page.innerHTML = '';
    E.mapBuilder?.renderInto(page); // objetos do mapa (greybox e modelos): map-builder.js
    page.append(el('div', { style: 'font-weight:700;font-size:14px;margin:4px 0 8px' }, '📍 Pontos das criaturas'));
    working = JSON.parse(JSON.stringify(spawns()));
    const defs = [...creatures.defs.values()];
    const sel = el('select', { style: 'flex:0 0 auto;min-width:200px' }, defs.map((d) => el('option', { value: d.id }, d.name)));
    page.append(
      el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px' },
        el('b', { style: 'font-size:14px' }, 'Colocar no mapa:'), sel,
        button('📍 Colocar clicando no chão', () => sel.value && place(sel.value), 'go'),
        el('span', { style: 'flex:1' }),
        button('Renascer todas agora', () => { creatures.actions?.respawn(); say('Pontos renascidos.', 'ok'); }),
        button('Limpar invocadas', () => { creatures.actions?.clear(); say('Invocadas removidas.', 'ok'); })),
      el('div', { class: 'ed-note' }, defs.length ? 'Cada ponto mantém a quantidade de criaturas escolhida; quando uma morre, renasce ali depois do tempo. "Renascer" −1 usa o tempo da criatura.'
        : 'Crie uma criatura na aba Criaturas primeiro.'));
    if (!working.length) { page.append(el('div', { class: 'ed-empty' }, 'Nenhum ponto no mapa ainda.')); return; }
    const table = el('div', { style: 'display:grid;grid-template-columns:minmax(160px,1.4fr) 1fr 1fr 1fr 1fr 1fr auto;gap:6px 10px;align-items:center' });
    const head = ['Criatura', 'Quantidade', 'Raio (m)', 'Renascer (s)', 'Direção (°)', 'Posição', ''];
    head.forEach((h) => table.append(el('div', { class: 'ed-sub', style: 'font-weight:700' }, h)));
    working.forEach((sp, i) => {
      const deg = { v: Math.round(THREE.MathUtils.radToDeg(sp.facing)) };
      const cell = (row) => { const c = row.querySelector('.ed-ctl'); c.querySelector('input[type=range]')?.remove(); return c; };
      table.append(
        el('div', {}, el('b', {}, nameOf(sp.creature)), el('div', { class: 'ed-sub' }, sp.id)),
        cell(num(sp, 'count', '', { min: 1, max: 20, step: 1, onChange: saveSoon })),
        cell(num(sp, 'radius', '', { min: 0, max: 50, step: 0.5, onChange: saveSoon })),
        cell(num(sp, 'respawn', '', { min: -1, max: 3600, step: 1, onChange: saveSoon })),
        cell(num(deg, 'v', '', { min: -180, max: 180, step: 5, onChange: (v) => { sp.facing = THREE.MathUtils.degToRad(v); saveSoon(); } })),
        el('div', { class: 'ed-sub' }, `${sp.x.toFixed(1)}, ${sp.z.toFixed(1)}`),
        el('div', { style: 'display:flex;gap:4px' },
          E.MP ? null : button('Ir até lá', () => goTo(sp)),
          button('✕', () => { working.splice(i, 1); saveNow(working); }, 'bad')));
    });
    page.append(table);
  }
  creatures.hooks.onChange.push(() => { if (E.isOpen && page.classList.contains('on')) render(); rebuildMarkers(); });

  function goTo(sp) {
    // solo: leva o jogador para perto do ponto (multiplayer: o servidor manda na posição)
    player.position.set(sp.x + 4, terrainHeight(sp.x + 4, sp.z + 4) + 0.5, sp.z + 4);
    player.velocity?.set(0, 0, 0);
    E.close();
  }

  // ---------- marcadores no mundo ----------
  const markers = new THREE.Group();
  markers.visible = false;
  scene.add(markers);
  const ringGeo = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 6, 6).translate(0, 3, 0);
  const arrowGeo = new THREE.ConeGeometry(0.3, 0.8, 8).rotateX(Math.PI / 2).translate(0, 0.25, 1.3);
  const mat = (c, o = 0.75) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
  const ringMat = mat(0x6aff9a), beamMat = mat(0x6aff9a, 0.5), ghostMat = mat(0xffd040, 0.9);
  function label(text) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(10,16,22,.75)'; g.fillRect(0, 8, 256, 48);
    g.font = '600 26px system-ui, sans-serif'; g.fillStyle = '#d8ffe4'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text.slice(0, 18), 128, 32);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    s.scale.set(4, 1, 1);
    s.position.y = 6.6;
    s.renderOrder = 40;
    return s;
  }
  function marker(sp, m = ringMat) {
    const g = new THREE.Group();
    const r = Math.max(0.8, sp.count > 1 ? sp.radius : (creatures.defs.get(sp.creature)?.body.radius || 0.6) * 1.4);
    const ring = new THREE.Mesh(ringGeo, m); ring.scale.set(r, 1, r);
    g.add(ring, new THREE.Mesh(beamGeo, m === ringMat ? beamMat : m), new THREE.Mesh(arrowGeo, m));
    g.position.set(sp.x, terrainHeight(sp.x, sp.z) + 0.08, sp.z);
    g.rotation.y = sp.facing;
    return g;
  }
  function rebuildMarkers() {
    for (const c of [...markers.children]) { markers.remove(c); c.traverse((o) => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } }); }
    for (const sp of spawns()) {
      const m = marker(sp);
      m.add(label(nameOf(sp.creature) + (sp.count > 1 ? ` ×${sp.count}` : '')));
      markers.add(m);
    }
  }
  const showMarkers = (v) => { markersOn = v; markers.visible = v; };

  // ---------- colocar clicando no chão ----------
  const layer = el('div', { style: 'position:fixed;inset:0;z-index:65;cursor:crosshair;display:none' });
  const banner = el('div', { style: 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:66;background:rgba(12,18,26,.92);border:1px solid rgba(106,168,255,.5);border-radius:10px;padding:8px 14px;font:13px system-ui,sans-serif;color:#e6ebf2;display:none;text-align:center;pointer-events:auto' });
  document.body.append(layer, banner);
  isolateKeys(banner);
  let ghost = null, hover = null, dragging = null;
  const ray = new THREE.Raycaster();
  // raio da câmera até o chão (anda em passos e refina)
  function groundAt(cx, cy) {
    ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1), camera);
    const o = ray.ray.origin, d = ray.ray.direction, p = new THREE.Vector3();
    let prevT = 0;
    for (let t = 0.5; t < MAX_RAY; t += t < 60 ? 0.5 : 2) {
      p.copy(o).addScaledVector(d, t);
      if (p.y <= terrainHeight(p.x, p.z)) {
        let a = prevT, b = t;
        for (let i = 0; i < 20; i++) { const m = (a + b) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= terrainHeight(p.x, p.z)) b = m; else a = m; }
        p.copy(o).addScaledVector(d, b);
        return p;
      }
      prevT = t;
    }
    return null;
  }
  function place(id) {
    if (!creatures.defs.has(id)) { say('Salve a criatura antes de colocar no mapa.', 'err'); return; }
    placing = { id, facing: tpc ? tpc.yaw : 0, n: 0 };
    E.hide();
    document.exitPointerLock?.();
    layer.style.display = 'block';
    banner.style.display = 'block';
    banner.innerHTML = '';
    banner.append(
      el('div', {}, el('b', {}, `📍 Colocando: ${creatures.defs.get(id).name}`)),
      el('div', { class: 'ed-sub', style: 'opacity:.75;margin:3px 0 6px' }, 'Clique no chão para colocar · Rodinha: girar · Botão direito: câmera · WASD: andar'),
      el('div', { style: 'display:flex;gap:6px;justify-content:center' },
        el('button', { style: btnCss('#3c8d4a'), onclick: () => stopPlacing(true) }, 'Terminar (Esc)'),
        el('button', { style: btnCss('#444'), onclick: () => stopPlacing(false) }, 'Terminar e voltar ao jogo')));
    ghost = marker({ x: 0, z: 0, facing: 0, count: 1, radius: 0, creature: id }, ghostMat);
    ghost.visible = false;
    scene.add(ghost);
    showMarkers(true);
  }
  const btnCss = (bg) => `cursor:pointer;border:0;border-radius:7px;padding:5px 10px;font:600 12px system-ui,sans-serif;color:#fff;background:${bg}`;
  function stopPlacing(back = true) {
    if (!placing) return;
    const n = placing.n;
    placing = null;
    layer.style.display = 'none';
    banner.style.display = 'none';
    if (ghost) { scene.remove(ghost); ghost = null; }
    if (n) say(`${n} ponto(s) colocado(s) ✓`, 'ok');
    if (back) { E.open(); E.select('map'); } else E.close();
  }
  layer.addEventListener('pointermove', (e) => {
    if (dragging) {
      tpc.yaw -= (e.clientX - dragging.x) * 0.005;
      tpc.pitch = THREE.MathUtils.clamp(tpc.pitch + (e.clientY - dragging.y) * 0.005, -0.35, 1.35);
      dragging = { x: e.clientX, y: e.clientY };
      return;
    }
    hover = groundAt(e.clientX, e.clientY);
    if (!ghost) return;
    ghost.visible = !!hover;
    if (hover) { ghost.position.set(hover.x, hover.y + 0.08, hover.z); ghost.rotation.y = placing.facing; }
  });
  layer.addEventListener('pointerdown', (e) => {
    if (e.button === 2) { dragging = { x: e.clientX, y: e.clientY }; return; }
    if (e.button !== 0 || !placing) return;
    const p = groundAt(e.clientX, e.clientY);
    if (!p) return;
    const list = JSON.parse(JSON.stringify(spawns()));
    let n = list.length + 1, id;
    const ids = new Set(list.map((s) => s.id));
    do { id = 's' + n++; } while (ids.has(id));
    list.push({ id, creature: placing.id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), facing: +placing.facing.toFixed(3), count: 1, radius: 3, respawn: -1 });
    placing.n++;
    saveNow(list);
  });
  addEventListener('pointerup', () => { dragging = null; });
  layer.addEventListener('contextmenu', (e) => e.preventDefault());
  layer.addEventListener('wheel', (e) => {
    if (!placing) return;
    placing.facing += Math.sign(e.deltaY) * 0.2;
    if (ghost) ghost.rotation.y = placing.facing;
  }, { passive: true });
  addEventListener('keydown', (e) => { if (placing && e.code === 'Escape') stopPlacing(true); });

  return {
    page,
    place,
    onShow() { render(); },
    onEditorOpen() { rebuildMarkers(); showMarkers(true); },
    onEditorClose() { if (!placing) showMarkers(false); },
  };
}
