import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, WORLD_HALF, cityK } from './terrain.js';
import { wind, GUST_GLSL } from './wind.js';

// ---------------------------------------------------------------------------
// Árvores procedurais: tronco + galhos recursivos + tufos de folhas.
// Alguns modelos-base são gerados e espalhados com InstancedMesh (poucas draw calls).
// O vento é aplicado no shader (balanço do tronco/galhos + tremida das folhas).
// ---------------------------------------------------------------------------

function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const UP = new THREE.Vector3(0, 1, 0);

// Segmento de galho (cilindro afunilado) de `start` na direção `dir`
function branchGeo(start, dir, length, r0, r1, segments = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, length, 7, segments, false);
  g.deleteAttribute('uv');
  g.translate(0, length / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir));
  g.translate(start.x, start.y, start.z);
  return g;
}

// Tufo de folhas: vários quads com normais apontando para fora do centro do tufo
// (dá volume de copa na iluminação) e cor levemente variada por folha.
function leafClusterGeo(center, radius, count, rng) {
  const geos = [];
  const tmpColor = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const size = 0.45 + rng() * 0.3;
    const g = new THREE.PlaneGeometry(size, size);
    g.deleteAttribute('uv');
    // uv manual (o quad inteiro mapeia a textura da folha)
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    g.rotateZ(rng() * Math.PI * 2);
    g.rotateX(rng() * Math.PI * 2);
    g.rotateY(rng() * Math.PI * 2);
    // posição aleatória dentro de um elipsoide
    const u = rng() * Math.PI * 2, v = Math.acos(2 * rng() - 1), r = radius * Math.cbrt(rng());
    const off = new THREE.Vector3(Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r * 0.7, Math.sin(v) * Math.sin(u) * r);
    g.translate(center.x + off.x, center.y + off.y, center.z + off.z);

    const n = off.clone().normalize();
    if (n.lengthSq() < 0.01) n.set(0, 1, 0);
    n.y = n.y * 0.6 + 0.4; n.normalize(); // puxa um pouco pra cima: copa iluminada por cima
    const nrm = g.attributes.normal;
    for (let k = 0; k < nrm.count; k++) nrm.setXYZ(k, n.x, n.y, n.z);

    tmpColor.setHSL(0.24 + rng() * 0.07, 0.55 + rng() * 0.2, 0.26 + rng() * 0.12);
    const cols = [];
    for (let k = 0; k < 4; k++) cols.push(tmpColor.r, tmpColor.g, tmpColor.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    // centro da folha: no shader ela gira inteira em volta dele, sem deformar
    const c = center.clone().add(off);
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [c.x, c.y, c.z]), 3));
    geos.push(g);
  }
  return geos;
}

function buildTreeTemplate(seed) {
  const rng = makeRng(seed);
  const wood = [];
  const leaves = [];

  const trunkH = 2.6 + rng() * 1.6;
  const trunkR = 0.22 + rng() * 0.08;
  const lean = new THREE.Vector3((rng() - 0.5) * 0.12, 1, (rng() - 0.5) * 0.12).normalize();
  wood.push(branchGeo(new THREE.Vector3(0, -0.3, 0), lean, trunkH + 0.3, trunkR * 1.25, trunkR * 0.75, 8)); // subdividido para curvar com o vento
  const trunkTop = lean.clone().multiplyScalar(trunkH + 0.3).add(new THREE.Vector3(0, -0.3, 0));

  // Galhos recursivos
  function grow(start, dir, length, radius, depth) {
    const end = start.clone().addScaledVector(dir, length);
    wood.push(branchGeo(start, dir, length, radius, radius * 0.65));
    if (depth === 0) {
      leaves.push(...leafClusterGeo(end, 1.1 + rng() * 0.5, 65, rng));
      return;
    }
    const kids = depth === 2 ? 4 + Math.floor(rng() * 2) : 2 + Math.floor(rng() * 2);
    const phase = rng() * Math.PI * 2;
    for (let i = 0; i < kids; i++) {
      const az = phase + (i / kids) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const tilt = (depth === 2 ? 0.55 : 0.45) + rng() * 0.45;
      const side = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const nd = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt));
      nd.y += 0.25; // galhos tendem a subir
      nd.normalize();
      // galhos nascem um pouco abaixo da ponta do pai, para parecer natural
      const from = start.clone().lerp(end, 0.7 + rng() * 0.3);
      grow(from, nd, length * (0.62 + rng() * 0.15), radius * 0.62, depth - 1);
    }
  }
  grow(trunkTop.clone().addScaledVector(lean, -0.6), lean, 1.6 + rng() * 0.6, trunkR * 0.75, 2);
  // tufo central no topo para fechar a copa
  leaves.push(...leafClusterGeo(trunkTop.clone().add(new THREE.Vector3(0, 1.6, 0)), 1.9, 130, rng));

  const woodGeo = mergeGeometries(wood);
  const leafGeo = mergeGeometries(leaves);
  return { woodGeo, leafGeo };
}

// Textura de folha desenhada em canvas (formato de folha com nervura)
export function makeLeafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 2);
  g.bezierCurveTo(58, 18, 54, 48, 32, 62);
  g.bezierCurveTo(10, 48, 6, 18, 32, 2);
  g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(32, 6); g.lineTo(32, 60); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  // Sem mipmaps: com alphaTest, mipmaps fazem as folhas sumirem à distância
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

// Injeta o vento no shader de um material padrão (e no de profundidade, para a sombra balançar junto)
function addWind(material, { leaves }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        ${leaves ? 'attribute vec3 aLeaf;' : ''}
        ${GUST_GLSL}`)
      .replace('#include <project_vertex>', `
        vec4 wpos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpos = instanceMatrix * wpos;
          vec3 base = instanceMatrix[3].xyz;
        #else
          vec3 base = vec3(0.0);
        #endif
        wpos = modelMatrix * wpos;
        {
          float hgt = max(wpos.y - base.y, 0.0);
          float ph = base.x * 0.13 + base.z * 0.09;
          vec2 wd = normalize(uWindDir);
          float gust = sin(dot(base.xz, wd) * 0.06 - uWindTime * 1.1) * 0.5 + 0.5;
          float sway = sin(uWindTime * 1.7 + ph) * 0.35 + sin(uWindTime * 2.9 + ph * 1.7) * 0.15;
          vec2 gst = gustOffset(base.xz, uWindTime * 2.0);
          // inclinação pedida (rad) somando vento, rajada local e ondas de choque
          vec2 push = wd * uWindStrength * (0.35 + gust * 0.65 + sway) * 0.033
                    + vec2(-wd.y, wd.x) * sin(uWindTime * 1.3 + ph) * 0.012 * uWindStrength
                    + gst * 0.036;
          float raw = length(push);
          if (raw > 0.0001) {
            // teto suave: por mais forte que seja a força, a árvore não passa de MAX_LEAN.
            // O tronco curva e a copa (acima dele) gira inteira, sem esticar.
            const float MAX_LEAN = 0.35;
            float ang = MAX_LEAN * tanh(raw / MAX_LEAN) * smoothstep(0.0, 3.5, hgt);
            vec2 dir = push / raw;
            vec3 rel = wpos.xyz - base;
            float u = dot(rel.xz, dir);
            float c = cos(ang), s = sin(ang);
            wpos.xz += dir * (u * c + rel.y * s - u);
            wpos.y = base.y + rel.y * c - u * s;
          }
          ${leaves ? `
          // folhas: quanto mais vento (ou rajada/onda), mais elas se agitam
          float blow = length(gst);
          float k = clamp(uWindStrength * 0.35 + blow * 0.25, 0.0, 1.5);
          // fase própria de cada folha e fase do ramo (folhas vizinhas balançam juntas)
          float lp = dot(aLeaf, vec3(7.3, 5.1, 9.7));
          float bp = dot(aLeaf, vec3(1.1, 0.8, 0.9)) + ph;
          // 1) a folha gira inteira em volta do próprio centro (não deforma)
          vec3 axis = normalize(vec3(sin(lp), cos(lp * 1.7), sin(lp * 2.3 + 1.0)));
          float flap = (sin(uWindTime * 5.0 + lp) * 0.7 + sin(uWindTime * 8.3 + lp * 1.9) * 0.3) * k
                     + sin(uWindTime * 14.0 + lp) * min(blow * 0.3, 0.6);
          vec3 r = transformed - aLeaf;
          vec3 turned = r * cos(flap) + cross(axis, r) * sin(flap) + axis * dot(axis, r) * (1.0 - cos(flap));
          // 2) o ramo balança na direção do vento e sobe/desce
          float wave = sin(uWindTime * 2.3 - bp * 1.6) + sin(uWindTime * 3.7 + bp * 2.4) * 0.5;
          vec3 bough = vec3(wd.x * wave, sin(uWindTime * 3.1 + bp * 1.3) * 0.7, wd.y * wave) * 0.13 * k;
          vec3 move = turned - r;
          #ifdef USE_INSTANCING
            move = mat3(instanceMatrix) * move;
          #endif
          wpos.xyz += move + bough;` : ''}
        }
        vec4 mvPosition = viewMatrix * wpos;
        gl_Position = projectionMatrix * mvPosition;
      `);
    if (leaves) {
      // As normais das folhas apontam para fora da copa; não inverter no verso do quad
      shader.fragmentShader = shader.fragmentShader.replace(
        'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;',
        'float faceDirection = 1.0;',
      );
    }
  };
  material.customProgramCacheKey = () => (leaves ? 'wind-leaves' : 'wind-wood');
}

export function createTrees({ count = 140, templates = 4, avoid = [] } = {}) {
  const group = new THREE.Group();
  const colliders = [];

  const barkMat = new THREE.MeshStandardMaterial({ color: 0x8a6646, roughness: 0.95 });
  addWind(barkMat, { leaves: false });
  const barkDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  addWind(barkDepth, { leaves: false });

  const leafTex = makeLeafTexture();
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85,
  });
  addWind(leafMat, { leaves: true });
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.5 });
  addWind(leafDepth, { leaves: true });

  // Posições: bosques (clusters) + árvores isoladas
  const rng = makeRng(98765);
  const spots = [];
  const tryAdd = (x, z) => {
    if (Math.abs(x) > WORLD_HALF - 5 || Math.abs(z) > WORLD_HALF - 5) return;
    if (Math.hypot(x, z) < 14) return; // spawn livre
    if (cityK(x, z) > 0) return; // cidade (terrain.js CITY)
    for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < 4.5) return;
    for (const a of avoid) if (Math.hypot(a.x - x, a.z - z) < a.r + 3) return;
    spots.push({ x, z });
  };
  const groves = 14;
  for (let gi = 0; gi < groves && spots.length < count; gi++) {
    const gx = (rng() - 0.5) * WORLD_HALF * 1.4;
    const gz = (rng() - 0.5) * WORLD_HALF * 1.4;
    const n = 5 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) tryAdd(gx + (rng() - 0.5) * 30, gz + (rng() - 0.5) * 30);
  }
  // algumas perto do spawn para já serem vistas
  for (let i = 0; i < 8; i++) { const a = rng() * Math.PI * 2, r = 18 + rng() * 25; tryAdd(Math.cos(a) * r, Math.sin(a) * r); }
  let guard = 0;
  while (spots.length < count && guard++ < 5000) tryAdd((rng() - 0.5) * WORLD_HALF * 1.8, (rng() - 0.5) * WORLD_HALF * 1.8);

  // Distribui as posições entre os modelos-base
  const perTemplate = Array.from({ length: templates }, () => []);
  spots.forEach((s, i) => perTemplate[i % templates].push(s));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let t = 0; t < templates; t++) {
    const { woodGeo, leafGeo } = buildTreeTemplate(1000 + t * 7919);
    const list = perTemplate[t];
    const wood = new THREE.InstancedMesh(woodGeo, barkMat, list.length);
    const leaf = new THREE.InstancedMesh(leafGeo, leafMat, list.length);
    wood.customDepthMaterial = barkDepth;
    leaf.customDepthMaterial = leafDepth;
    list.forEach((s, i) => {
      const s0 = 0.85 + rng() * 0.5;
      sc.set(s0, s0 * (0.9 + rng() * 0.2), s0);
      // a direção do vento é calculada no espaço do mundo, então girar a instância é seguro
      q.setFromAxisAngle(UP, rng() * Math.PI * 2);
      p.set(s.x, terrainHeight(s.x, s.z), s.z);
      m.compose(p, q, sc);
      wood.setMatrixAt(i, m);
      leaf.setMatrixAt(i, m);
      colliders.push({ x: s.x, z: s.z, r: 0.3 * s0, h: 10 * s0 });
    });
    for (const mesh of [wood, leaf]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.frustumCulled = false; // instâncias espalhadas pelo mapa todo
      group.add(mesh);
    }
  }
  return { group, colliders };
}
