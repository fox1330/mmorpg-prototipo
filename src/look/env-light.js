import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OK_GLSL } from './safe.js';

// ---------------------------------------------------------------------------
// Luz ambiente e reflexos vindos do CÉU do jogo: o céu procedural vira um mapa de reflexo
// (scene.environment) refeito de tempos em tempos, conforme a hora. Vidro, metal, chão molhado e
// a sombra dos objetos recebem a cor certa do céu. O mapa existe desde o primeiro quadro e nunca
// é retirado (tirar/pôr recompilaria todos os shaders).
//   const el = createEnvLight({ renderer, scene, sky })   el.update(dt, day)   el.settings
// ---------------------------------------------------------------------------
export function createEnvLight({ renderer, scene, sky }) {
  const settings = { intensity: 0.95, night: 0.8, every: 8, ground: 0.42 };
  const pm = new THREE.PMREMGenerator(renderer);
  const sc = new THREE.Scene();
  const dome = new THREE.Mesh(sky.mesh.geometry, sky.mesh.material);
  dome.frustumCulled = false; dome.renderOrder = -1;
  // chão do mapa de reflexo: escurece a parte de baixo (senão tudo parece iluminado por baixo)
  const floorM = new THREE.MeshBasicMaterial({ color: 0x33352c, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), floorM);
  sc.add(dome, floor);
  const copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: OK_GLSL + 'uniform sampler2D t; varying vec2 vUv; void main() { vec4 c = clamp(ok4(texture2D(t, vUv)), 0.0, 60.0); float l = dot(c.rgb, vec3(0.3, 0.5, 0.2)); gl_FragColor = vec4(mix(vec3(l) * vec3(1.02, 1.0, 0.97), c.rgb, 0.24), c.a); }' }));
  // Feito AOS POUCOS: um lado do céu por quadro, depois o borrão, depois a cópia, sempre nas mesmas texturas.
  // (tudo num quadro só, criando texturas novas a cada vez, travava o jogo por até 0,1 s a cada poucos segundos)
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const cams = new THREE.CubeCamera(0.1, 20, cube); cams.coordinateSystem = renderer.coordinateSystem; cams.updateCoordinateSystem(); cams.updateMatrixWorld(true);
  let rt = null, tmp = null, step = -1, acc = 1e9, last = -9;
  const c = new THREE.Color(), dry = new THREE.Color(0.2, 0.19, 0.16);
  function run(i, day) {
    const prev = renderer.getRenderTarget(), sh = renderer.shadowMap, auto = sh.autoUpdate, need = sh.needsUpdate;
    sh.autoUpdate = false; sh.needsUpdate = false;
    if (i === 0) { c.copy(day.horizon).multiplyScalar(settings.ground).lerp(dry, 0.5 * day.day); floorM.color.copy(c); }
    if (i < 6) {
      const on = sky.uniforms.uCloudOn.value; sky.uniforms.uCloudOn.value = 0;
      renderer.setRenderTarget(cube, i); renderer.clear(); renderer.render(sc, cams.children[i]);
      sky.uniforms.uCloudOn.value = on;
    } else if (i === 6) tmp = pm.fromCubemap(cube.texture, tmp);
    else {
      // sempre na MESMA textura final: trocar faria todos os materiais se refazerem (engasgo)
      if (!rt) { rt = tmp.clone(); rt.texture.mapping = tmp.texture.mapping; rt.texture.isPMREMTexture = true; rt.scissorTest = false; }
      copy.material.uniforms.t.value = tmp.texture; rt.scissor.set(0, 0, rt.width, rt.height); rt.viewport.set(0, 0, rt.width, rt.height);
      renderer.setRenderTarget(rt); copy.render(renderer); scene.environment = rt.texture;
    }
    renderer.setRenderTarget(prev); sh.autoUpdate = auto; sh.needsUpdate = need;
  }
  return {
    settings,
    update(dt, day, time = 0) {
      acc += dt;
      // refaz quando o céu mudou de verdade (hora ou tempestade), no máximo a cada `every` segundos
      const sig = time * 4 + day.storm * 3;
      if (!rt) { for (let i = 0; i < 8; i++) run(i, day); acc = 0; last = sig; }
      else if (step < 0 && ((acc > settings.every && Math.abs(sig - last) > 0.12) || Math.abs(sig - last) > 3)) { step = 0; acc = 0; last = sig; }
      if (step >= 0) { run(step, day); if (++step > 7) step = -1; }
      scene.environmentIntensity = (settings.night + (settings.intensity - settings.night) * day.day) * (1 - 0.3 * day.storm);
    },
  };
}
