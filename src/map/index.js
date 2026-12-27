import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { terrainHeight } from '../terrain.js';
import { loadCreatureAssets } from '../creatures/view.js';
import { TRAINING_TYPES } from '../training/sim.js';
import { buildTraining } from '../training/view.js';
import { groundMesh, drapeGround } from './ground.js';
import { normalizeMap, applyMapColliders, updateObjectColliders, isProp } from './defaults.js';
import { propParts, PROP_SIZE } from '../look/props.js';
import '../look/props-int.js';
import { signMesh } from '../look/sign.js';
import { createMapCarver } from './carve.js';
import { createLawn } from '../look/lawn.js';
import { setTerrain } from '../world/terrain-edits.js';
import { liftParts, setLifts } from '../world/lifts.js';
import { voxelGeometry, createDebris } from './carve-view.js';
import { lookMaterial, setMapNight, setLookTime, toneOf, batchMaterial } from '../look/facade.js';
import { createVoxelPool } from './voxel-pool.js';
import { createPropCull } from './prop-cull.js';
import { fitGeometry, fitVoxels, glassInner, FIT_ATTRS } from '../look/facade-fit.js';
import { isGlass, resetFit, GLASS_THIN } from '../look/facade-grid.js';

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

// materiais e acabamentos (compartilhados por cor + quadriculado + acabamento): src/look/facade.js
const greyMaterial = lookMaterial;
export { setMapNight, setLookTime };

const DARK_SIGNS = new Map(); // letreiro apagado: mesmo material com a luz em zero
const darkSign = (mats) => mats.map((m) => { if (!m.emissiveMap) return m; let d = DARK_SIGNS.get(m); if (!d) { d = m.clone(); d.onBeforeCompile = m.onBeforeCompile; d.customProgramCacheKey = m.customProgramCacheKey; d.emissiveIntensity = 0.04; DARK_SIGNS.set(m, d); } return d; });
const LIFT_MARK = { geo: new THREE.OctahedronGeometry(0.22), mat: new THREE.MeshBasicMaterial({ color: 0x4fc3ff }) }; // só no editor: onde clicar no elevador
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0), _col = new THREE.Color();

// onChange(objetos): chamado quando mudam os que outros sistemas usam (sacos de pancada, clareiras na grama)
export function createMapObjects({ scene = null, colliders, base = () => '', onChange = () => {} }) {
  let data = normalizeMap(null), key = '';
  const lawn = createLawn(); scene.add(lawn.mesh); // grama pintada por cima de rua e calçada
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
  // ---------- luzes: prédio com qualquer estrago fica todo apagado (janelas, letreiros e placas) ----------
  // o "prédio" é tudo que tem luz e encosta no que quebrou (andares de cima, letreiro, placas da fachada);
  // objetos com pasta "Cidade/Torre..." contam como um prédio só
  const lit = (o) => ['janelas', 'vidro', 'torre', 'podio', 'vitrine', 'letreiro'].includes(o.look) || /^(peca-(placa|toldo|marquise|varanda)|(peca-)?int-)/.test(o.look);
  const unitOf = (o) => /^Cidade\/Torre/.exec(o.folder)?.[0] || '';
  const damaged = new Set(), dark = new Set(); let darkTimer = 0;
  const half = (o) => { const a = THREE.MathUtils.degToRad(o.ry), c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return [(o.w * c + o.d * s) / 2, (o.w * s + o.d * c) / 2]; };
  function affected() {
    const set = new Set(), units = new Set(), boxes = [];
    for (const id of damaged) { const o = groups.get(id)?.userData.obj; if (!o || isProp(o)) continue; const u = unitOf(o); if (u) units.add(u); else if (o.h > 1.2 || lit(o)) boxes.push(o); } // (rua e calçada quebradas não apagam nada)
    if (!units.size && !boxes.length) return set;
    // dois passos: a base atingida acha o prédio; o prédio acha o resto das peças dele (vizinhos guardados: só calcula uma vez)
    let list = boxes;
    for (let pass = 0; pass < 2 && list.length; pass++) { const next = []; for (const b of list) for (const o of touching(b)) if (!set.has(o.id)) { set.add(o.id); if (!isProp(o)) next.push(o); } list = next; }
    if (units.size) { grid(); for (const u of units) for (const o of byUnit.get(u) || []) set.add(o.id); }
    return set;
  }
  // peças com luz encostadas em b (grade de 32 m)
  const near = new Map(); let litGrid = null, byUnit = new Map(); const LG = 32;
  function grid() {
    if (litGrid) return litGrid;
    litGrid = new Map(); byUnit = new Map();
    for (const o of data.objects) {
      if (!lit(o)) continue; const u = unitOf(o); if (u) { if (!byUnit.has(u)) byUnit.set(u, []); byUnit.get(u).push(o); continue; }
      const [w, d] = half(o); for (let i = Math.floor((o.x - w - 1) / LG); i <= Math.floor((o.x + w + 1) / LG); i++) for (let j = Math.floor((o.z - d - 1) / LG); j <= Math.floor((o.z + d + 1) / LG); j++) { const k = i * 100003 + j, a = litGrid.get(k); if (a) a.push(o); else litGrid.set(k, [o]); }
    }
    return litGrid;
  }
  function touching(b) {
    let r = near.get(b.id); if (r) return r; r = new Set();
    const G = grid(), [bw, bd] = half(b);
    for (let i = Math.floor((b.x - bw - 1) / LG); i <= Math.floor((b.x + bw + 1) / LG); i++) for (let j = Math.floor((b.z - bd - 1) / LG); j <= Math.floor((b.z + bd + 1) / LG); j++) {
      for (const o of G.get(i * 100003 + j) || []) { const [w, d] = half(o), pad = isProp(o) ? 0.35 : -0.2; if (Math.abs(o.x - b.x) < bw + w + pad && Math.abs(o.z - b.z) < bd + d + pad) r.add(o); }
    }
    near.set(b.id, r); return r;
  }
  const _tint = new THREE.Color();
  function setDark(id, k) { // k: 0 aceso .. 1 apagado
    const g = groups.get(id); if (!g) return; const ref = g.userData.batchRef, o = g.userData.obj;
    if (ref?.inst) { _tint.set(g.userData.tint); if (k > 0.5) _tint.r += 10; if (ref.kind) { if (!ref.inst.every((m) => m.material.transparent)) ref.kind.tint(ref.i, _tint); return; } for (const m of ref.inst) { if (m.material.transparent) continue; m.setColorAt(ref.i, _tint); m.instanceColor.needsUpdate = true; } return; }
    if (o.look === 'letreiro') { const m = g.children[0]; if (m) { m.userData.lit ??= m.material; m.material = k > 0.5 ? darkSign(m.userData.lit) : m.userData.lit; } return; }
    const fill = (geo, a, b) => { let t = geo.attributes.aOff; if (!t) { t = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1); geo.setAttribute('aOff', t); } t.array.fill(k, a, b); t.addUpdateRange(a, b - a); t.needsUpdate = true; };
    if (ref?.mesh) fill(ref.mesh.geometry, ref.start, ref.start + ref.count);
    if (g.userData.voxel === true) pool.dark(id, k); else if (g.userData.voxel) fill(g.userData.voxel.geometry, 0, g.userData.voxel.geometry.attributes.position.count);
  }
  function lights() { // recalcula quem está apagado; ao apagar, a luz pisca duas vezes antes de morrer
    clearTimeout(darkTimer); darkTimer = 0; const now = affected();
    for (const id of dark) if (!now.has(id)) { dark.delete(id); setDark(id, 0); }
    const fresh = [...now].filter((id) => !dark.has(id)); for (const id of fresh) dark.add(id);
    [[0, 1], [90, 0.25], [150, 1], [260, 0.45], [330, 1]].forEach(([t, k]) => (t ? setTimeout(() => { for (const id of fresh) if (dark.has(id)) setDark(id, k); }, t) : fresh.forEach((id) => setDark(id, k))));
    hooks.onDark?.(dark, units());
  }
  const units = () => { const u = new Set(); for (const id of damaged) { const o = groups.get(id)?.userData.obj; if (o && !isProp(o)) { const k = unitOf(o); if (k) u.add(k); } } return u; };
  const lightsSoon = () => { if (!darkTimer) darkTimer = setTimeout(lights, 30); };
  const hooks = { onBreak: null, onRebuild: null, onDark: null }; // onRebuild: multiplayer (pede ao servidor)
  // tira o objeto da malha junta: achata só os vértices dele (guarda uma cópia para voltar)
  function hideInBatch(g, on) {
    const ref = g.userData.batchRef;
    if (!ref || ref.hidden === on) return;
    if (ref.inst) { // peça instanciada: some encolhendo a zero
      ref.hidden = on; if (ref.kind) { ref.kind.hide(ref.i, on); return; }
      for (const m of ref.inst) { m.setMatrixAt(ref.i, on ? ZERO_M : g.children[0].matrixWorld); m.instanceMatrix.needsUpdate = true; }
      return;
    }
    const a = ref.mesh.geometry.attributes.position, s = ref.start * 3, e = (ref.start + ref.count) * 3;
    if (on) { ref.copy = a.array.slice(s, e); a.array.fill(0, s, e); }
    else if (ref.copy) { a.array.set(ref.copy, s); ref.copy = null; }
    ref.hidden = on;
    a.addUpdateRange(s, e - s); a.needsUpdate = true;
  }
  function showCarved(st) {
    const g = groups.get(st.id);
    if (!g || !(g.userData.simple || g.userData.prop)) return;
    if (!damaged.has(st.id)) { damaged.add(st.id); lightsSoon(); }
    if (g.userData.prop) { // peça pronta: sai inteira (os pedaços voam: debris)
      g.userData.gone = true; hideInBatch(g, true); g.visible = false;
      return;
    }
    const base = g.children[0];
    let vm = g.userData.voxel;
    const bm = batchMaterial(st.o);
    if (bm) { // no lote dos quebrados
      g.updateMatrixWorld(true); g.userData.voxel = true;
      pool.put(st.id, `${bm.uuid}|${base.castShadow ? 1 : 0}|${Math.floor(g.position.x / CHUNK)},${Math.floor(g.position.z / CHUNK)}`, bm, base.castShadow, fitVoxels(voxelGeometry(st), st.o, data.objects), g.matrixWorld, toneOf(st.o.color), dark.has(st.id) ? 1 : 0);
      base.visible = false; hideInBatch(g, true); g.visible = false;
      return;
    }
    if (!vm) {
      vm = g.userData.voxel = new THREE.Mesh(undefined, base.material);
      vm.castShadow = base.castShadow; vm.receiveShadow = true;
      vm.userData.mapId = st.id;
      g.add(vm);
    } else vm.geometry.dispose();
    vm.geometry = fitVoxels(voxelGeometry(st), st.o, data.objects); glassInner(vm);
    if (dark.has(st.id)) setDark(st.id, 1);
    base.visible = false;
    hideInBatch(g, true);
    if (!(editing && hidden.has(st.id))) g.visible = true;
  }
  function unCarve(id) {
    if (damaged.delete(id)) lightsSoon();
    const g = groups.get(id);
    if (g?.userData.gone) { g.userData.gone = false; if (g.userData.batchRef) hideInBatch(g, false); else g.visible = !(editing && hidden.has(id)); return; }
    if (!g || !g.userData.voxel) return;
    if (g.userData.voxel === true) pool.drop(id); else { g.remove(g.userData.voxel); g.userData.voxel.geometry.dispose(); }
    g.userData.voxel = null;
    g.children[0].visible = true;
    if (g.userData.batchRef) { hideInBatch(g, false); g.visible = false; } else g.visible = !(editing && hidden.has(id));
  }

  // um exemplar do vidro azul sempre na cena (bem embaixo do chão, fora da vista): o shader fica pronto no carregamento,
  // mesmo que o mapa não tenha nenhum, e não trava ao escolher o acabamento no editor
  { const m = new THREE.Mesh(fitGeometry(GEO.box, { type: 'box', look: 'vidro-azul', w: 1, h: 1, d: 0.2 }, []), greyMaterial('#3f86c2', false, 'vidro-azul')); m.receiveShadow = true; m.position.y = -900; m.name = 'vidro-aquecimento'; glassInner(m); root.add(m); }

  // ---------- lote: formas simples juntas numa malha por material (bloco de 128 m) ----------
  const CHUNK = 256;
  const batch = new THREE.Group();
  batch.name = 'mapa-lote';
  root.add(batch);
  const pool = createVoxelPool(root); // prédios quebrados
  const props = createPropCull(); // peças da rua
  let signs = [], signsN = -1;
  let gear = [], gearN = -1; // sacos de pancada e golpeadores
  batch.updateMatrixWorld = () => {}; // tudo aqui já está na posição do mundo e não se mexe: não recalcula a cada quadro
  let editing = false, hidden = new Set(), batchTimer = 0;
  const stats = { objects: 0, batched: 0, meshes: 0 };
  const interior = []; // malhas de dentro dos prédios: só desenha de perto (src/world/interiors.js)
  const isInt = (o) => /^(peca-)?int-/.test(o.look), chunkOf = (g) => (isInt(g.userData.obj) ? g.userData.obj.folder : `${Math.floor(g.position.x / CHUNK)},${Math.floor(g.position.z / CHUNK)}`);
  function markInterior(m, g) { if (!isInt(g.userData.obj)) return; if (!m.isInstancedMesh) m.geometry.computeBoundingSphere(); const s = m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere; m.userData.center = s.center; m.userData.reach = s.radius; m.castShadow = false; interior.push(m); }
  function clearBatch() {
    interior.length = 0; props.clear();
    for (const m of [...batch.children]) { batch.remove(m); if (m.isInstancedMesh) m.dispose(); if (!m.userData.keepGeo) m.geometry.dispose(); }
    for (const [id, g] of groups) { g.visible = !(editing && hidden.has(id)) && !g.userData.gone; g.userData.batchRef = null; }
  }
  function rebuildBatch() {
    clearTimeout(batchTimer); batchTimer = 0;
    clearBatch(); lawn.rebuild(data.objects); near.clear(); litGrid = null;
    stats.objects = groups.size; stats.batched = 0; stats.meshes = 0;
    if (editing) return;
    const buckets = new Map(), inst = new Map();
    for (const g of groups.values()) {
      if (g.userData.prop && g.userData.prop !== 'letreiro') {
        // peças iguais no mesmo bloco: desenhadas juntas (instâncias)
        g.updateMatrixWorld(true); g.userData.batchRef = null;
        const k = `${g.userData.prop}|${isInt(g.userData.obj) ? chunkOf(g) : ''}`; // (as da rua: um desenho só por forma)
        let b = inst.get(k); if (!b) inst.set(k, (b = { id: g.userData.prop, groups: [] })); b.groups.push(g);
        continue;
      }
      const mesh = g.userData.simple && g.children[0];
      g.userData.batchRef = null;
      if (!mesh || !mesh.isMesh || g.userData.voxel) continue; // quebrado: desenha a própria malha
      g.updateMatrixWorld(true);
      let geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      if (geo.index) geo = geo.toNonIndexed();
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && !FIT_ATTRS.includes(k)) geo.deleteAttribute(k);
      // mesmo acabamento, cores diferentes: um lote só (a cor vai nos cantos)
      const o = g.userData.obj, mat = batchMaterial(o) || mesh.material, nv = geo.attributes.position.count;
      if (mat !== mesh.material) { const t = toneOf(o.color), T = new Float32Array(nv * 3); for (let i = 0; i < T.length; i += 3) { T[i] = t[0]; T[i + 1] = t[1]; T[i + 2] = t[2]; } geo.setAttribute('aTone', new THREE.BufferAttribute(T, 3)); }
      geo.setAttribute('aOff', new THREE.BufferAttribute(new Float32Array(nv), 1)); // já existe: apagar a luz não cria memória nova jogando
      const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${chunkOf(g)}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat, cast: mesh.castShadow, geos: [], groups: [] }));
      b.geos.push(geo); b.groups.push(g);
    }
    for (const b of inst.values()) {
      const ms = propParts(b.id).map((p) => {
        const m = new THREE.InstancedMesh(p.geo, p.mat, b.groups.length);
        m.castShadow = p.cast !== false; m.receiveShadow = true; if (p.depth) m.customDepthMaterial = p.depth;
        m.userData.keepGeo = true; m.matrixAutoUpdate = false;
        b.groups.forEach((g, i) => { m.setMatrixAt(i, g.userData.gone ? ZERO_M : g.children[0].matrixWorld); m.setColorAt(i, _col.set(g.userData.tint)); });
        m.computeBoundingSphere(); batch.add(m); markInterior(m, b.groups[0]);
        return m;
      });
      let kind = null;
      if (!isInt(b.groups[0].userData.obj)) { // da rua: só as visíveis, até uma distância conforme o tamanho
        const r = Math.max(...ms.map((m) => { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.radius; }));
        kind = props.kind(ms, b.groups.map((g) => g.children[0].matrixWorld), b.groups.map((g) => new THREE.Color(g.userData.tint)), 290 + r * 42);
        b.groups.forEach((g, i) => { if (g.userData.gone) kind.hide(i, true); });
      }
      b.groups.forEach((g, i) => { g.visible = false; g.userData.batchRef = { inst: ms, kind, i, hidden: !!g.userData.gone }; });
      stats.batched += b.groups.length; stats.meshes += ms.length;
    }
    for (const b of buckets.values()) {
      const counts = b.geos.map((x) => x.attributes.position.count);
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((x) => x.dispose());
      if (!merged) continue;
      const m = new THREE.Mesh(merged, b.mat);
      m.castShadow = b.cast; m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      batch.add(m); markInterior(m, b.groups[0]);
      if (b.mat.userData.inner) { const k = glassInner(m); k.matrixAutoUpdate = false; } // vidro azul: o lado de dentro
      let start = 0;
      b.groups.forEach((g, i) => { g.visible = false; g.userData.batchRef = { mesh: m, start, count: counts[i], hidden: false }; start += counts[i]; });
      stats.batched += b.groups.length; stats.meshes++;
    }
    for (const id of dark) setDark(id, 1);
  }
  let lawnTimer = 0; // editando não há lote, mas o gramado acompanha
  const batchSoon = () => { if (editing) { clearTimeout(lawnTimer); lawnTimer = setTimeout(() => lawn.rebuild(data.objects), 250); return; } clearTimeout(batchTimer); batchTimer = setTimeout(rebuildBatch, 120); };

  function place(g, o) {
    g.position.set(o.x, terrainHeight(o.x, o.z) + o.y, o.z);
    g.rotation.set(0, THREE.MathUtils.degToRad(o.ry), 0);
    if (g.userData.ground) drapeGround(g.userData.ground, g, o);
  }
  function build(o) {
    const g = new THREE.Group();
    g.userData.mapId = o.id; g.userData.obj = o;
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
    } else if (o.type === 'lift') {
      // elevador: cabine e poço prontos (as portas que abrem são de src/world/interiors.js)
      for (const p of liftParts(o)) {
        if (p.prop) { for (const q of propParts(p.prop)) { const m = new THREE.Mesh(q.geo, q.mat); m.position.set(p.lx, p.ly, p.lz); m.scale.setScalar(p.k); m.receiveShadow = true; g.add(m); } continue; }
        const m = new THREE.Mesh(fitGeometry(GEO.box, p, []), greyMaterial(p.color, false, p.look));
        m.position.set(p.lx, p.ly, p.lz); m.scale.set(p.w, p.h, p.d); m.castShadow = p.h > 3; m.receiveShadow = true; g.add(m);
      }
      for (const f of o.stops) { const m = new THREE.Mesh(LIFT_MARK.geo, LIFT_MARK.mat); m.position.y = f.y + 1.3; m.visible = editing; m.userData.editorOnly = true; g.add(m); }
      g.traverse((x) => { x.userData.mapId = o.id; });
    } else if (TRAINING_TYPES.includes(o.type)) {
      const t = buildTraining(o);
      g.userData.training = t.userData.training;
      g.add(...t.children);
    } else if (isProp(o)) {
      // peça pronta (árvore, carro, poste, letreiro...): só o desenho muda, a colisão é a da forma
      g.userData.prop = o.look; g.userData.tint = o.color;
      if (o.look === 'letreiro') g.add(signMesh(o));
      else {
        const S = PROP_SIZE[o.look], holder = new THREE.Group();
        holder.scale.set(o.w / S[0], o.h / S[1], o.d / S[2]);
        for (const p of propParts(o.look)) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = p.cast !== false; m.receiveShadow = true; if (p.depth) m.customDepthMaterial = p.depth; holder.add(m); }
        g.add(holder);
      }
      g.traverse((x) => { x.userData.mapId = o.id; });
    } else {
      const mesh = new THREE.Mesh(fitGeometry(GEO[o.type] || GEO.box, o, data.objects), greyMaterial(o.color, o.grid, o.look));
      mesh.scale.set(o.w, o.h, o.d);
      // chão fino (rua, calçada, faixa) não precisa fazer sombra
      mesh.castShadow = o.h > 0.4 && o.look !== 'vitrine' && !isInt(o) && !(isGlass(o.look) && Math.min(o.w, o.h, o.d) <= GLASS_THIN); mesh.receiveShadow = true;
      mesh.userData.mapId = o.id; glassInner(mesh);
      g.add(mesh);
      g.userData.simple = true; // pode entrar no lote (malha junta)
    }
    place(g, o);
    return g;
  }
  function disposeGroup(g) {
    root.remove(g); if (g.userData.voxel === true) pool.drop(g.userData.mapId);
    // só materiais próprios (os do modelo sem cor por cima são do cache e servem a outros)
    g.traverse((x) => { if (!x.isMesh || !x.userData.own) return; for (const m of [].concat(x.material)) m.dispose(); if (x.userData.ownGeo) x.geometry.dispose(); });
  }
  function refresh(o, { colliders: col = true } = {}) {
    const old = groups.get(o.id);
    if (old) disposeGroup(old);
    resetFit(data.objects); // as fachadas olham os vizinhos
    const g = build(o);
    groups.set(o.id, g);
    root.add(g);
    if (col) { carver.restore(o.id, { silent: true }); updateObjectColliders(colliders, o); carver.setObjects(data.objects); }
    if (special(o)) onChange(data.objects);
    if (o.type === 'lift') setLifts(data.objects);
    if (editing && hidden.has(o.id)) g.visible = false;
    batchSoon();
    return g;
  }

  let settingTerrain = false;
  // o terreno mudou embaixo dos objetos: assenta de novo quem está na região (e as colisões)
  function reseat(r) {
    if (settingTerrain) return;
    for (const o of data.objects) { const g = groups.get(o.id), w = o.type === 'ground' ? Math.hypot(o.w, o.d) / 2 : 0; if (g && o.x > r.x0 - w && o.x < r.x1 + w && o.z > r.z0 - w && o.z < r.z1 + w) { place(g, o); if (o.type === 'lift') updateObjectColliders(colliders, o); } }
    for (const c of colliders) c._top = undefined;
    setLifts(data.objects); onChange(data.objects); batchSoon();
  }

  const special = (o) => ['ground', 'rival'].includes(o.type) || TRAINING_TYPES.includes(o.type);

  return {
    root,
    get data() { return data; },
    set(d) {
      const n = normalizeMap(d), k = JSON.stringify(n);
      if (k === key) return false; // igual ao que já está (ex.: o próprio editor acabou de salvar)
      key = k; data = n; settingTerrain = true; setTerrain(n.terrain); settingTerrain = false; // o chão primeiro: os objetos se apoiam nele
      for (const g of groups.values()) disposeGroup(g);
      groups.clear(); damaged.clear(); dark.clear();
      for (const o of data.objects) { const g = build(o); groups.set(o.id, g); root.add(g); }
      applyMapColliders(colliders, data);
      carver.setObjects(data.objects);
      rebuildBatch();
      onChange(data.objects);
      return true;
    },
    // o editor mexe em data.objects direto e chama estes
    refresh, reseat,
    place: (o) => { const g = groups.get(o.id); if (!g) return; place(g, o); if (special(o)) onChange(data.objects); if (o.type === 'lift') setLifts(data.objects); batchSoon(); },
    add(o) { data.objects.push(o); return refresh(o); },
    remove(id) {
      const i = data.objects.findIndex((o) => o.id === id);
      if (i >= 0) { carver.restore(id, { silent: true }); const [o] = data.objects.splice(i, 1); updateObjectColliders(colliders, o, true); carver.setObjects(data.objects); if (special(o)) onChange(data.objects); if (o.type === 'lift') setLifts(data.objects); }
      const g = groups.get(id);
      if (g) { disposeGroup(g); groups.delete(id); }
      batchSoon();
    },
    // editando: cada objeto separado (clicável, com setas); fora do editor: lote
    setEditing(on) {
      editing = !!on;
      if (!editing) hidden = new Set();
      for (const g of groups.values()) if (g.userData.obj.type === 'lift') g.traverse((x) => { if (x.userData.editorOnly) x.visible = editing; });
      if (editing) { carver.restoreAll(); debris.clear(); } // editando: tudo inteiro (o servidor também reconstrói)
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
    get debris() { return debris; }, get dark() { return dark; }, get interior() { return interior; },
    // chamado a cada quadro: cullProps(câmera, centro, raio da sombra, altura do espelho da rua)
    cullProps: props.update, props,
    update(dt) { carver.update(dt); debris.update(dt); },
    rebuild() { if (carver.remote) hooks.onRebuild?.(); else { carver.restoreAll(); debris.clear(); } },
    clearDebris: () => debris.clear(),
    setHidden(ids) { hidden = new Set(ids); if (editing) for (const [id, g] of groups) g.visible = !hidden.has(id); },
    // peças sem lote (letreiros): somem de longe, conforme o tamanho (main.js cullFar)
    get signs() { if (signsN !== root.children.length) { signsN = root.children.length; signs = root.children.filter((g) => /^letreiro/.test(g.userData.obj?.look || '')); } return signs; },
    get gear() { if (gearN !== root.children.length) { gearN = root.children.length; gear = root.children.filter((g) => g.userData.obj && /^(bag|striker)$/.test(g.userData.obj.type)); } return gear; },
    get stats() { return stats; }, get pool() { return pool; },
    groupOf: (id) => groups.get(id) || null,
    byId: (id) => data.objects.find((o) => o.id === id) || null,
    markSaved(d) { key = JSON.stringify(normalizeMap(d)); },
  };
}
