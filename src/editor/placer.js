import * as THREE from 'three';
import { el, isolateKeys } from './form.js';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// "Colocar clicando no chão" do editor (mesmo jeito dos pontos das criaturas, aba Mapa):
// fecha o editor, mostra um fantasma no chão e o clique escolhe o ponto.
//   Rodinha: gira a direção · botão direito arrastando: gira a câmera · WASD: anda · Esc: cancela
//
//   const placer = createPlacer(E)
//   placer.start({ label, radius, facing, onPlace({ x, z, facing }), back: () => volta ao editor })
// ---------------------------------------------------------------------------
const MAX_RAY = 900;

export function createPlacer(E) {
  const { camera, scene, tpc } = E;
  const ringGeo = new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 6, 6).translate(0, 3, 0);
  const arrowGeo = new THREE.ConeGeometry(0.3, 0.8, 8).rotateX(Math.PI / 2).translate(0, 0.25, 1.3);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });

  const layer = el('div', { style: 'position:fixed;inset:0;z-index:65;cursor:crosshair;display:none' });
  const banner = el('div', { style: 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:66;background:rgba(12,18,26,.92);border:1px solid rgba(106,168,255,.5);border-radius:10px;padding:8px 14px;font:13px system-ui,sans-serif;color:#e6ebf2;display:none;text-align:center;pointer-events:auto' });
  document.body.append(layer, banner);
  isolateKeys(banner);

  let cur = null, ghost = null, dragging = null;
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

  const btnCss = 'cursor:pointer;border:0;border-radius:7px;padding:5px 10px;font:600 12px system-ui,sans-serif;color:#fff;background:#444';
  function start(opts) {
    stop(false);
    cur = { facing: opts.facing ?? (tpc ? tpc.yaw : 0), ...opts };
    E.hide();
    document.exitPointerLock?.();
    layer.style.display = 'block';
    banner.style.display = 'block';
    banner.innerHTML = '';
    banner.append(
      el('div', {}, el('b', {}, `📍 Colocando: ${opts.label}`)),
      el('div', { class: 'ed-sub', style: 'opacity:.75;margin:3px 0 6px' }, 'Clique no chão para escolher · Rodinha: girar · Botão direito: câmera · WASD: andar'),
      el('button', { style: btnCss, onclick: () => stop(true) }, 'Cancelar (Esc)'));
    ghost = new THREE.Group();
    const r = Math.max(0.8, opts.radius || 0.8);
    const ring = new THREE.Mesh(ringGeo, mat); ring.scale.set(r, 1, r);
    ghost.add(ring, new THREE.Mesh(beamGeo, mat), new THREE.Mesh(arrowGeo, mat));
    ghost.visible = false;
    scene.add(ghost);
  }
  function stop(back) {
    if (!cur) return;
    const c = cur;
    cur = null;
    layer.style.display = 'none';
    banner.style.display = 'none';
    if (ghost) { scene.remove(ghost); ghost = null; }
    if (back) c.back?.();
  }

  layer.addEventListener('pointermove', (e) => {
    if (dragging) {
      tpc.yaw -= (e.clientX - dragging.x) * 0.005;
      tpc.pitch = THREE.MathUtils.clamp(tpc.pitch + (e.clientY - dragging.y) * 0.005, -0.35, 1.35);
      dragging = { x: e.clientX, y: e.clientY };
      return;
    }
    const p = groundAt(e.clientX, e.clientY);
    if (!ghost) return;
    ghost.visible = !!p;
    if (p) { ghost.position.set(p.x, p.y + 0.08, p.z); ghost.rotation.y = cur.facing; }
  });
  layer.addEventListener('pointerdown', (e) => {
    if (e.button === 2) { dragging = { x: e.clientX, y: e.clientY }; return; }
    if (e.button !== 0 || !cur) return;
    const p = groundAt(e.clientX, e.clientY);
    if (!p) return;
    const c = cur;
    c.onPlace({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), facing: +c.facing.toFixed(3) });
    stop(true);
  });
  addEventListener('pointerup', () => { dragging = null; });
  layer.addEventListener('contextmenu', (e) => e.preventDefault());
  layer.addEventListener('wheel', (e) => {
    if (!cur) return;
    cur.facing += Math.sign(e.deltaY) * 0.2;
    if (ghost) ghost.rotation.y = cur.facing;
  }, { passive: true });
  addEventListener('keydown', (e) => { if (cur && e.code === 'Escape') stop(true); });

  return { start, stop, get active() { return !!cur; } };
}
