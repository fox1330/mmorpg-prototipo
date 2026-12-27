import * as THREE from 'three';
import { uniformMaterial } from '../look/body.js';
import { CLOTHES, colorsOf, normalizeWear } from './items.js';
import { OUTFITS } from './parts.js';
import { createCloth } from './cloth.js';

// ---------------------------------------------------------------------------
// Veste o boneco (buildModel): roupa e capa.
//   dress(model, { r, c })   troca tudo (chamar de novo com a mesma roupa não faz nada)
//   undress(model)           tira (volta ao corpo com a roupa básica)
//   outfitBase(r)            cores do corpo por baixo { shirt, pants } ou null = uniforme
//   freshColors(id)          a cor mudou no painel: refaz a roupa nas próximas vezes
// As peças são userData.base: a transformação esconde junto com o corpo. A geometria de cada roupa é feita uma vez e
// serve para todos. Todos os materiais daqui usam o mesmo shader do uniforme (nada compila no meio do jogo).
// ---------------------------------------------------------------------------
const built = new Map(); // id → roupa pronta
const outfit = (id) => { if (!OUTFITS[id]) return null; if (!built.has(id)) built.set(id, OUTFITS[id](colorsOf(id))); return built.get(id); };
export const outfitBase = (id) => { const o = outfit(id); return o ? { shirt: o.shirt, pants: o.pants } : null; };
let version = 0;
export function freshColors(id) { built.delete(id); version++; }

const M = new Map();
function material(kind, gema) {
  const key = kind + (kind === 'brilho' ? gema : ''); if (M.has(key)) return M.get(key);
  const m = uniformMaterial().clone(); m.color.set('#ffffff');
  if (kind === 'tecido') { m.roughness = 0.86; } else if (kind === 'couro') { m.roughness = 0.46; } else if (kind === 'metal') { m.metalness = 0.82; m.roughness = 0.3; } else if (kind === 'fosco') { m.metalness = 0.25; m.roughness = 0.74; } else if (kind === 'aco') { m.metalness = 0.7; m.roughness = 0.5; } else { m.color.set(gema); m.emissive.set(gema); m.emissiveIntensity = 1.6; m.roughness = 0.2; }
  M.set(key, m); return m;
}
const JOINTS = { torso: ['torso'], head: ['head'], arm: ['armL', 'armR'], elbow: ['elbowL', 'elbowR'], leg: ['legL', 'legR'], knee: ['kneeL', 'kneeR'] };

export function undress(model) {
  const d = model.dressed; if (!d) return;
  for (const o of d.meshes) o.removeFromParent();
  for (const c of d.cloths) c.dispose();
  model.dressed = null;
}
export function dress(model, wear) {
  const w = normalizeWear(wear), key = w.r + '|' + w.c + '|' + version;
  if (model.dressed?.key === key) return;
  undress(model);
  const d = model.dressed = { key, wear: w, meshes: [], cloths: [] }, o = outfit(w.r);
  // transformado ou com modelo importado: a roupa nasce escondida, como o resto do corpo
  const ref = model.head.children.find((x) => x.isMesh && x.name !== 'charHair' && (x.userData.base || x.userData.proc)), show = ref ? ref.visible : true, proc = !!ref?.userData.proc;
  const mark = (m) => { m.visible = show; if (proc) { m.userData.base = false; m.userData.proc = true; } else m.userData.base = true; };
  if (o) for (const [j, kinds] of Object.entries(o.parts)) for (const [kind, geo] of Object.entries(kinds)) JOINTS[j].forEach((name, i) => {
    const m = new THREE.Mesh(Array.isArray(geo) ? geo[i] : geo, material(kind, o.gema)); m.name = 'roupa'; m.castShadow = (kind === 'metal' || kind === 'fosco') && (j === 'arm' || j === 'torso'); m.receiveShadow = true; mark(m); model[name].add(m); d.meshes.push(m);
  });
  const cloth = (kind, colors) => { const c = createCloth(model, kind, colors); c.meshes.forEach(mark); d.cloths.push(c); };
  if (o?.cloth === 'cauda') { const c = colorsOf(w.r); cloth('cauda', { pano: c.tecido, forro: c.forro }); }
  if (o?.cloth === 'cachecol') { const c = colorsOf(w.r); cloth('cachecol', { pano: c.cachecol }); }
  if (w.c) cloth(CLOTHES[w.c].cloth || 'viagem', colorsOf(w.c));
  model.weaponHolder?.refit?.(); // as armas guardadas encostam na roupa nova
}
export const wearName = (w) => [CLOTHES[w.r]?.name, CLOTHES[w.c]?.name].filter(Boolean).join(' + ');
