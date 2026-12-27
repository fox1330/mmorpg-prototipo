import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Telas 3D à parte (prévias do editor, criação de personagem): cada uma tem a própria placa de vídeo virtual e, no
// primeiro desenho, o navegador PARAVA o jogo inteiro até compilar todos os shaders dela. Aqui a peça nova só aparece
// quando o shader dela ficou pronto, compilado em segundo plano.
//   const gl = smoothGL(renderer)
//   if (gl.ready(cena, camera, alvo)) renderer.render(cena, camera)   chamar antes de cada desenho
//   gl.passes(materiais, alvo)   filtros de tela cheia (brilho, tons...)
//   soon(fn)                     faz depois que a tela já apareceu (dois quadros)
// ---------------------------------------------------------------------------
export const soon = (fn) => requestAnimationFrame(() => requestAnimationFrame(() => fn()));

export function smoothGL(renderer, { check = false } = {}) {
  renderer.debug.checkShaderErrors = check;
  const seen = new WeakMap(); // material → versão já pedida
  const wait = []; // { objs, mats, t }
  let first = true;
  const kindOf = (o) => (o.isInstancedMesh ? 1 : 0) | (o.isSkinnedMesh ? 2 : 0) | (o.receiveShadow ? 4 : 0) | (o.instanceColor ? 8 : 0) | (o.geometry?.attributes.color ? 16 : 0) | (o.isPoints ? 32 : 0) | (o.isSprite ? 64 : 0);
  const done = (m) => { const p = renderer.properties.get(m).currentProgram; return !p || p.isReady(); };
  function poll() {
    for (let i = wait.length - 1; i >= 0; i--) {
      const w = wait[i];
      if (performance.now() - w.t < 8000 && !w.mats.every(done)) continue;
      for (const [o, mask] of w.objs) if (o.layers.mask === 0) o.layers.mask = mask;
      wait.splice(i, 1);
    }
    return wait.length === 0;
  }
  function ready(scene, camera, target = null) {
    const objs = [], mats = new Set();
    scene.traverse((o) => {
      if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.layers.mask) return;
      const k = kindOf(o);
      for (const m of [].concat(o.material)) {
        let s = seen.get(m); if (!s) seen.set(m, (s = new Map()));
        if (s.get(k) === m.version) continue;
        s.set(k, m.version); mats.add(m); if (!objs.length || objs[objs.length - 1][0] !== o) objs.push([o, o.layers.mask]);
      }
    });
    if (objs.length) {
      const prev = renderer.getRenderTarget(); renderer.setRenderTarget(target);
      try { renderer.compile({ traverse: (f) => objs.forEach(([o]) => f(o)), traverseVisible() {} }, camera, scene); } catch { /* aparece no desenho */ }
      renderer.setRenderTarget(prev);
      for (const [o] of objs) o.layers.mask = 0; // escondida até ficar pronta
      wait.push({ objs, mats: [...mats], t: performance.now() });
    }
    const ok = poll();
    if (first && !ok) return false; // primeira vez: espera tudo, para não aparecer pela metade
    first = false; return true;
  }
  function passes(mats, target = null) {
    const geo = new THREE.PlaneGeometry(2, 2), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(), prev = renderer.getRenderTarget();
    for (const m of mats) sc.add(new THREE.Mesh(geo, m));
    renderer.setRenderTarget(target); try { renderer.compile(sc, cam); } catch { /* aparece no desenho */ } renderer.setRenderTarget(prev);
    wait.push({ objs: [], mats, t: performance.now() });
  }
  return { ready, passes, poll };
}
