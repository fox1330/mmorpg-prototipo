import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { terrainHeight } from '../terrain.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { TRAINING_TYPES } from '../training/sim.js';
import { buildTraining } from '../training/view.js';
import { groundMesh, drapeGround } from './ground.js';
import { normalizeMap, applyMapColliders, updateObjectColliders } from './defaults.js';

// ---------------------------------------------------------------------------
// Objetos do mapa no jogo (navegador): desenha e põe as colisões.
//   const map = createMapObjects({ scene, colliders, base: () => assetBase })
//   map.set(dados)          troca tudo (arquivo / servidor)
//   map.refresh(objeto)     o editor mudou um objeto: redesenha e refaz a colisão
//   map.remove(id)  map.groupOf(id)  map.data
// Formas simples (greybox) usam um quadriculado de 1 m no espaço do mundo, para dar noção de escala.
// ---------------------------------------------------------------------------

// ---------- geometrias (base no chão, tamanho 1) ----------
function rampGeometry() {
  // cunha: chão de -0.5..0.5 (x e z), sobe até y = 1 no lado +z
  const p = [
    [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], // base
    [-0.5, 1, 0.5], [0.5, 1, 0.5], // aresta de cima
  ];
  const tris = [
    [0, 2, 1], [0, 3, 2],       // fundo
    [0, 1, 5], [0, 5, 4],       // rampa
    [3, 4, 5], [3, 5, 2],       // parede de trás (+z)
    [0, 4, 3], [1, 2, 5],       // lados
  ];
  const pos = [];
  for (const t of tris) for (const i of t) pos.push(...p[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  floor: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0),
  sphere: new THREE.SphereGeometry(0.5, 28, 18).translate(0, 0.5, 0),
  ramp: rampGeometry(),
};

// material de greybox: cor + linhas a cada 1 m (mundo) e a cada 5 m mais fortes
function greyMaterial(color, grid) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 });
  if (!grid) return m;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMapW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW;\nfloat mapLine(vec3 p, float s, float w){ vec3 g = abs(fract(p / s - 0.5) - 0.5) * s; vec3 f = fwidth(p) * w; vec3 l = 1.0 - smoothstep(vec3(0.0), f, g); return max(max(l.x, l.y), l.z); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float a = mapLine(vMapW, 1.0, 1.2) * 0.22 + mapLine(vMapW, 5.0, 1.6) * 0.3; diffuseColor.rgb *= 1.0 - min(a, 0.45); }');
  };
  m.customProgramCacheKey = () => 'map-grey';
  return m;
}

// onChange(objetos): chamado quando mudam os que outros sistemas usam (sacos de pancada, clareiras na grama)
export function createMapObjects({ scene = null, colliders, base = () => '', onChange = () => {} }) {
  let data = normalizeMap(null), key = '';
  const root = new THREE.Group();
  root.name = 'mapa';
  scene?.add(root);
  const groups = new Map(); // id → grupo

  function place(g, o) {
    g.position.set(o.x, terrainHeight(o.x, o.z) + o.y, o.z);
    g.rotation.set(0, THREE.MathUtils.degToRad(o.ry), 0);
    if (g.userData.ground) drapeGround(g.userData.ground, g, o);
  }
  function build(o) {
    const g = new THREE.Group();
    g.userData.mapId = o.id;
    if (o.type === 'model') {
      // modelo: carrega (com cache) e põe com a altura escolhida; até lá, uma caixa fantasma
      const ph = new THREE.Mesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0x8fc3ff, wireframe: true }));
      ph.scale.set(o.w, o.h, o.d);
      g.add(ph);
      if (o.model) {
        loadCreatureAssets({ model: o.model, animFiles: [], inPlace: true, base: base() }).then((A) => {
          if (groups.get(o.id) !== g) return;
          const m = cloneSkinned(A.template);
          m.scale.setScalar(o.size);
          m.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; x.userData.mapId = o.id; } });
          if (o.color && o.color.toLowerCase() !== '#ffffff') {
            const c = new THREE.Color(o.color);
            const tint = (mm) => { const k = mm.clone(); k.color?.multiply(c); return k; };
            m.traverse((x) => { if (x.isMesh) { x.material = Array.isArray(x.material) ? x.material.map(tint) : tint(x.material); x.userData.own = true; } });
          }
          g.remove(ph); ph.material.dispose();
          g.add(m);
          g.userData.model = m;
        }).catch((e) => console.warn('[mapa] modelo', o.model, e));
      }
    } else if (o.type === 'ground') {
      const mesh = g.userData.ground = groundMesh(o);
      mesh.userData.mapId = o.id; mesh.userData.own = true;
      g.add(mesh);
    } else if (o.type === 'rival') {
      // marca no chão onde o adversário espera (o corpo dele é de src/training/rival.js)
      const m = new THREE.Mesh(new THREE.RingGeometry(o.w * 0.4, o.w * 0.5, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.9 }));
      m.position.y = o.h; m.receiveShadow = true; m.userData.mapId = o.id; m.userData.own = m.userData.ownGeo = true;
      g.add(m);
    } else if (TRAINING_TYPES.includes(o.type)) {
      const t = buildTraining(o);
      g.userData.training = t.userData.training;
      g.add(...t.children);
    } else {
      const mesh = new THREE.Mesh(GEO[o.type] || GEO.box, greyMaterial(o.color, o.grid));
      mesh.scale.set(o.w, o.h, o.d);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.mapId = o.id; mesh.userData.own = true;
      g.add(mesh);
    }
    place(g, o);
    return g;
  }
  function disposeGroup(g) {
    root.remove(g);
    // só materiais próprios (os do modelo sem cor por cima são do cache e servem a outros)
    g.traverse((x) => { if (!x.isMesh || !x.userData.own) return; for (const m of [].concat(x.material)) m.dispose(); if (x.userData.ownGeo) x.geometry.dispose(); });
  }
  function refresh(o, { colliders: col = true } = {}) {
    const old = groups.get(o.id);
    if (old) disposeGroup(old);
    const g = build(o);
    groups.set(o.id, g);
    root.add(g);
    if (col) updateObjectColliders(colliders, o);
    if (special(o)) onChange(data.objects);
    return g;
  }

  const special = (o) => ['ground', 'rival'].includes(o.type) || TRAINING_TYPES.includes(o.type);

  return {
    root,
    get data() { return data; },
    set(d) {
      const n = normalizeMap(d), k = JSON.stringify(n);
      if (k === key) return false; // igual ao que já está (ex.: o próprio editor acabou de salvar)
      key = k; data = n;
      for (const g of groups.values()) disposeGroup(g);
      groups.clear();
      for (const o of data.objects) { const g = build(o); groups.set(o.id, g); root.add(g); }
      applyMapColliders(colliders, data);
      onChange(data.objects);
      return true;
    },
    // o editor mexe em data.objects direto e chama estes
    refresh,
    place: (o) => { const g = groups.get(o.id); if (!g) return; place(g, o); if (special(o)) onChange(data.objects); },
    add(o) { data.objects.push(o); return refresh(o); },
    remove(id) {
      const i = data.objects.findIndex((o) => o.id === id);
      if (i >= 0) { const [o] = data.objects.splice(i, 1); updateObjectColliders(colliders, o, true); if (special(o)) onChange(data.objects); }
      const g = groups.get(id);
      if (g) { disposeGroup(g); groups.delete(id); }
    },
    groupOf: (id) => groups.get(id) || null,
    byId: (id) => data.objects.find((o) => o.id === id) || null,
    markSaved(d) { key = JSON.stringify(normalizeMap(d)); },
  };
}
