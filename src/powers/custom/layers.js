import * as THREE from 'three';
import { powerMesh, powerMaterial, bindShader, defaultSide, GEO } from './shader.js';
import { swarmMesh } from './swarm.js';

// ---------------------------------------------------------------------------
// Camadas visuais dos poderes do editor (def.layers): formas com shader, enxames de luz e modelos 3D.
//   const L = createLayers(def, { scene, worldScene, camera, base })
//   const a = L.attach('active')           prende as camadas "active" a um corpo do poder (orbe, projétil...)
//   a.update(dt, { pos, size, dir, fade, grow })   todo quadro   ·   a.end()  some suave
//   L.spawn('impact' | 'event', pos, size, nome?)  camadas que nascem, crescem e somem sozinhas
//   L.update(dt) → quantas ainda estão na tela      L.clear()
// size = raio visual do poder (m): camadas com "grow" multiplicam por ele.
// ---------------------------------------------------------------------------
const RAD = Math.PI / 180;
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _o = new THREE.Vector3(), _a = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _y = new THREE.Vector3(0, 1, 0);

export function createLayers(def, { scene, worldScene = scene, camera = null, base = '' }) {
  const live = []; // peças na tela

  function makePiece(l, i) {
    const root = new THREE.Group();
    const own = !!(l.geo === 'model' && !l.useShader);
    const piece = { l, root, target: own ? worldScene : scene, copy: i, t: 0, k: 0, spin: new THREE.Vector3(), mesh: null, model: null, dead: false, mats: [] };
    if (l.geo === 'swarm') { piece.mesh = swarmMesh(l); root.add(piece.mesh); }
    else if (l.geo !== 'model') { piece.mesh = powerMesh(GEO[l.geo] || GEO.sphere, l.shader); root.add(piece.mesh); }
    else if (l.model) {
      import('./models.js').then(({ makeModel }) => makeModel(l, base, (m) => {
        if (piece.dead) return;
        piece.model = m;
        m.root.traverse((o) => {
          if (!o.isMesh) return;
          o.frustumCulled = false;
          if (l.useShader) {
            o.material = powerMaterial(l.shader); o.renderOrder = 6; o.castShadow = o.receiveShadow = false;
            Object.assign(o.userData, { fade: 1, grow: 1, seed: 0, sh: l.shader });
            bindShader(o); piece.mats.push(o);
          } else {
            const tint = new THREE.Color(l.tint);
            const paint = (mt) => { const c = mt.clone(); c.color?.multiply(tint); if (l.glow > 0 && c.emissive) { c.emissive.copy(tint); c.emissiveIntensity = l.glow; if (c.map) c.emissiveMap = c.map; } c.transparent = true; return c; };
            o.material = Array.isArray(o.material) ? o.material.map(paint) : paint(o.material);
            piece.mats.push(...[o.material].flat());
          }
        });
        root.add(m.root);
      }));
    }
    piece.target.add(root);
    live.push(piece);
    return piece;
  }

  // posiciona a peça: st = { pos, size, dir, fade, grow }, k = escala extra
  function place(p, dt, st, k, fade) {
    const { l, root } = p;
    p.t += dt;
    p.spin.x += l.spinX * RAD * dt; p.spin.y += l.spinY * RAD * dt; p.spin.z += l.spinZ * RAD * dt;
    const size = l.size * (l.grow ? st.size : 1) * k * (1 + l.pulse * Math.sin(p.t * l.pulseSpeed));
    // sentido: para onde o poder anda
    _q.identity();
    if (l.align && st.dir && st.dir.lengthSq() > 1e-6) _q.setFromUnitVectors(l.geo === 'column' || l.geo === 'cone' || l.geo === 'funnel' || l.geo === 'spike' ? _y : _z, _a.copy(st.dir).normalize());
    const g = l.grow ? st.size : 1;
    _o.set(l.ox * g, l.oy * g, l.oz * g);
    if (l.orbitR > 0 || l.copies > 1) {
      const a = p.t * l.orbitSpeed * RAD + (p.copy / l.copies) * Math.PI * 2;
      _a.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(l.orbitR * g).applyAxisAngle(_z, l.orbitTilt * RAD);
      _o.add(_a);
    }
    root.position.copy(st.pos).add(_o.applyQuaternion(_q));
    if (l.billboard && camera?.quaternion) { root.quaternion.copy(camera.quaternion); root.rotateZ(l.rz * RAD + p.spin.z); }
    else {
      root.quaternion.copy(_q).multiply(_q.setFromEuler(_e.set(l.rx * RAD, l.ry * RAD, l.rz * RAD)));
      root.quaternion.multiply(_q.setFromEuler(_e.set(p.spin.x, p.spin.y, p.spin.z)));
    }
    root.scale.set(Math.max(1e-4, l.sx * size), Math.max(1e-4, l.sy * size), Math.max(1e-4, l.sz * size));
    root.visible = fade > 0.002;
    if (p.mesh) { p.mesh.userData.fade = fade; p.mesh.userData.grow = st.grow ?? 1; }
    for (const m of p.mats) { if (m.isMaterial) m.opacity = fade; else { m.userData.fade = fade; m.userData.grow = st.grow ?? 1; } }
    p.model?.update(dt);
  }
  function kill(p) {
    p.dead = true;
    p.target.remove(p.root);
    p.mesh?.userData.free?.();
    for (const m of p.mats) if (m.isMaterial) m.dispose();
    const i = live.indexOf(p);
    if (i >= 0) live.splice(i, 1);
  }

  function attach(when) {
    const list = def.layers.filter((l) => l.on && l.when === when);
    const pieces = list.flatMap((l) => Array.from({ length: l.copies }, (_, i) => makePiece(l, i)));
    const last = { pos: new THREE.Vector3(), size: 1, dir: new THREE.Vector3(), fade: 1, grow: 1 };
    let ended = false, endT = 0;
    const h = {
      get ended() { return ended; },
      update(dt, st) {
        last.pos.copy(st.pos); last.size = st.size ?? 1; last.fade = st.fade ?? 1; last.grow = st.grow ?? 1; if (st.dir) last.dir.copy(st.dir);
        for (const p of pieces) place(p, dt, last, 1, Math.min(1, p.l.fadeIn > 0 ? (p.t + dt) / p.l.fadeIn : 1) * last.fade);
      },
      end() { if (ended) return; ended = true; if (pieces.length) tails.push(h); },
      tail(dt) {
        endT += dt;
        for (let i = pieces.length - 1; i >= 0; i--) {
          const p = pieces[i], k = p.l.fadeOut > 0 ? 1 - endT / p.l.fadeOut : 0;
          if (k <= 0) { kill(p); pieces.splice(i, 1); } else place(p, dt, last, 1, k * last.fade);
        }
        return pieces.length > 0;
      },
    };
    // o material de cada camada já nasce invisível até o primeiro update
    for (const p of pieces) p.root.visible = false;
    return h;
  }
  const tails = [], shots = [];
  function spawn(when, pos, size = 1, name = '', dir = null) {
    for (const l of def.layers) {
      if (!l.on || (name ? l.name !== name : l.when !== when)) continue;
      for (let i = 0; i < l.copies; i++) shots.push({ p: makePiece(l, i), st: { pos: pos.clone(), size, dir: dir?.clone() || null, grow: 1 } });
    }
  }
  return {
    attach, spawn,
    get count() { return live.length; },
    update(dt) {
      for (let i = tails.length - 1; i >= 0; i--) if (!tails[i].tail(dt)) tails.splice(i, 1);
      for (let i = shots.length - 1; i >= 0; i--) {
        const { p, st } = shots[i], l = p.l, t = p.t + dt, k = Math.min(1, t / l.life);
        if (k >= 1) { kill(p); shots.splice(i, 1); continue; }
        const fade = Math.min(1, l.fadeIn > 0 ? t / l.fadeIn : 1) * Math.min(1, l.fadeOut > 0 ? (l.life - t) / l.fadeOut : 1);
        place(p, dt, st, l.from + (l.to - l.from) * (1 - (1 - k) * (1 - k)), fade);
      }
      return live.length;
    },
    clear() { for (const p of [...live]) kill(p); tails.length = shots.length = 0; },
  };
}
export { defaultSide };
