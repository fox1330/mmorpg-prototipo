import * as THREE from 'three';
import { terrainHeight, TERRAIN_U, uploadTerrain } from '../terrain.js';
import { T, region } from '../world/terrain-edits.js';
import { NOISE_PARS, NOISE_U } from './noise.js';
import { keepShader } from './keep-shader.js';

// ---------------------------------------------------------------------------
// Gramado por cima de rua, calçada e terra batida, onde a pessoa pintou grama no editor de terreno
// (o chão natural já fica verde sozinho, no shader de terrain.js). A borda some aos poucos.
//   const lawn = createLawn(); scene.add(lawn.mesh); lawn.rebuild(objetos do mapa)   (depois de pintar ou mexer nos pisos)
// Também diz à grama de lâminas a que altura nascer (canal b da textura do terreno).
// ---------------------------------------------------------------------------
const HALF = T.step / 2, CELL = 24; // subdivisão de 1,25 m; busca de pisos em blocos de 24 m
const isFloor = (o) => (o.type === 'ground' || ((o.type === 'floor' || o.type === 'box') && Math.min(o.w, o.d) > 1.2)) && !/^peca-/.test(o.look || '') && o.y + o.h < 0.7 && o.y + o.h > -0.05;

export function createLawn() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }); // (na frente das faixas pintadas na rua)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tNoise = NOISE_U; sh.uniforms.tTerr = TERRAIN_U.tTerr;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vLp; uniform sampler2D tTerr;${NOISE_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec4 a = nz(vLp, 1.7), b = nz(vLp, 13.0), d = nz(vLp, 71.0);
  vec3 c = mix(vec3(0.075, 0.125, 0.028), vec3(0.17, 0.215, 0.062), b.r * 0.55 + d.r * 0.55); c *= 0.62 + a.b * 0.42 + a.r * 0.32;
  float ge = texture2D(tTerr, ((vLp - vec2(${T.x0.toFixed(1)}, ${T.z0.toFixed(1)})) / ${T.step.toFixed(1)} + 0.5) / ${T.n.toFixed(1)}).g;
  diffuseColor = vec4(c, smoothstep(0.3, 0.55, ge + (a.g - 0.5) * 0.35)); }`);
  };
  mat.customProgramCacheKey = () => 'gramado1'; keepShader(mat);
  const empty = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); return g; };
  const mesh = new THREE.Mesh(empty(), mat); mesh.name = 'gramado'; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.frustumCulled = false; // sempre na cena: o shader nasce no carregamento
  let had = false;

  function rebuild(objects) {
    const G = T.G, N = T.n; let any = false; if (G) for (let k = 0; k < G.length; k++) if (G[k] > 0.02) { any = true; break; }
    if (!any && !had) return;
    const grid = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    if (any) for (const o of objects || []) {
      if (!isFloor(o)) continue; const a = (o.ry * Math.PI) / 180, f = { x: o.x, z: o.z, c: Math.cos(a), s: Math.sin(a), hx: o.w / 2, hz: o.d / 2, top: terrainHeight(o.x, o.z) + o.y + (o.type === 'ground' ? 0.02 : o.h), drape: o.type === 'ground' }, R = Math.hypot(f.hx, f.hz) + 2;
      for (let x = Math.floor((o.x - R) / CELL); x <= Math.floor((o.x + R) / CELL); x++) for (let z = Math.floor((o.z - R) / CELL); z <= Math.floor((o.z + R) / CELL); z++) { const k = x + ',' + z; (grid.get(k) || grid.set(k, []).get(k)).push(f); }
    }
    // altura do piso acima do terreno em volta de (x, z); 0 = não há piso
    const lift = (x, z, r) => { const L = grid.get(key(x, z)); if (!L) return 0; const h = terrainHeight(x, z); let m = 0; for (const f of L) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx * f.c - dz * f.s) < f.hx + r && Math.abs(dx * f.s + dz * f.c) < f.hz + r) m = Math.max(m, f.drape ? 0.04 : f.top - h); } return m; };
    if (!T.L) T.L = new Float32Array(N * N); else T.L.fill(0);
    const pos = [], nor = [], ix = [], ids = new Map();
    const vert = (a, b) => { const k = b * (N * 2) + a; let v = ids.get(k); if (v !== undefined) return v; const x = T.x0 + a * HALF, z = T.z0 + b * HALF, e = 0.6; v = pos.length / 3; ids.set(k, v); pos.push(x, terrainHeight(x, z) + lift(x, z, HALF) + 0.025, z);
      const nx = terrainHeight(x - e, z) - terrainHeight(x + e, z), nz = terrainHeight(x, z - e) - terrainHeight(x, z + e), l = Math.hypot(nx, 2 * e, nz); nor.push(nx / l, 2 * e / l, nz / l); return v; };
    if (any) for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const k = j * N + i; if (!(G[k] > 0.02 || G[k + 1] > 0.02 || G[k + N] > 0.02 || G[k + N + 1] > 0.02)) continue;
      const x = T.x0 + (i + 0.5) * T.step, z = T.z0 + (j + 0.5) * T.step; if (!lift(x, z, HALF + 0.1)) continue;
      for (const [q, a, b] of [[k, i, j], [k + 1, i + 1, j], [k + N, i, j + 1], [k + N + 1, i + 1, j + 1]]) if (!T.L[q]) T.L[q] = lift(T.x0 + a * T.step, T.z0 + b * T.step, HALF);
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) { const p = vert(i * 2 + a, j * 2 + b), s = vert(i * 2 + a + 1, j * 2 + b), t = vert(i * 2 + a, j * 2 + b + 1), u = vert(i * 2 + a + 1, j * 2 + b + 1); ix.push(p, t, s, s, t, u); }
    }
    const old = mesh.geometry; had = ix.length > 0;
    if (had) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); mesh.geometry = g; } else mesh.geometry = empty();
    old.dispose(); uploadTerrain(region(0, 0, N - 1, N - 1));
  }
  return { mesh, rebuild };
}
