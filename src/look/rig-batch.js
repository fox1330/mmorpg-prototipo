import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Bonecos num desenho só: cada pessoa ou animal são ~17–30 peças soltas, e desenhar peça por peça (na tela, na sombra
// e no espelho da rua) era o que mais pesava no processador. Aqui, só na hora de desenhar, as peças iguais de TODOS os
// bonecos (mesma forma e mesmo tipo de material) vão juntas, com a posição e a cor de cada uma. A imagem é a mesma e o
// resto do jogo não muda: as peças de verdade continuam nos bonecos e voltam a valer depois do desenho.
//
//   const rigs = createRigBatch({ scene, prepare })     prepare(malha) → Promise (compila sem travar)
//   rigs.begin(camera, focus, raioDaSombra)   começo · rigs.add(raiz) cada boneco · rigs.end()   depois das posições prontas
//   rigs.restore()                            depois de desenhar
//   rigs.settings.on = false                  desliga (desenha peça por peça, como antes)
//
// Peça que não dá para juntar (transparente, brilhando, com ossos, pano que se mexe, shader próprio de efeito) é
// desenhada normalmente. Tipo de peça novo só entra depois que o shader dele ficou pronto: nunca trava.
// ---------------------------------------------------------------------------
const SKIP = new Set(['uuid', 'name', 'id', 'version', 'type', 'needsUpdate', '_alphaTest', 'visible']);
const FIELDS = ['roughness', 'metalness', 'side', 'opacity', 'transparent', 'emissiveIntensity', 'version', 'wireframe', 'alphaTest', 'depthWrite', 'depthTest', 'map', 'envMapIntensity', 'polygonOffset'];

// formas iguais feitas em separado (aventais, chapéus) contam como uma só
const geoIds = new WeakMap(), geoHash = new Map();
function geoOf(g) {
  let c = geoIds.get(g);
  if (c) return c;
  const P = g.attributes.position; if (!P) return null;
  let h = 2166136261;
  const mix = (v) => { h = Math.imul(h ^ (v | 0), 16777619); };
  for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k]; mix(a.count); mix(a.itemSize); mix(k.length * 31 + k.charCodeAt(0)); const A = a.array; if (!A) return null; for (let i = 0; i < A.length; i++) mix(A[i] * 16384); }
  if (g.index) { const A = g.index.array; mix(A.length); for (let i = 0; i < A.length; i += 3) mix(A[i] * 7 + A[i + 1]); }
  const k = h + ':' + P.count + ':' + (g.index?.count || 0);
  c = geoHash.get(k); if (!c) { c = { geo: g, id: geoHash.size + 1 }; geoHash.set(k, c); }
  geoIds.set(g, c);
  return c;
}

let matN = 0;
const matKeys = new Map();
// tipo do material: tudo que muda o desenho, menos a cor (que vai em cada peça)
function classOf(m) {
  const own = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), face = !!m.transparent;
  let k = m.type;
  for (const f of Object.keys(m)) {
    if (SKIP.has(f)) continue; const v = m[f];
    if (v?.isTexture) k += `|${f}:${v.uuid}`; else if (v?.isColor) { if (f !== 'color' && f !== 'emissive') k += `|${f}:${v.getHexString()}`; } else if (typeof v === 'number' || typeof v === 'boolean') k += `|${f}:${v}`;
  }
  if (own) k += '|' + m.customProgramCacheKey();
  if (face) k += '|' + m.color.getHexString(); // rosto: a cor do olho é do material
  let id = matKeys.get(k); if (!id) matKeys.set(k, (id = ++matN));
  return id;
}

export function createRigBatch({ scene, prepare = null }) {
  const settings = { on: true };
  const buckets = new Map(), list = [], restoreM = [], restoreR = [], warm = [];
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1);
  const stats = { roots: 0, parts: 0, loose: 0, draws: 0 };
  let fx = 0, fz = 0, near2 = 0, free = false;

  // o material pode entrar no lote agora? (dados guardados no próprio material; refeitos quando algo muda)
  function matOf(m) {
    if (m.type !== 'MeshStandardMaterial') return 0;
    const e = m.emissive; if (e && m.emissiveIntensity > 0 && (e.r > 0 || e.g > 0 || e.b > 0)) return 0;
    let c = m._rb;
    if (c) { let same = true; for (let i = 0; i < FIELDS.length; i++) if (c.v[i] !== m[FIELDS[i]]) { same = false; break; } if (same) return c.id; }
    // transparente: só o rosto (decalque opaco nas bordas), inteiro
    const own = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile'), known = !own || /^(surf2|rosto1)/.test(m.customProgramCacheKey());
    const ok = known && m.opacity === 1 && !m.wireframe && (!m.transparent || (own && m.customProgramCacheKey() === 'rosto1')) && !m.emissiveMap && !Object.prototype.hasOwnProperty.call(m, 'onBeforeRender');
    m._rb = { v: FIELDS.map((f) => m[f]), id: ok ? classOf(m) : 0 };
    return m._rb.id;
  }
  function bucketOf(o, G, mid) {
    const k = G.id * 4096 + mid, f = (o.castShadow ? 1 : 0) + (o.receiveShadow ? 2 : 0) + (o.renderOrder + 8) * 4, key = k * 128 + f;
    let b = buckets.get(key);
    if (b) return b;
    const src = o.material, mat = src.clone();
    if (Object.prototype.hasOwnProperty.call(src, 'onBeforeCompile')) { mat.onBeforeCompile = src.onBeforeCompile; mat.customProgramCacheKey = src.customProgramCacheKey; }
    const face = src.transparent; if (!face) mat.color.setRGB(1, 1, 1);
    const mesh = new THREE.InstancedMesh(G.geo, mat, 32);
    mesh.name = 'bonecos'; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(32 * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = o.castShadow; mesh.receiveShadow = o.receiveShadow; mesh.renderOrder = o.renderOrder;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.count = 0;
    mesh.raycast = () => {}; mesh.visible = false; mesh.boundingSphere = new THREE.Sphere(); // (sem isto o three.js mediria todas as peças)
    b = { mesh, n: 0, cap: 32, face, ready: !prepare || free };
    buckets.set(key, b); list.push(b);
    if (b.ready) scene.add(mesh); else warm.push(b);
    return b;
  }
  function grow(b) {
    const old = b.mesh, cap = b.cap * 2, m = old.instanceMatrix.array, c = old.instanceColor.array;
    old.dispose(); // solta os dados antigos da placa
    const A = new Float32Array(cap * 16), C = new Float32Array(cap * 3); A.set(m); C.set(c);
    old.instanceMatrix = new THREE.InstancedBufferAttribute(A, 16).setUsage(THREE.DynamicDrawUsage);
    old.instanceColor = new THREE.InstancedBufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage);
    b.cap = cap;
  }
  // devolve quantas peças sobraram para o desenho normal
  function walk(o) {
    if (!o.visible) return 0;
    let loose = 0;
    if (o.isMesh || o.isSprite || o.isLine || o.isPoints || o.isLight) {
      let done = false;
      const m = o.material;
      if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && m && !Array.isArray(m) && m.visible && o.layers.mask === 1 && !o.customDepthMaterial && !o.morphTargetInfluences?.length && !o.userData.ownDraw) {
        const mid = matOf(m), G = mid && !(o.geometry.attributes.position?.version > 0) ? geoOf(o.geometry) : null; // (versão > 0: pano, forma que muda)
        if (G) {
          const e = o.matrixWorld.elements;
          // espelhado (escala negativa) desenharia do avesso
          if (e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9]) + e[8] * (e[1] * e[6] - e[2] * e[5]) > 0) {
            const b = bucketOf(o, G, mid);
            if (b.ready) {
              if (b.n >= b.cap) grow(b);
              const M = b.mesh.instanceMatrix.array; let i = b.n * 16; for (let q = 0; q < 16; q++) M[i++] = e[q];
              if (!b.face) { const C = b.mesh.instanceColor.array, c = m.color; i = b.n * 3; C[i] = c.r; C[i + 1] = c.g; C[i + 2] = c.b; }
              b.n++; done = true; stats.parts++;
              restoreM.push(o); o.layers.mask = 0;
            }
          }
        }
      }
      if (!done) { loose++; stats.loose++; }
    }
    const L = o.children; for (let i = 0; i < L.length; i++) loose += walk(L[i]);
    return loose;
  }

  let compiling = false;
  async function warmNext() { // tipos novos: um por vez, sem segurar o jogo
    compiling = true;
    while (warm.length) { const b = warm.shift(); try { await prepare(b.mesh); } catch { /* usa mesmo assim */ } b.ready = true; scene.add(b.mesh); }
    compiling = false;
  }

  return {
    settings, stats,
    // carregando: os tipos entram na cena na hora (o aquecimento compila tudo junto)
    loading(v) { free = v; if (v) for (const b of warm.splice(0)) { b.ready = true; scene.add(b.mesh); } },
    begin(camera, focus, shadowR = 34) {
      for (const b of list) b.n = 0;
      stats.roots = stats.parts = stats.loose = 0;
      camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      fx = focus.x; fz = focus.z; near2 = shadowR * shadowR;
    },
    // antes de calcular as posições: quem está fora da tela e da sombra nem recalcula as peças
    cull(root, r = 4) {
      if (!settings.on || !root?.visible) return;
      const p = root.position, dx = p.x - fx, dz = p.z - fz;
      if (dx * dx + dz * dz <= near2) return;
      sph.center.set(p.x, p.y + 1, p.z); sph.radius = r;
      if (!frustum.intersectsSphere(sph)) { root.visible = false; restoreR.push(root); }
    },
    // r: raio que cobre o boneco (com folga: ele também aparece no espelho da rua)
    add(root, r = 4) {
      if (!settings.on || !root?.visible) return;
      const e = root.matrixWorld.elements, dx = e[12] - fx, dz = e[14] - fz;
      sph.center.set(e[12], e[13] + 1, e[14]); sph.radius = r;
      if (dx * dx + dz * dz > near2 && !frustum.intersectsSphere(sph)) { root.visible = false; restoreR.push(root); return; } // fora da tela e da sombra
      stats.roots++;
      if (!walk(root)) { root.visible = false; restoreR.push(root); } // tudo foi para o lote: nem percorre
    },
    end() {
      stats.draws = 0;
      for (const b of list) {
        const m = b.mesh; m.visible = b.n > 0; m.count = b.n;
        if (!b.n) continue;
        stats.draws++;
        const a = m.instanceMatrix, c = m.instanceColor;
        a.clearUpdateRanges(); a.addUpdateRange(0, b.n * 16); a.needsUpdate = true;
        if (!b.face) { c.clearUpdateRanges(); c.addUpdateRange(0, b.n * 3); c.needsUpdate = true; }
      }
      if (warm.length && !compiling) warmNext();
    },
    restore() {
      for (const o of restoreM) o.layers.mask = 1;
      for (const o of restoreR) o.visible = true;
      restoreM.length = restoreR.length = 0;
      for (const b of list) b.mesh.visible = false; // outros desenhos (reflexo do lago) usam os bonecos de verdade
    },
  };
}
