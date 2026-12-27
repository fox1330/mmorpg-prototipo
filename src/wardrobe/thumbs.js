import * as THREE from 'three';
import { buildModel } from '../player.js';
import { finishRig } from '../anim/gait.js';
import { applyCharacterLook } from '../character/look.js';
import { CLOTHES } from './items.js';
import { undress } from './dress.js';

// ---------------------------------------------------------------------------
// Miniaturas da loja: o próprio personagem com cada roupa, desenhadas pelo renderizador do jogo (sem outro WebGL).
//   const th = createThumbs(renderer, () => personagem)   th.get(id) → canvas   th.clear()   th.all() (carregamento)
// Mesmas luzes do retrato (ui/hud-theme.js): usa shaders que já existem.
// ---------------------------------------------------------------------------
const W = 240, H = 320;
export function createThumbs(renderer, getChar) {
  const cache = new Map(); let sc = null, cam, model, rt;
  function draw(id) {
    if (!sc) {
      sc = new THREE.Scene(); cam = new THREE.PerspectiveCamera(20, W / H, 0.1, 20); model = buildModel(); rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const key = new THREE.DirectionalLight(0xfff0dc, 3.2), rim = new THREE.DirectionalLight(0x9cc4ff, 2.4); key.position.set(-1, 1.2, 2); rim.position.set(2, 1, -1.4);
      sc.add(new THREE.HemisphereLight(0xe6eefc, 0x6a5a50, 1.7), key, rim, model.root); model.armL.rotation.z = 0.14; model.armR.rotation.z = -0.14;
    }
    const cape = CLOTHES[id]?.slot === 'c', c = CLOTHES[id]?.gives?.[0] || '';
    applyCharacterLook(model, { ...getChar(), wear: cape ? { r: CLOTHES[id].onlyWith || 'uniforme', c: id } : { r: id, c } });
    model.root.rotation.y = cape ? Math.PI * 0.86 : -0.42; finishRig(model); model.root.updateMatrixWorld(true);
    const f = model.root.rotation.y, wd = { x: -Math.sin(f) * 2.6 + Math.cos(f) * 1.1, y: 0, z: -Math.cos(f) * 2.6 - Math.sin(f) * 1.1 };
    for (const k of model.dressed?.cloths || []) { k.manual = true; k.reset(); for (let i = 0; i < 40; i++) k.update(1 / 45, { floor: 0, breeze: wd }); }
    cam.position.set(0, 1.12, 6.1); cam.lookAt(0, 0.93, 0);
    const old = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), ac = renderer.autoClear, px = new Float32Array(W * H * 4), im = new ImageData(W, H);
    try { renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px); }
    finally { renderer.setRenderTarget(old); renderer.setClearColor(cc, ca); renderer.autoClear = ac; }
    const g = (v) => 255 * Math.pow(Math.min(1, v / (v * 0.32 + 0.72)), 1 / 2.2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (x + (H - 1 - y) * W) * 4, b = (x + y * W) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = g(Math.max(0, px[a + k])); im.data[b + 3] = 255 * Math.min(1, px[a + 3]); }
    const out = document.createElement('canvas'); out.width = W; out.height = H; out.getContext('2d').putImageData(im, 0, 0); undress(model); return out;
  }
  return { get(id) { if (!cache.has(id)) cache.set(id, draw(id)); return cache.get(id); }, clear() { cache.clear(); }, all() { for (const id in CLOTHES) this.get(id); } };
}
