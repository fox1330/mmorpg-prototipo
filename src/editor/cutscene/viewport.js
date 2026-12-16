import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { el } from '../form.js';
import { terrainHeight } from '../../terrain.js';
import { TRACKS } from '../../cutscene/defaults.js';

// ---------------------------------------------------------------------------
// A parte 3D do editor de cutscenes: câmera livre, setas de mover/girar, caminhos e cliques no mundo.
//   const vp = createViewport(E, X)
//   vp.start() · vp.stop() · vp.update() a cada quadro · vp.dirty() (algo mudou: refaz os caminhos)
//   vp.setMode('translate' | 'rotate') · vp.place(rótulo, fn(ponto)) · vp.pose() → { pos, yaw, pitch, fov }
//   vp.setCam(true)  vê pela câmera da cena (o quadro mostra exatamente o que aparece no jogo)
// X.target() → { pos, rot, set(pos), setRot(yaw, pitch, roll) } | null   o que as setas mexem
// ---------------------------------------------------------------------------
const FREE_FOV = 55;

export function createViewport(E, X) {
  const { camera, scene, tpc } = E, rt = E.cutscenes.rt;
  const layer = el('div', { class: 'cs-keep', style: 'position:fixed;inset:0;z-index:65;display:none' });
  const frameEl = el('div', { class: 'cs-keep', style: 'position:fixed;z-index:61;display:none;pointer-events:none;box-shadow:0 0 0 9999px rgba(4,7,11,.72);outline:1px solid rgba(255,255,255,.35)' });
  const tip = el('div', { class: 'cs-keep', style: 'position:fixed;z-index:68;display:none;transform:translateX(-50%);background:rgba(12,18,26,.95);border:1px solid #ffd76a;border-radius:8px;padding:7px 14px;font:600 13px system-ui,sans-serif;color:#fff;pointer-events:none' });
  document.body.append(frameEl, layer, tip);
  let on = false, cam = false, placing = null, rect = { x: 0, y: 0, w: 100, h: 100 }, camDrag = null, needLines = true, lineT = 0;

  // ---------- câmera livre ----------
  const fc = {
    pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 10, fov: FREE_FOV, keys: new Set(), rmb: false,
    dir() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); },
    move(x, y, z) {
      const f = this.dir(), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), u = new THREE.Vector3().crossVectors(r, f).normalize();
      this.pos.addScaledVector(r, x).addScaledVector(u, y).addScaledVector(f, z);
    },
    update(dt) {
      if (cam) return; // a câmera da cena entra depois (cutscenes.camera)
      const k = (c) => (this.keys.has(c) ? 1 : 0), fly = this.rmb;
      const fwd = fly ? k('KeyW') - k('KeyS') : 0, side = fly ? k('KeyD') - k('KeyA') : 0, up = fly ? k('KeyE') + k('Space') - k('KeyQ') : 0;
      const sp = this.speed * (k('ShiftLeft') || k('ShiftRight') ? 4 : 1) * Math.max(dt, 1 / 240);
      if (fwd || side) this.move(side * sp, 0, fwd * sp);
      this.pos.y += up * sp;
      this.pos.y = Math.max(this.pos.y, terrainHeight(this.pos.x, this.pos.z) + 0.15);
      camera.position.copy(this.pos);
      camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      if (camera.fov !== this.fov) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
      camera.updateMatrixWorld();
    },
    from() { // começa de onde a imagem está
      this.pos.copy(camera.position);
      const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      this.yaw = e.y; this.pitch = THREE.MathUtils.clamp(e.x, -1.55, 1.55);
    },
  };
  function setCam(v) {
    if (cam === v) return;
    if (cam) { fc.from(); fc.fov = camera.fov; }
    cam = v;
    E.cutscenes.edit.setPreview(v, { frame: rect });
    if (!v) { camera.fov = fc.fov; applyRect(); }
    frameEl.style.display = v ? 'block' : 'none';
    X.viewChanged?.();
  }

  // ---------- quadro: a imagem do jogo cabe na área livre entre os painéis ----------
  function applyRect() {
    const a = X.area(), W = innerWidth, H = innerHeight, A = W / H;
    const w = Math.max(40, Math.min(a.w, a.h * A)), h = w / A;
    rect = { x: a.x + (a.w - w) / 2, y: a.y + (a.h - h) / 2, w, h };
    if (!on) return;
    camera.setViewOffset(rect.w, rect.h, -rect.x, -rect.y, W, H);
    Object.assign(frameEl.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
    if (cam) E.cutscenes.overlay.frame(rect);
    tip.style.left = a.x + a.w / 2 + 'px'; tip.style.top = a.y + 12 + 'px';
  }
  addEventListener('resize', () => setTimeout(applyRect, 0));

  // ---------- raios ----------
  const ray = new THREE.Raycaster();
  const aim = (e) => ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  function groundAt(e) {
    aim(e);
    const o = ray.ray.origin, d = ray.ray.direction, p = new THREE.Vector3();
    let a = 0;
    for (let t = 0.3; t < 900; t += t < 60 ? 0.4 : 2) {
      p.copy(o).addScaledVector(d, t);
      if (p.y <= terrainHeight(p.x, p.z)) {
        let b = t;
        for (let i = 0; i < 20; i++) { const m = (a + b) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= terrainHeight(p.x, p.z)) b = m; else a = m; }
        return p.copy(o).addScaledVector(d, b);
      }
      a = t;
    }
    return null;
  }
  function actorAt(e) {
    aim(e);
    const objs = [...rt.actors.values()].filter((a) => a.visible && a.def.kind !== 'point').map((a) => a.group);
    for (const h of ray.intersectObjects([...objs, ...marks.values()], true)) {
      for (let o = h.object; o; o = o.parent) if (o.userData.cutActor) return o.userData.cutActor;
    }
    return null;
  }

  // ---------- setas ----------
  const handle = new THREE.Object3D();
  const gizmo = new TransformControls(camera, layer);
  gizmo.setSize(0.8);
  gizmo.setSpace('world');
  const helper = gizmo.getHelper();
  let dragging = false, gmode = 'translate';
  gizmo.addEventListener('dragging-changed', (e) => { dragging = e.value; if (!e.value) X.gizmoEnd?.(); });
  gizmo.addEventListener('objectChange', () => {
    const t = X.target();
    if (!t) return;
    if (gizmo.mode === 'translate') t.set(handle.position.clone());
    else { const e = new THREE.Euler().setFromQuaternion(handle.quaternion, 'YXZ'); t.setRot?.(THREE.MathUtils.radToDeg(e.y), THREE.MathUtils.radToDeg(e.x), THREE.MathUtils.radToDeg(e.z)); }
  });
  function syncGizmo() {
    const t = on && !cam && !rt.playing && !placing ? X.target() : null;
    if (!t || (gmode === 'rotate' && !t.setRot)) { if (gizmo.object && !dragging) gizmo.detach(); helper.visible = false; return; }
    helper.visible = true;
    if (!dragging) {
      handle.position.copy(t.pos);
      if (gmode === 'rotate') handle.rotation.set(...(t.rot || [0, 0, 0]), 'YXZ'); else handle.rotation.set(0, 0, 0);
    }
    if (gizmo.mode !== gmode) gizmo.setMode(gmode);
    const yawOnly = gmode === 'rotate' && t.yawOnly;
    gizmo.showX = gizmo.showZ = !yawOnly; gizmo.showY = true;
    if (gizmo.object !== handle) gizmo.attach(handle);
  }

  // ---------- caminhos e marcas ----------
  const helpers = new THREE.Group();
  helpers.name = 'cutscene-editor';
  const marks = new Map(); // ator invisível → marca
  const paths = new THREE.Group(), spots = new THREE.Group();
  helpers.add(paths, spots);
  const ballGeo = new THREE.SphereGeometry(1, 12, 8), octGeo = new THREE.OctahedronGeometry(0.35);
  const box = new THREE.BoxHelper(new THREE.Object3D(), 0x6aa8ff);
  box.material.depthTest = false; box.visible = false;
  // a marca da câmera: um cone de visão simples
  const camMark = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([[0, 0, 0], [-0.5, 0.3, -0.9], [0, 0, 0], [0.5, 0.3, -0.9], [0, 0, 0], [-0.5, -0.3, -0.9], [0, 0, 0], [0.5, -0.3, -0.9], [-0.5, 0.3, -0.9], [0.5, 0.3, -0.9], [0.5, 0.3, -0.9], [0.5, -0.3, -0.9], [0.5, -0.3, -0.9], [-0.5, -0.3, -0.9], [-0.5, -0.3, -0.9], [-0.5, 0.3, -0.9], [-0.2, 0.32, -0.9], [0, 0.6, -0.9], [0, 0.6, -0.9], [0.2, 0.32, -0.9]].map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color: 0x8fc3ff }));
  helpers.add(camMark);
  const free = (g) => { for (const c of [...g.children]) { g.remove(c); if (c.geometry !== ballGeo) c.geometry?.dispose(); c.material?.dispose(); } };
  function rebuildLines() {
    needLines = false;
    free(paths); free(spots);
    const s = X.scene();
    for (const tr of s.tracks) {
      if (!TRACKS[tr.type].path || !tr.keys.length) continue;
      const d = tr.type === 'move' ? s.actors.find((a) => a.id === tr.actor) : null;
      if (tr.type === 'move' && !d) continue;
      const at = (t) => (d ? rt.actorPos(d, t, new THREE.Vector3(), tr) : rt.cameraAt(t, tr)?.pos);
      const sel = X.trackSel() === tr.id, col = new THREE.Color(TRACKS[tr.type].color);
      const t0 = tr.keys[0].t, t1 = tr.keys[tr.keys.length - 1].t, n = Math.min(400, Math.max(2, Math.ceil((t1 - t0) * 16), tr.keys.length * 8));
      const pts = [];
      for (let i = 0; i <= n && t1 > t0; i++) { const p = at(t0 + (t1 - t0) * i / n); if (p) pts.push(d ? p.setY(p.y + 0.08) : p); }
      if (pts.length > 1) paths.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: sel ? 1 : 0.45, depthTest: false })));
      for (const k of tr.keys) {
        const p = at(k.t);
        if (!p) continue;
        const m = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: X.sel.has(k.id) ? 0xffffff : col, transparent: true, opacity: 0.95, depthTest: false }));
        m.position.copy(p); m.userData.key = [k, tr]; m.renderOrder = 50;
        spots.add(m);
      }
    }
  }
  function updateMarks() {
    const s = X.scene();
    const want = new Set(s.actors.filter((a) => a.kind === 'point').map((a) => a.id));
    for (const [id, m] of marks) if (!want.has(id)) { helpers.remove(m); m.material.dispose(); marks.delete(id); }
    for (const id of want) {
      let m = marks.get(id);
      if (!m) { m = new THREE.Mesh(octGeo, new THREE.MeshBasicMaterial({ color: 0xffd76a, wireframe: true, depthTest: false })); m.userData.cutActor = id; marks.set(id, m); helpers.add(m); }
      const a = rt.actors.get(id);
      if (a) m.position.copy(a.body.position);
    }
    const sa = !cam && !rt.playing && X.actorSel() ? rt.actors.get(X.actorSel()) : null;
    box.visible = !!sa && sa.def.kind !== 'point' && sa.visible;
    if (box.visible) { box.setFromObject(sa.group); }
    const c = rt.hasCamera && !cam ? rt.cameraAt(rt.t) : null;
    camMark.visible = !!c && c.pos.distanceTo(camera.position) > 1.5;
    if (c) { camMark.position.copy(c.pos); camMark.quaternion.copy(c.q); }
    for (const m of spots.children) m.scale.setScalar(Math.max(0.03, camera.position.distanceTo(m.position) * 0.011)); // sempre do mesmo tamanho na tela
    helpers.visible = !cam && !X.clean();
  }
  // fantasma de colocar
  const ghost = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 4).rotateX(Math.PI).translate(0, 0.7, 0), new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.85 }));
  ghost.visible = false;

  function place(label, fn) {
    placing = fn;
    setCam(false);
    tip.textContent = `📍 ${label}: clique no chão (Esc cancela)`;
    tip.style.display = 'block'; layer.style.cursor = 'crosshair';
  }
  function stopPlacing() { placing = null; ghost.visible = false; tip.style.display = 'none'; layer.style.cursor = ''; }

  // ---------- mouse ----------
  layer.addEventListener('pointermove', (e) => {
    if (camDrag) {
      const dx = e.clientX - camDrag.x, dy = e.clientY - camDrag.y;
      if (cam && (dx || dy)) setCam(false); // mexeu: sai da câmera da cena a partir do mesmo lugar
      if (camDrag.look) { fc.yaw -= dx * 0.004; fc.pitch = THREE.MathUtils.clamp(fc.pitch - dy * 0.004, -1.55, 1.55); } else fc.move(-dx * 0.012, dy * 0.012, 0);
      camDrag.x = e.clientX; camDrag.y = e.clientY;
      return;
    }
    if (placing) { const p = groundAt(e); ghost.visible = !!p; if (p) ghost.position.copy(p); }
  });
  layer.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    document.activeElement?.blur?.();
    if (e.button === 2 || e.button === 1) { e.preventDefault(); camDrag = { x: e.clientX, y: e.clientY, look: e.button === 2 }; fc.rmb = e.button === 2; return; }
    if (e.button !== 0) return;
    if (placing) { const p = groundAt(e); if (p) { const f = placing; stopPlacing(); f(p); } return; }
    if (dragging || gizmo.axis) return;
    if (cam) return;
    aim(e);
    const h = ray.intersectObjects(spots.children, false)[0];
    if (h && !X.clean()) { const [k, tr] = h.object.userData.key; X.pick(new Set([k.id]), tr); X.clicked(k, tr); return; }
    X.pickActor(actorAt(e));
  });
  layer.addEventListener('mousedown', (e) => e.stopPropagation());
  layer.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerup', () => { camDrag = null; fc.rmb = false; });
  layer.addEventListener('wheel', (e) => {
    if (cam) { setCam(false); }
    if (fc.rmb) { fc.speed = THREE.MathUtils.clamp(fc.speed * (e.deltaY > 0 ? 1 / 1.2 : 1.2), 0.5, 200); X.say(`velocidade da câmera: ${fc.speed.toFixed(1)} m/s`); } else if (e.ctrlKey || e.altKey) { e.preventDefault(); fc.fov = THREE.MathUtils.clamp(fc.fov * (e.deltaY > 0 ? 1.06 : 1 / 1.06), 5, 120); X.say(`zoom: ${fc.fov.toFixed(0)}°`); } else fc.move(0, 0, (e.deltaY > 0 ? -1 : 1) * Math.max(0.6, fc.speed * 0.12));
  }, { passive: false });

  return {
    layer, fc, gizmo, setCam, place, stopPlacing, applyRect, groundAt,
    get cam() { return cam; }, get placing() { return !!placing; }, get rect() { return rect; }, get mode() { return gmode; },
    setMode(m) { gmode = m; },
    dirty() { needLines = true; },
    // a visão de agora, para virar keyframe de câmera
    pose() {
      const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      return { pos: camera.position.clone(), yaw: THREE.MathUtils.radToDeg(e.y), pitch: THREE.MathUtils.radToDeg(e.x), roll: cam ? THREE.MathUtils.radToDeg(e.z) : 0, fov: +camera.fov.toFixed(1) };
    },
    lookAt(c, r = 2) {
      setCam(false);
      fc.pos.copy(c).addScaledVector(fc.dir(), -r * 2.4);
      fc.pos.y = Math.max(fc.pos.y, terrainHeight(fc.pos.x, fc.pos.z) + 0.4);
      const d = c.clone().sub(fc.pos);
      fc.yaw = Math.atan2(-d.x, -d.z); fc.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    },
    start() {
      on = true; cam = false;
      fc.from(); fc.fov = FREE_FOV; fc.keys.clear(); fc.rmb = false;
      tpc.freeCam = fc;
      layer.style.display = 'block';
      scene.add(helpers, handle, helper, ghost, box);
      applyRect(); needLines = true;
    },
    stop() {
      if (!on) return;
      setCam(false); on = false;
      stopPlacing(); gizmo.detach();
      scene.remove(helpers, handle, helper, ghost, box);
      free(paths); free(spots);
      layer.style.display = 'none'; frameEl.style.display = 'none';
      if (tpc.freeCam === fc) tpc.freeCam = null;
      camera.clearViewOffset();
      camera.aspect = innerWidth / innerHeight; camera.fov = tpc.settings?.fov || 60; camera.updateProjectionMatrix();
      tpc.initialized = false;
    },
    update() {
      if (!on) return;
      const now = performance.now();
      if (needLines && now - lineT > 60) { lineT = now; rebuildLines(); }
      updateMarks(); syncGizmo();
    },
  };
}
