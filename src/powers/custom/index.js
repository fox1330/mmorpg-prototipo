import * as THREE from 'three';
import { ELEMENTS } from '../elements.js';
import { COLORS } from '../powerup.js';
import { normalizePowerData, BASE_ELEMENTS, rgbOf } from './defaults.js';
import { makeCustomPower } from './power.js';

// ---------------------------------------------------------------------------
// Coloca os poderes e elementos do editor (assets/powers/powers.json) no sistema de poderes.
// Pode ser chamado de novo a qualquer hora (editor salvou): troca os antigos pelos novos.
//   applyCustomPowers(powers, data)   navegador (solo e multiplayer) e servidor (cada sala)
// ---------------------------------------------------------------------------
const added = new WeakMap(); // sistema de poderes → ids registrados por aqui
const replaced = new WeakMap(); // sistema de poderes → Map(id → poder original do código tirado do lugar)

// elementos do editor: nome, cores da barra e do Power Up
export function registerElements(list) {
  for (const e of list) {
    ELEMENTS[e.id] = { name: e.name, icon: e.icon, border: rgbOf(e.color), bg: rgbOf(e.color2, 0.35), custom: true };
    const c = new THREE.Color(e.color);
    COLORS[e.id] = { beam: c.clone().multiplyScalar(2.6), core: c.clone().lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar(3), flare: c.clone().multiplyScalar(3), light: c.getHex() };
  }
}

export function applyCustomPowers(powers, raw) {
  const data = normalizePowerData(raw);
  // elementos: valem para o jogo todo (barra, troca com Q, Power Up)
  for (const id of Object.keys(ELEMENTS)) if (!BASE_ELEMENTS.includes(id) && !data.elements.some((e) => e.id === id)) { delete ELEMENTS[id]; delete COLORS[id]; }
  registerElements(data.elements);
  // poderes: tira os de antes (devolvendo os originais que eles substituíam) e registra os de agora
  for (const id of added.get(powers) || []) powers.unregister(id);
  const orig = replaced.get(powers) || new Map();
  for (const [id, p] of orig) if (!powers.list.some((x) => x.id === id)) powers.register(p);
  orig.clear();
  replaced.set(powers, orig);
  const ids = [];
  for (const def of data.powers) {
    if (!def.enabled) continue;
    // substitui um poder do jogo (def.replaces): o do código sai e este entra no lugar (mesmo id, tecla, família e nível)
    let was = null;
    if (def.replaces) {
      if (ids.includes(def.replaces)) continue; // dois poderes substituindo o mesmo: vale o primeiro
      was = powers.list.find((p) => p.id === def.replaces) || null;
      if (was && !was.custom) { orig.set(was.id, was); powers.unregister(was.id); } else was = null;
    } else if (powers.list.some((p) => p.id === def.id)) continue;
    powers.register(makeCustomPower(def, was));
    // modelos 3D do poder: só no navegador, carregados antes do primeiro uso
    if (typeof document !== 'undefined' && def.layers.some((l) => l.geo === 'model' && l.model)) import('./models.js').then((m) => m.preloadModels(def, powers.assetBase || '')).catch(() => {});
    ids.push(def.replaces || def.id);
  }
  added.set(powers, ids);
  powers.setElements([...Object.keys(ELEMENTS)]);
  return data;
}
