import * as THREE from 'three';
import { CITY } from '../terrain.js';

// ---------------------------------------------------------------------------
// Rua molhada da cidade: um espelho no chão (a cidade desenhada de cabeça para baixo, em resolução
// menor) que o asfalto e a calçada leem nas poças (src/look/facade.js). Só roda com a câmera na cidade e
// perto do chão. Desligado (qualidade baixa), o chão reflete só o céu.
//   const wet = createWet({ renderer, scene, sky, hide: [grama...] })   wet.update(camera) antes do desenho
//   WET: uniforms compartilhados com os materiais do chão
// ---------------------------------------------------------------------------
export const WET = {
  tWet: { value: null }, uWetMat: { value: new THREE.Matrix4() }, uWetOn: { value: 0 }, uWetness: { value: 1 },
};
export function createWet({ renderer, scene, sky, hide = [], far = [] }) {
  // rain: chuva no asfalto (brilho molhado, poças e espelho). Desligado: rua seca e nenhum desenho a mais
  const settings = { rain: true, reflections: true, resolution: 0.5, wetness: 0.88, maxHeight: 28, every: 2 }; // every: redesenha o espelho 1 a cada N quadros (ele é lido com a câmera de quando foi feito)
  let age = 1e6; // quadros desde o último espelho
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  WET.tWet.value = rt.texture;
  const cam = new THREE.PerspectiveCamera(), size = new THREE.Vector2();
  const Y = CITY.h + 0.03, plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const p = new THREE.Vector3(), look = new THREE.Vector3(), up = new THREE.Vector3(), rot = new THREE.Matrix4();
  const hidden = [];
  let busy = false;
  // force: aquecimento (desenha mesmo longe da cidade). shadows: este quadro já desenha a sombra (o espelho espera o próximo:
  // os dois juntos pesavam sempre no mesmo quadro). tight: processador apertado (espelho 1 a cada 4)
  function update(camera, force = false, shadows = false, tight = false) {
    WET.uWetness.value = settings.rain ? settings.wetness : 0;
    const c = camera.position, h = c.y - Y;
    const inside = c.x > CITY.x0 - 15 && c.x < CITY.x1 + 15 && c.z > CITY.z0 - 40 && c.z < CITY.z1 + 10;
    const on = settings.rain && settings.reflections && settings.wetness > 0.02 && h > 0.05 && h < settings.maxHeight && inside;
    WET.uWetOn.value = on ? 1 : 0; if (!on) age = 1e6;
    if ((!on && !force) || busy) return;
    const every = Math.max(1, settings.every) * (tight ? 2 : 1);
    if (!force && rt.width > 4 && (++age < every || (shadows && every > 1 && age === every))) return;
    age = 0;
    busy = true;
    renderer.getDrawingBufferSize(size);
    const w = Math.max(64, Math.round(size.x * settings.resolution)), hh = Math.max(64, Math.round(size.y * settings.resolution));
    if (rt.width !== w || rt.height !== hh) rt.setSize(w, hh);
    // câmera espelhada
    camera.updateMatrixWorld();
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(c); up.set(0, 1, 0).applyMatrix4(rot);
    cam.position.set(c.x, 2 * Y - c.y, c.z);
    cam.up.set(up.x, -up.y, up.z); cam.lookAt(look.x, 2 * Y - look.y, look.z);
    cam.near = camera.near; cam.far = Math.min(camera.far, 1500);
    cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    WET.uWetMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // corta o que está embaixo do chão (projeção oblíqua)
    plane.setFromNormalAndCoplanarPoint(p.set(0, 1, 0), look.set(0, Y - 0.02, 0)).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = cam.projectionMatrix, e = P.elements;
    q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    // esconde o que não aparece no espelho (NUNCA luzes)
    hidden.length = 0;
    const off = (o) => { if (o && o.visible && !o.isLight) { o.visible = false; hidden.push(o); } };
    for (const o of hide) off(o);
    for (const g of far) if (g?.visible) for (const o of g.children) { if (o.isLight || !o.visible) continue; const dx = o.position.x - c.x, dz = o.position.z - c.z; if (dx * dx + dz * dz > 60 * 60) off(o); }
    const cloud = sky.uniforms.uCloudOn.value; sky.uniforms.uCloudOn.value = 0;
    const sa = renderer.shadowMap.autoUpdate, sn = renderer.shadowMap.needsUpdate; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    const prev = renderer.getRenderTarget(), wasOn = WET.uWetOn.value, tw = WET.tWet.value;
    WET.uWetOn.value = 0; WET.tWet.value = null; // não lê o alvo em que está desenhando
    renderer.setRenderTarget(rt); renderer.state.buffers.depth.setMask(true); renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    WET.uWetOn.value = wasOn; WET.tWet.value = tw;
    renderer.shadowMap.autoUpdate = sa; renderer.shadowMap.needsUpdate = sn;
    sky.uniforms.uCloudOn.value = cloud;
    for (const o of hidden) o.visible = true;
    busy = false;
  }
  return { settings, update, hide };
}
