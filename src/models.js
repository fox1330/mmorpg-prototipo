import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

// ---------------------------------------------------------------------------
// Importador genérico de modelos 3D: FBX, GLB/GLTF e OBJ.
// - Aceita uma URL (arquivo do projeto) ou arquivos soltos (arrastar e soltar / seletor).
// - Texturas: procura pelo NOME do arquivo (ignora a pasta original de quem exportou)
//   entre os arquivos enviados junto, ou em assets/models/textures/ quando vem de URL.
// - Se uma textura não existir, o material fica com uma cor sólida em vez de preto.
// - Normaliza: pés no chão (y=0), centralizado e com a altura desejada.
// ---------------------------------------------------------------------------

// prepare(modelo): o jogo liga aqui o preparo na placa de vídeo (graphics.js): o modelo só é entregue com shader e texturas
// prontos, em vez de travar o jogo quando aparece
export const modelHooks = { prepare: null };
export const SUPPORTED = ['fbx', 'glb', 'gltf', 'obj'];
const ext = (name) => name.split('?')[0].split('.').pop().toLowerCase();
const baseName = (p) => decodeURIComponent(p).split(/[\\/]/).pop().toLowerCase();

// Cores de reserva por nome de material (quando a textura não foi encontrada)
function fallbackColor(name = '') {
  const n = name.toLowerCase();
  if (/tooth|teeth|dente|claw|nail|garra/.test(n)) return 0xe8e0c8;
  if (/tongue|lingua|mouth|gum/.test(n)) return 0xa03a3a;
  if (/eye|olho/.test(n)) return 0xd8b030;
  if (/body|fur|skin|pelo|corpo/.test(n)) return 0x8a7058;
  return 0x8a8a8a;
}

/**
 * @param {string|File|File[]} source URL ou arquivo(s). Com vários arquivos, o modelo é o
 *        primeiro com extensão suportada e os demais são usados como texturas.
 * @param {{height?: number}} opts altura final em metros
 * @returns {Promise<{root: THREE.Group, model: THREE.Object3D, animations: THREE.AnimationClip[], name: string, radius: number}>}
 */
// quantos modelos ainda estão carregando (a tela de carregamento espera chegar a zero)
let pending = 0;
const idleWaiters = [];
export const modelsPending = () => pending;
export function modelsIdle(maxMs = 15000) {
  if (!pending) return Promise.resolve(true);
  return new Promise((res) => { idleWaiters.push(res); setTimeout(() => res(false), maxMs); });
}
export async function loadModel(source, opts) {
  pending++;
  try { return await loadModelNow(source, opts); }
  finally { if (--pending === 0) setTimeout(() => { if (!pending) for (const r of idleWaiters.splice(0)) r(true); }, 50); } // quem pediu já colocou na cena
}
async function loadModelNow(source, { height = 2 } = {}) {
  const files = source instanceof File ? [source] : Array.isArray(source) ? source : null;
  let url, name, blobUrls = [];
  const byName = new Map();

  const manager = new THREE.LoadingManager();
  const failed = new Set();
  manager.onError = (u) => failed.add(u);

  if (files) {
    const modelFile = files.find((f) => SUPPORTED.includes(ext(f.name)));
    if (!modelFile) throw new Error('Nenhum arquivo de modelo suportado (' + SUPPORTED.join(', ') + ')');
    for (const f of files) {
      const u = URL.createObjectURL(f);
      blobUrls.push(u);
      byName.set(f.name.toLowerCase(), u);
    }
    url = byName.get(modelFile.name.toLowerCase());
    name = modelFile.name;
    // Redireciona pedidos de textura para os arquivos enviados junto
    manager.setURLModifier((u) => {
      if (u.startsWith('blob:') && blobUrls.includes(u)) return u;
      return byName.get(baseName(u)) || u;
    });
  } else {
    url = source;
    name = source.split('/').pop();
    const dir = source.substring(0, source.lastIndexOf('/') + 1);
    // Caminhos absolutos do PC de quem exportou (ex.: D:\...\textures\X.png) → assets/models/textures/X.png
    manager.setURLModifier((u) => {
      if (u === source || u.startsWith('data:') || u.startsWith('blob:')) return u;
      return dir + 'textures/' + baseName(u);
    });
  }

  const type = ext(name);
  let model, animations = [];
  try {
    if (type === 'fbx') {
      model = await new FBXLoader(manager).loadAsync(url);
      animations = model.animations || [];
    } else if (type === 'glb' || type === 'gltf') {
      const gltf = await new GLTFLoader(manager).loadAsync(url);
      model = gltf.scene;
      animations = gltf.animations || [];
    } else if (type === 'obj') {
      model = await new OBJLoader(manager).loadAsync(url);
    } else {
      throw new Error('Formato não suportado: .' + type);
    }
  } finally {
    // aguarda texturas terminarem (ou falharem) antes de liberar as URLs temporárias
    await new Promise((res) => {
      if (manager.itemsLoaded >= manager.itemsTotal) return res();
      manager.onLoad = res;
      setTimeout(res, 8000);
    });
    blobUrls.forEach((u) => URL.revokeObjectURL(u));
  }

  // Remove luzes e câmeras que vêm junto da cena exportada (Blender costuma incluir;
  // uma luz de intensidade 1000 estoura a iluminação do jogo inteiro)
  const strip = [];
  model.traverse((o) => { if (o.isLight || o.isCamera) strip.push(o); });
  strip.forEach((o) => o.parent?.remove(o));

  // Materiais: sombras, texturas ausentes → cor sólida, cores corretas
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.map) {
        const img = m.map.image;
        const broken = !img || (img.width === 0) || (m.map.source?.data == null);
        if (broken) {
          m.map = null;
          m.color?.setHex(fallbackColor(m.name || o.name));
        } else {
          m.map.colorSpace = THREE.SRGBColorSpace;
        }
      } else if (m.color && m.color.getHex() === 0xffffff) {
        m.color.setHex(fallbackColor(m.name || o.name));
      }
      if ('shininess' in m) m.shininess = Math.min(m.shininess ?? 10, 12);
      m.needsUpdate = true;
    });
  });

  try { await modelHooks.prepare?.(model); } catch (e) { console.warn('[modelo] preparo', e); }

  // Normaliza tamanho e origem
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const s = size.y > 0 ? height / size.y : 1;
  model.scale.multiplyScalar(s);
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));

  const root = new THREE.Group();
  root.name = name;
  const pivot = new THREE.Group(); // pivô para animação procedural / correção de rotação
  pivot.add(model);
  root.add(pivot);
  root.userData.pivot = pivot;

  const radius = Math.max(size.x, size.z) * s * 0.5;
  return { root, model, pivot, animations, name, radius };
}

// Arrastar e soltar arquivos na janela → callback(files)
export function enableDropImport(onFiles) {
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) onFiles(files);
  });
}

// Abre o seletor de arquivos do sistema
export function pickFiles(onFiles) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = SUPPORTED.map((e) => '.' + e).join(',') + ',image/*';
  input.onchange = () => { if (input.files.length) onFiles([...input.files]); };
  input.click();
}
