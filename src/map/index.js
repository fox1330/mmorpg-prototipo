import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { terrainHeight } from '../terrain.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { TRAINING_TYPES } from '../training/sim.js';
import { buildTraining } from '../training/view.js';
import { groundMesh, drapeGround } from './ground.js';
import { normalizeMap, applyMapColliders, updateObjectColliders } from './defaults.js';
import { createMapCarver } from './carve.js';
import { voxelGeometry, createDebris } from './carve-view.js';

// ---------------------------------------------------------------------------
// Objetos do mapa no jogo (navegador): desenha e põe as colisões.
//   const map = createMapObjects({ scene, colliders, base: () => assetBase })
//   map.set(dados)          troca tudo (arquivo / servidor)
//   map.refresh(objeto)     o editor mudou um objeto: redesenha e refaz a colisão
//   map.remove(id)  map.groupOf(id)  map.data
//   map.setEditing(true/false)   o construtor do mapa liga enquanto edita (objetos separados, clicáveis)
//   map.setHidden(ids)           esconde objetos só no editor (pastas com o olho fechado)
// Formas simples (greybox) usam um quadriculado de 1 m no espaço do mundo, para dar noção de escala.
// Acabamentos (o.look: janelas, asfalto, calçada...) são desenhados no shader, sem textura.
// Otimização: os materiais são compartilhados (mesma cor + acabamento = mesmo material) e, fora do
// editor, as formas simples paradas viram poucas malhas juntas (uma por material em cada bloco de
// 256 m): centenas de objetos custam poucas chamadas de desenho. A colisão não muda.
// Destruição (src/map/carve.js): o objeto atingido some do lote (só os vértices dele são achatados,
// sem refazer o lote) e ganha a própria malha de cubinhos; o resto continua junto.
//   map.carver   map.update(dt)   map.hit(centro, raio, opções)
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
  // (ordem invertida: as faces apontam para fora — antes a rampa ficava do avesso e o topo sumia visto de cima)
  for (const t of tris) for (const i of [t[0], t[2], t[1]]) pos.push(...p[i]);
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

// ---------- materiais (compartilhados por cor + quadriculado + acabamento) ----------
// noite: janelas acendem (0 = dia, 1 = noite) — setMapNight(n) a cada quadro
const NIGHT = { value: 0 };
export function setMapNight(n) { NIGHT.value = n; }
const LOOK_GLSL = {
  // fachada detalhada (só shader): janelas com moldura, divisória, peitoril e reflexo; laje saliente
  // entre andares; pilares; térreo com vitrines, porta e toldo; sujeira perto do chão. Estilo do prédio
  // (largura das janelas, cor do toldo, moldura) sorteado pela cor dele. À noite algumas janelas acendem.
  janelas: `{
    vec3 n = normalize(vMapN);
    float bh = fract(sin(dot(diffuseColor.rgb, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    if (abs(n.y) < 0.5) {
      vec2 t = normalize(vec2(-n.z, n.x));
      float u = dot(vMapW.xz, t), v = vMapW.y - 0.5;
      float W = mix(2.2, 3.1, bh), FH = 3.2;
      vec2 cell = vec2(floor(u / W), floor(v / FH));
      vec2 f = vec2(fract(u / W), fract(v / FH));
      vec2 aa = fwidth(vec2(u / W, v / FH)) * 1.2;
      float h = fract(sin(dot(cell + floor(vMapW.xz * 0.05), vec2(12.9898, 78.233))) * 43758.5453);
      float h2 = fract(h * 17.31 + bh * 3.7);
      vec3 wall = diffuseColor.rgb;
      vec3 frameC = mix(vec3(0.16, 0.16, 0.17), vec3(0.86, 0.85, 0.82), step(0.5, fract(bh * 5.3)));
      vec3 col = wall;
      vec3 glow = vec3(0.0);
      // pilar a cada 3 janelas
      float pil = step(mod(cell.x, 3.0), 0.5) * (1.0 - smoothstep(0.1 - aa.x, 0.1 + aa.x, f.x));
      col *= 1.0 - pil * 0.1;
      if (v >= FH) {
        // laje saliente (clara) e a sombra logo abaixo dela
        float ledge = 1.0 - smoothstep(0.055 - aa.y, 0.055 + aa.y, f.y);
        float shade = smoothstep(0.93 - aa.y, 0.93 + aa.y, f.y);
        col = mix(col, wall * 1.12 + 0.05, ledge);
        col *= 1.0 - shade * 0.12;
        float ix = mix(0.17, 0.27, fract(bh * 9.1));
        float fr = mapBox(f, vec2(ix - 0.03, 0.25), vec2(1.0 - ix + 0.03, 0.86), aa);   // moldura
        float gl = mapBox(f, vec2(ix, 0.28), vec2(1.0 - ix, 0.83), aa);                  // vidro
        float sill = mapBox(f, vec2(ix - 0.05, 0.215), vec2(1.0 - ix + 0.05, 0.255), aa); // peitoril
        float wy = clamp((f.y - 0.28) / 0.55, 0.0, 1.0), wx = clamp((f.x - ix) / (1.0 - 2.0 * ix), 0.0, 1.0);
        // divisória no meio e travessa em cima
        float mull = (1.0 - smoothstep(0.018, 0.018 + aa.x * 2.0, abs(wx - 0.5))) + (1.0 - smoothstep(0.02, 0.02 + aa.y * 2.0, abs(wy - 0.74)));
        vec3 glass = mix(vec3(0.12, 0.17, 0.24), vec3(0.3, 0.4, 0.5), h * 0.6) * (0.7 + 0.6 * wy);
        glass = mix(glass, vec3(0.62, 0.56, 0.46) * 0.55, step(h2, 0.22) * smoothstep(0.62, 0.7, abs(wx - 0.5) * 2.0)); // cortina
        col = mix(col, wall * 1.2 + 0.08, sill);
        col = mix(col, frameC, fr);
        col = mix(col, glass, gl * (1.0 - min(mull, 1.0)));
        glow = gl * (1.0 - min(mull, 1.0)) * step(0.45, h) * uMapNight * mix(vec3(1.0, 0.76, 0.42), vec3(0.55, 0.7, 1.0), step(0.85, h2)) * 1.6;
      } else if (v >= 0.0) {
        // térreo: vitrine, porta a cada 4 vãos, toldo colorido
        float door = step(abs(mod(cell.x, 4.0) - 1.0), 0.5);
        vec3 awn = mix(mix(vec3(0.55, 0.16, 0.14), vec3(0.14, 0.38, 0.22), step(0.33, bh)), vec3(0.16, 0.26, 0.5), step(0.66, bh));
        float aw = mapBox(f, vec2(-1.0, 0.8), vec2(2.0, 0.92), aa);
        float fr = mapBox(f, vec2(0.04, 0.0), vec2(0.96, 0.78), aa);
        float gl = door > 0.5 ? mapBox(f, vec2(0.3, 0.0), vec2(0.7, 0.7), aa) : mapBox(f, vec2(0.07, 0.12), vec2(0.93, 0.75), aa);
        vec3 shop = mix(vec3(0.1, 0.12, 0.14), vec3(0.24, 0.27, 0.3), clamp(f.y / 0.75, 0.0, 1.0));
        col = mix(col, frameC * 0.6, fr);
        col = mix(col, door > 0.5 ? vec3(0.2, 0.15, 0.11) : shop, gl);
        col = mix(col, awn * (0.85 + 0.15 * step(0.5, fract(u * 1.6))), aw); // listras do toldo
        glow = gl * uMapNight * step(0.25, h) * vec3(1.0, 0.85, 0.6) * (door > 0.5 ? 0.4 : 1.2);
      }
      // sujeira: mais escuro perto do chão e manchas leves
      float dirt = (1.0 - smoothstep(0.0, 1.6, v)) * 0.16 + (fract(sin(dot(floor(vec2(u * 0.7, v * 0.35)), vec2(41.3, 289.1))) * 9871.13) - 0.5) * 0.05;
      diffuseColor.rgb = col * (1.0 - dirt);
      mapGlow = glow;
    } else {
      // telhado: brita com manchas, mureta mais escura nas bordas não dá para saber aqui (sem coords locais)
      float g1 = fract(sin(dot(floor(vMapW.xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
      float g2 = fract(sin(dot(floor(vMapW.xz * 0.35), vec2(39.1, 11.7))) * 9137.1);
      diffuseColor.rgb *= 0.66 + g1 * 0.1 + g2 * 0.08;
    }
  }`,
  asfalto: `{ float h = fract(sin(dot(floor(vMapW.xz * 3.0), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= 0.9 + h * 0.14; }`,
  calcada: `{ vec2 g = abs(fract(vMapW.xz / 1.2 - 0.5) - 0.5) * 1.2; vec2 w = fwidth(vMapW.xz) * 1.3; float l = 1.0 - smoothstep(0.0, 1.0, min(g.x / w.x, g.y / w.y)); diffuseColor.rgb *= 1.0 - l * 0.25; }`,
  grama: `{ float h = fract(sin(dot(floor(vMapW.xz * 2.0), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= 0.85 + h * 0.25; }`,
  faixa: `{ float d = step(0.5, fract((vMapW.x + vMapW.z) / 4.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.2, 0.22), d); }`,
  telhado: `{ float r = fract(vMapW.y * 3.0 + (vMapW.x + vMapW.z) * 0.0); float l = smoothstep(0.75, 0.95, r); diffuseColor.rgb *= 1.0 - l * 0.22; }`,
  agua: `{ float w = sin(vMapW.x * 1.3 + vMapW.z * 0.7) * sin(vMapW.z * 1.1 - vMapW.x * 0.4); diffuseColor.rgb *= 0.92 + w * 0.08; }`,
};
// dentro da cratera: concreto quebrado (mais escuro, manchado, sem janelas)
const CUT_GLSL = `{ float h = fract(sin(dot(floor(vMapW * 2.3), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.57), 0.6) * (0.78 + h * 0.22); }`;
// interior do prédio oco: reboco nas paredes, piso de tábuas e teto claro. SEM luz própria: recebe a luz
// e a sombra do mundo como o resto (de dia, claro onde o sol entra pelo buraco; à noite, escuro)
const ROOM_GLSL = `{ vec3 n = normalize(vMapN); vec3 c;
  if (n.y > 0.5) { float t = mapLine(vMapW, 1.6, 1.0); c = vec3(0.55, 0.43, 0.32) * (1.0 - t * 0.3); }
  else if (n.y < -0.5) c = vec3(0.9, 0.89, 0.86);
  else c = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.74), 0.75);
  diffuseColor.rgb = c * 0.85; }`;
const matCache = new Map();
function greyMaterial(color, grid, look = '') {
  const key = `${String(color).toLowerCase()}|${grid ? 1 : 0}|${look}`;
  let m = matCache.get(key);
  if (m) return m;
  const L = LOOK_GLSL[look] || '';
  m = new THREE.MeshStandardMaterial({ color, roughness: look === 'agua' ? 0.15 : look === 'janelas' ? 0.7 : 0.88, metalness: look === 'agua' ? 0.2 : 0,
    polygonOffset: look === 'faixa', polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.userData.shared = true;
  matCache.set(key, m);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMapNight = NIGHT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW;\nvarying vec3 vMapN;\nattribute float aCut;\nvarying float vCut;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMapW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMapN = mat3(modelMatrix) * objectNormal;\nvCut = aCut;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMapW;\nvarying vec3 vMapN;\nvarying float vCut;\nuniform float uMapNight;\nfloat mapBox(vec2 p, vec2 a, vec2 b, vec2 w){ vec2 s = smoothstep(a - w, a + w, p) * (1.0 - smoothstep(b - w, b + w, p)); return s.x * s.y; }\nfloat mapLine(vec3 p, float s, float w){ vec3 g = abs(fract(p / s - 0.5) - 0.5) * s; vec3 f = fwidth(p) * w; vec3 l = 1.0 - smoothstep(vec3(0.0), f, g); return max(max(l.x, l.y), l.z); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 mapGlow = vec3(0.0);\nif (vCut < 0.5) {\n' + (grid ? '{ float a = mapLine(vMapW, 1.0, 1.2) * 0.22 + mapLine(vMapW, 5.0, 1.6) * 0.3; diffuseColor.rgb *= 1.0 - min(a, 0.45); }\n' : '') + L + '\n} else if (vCut < 1.5) ' + CUT_GLSL + '\nelse ' + ROOM_GLSL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += mapGlow;');
  };
  m.customProgramCacheKey = () => 'map-grey5|' + (grid ? 1 : 0) + '|' + look;
  return m;
}

// onChange(objetos): chamado quando mudam os que outros sistemas usam (sacos de pancada, clareiras na grama)
export function createMapObjects({ scene = null, colliders, base = () => '', onChange = () => {} }) {
  let data = normalizeMap(null), key = '';
  const root = new THREE.Group();
  root.name = 'mapa';
  scene?.add(root);
  const groups = new Map(); // id → grupo

  // ---------- destruição ----------
  const carver = createMapCarver({ colliders });
  const debris = createDebris(scene, carver.settings);
  carver.hooks.onCarve = (st, info) => {
    debris.burst(st, info, st.o.color);
    if (info.mode !== 4) hooks.onBreak?.({ x: info.x, y: info.y, z: info.z }, info.r, info); // engolido (4): sem poeira
  };
  carver.hooks.onDirty = (st) => showCarved(st);
  carver.hooks.onRestore = (id) => unCarve(id);
  const hooks = { onBreak: null, onRebuild: null }; // onRebuild: multiplayer (pede ao servidor)
  // tira o objeto da malha junta: achata só os vértices dele (guarda uma cópia para voltar)
  function hideInBatch(g, on) {
    const ref = g.userData.batchRef;
    if (!ref || ref.hidden === on) return;
    const a = ref.mesh.geometry.attributes.position, s = ref.start * 3, e = (ref.start + ref.count) * 3;
    if (on) { ref.copy = a.array.slice(s, e); a.array.fill(0, s, e); }
    else if (ref.copy) { a.array.set(ref.copy, s); ref.copy = null; }
    ref.hidden = on;
    a.addUpdateRange(s, e - s); a.needsUpdate = true;
  }
  function showCarved(st) {
    const g = groups.get(st.id);
    if (!g || !g.userData.simple) return;
    const base = g.children[0];
    let vm = g.userData.voxel;
    if (!vm) {
      vm = g.userData.voxel = new THREE.Mesh(undefined, base.material);
      vm.castShadow = base.castShadow; vm.receiveShadow = true;
      vm.userData.mapId = st.id;
      g.add(vm);
    } else vm.geometry.dispose();
    vm.geometry = voxelGeometry(st);
    base.visible = false;
    hideInBatch(g, true);
    if (!(editing && hidden.has(st.id))) g.visible = true;
  }
  function unCarve(id) {
    const g = groups.get(id);
    if (!g || !g.userData.voxel) return;
    g.remove(g.userData.voxel); g.userData.voxel.geometry.dispose(); g.userData.voxel = null;
    g.children[0].visible = true;
    if (g.userData.batchRef) { hideInBatch(g, false); g.visible = false; }
  }

  // ---------- lote: formas simples juntas numa malha por material (bloco de 128 m) ----------
  const CHUNK = 256;
  const batch = new THREE.Group();
  batch.name = 'mapa-lote';
  root.add(batch);
  let editing = false, hidden = new Set(), batchTimer = 0;
  const stats = { objects: 0, batched: 0, meshes: 0 };
  function clearBatch() {
    for (const m of [...batch.children]) { batch.remove(m); m.geometry.dispose(); }
    for (const [id, g] of groups) { g.visible = !(editing && hidden.has(id)); g.userData.batchRef = null; }
  }
  function rebuildBatch() {
    clearTimeout(batchTimer); batchTimer = 0;
    clearBatch();
    stats.objects = groups.size; stats.batched = 0; stats.meshes = 0;
    if (editing) return;
    const buckets = new Map();
    for (const g of groups.values()) {
      const mesh = g.userData.simple && g.children[0];
      g.userData.batchRef = null;
      if (!mesh || !mesh.isMesh || g.userData.voxel) continue; // quebrado: desenha a própria malha
      g.updateMatrixWorld(true);
      let geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      if (geo.index) geo = geo.toNonIndexed();
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
      const key = `${mesh.material.uuid}|${mesh.castShadow ? 1 : 0}|${Math.floor(g.position.x / CHUNK)},${Math.floor(g.position.z / CHUNK)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: mesh.material, cast: mesh.castShadow, geos: [], groups: [] }));
      b.geos.push(geo); b.groups.push(g);
    }
    for (const b of buckets.values()) {
      const counts = b.geos.map((x) => x.attributes.position.count);
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((x) => x.dispose());
      if (!merged) continue;
      const m = new THREE.Mesh(merged, b.mat);
      m.castShadow = b.cast; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      batch.add(m);
      let start = 0;
      b.groups.forEach((g, i) => { g.visible = false; g.userData.batchRef = { mesh: m, start, count: counts[i], hidden: false }; start += counts[i]; });
      stats.batched += b.groups.length; stats.meshes++;
    }
  }
  const batchSoon = () => { if (editing) return; clearTimeout(batchTimer); batchTimer = setTimeout(rebuildBatch, 120); };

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
      const mesh = new THREE.Mesh(GEO[o.type] || GEO.box, greyMaterial(o.color, o.grid, o.look));
      mesh.scale.set(o.w, o.h, o.d);
      // chão fino (rua, calçada, faixa) não precisa fazer sombra
      mesh.castShadow = o.h > 0.4; mesh.receiveShadow = true;
      mesh.userData.mapId = o.id;
      g.add(mesh);
      g.userData.simple = true; // pode entrar no lote (malha junta)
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
    if (col) { carver.restore(o.id, { silent: true }); updateObjectColliders(colliders, o); carver.setObjects(data.objects); }
    if (special(o)) onChange(data.objects);
    if (editing && hidden.has(o.id)) g.visible = false;
    batchSoon();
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
      carver.setObjects(data.objects);
      rebuildBatch();
      onChange(data.objects);
      return true;
    },
    // o editor mexe em data.objects direto e chama estes
    refresh,
    place: (o) => { const g = groups.get(o.id); if (!g) return; place(g, o); if (special(o)) onChange(data.objects); batchSoon(); },
    add(o) { data.objects.push(o); return refresh(o); },
    remove(id) {
      const i = data.objects.findIndex((o) => o.id === id);
      if (i >= 0) { carver.restore(id, { silent: true }); const [o] = data.objects.splice(i, 1); updateObjectColliders(colliders, o, true); carver.setObjects(data.objects); if (special(o)) onChange(data.objects); }
      const g = groups.get(id);
      if (g) { disposeGroup(g); groups.delete(id); }
      batchSoon();
    },
    // editando: cada objeto separado (clicável, com setas); fora do editor: lote
    setEditing(on) {
      editing = !!on;
      if (!editing) hidden = new Set();
      else { carver.restoreAll(); debris.clear(); } // editando: tudo inteiro (o servidor também reconstrói)
      rebuildBatch();
    },
    carver, hooks,
    // golpe em área (poderes, quedas, batidas); editando não quebra nada
    hit: (center, radius, opts) => (editing ? 0 : carver.hit(center, radius, opts)),
    rip: (center, radius, opts) => (editing ? 0 : carver.rip(center, radius, opts)),
    nearest: (center, radius) => (editing ? Infinity : carver.nearest(center, radius)),
    eat: (center, r) => (editing ? 0 : carver.eat(center, r)),
    // pedaços de chão e pedra jogados por uma explosão perto do chão (só visual)
    spray: (center, radius, k) => debris.spray(center, radius, k),
    get debris() { return debris; },
    update(dt) { carver.update(dt); debris.update(dt); },
    rebuild() { if (carver.remote) hooks.onRebuild?.(); else { carver.restoreAll(); debris.clear(); } },
    clearDebris: () => debris.clear(),
    setHidden(ids) { hidden = new Set(ids); if (editing) for (const [id, g] of groups) g.visible = !hidden.has(id); },
    get stats() { return stats; },
    groupOf: (id) => groups.get(id) || null,
    byId: (id) => data.objects.find((o) => o.id === id) || null,
    markSaved(d) { key = JSON.stringify(normalizeMap(d)); },
  };
}
