import { buildModel } from '../player.js';
import { finishRig } from '../anim/gait.js';
import { applyCharacterLook } from '../character/look.js';
import { CLOTHES, normalizeWear } from './items.js';

// ---------------------------------------------------------------------------
// Manequins vestidos: todo objeto do mapa chamado "Pedestal: <id da roupa>" (editor F4 → Mapa) mostra a roupa em cima
// dele, virada para onde o objeto olha (giro). A capa é a de verdade e balança.
//   "Pedestal: armadura"        "Pedestal: jaqueta + capaViagem"
//   const st = createStands({ scene, mapObjects, camera })   st.update(dt)
// ---------------------------------------------------------------------------
export function createStands({ scene, mapObjects, camera, distance = 32 }) {
  const list = new Map(); let t = 0;
  function make(o, ids) {
    const m = buildModel(), a = ids[0], b = ids[1], r = CLOTHES[a]?.slot === 'c' ? '' : a, gift = CLOTHES[a]?.gives?.find((x) => CLOTHES[x].slot === 'c');
    applyCharacterLook(m, { skin: '#cbbfae', eyes: '#cbbfae', hair: 'careca', hairColor: '#000000', wear: normalizeWear({ r, c: b || (r ? gift : a) || '' }) });
    m.head.traverse((x) => { if (x.isMesh && x.material === m.mats?.eyes) x.visible = false; });
    m.armL.rotation.z = 0.16; m.armR.rotation.z = -0.16; m.armL.rotation.x = 0.06; m.armR.rotation.x = -0.1; m.root.rotation.order = 'YXZ'; m.root.name = 'manequim';
    scene.add(m.root); finishRig(m); return m;
  }
  function sync() {
    const seen = new Set();
    for (const o of mapObjects.data?.objects || []) {
      if (!o.name?.startsWith('Pedestal: ')) continue;
      const ids = o.name.slice(10).split('+').map((s) => s.trim()).filter((id) => CLOTHES[id]); if (!ids.length) continue;
      seen.add(o.id); let s = list.get(o.id); const key = ids.join('+');
      if (s && s.key !== key) { drop(o.id); s = null; }
      if (!s) list.set(o.id, s = { key, m: make(o, ids) });
      const g = mapObjects.groupOf(o.id); s.gone = !!g?.userData.gone; // pedestal quebrado ou escondido: o manequim some junto
      s.m.root.position.set(o.x, 0.5 + (o.y || 0) + (o.h || 0), o.z); s.m.root.rotation.y = (o.ry || 0) * Math.PI / 180;
    }
    for (const id of [...list.keys()]) if (!seen.has(id)) drop(id);
  }
  function drop(id) { const s = list.get(id); if (!s) return; scene.remove(s.m.root); for (const c of s.m.dressed?.cloths || []) c.dispose(); for (const x of Object.values(s.m.mats || {})) x.dispose?.(); list.delete(id); }
  sync();
  return {
    list, sync,
    showAll(v) { for (const s of list.values()) s.m.root.visible = v; },
    update(dt) { if ((t -= dt) < 0) { t = 1; sync(); } for (const s of list.values()) s.m.root.visible = !s.gone && camera.position.distanceToSquared(s.m.root.position) < distance * distance; },
  };
}
