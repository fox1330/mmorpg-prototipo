import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Impacto de quem foi arremessado e bateu forte (parede ou chão), estilo mangá:
// clarão, raios de luz em estilhaços, rachaduras pretas que ficam na superfície,
// cratera escura e pedras voando (instanciadas, com gravidade e quique no chão).
//
//   const crash = createCrashFx({ scene, fx })
//   crash.spawn({ pos, normal, speed, kind, through })   kind: 'wall' | 'ground'; through = atravessou (sem rachadura)
//   crash.update(dt)
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const UP = new THREE.Vector3(0, 0, 1);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
const ROCKS = 220;

// raios/rachaduras irregulares saindo do centro (no plano XY local): triângulos em zigue-zague
function shardGeometry(count, minLen, maxLen, minW, maxW, gap = 0.12) {
  const pos = [];
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI * 2 + rnd(-0.12, 0.12);
    const len = rnd(minLen, maxLen), w = rnd(minW, maxW);
    // 3 trechos: cada um vira um triângulo/quadrilátero que afina até a ponta
    let r0 = rnd(0, gap * len), off0 = 0;
    for (let s = 0; s < 3; s++) {
      const r1 = r0 + (len - r0) * (s === 2 ? 1 : rnd(0.28, 0.5)), off1 = s === 2 ? 0 : rnd(-0.35, 0.35) * w * 2;
      const w0 = w * (1 - s * 0.32), w1 = s === 2 ? 0 : w * (1 - (s + 1) * 0.32);
      const dx = Math.cos(a0), dy = Math.sin(a0), nx = -dy, ny = dx;
      const p = (r, o, ww, sign) => [dx * r + nx * (o + sign * ww), dy * r + ny * (o + sign * ww), 0];
      const A1 = p(r0, off0, w0, 1), A2 = p(r0, off0, w0, -1), B1 = p(r1, off1, w1, 1), B2 = p(r1, off1, w1, -1);
      pos.push(...A1, ...A2, ...B1, ...A2, ...B2, ...B1);
      r0 = r1; off0 = off1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export function createCrashFx({ scene, fx }) {
  const group = new THREE.Group();
  scene.add(group);
  const items = []; // { obj, life, t, fadeFrom, fadeTo, mats: [{mat, a0}] }

  // pedras
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const rockMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  rocks.frustumCulled = false;
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < ROCKS; i++) rocks.setMatrixAt(i, zero);
  rocks.setColorAt(0, new THREE.Color(0.2, 0.2, 0.2));
  group.add(rocks);
  const R = Array.from({ length: ROCKS }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), s: 0, t: 0, life: 0, bounced: 0 }));
  let rockHead = 0, rocksDirty = false;
  const col = new THREE.Color();

  function addPlane(geo, mat, pos, normal, life, fadeAt, roll) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos).addScaledVector(normal, 0.035);
    mesh.quaternion.setFromUnitVectors(UP, normal);
    mesh.rotateZ(roll);
    mesh.renderOrder = 5;
    if (normal.y > 0.9) { // no chão: cada ponta acompanha o terreno (reta, ficava espetada no ar nas ladeiras)
      mesh.updateMatrix(); geo.applyMatrix4(mesh.matrix); mesh.position.set(0, 0, 0); mesh.quaternion.identity();
      const a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const g = terrainHeight(a.getX(i), a.getZ(i)); if (Math.abs(pos.y - g) < 2) a.setY(i, g + 0.07); } geo.computeBoundingSphere();
    }
    group.add(mesh);
    items.push({ mesh, mat, t: 0, life, fadeAt, a0: mat.opacity });
  }

  function spawn({ pos, normal, speed = 14, kind = 'ground', through = false, span = 3 }) { // span: até onde as rachaduras cabem na parede (m; 0 = tronco/poste: só lascas)
    const n = normal.clone().normalize(), flat = n.y > 0.9;
    const k = THREE.MathUtils.clamp(speed / 18, 0.7, flat ? 1.1 : 3.2), cap = flat ? 2 : Math.max(0, Math.min(3, span)), fit = Math.min(1, cap / (3 * k)); if (cap < 0.5) through = true;
    const at = pos.clone();
    // clarão + anel de choque
    fx.flash(at.clone().addScaledVector(n, 0.4), 0.55 * k, new THREE.Color(4, 3.8, 3.5), 0.1);
    if (kind === 'ground') fx.ring(at.clone().setY(at.y + 0.05), 2.4 * k, 0.4, new THREE.Color(1.8, 1.7, 1.5));

    // raios brancos (rápidos) em estilhaços — o "estouro" da referência
    const rayMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    rayMat.opacity = flat ? 0.45 : 0.7;
    if (cap >= 0.5) addPlane(shardGeometry(Math.round(16 + 5 * k), 0.9 * k * fit, (flat ? 2.2 : 3.4) * k * fit, 0.05 * k, (flat ? 0.09 : 0.16) * k, 0.05), rayMat, at, n, flat ? 0.2 : 0.38, 0.0, rnd(0, 6.28));
    // rachaduras pretas que ficam um tempo (atravessou a parede: o buraco de verdade já está lá, sem mancha por cima)
    if (!through) {
      const crackMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      if (flat) crackMat.opacity = 0.5;
      addPlane(shardGeometry(Math.round((flat ? 8 : 12) + (flat ? 3 : 6) * k), 0.6 * k * fit, (flat ? 1.9 : 3) * k * fit, 0.02 * k, (flat ? 0.055 : 0.1) * k, 0.04), crackMat, at, n, 4, 2, rnd(0, 6.28));
      // cratera escura no centro
      const holeMat = new THREE.MeshBasicMaterial({ color: 0x14110e, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      addPlane(new THREE.CircleGeometry(Math.min(0.6, 0.5 * k * fit), 14), holeMat, at, n, 4, 2, 0);
    }

    // poeira
    const tan1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const tan2 = new THREE.Vector3().crossVectors(n, tan1);
    for (let i = 0; i < 26 + 10 * k; i++) {
      const a = rnd(0, 6.28), sp = rnd(2, 8) * Math.min(k, 2);
      const d = tan1.clone().multiplyScalar(Math.cos(a)).addScaledVector(tan2, Math.sin(a));
      fx.smoke.emit({ pos: at.clone().addScaledVector(d, rnd(0.1, 0.8)).addScaledVector(n, 0.15), vel: d.multiplyScalar(sp).addScaledVector(n, rnd(0.5, 3)),
        life: rnd(0.8, 1.8), size: [0.5, 1.9 * Math.min(k, 2)], ramp: [new THREE.Color(0.55, 0.48, 0.38), new THREE.Color(0.4, 0.35, 0.29), new THREE.Color(0.26, 0.23, 0.2)],
        alpha: 0.45, drag: 2.2, buoyancy: 0.35, turbulence: 1.3 });
    }

    // pedras voando (para fora da superfície, em leque)
    const count = Math.min(70, Math.round(22 + 10 * k));
    for (let i = 0; i < count; i++) {
      const r = R[rockHead]; rockHead = (rockHead + 1) % ROCKS;
      const a = rnd(0, 6.28), spread = rnd(0.2, 1.0);
      const dir = n.clone().multiplyScalar(rnd(0.5, 1.2)).addScaledVector(tan1, Math.cos(a) * spread).addScaledVector(tan2, Math.sin(a) * spread).normalize();
      r.on = true; r.t = 0; r.life = rnd(1.6, 3.2); r.bounced = 0;
      r.p.copy(at).addScaledVector(n, 0.2).addScaledVector(tan1, rnd(-0.4, 0.4)).addScaledVector(tan2, rnd(-0.4, 0.4));
      r.v.copy(dir).multiplyScalar(rnd(5, 15) * Math.min(k, 2.2));
      r.spin.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); r.rot.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
      r.s = rnd(0.08, 0.32) * (Math.random() < 0.12 ? 1.9 : 1) * Math.min(k, 1.6);
      const g = rnd(0.05, 0.2); col.setRGB(g, g * 0.8, g * 0.6);
      rocks.setColorAt(rockHead === 0 ? ROCKS - 1 : rockHead - 1, col);
    }
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocksDirty = true;
  }

  function update(dt) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.t += dt;
      if (it.t >= it.life) { group.remove(it.mesh); it.mesh.geometry.dispose(); it.mat.dispose(); items.splice(i, 1); continue; }
      it.mat.opacity = it.a0 * (it.t < it.fadeAt ? 1 : 1 - (it.t - it.fadeAt) / Math.max(0.01, it.life - it.fadeAt));
    }
    if (!rocksDirty) return;
    let any = false;
    for (let i = 0; i < ROCKS; i++) {
      const r = R[i];
      if (!r.on) continue;
      r.t += dt;
      if (r.t >= r.life) { r.on = false; rocks.setMatrixAt(i, zero); continue; }
      any = true;
      r.v.y -= 22 * dt;
      r.p.addScaledVector(r.v, dt);
      const gy = terrainHeight(r.p.x, r.p.z) + r.s * 0.3;
      if (r.p.y < gy) {
        r.p.y = gy;
        if (r.bounced < 2 && r.v.y < -1.5) { r.v.y *= -0.35; r.v.x *= 0.6; r.v.z *= 0.6; r.bounced++; r.spin.multiplyScalar(0.6); }
        else { r.v.set(0, 0, 0); r.spin.multiplyScalar(0.8); }
      }
      r.rot.x += r.spin.x * dt; r.rot.y += r.spin.y * dt; r.rot.z += r.spin.z * dt;
      const left = r.life - r.t, sc = r.s * (left < 0.5 ? left / 0.5 : 1);
      Q.setFromEuler(E.copy(r.rot)); S.set(sc, sc * 0.8, sc * 1.1);
      rocks.setMatrixAt(i, M.compose(P.copy(r.p), Q, S));
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (!any) rocksDirty = false;
  }

  return { spawn, update };
}
