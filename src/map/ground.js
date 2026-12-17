import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Terra batida (objeto do mapa 'ground'): malha que acompanha o relevo, com a borda sumindo aos poucos.
//   const mesh = groundMesh(o)          cria
//   drapeGround(mesh, grupo, o)         assenta no chão (depois de posicionar o grupo)
// A grama some nesses retângulos: groundPatches (defaults.js) → grass.setPatches.
// ---------------------------------------------------------------------------
export function groundMesh(o) {
  const nx = Math.min(80, Math.max(2, Math.ceil(o.w))), nz = Math.min(80, Math.max(2, Math.ceil(o.d)));
  const geo = new THREE.PlaneGeometry(o.w, o.d, nx, nz).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: o.color, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSize = { value: new THREE.Vector2(o.w, o.d) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGr; varying vec2 vGw;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGr = position.xz; vGw = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vGr; varying vec2 vGw; uniform vec2 uSize;
float gH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(gH(i), gH(i+vec2(1,0)), f.x), mix(gH(i+vec2(0,1)), gH(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float n = gN(vGw * 0.7) * 0.5 + gN(vGw * 2.3) * 0.3 + gN(vGw * 9.0) * 0.2;
  diffuseColor.rgb *= 0.78 + n * 0.42;
  vec2 e = uSize * 0.5 - abs(vGr); float b = min(e.x, e.y);
  diffuseColor.a *= smoothstep(0.0, 0.9, b - gN(vGw * 1.6) * 0.5); }`);
  };
  mat.customProgramCacheKey = () => 'map-ground';
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true; m.renderOrder = 1;
  m.userData.ownGeo = true;
  return m;
}

export function drapeGround(mesh, g, o) {
  const p = mesh.geometry.attributes.position, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, terrainHeight(o.x + x * c + z * s, o.z - x * s + z * c) - g.position.y + o.y + 0.02);
  }
  p.needsUpdate = true;
  mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox();
}
