import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Peças da rua (poste, árvore, carro, banco, ar-condicionado...): são milhares, de umas 70 formas. Cada forma é desenhada
// de uma vez só, e só com as peças que aparecem na tela, no espelho da rua molhada ou na sombra perto do jogador. (Antes
// eram blocos de 256 m por forma: 3 vezes mais desenhos e muito triângulo atrás da câmera.)
//   const pc = createPropCull()
//   const k = pc.kind(malhas, matrizes, cores, alcance)   k.hide(i, sim) · k.tint(i, cor)
//   pc.update(camera, focus, raioDaSombra, chao)   uma vez por quadro   · pc.all() todas (carregamento) · pc.clear()
// ---------------------------------------------------------------------------
export function createPropCull() {
  const kinds = [], fr = new THREE.Frustum(), pv = new THREE.Matrix4(), s = new THREE.Sphere(), v = new THREE.Vector3();
  const stats = { kinds: 0, total: 0, drawn: 0 };

  // from: só a partir desta distância (versão simples de longe; a de perto usa reach = from)
  function kind(meshes, mats, colors, reach, from = 0) {
    const n = mats.length, M = new Float32Array(n * 16), C = new Float32Array(n * 3), S = new Float32Array(n * 4), off = new Uint8Array(n);
    // esfera que cobre todas as partes da peça
    const base = new THREE.Sphere(); meshes.forEach((m, i) => { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); if (i) base.union(m.geometry.boundingSphere); else base.copy(m.geometry.boundingSphere); });
    for (let i = 0; i < n; i++) {
      mats[i].toArray(M, i * 16); C[i * 3] = colors[i].r; C[i * 3 + 1] = colors[i].g; C[i * 3 + 2] = colors[i].b;
      s.copy(base).applyMatrix4(mats[i]); S[i * 4] = s.center.x; S[i * 4 + 1] = s.center.y; S[i * 4 + 2] = s.center.z; S[i * 4 + 3] = s.radius + 0.5; // folga: galhos balançam
    }
    // a mesma posição e a mesma cor servem a todas as partes: um envio só para a placa
    const im = new THREE.InstancedBufferAttribute(M.slice(), 16).setUsage(THREE.DynamicDrawUsage), ic = new THREE.InstancedBufferAttribute(C.slice(), 3).setUsage(THREE.DynamicDrawUsage);
    for (const m of meshes) { m.instanceMatrix = im; m.instanceColor = ic; m.count = n; m.frustumCulled = false; m.boundingSphere = new THREE.Sphere(); m.raycast = () => {}; }
    const K = { meshes, n, M, C, S, off, im, ic, reach, from, list: new Int32Array(n).map((_, i) => i), count: n, dirty: true,
      hide(i, on) { off[i] = on ? 1 : 0; K.dirty = true; },
      tint(i, c) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; K.dirty = true; } };
    kinds.push(K); return K;
  }
  function write(K, count) {
    const { M, C, list } = K, A = K.im.array, B = K.ic.array;
    for (let k = 0; k < count; k++) { const i = list[k]; for (let q = 0, a = k * 16, b = i * 16; q < 16; q++) A[a++] = M[b++]; B[k * 3] = C[i * 3]; B[k * 3 + 1] = C[i * 3 + 1]; B[k * 3 + 2] = C[i * 3 + 2]; }
    if (count) { K.im.clearUpdateRanges(); K.im.addUpdateRange(0, count * 16); K.im.needsUpdate = true; K.ic.clearUpdateRanges(); K.ic.addUpdateRange(0, count * 3); K.ic.needsUpdate = true; }
    K.count = count; K.dirty = false;
    for (const m of K.meshes) { m.count = count; m.visible = count > 0; }
  }
  function update(camera, focus, shadowR, floorY) {
    camera.updateMatrixWorld(); fr.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const c = camera.getWorldPosition(v), P = fr.planes, fx = focus.x, fz = focus.z, sr2 = shadowR * shadowR;
    stats.kinds = kinds.length; stats.total = stats.drawn = 0;
    for (const K of kinds) {
      const { S, off, list, n } = K; let count = 0, same = true;
      for (let i = 0; i < n; i++) {
        if (off[i]) continue;
        const j = i * 4, x = S[j], y = S[j + 1], z = S[j + 2], r = S[j + 3], dx = x - c.x, dy = y - c.y, dz = z - c.z, R = K.reach + r;
        const dd = dx * dx + dy * dy + dz * dz; if (dd > R * R) continue; if (K.from) { const q = K.from + r; if (dd <= q * q) continue; }
        const ax = x - fx, az = z - fz, near = shadowR + r;
        if (ax * ax + az * az > near * near) {
          // na tela, ou de cabeça para baixo nas poças
          let a = true, b = true; const y2 = 2 * floorY - y;
          for (let p = 0; p < 6 && (a || b); p++) { const N = P[p].normal, h = N.x * x + N.z * z + P[p].constant + r; if (a && h + N.y * y < 0) a = false; if (b && h + N.y * y2 < 0) b = false; }
          if (!a && !b) continue;
        }
        if (list[count] !== i) { list[count] = i; same = false; }
        count++;
      }
      stats.total += n; stats.drawn += count;
      if (!same || count !== K.count || K.dirty) write(K, count);
    }
  }
  return {
    kind, update, stats,
    all() { for (const K of kinds) { let c = 0; for (let i = 0; i < K.n; i++) if (!K.off[i]) K.list[c++] = i; write(K, c); } },
    clear() { kinds.length = 0; },
  };
}
