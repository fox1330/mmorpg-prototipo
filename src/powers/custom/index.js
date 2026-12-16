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

export function applyCustomPowers(powers, raw) {
  const data = normalizePowerData(raw);
  // elementos: valem para o jogo todo (barra, troca com Q, Power Up)
  for (const id of Object.keys(ELEMENTS)) if (!BASE_ELEMENTS.includes(id) && !data.elements.some((e) => e.id === id)) { delete ELEMENTS[id]; delete COLORS[id]; }
  for (const e of data.elements) {
    ELEMENTS[e.id] = { name: e.name, icon: e.icon, border: rgbOf(e.color), bg: rgbOf(e.color2, 0.35), custom: true };
    const c = new THREE.Color(e.color);
    COLORS[e.id] = { beam: c.clone().multiplyScalar(2.6), core: c.clone().lerp(new THREE.Color(1, 1, 1), 0.5).multiplyScalar(3), flare: c.clone().multiplyScalar(3), light: c.getHex() };
  }
  // poderes: tira os de antes e registra os de agora
  for (const id of added.get(powers) || []) powers.unregister(id);
  const ids = [];
  for (const def of data.powers) {
    if (!def.enabled || powers.list.some((p) => p.id === def.id)) continue;
    powers.register(makeCustomPower(def));
    // modelos 3D do poder: só no navegador, carregados antes do primeiro uso
    if (typeof document !== 'undefined' && def.layers.some((l) => l.geo === 'model' && l.model)) import('./models.js').then((m) => m.preloadModels(def, powers.assetBase || '')).catch(() => {});
    ids.push(def.id);
  }
  added.set(powers, ids);
  powers.setElements([...Object.keys(ELEMENTS)]);
  return data;
}
