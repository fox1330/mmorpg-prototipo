// ---------------------------------------------------------------------------
// Poder maior / mais forte: multiplica as configurações de um poder na hora de lançar.
// Quem aumenta (Power Up, atributo Técnica...) devolve { dmg, size }; os valores se multiplicam.
//   scaleSettings(settings, { dmg, size }) → cópia com dano e tamanho multiplicados
//   combineScales([{dmg,size}, null, ...]) → { dmg, size } | null (null = nada muda)
// ---------------------------------------------------------------------------
export const DMG_KEYS = ['power', 'damage', 'force', 'zonePower'];
export const SIZE_KEYS = ['diameter', 'radius', 'size', 'range', 'length', 'vacuumRadius', 'wind', 'area'];
export const DENSITY_KEYS = ['flames', 'arcs', 'trail', 'holdArcs'];

export function scaleSettings(s, b) {
  if (!b) return s;
  const out = { ...s };
  for (const k of DMG_KEYS) if (typeof out[k] === 'number') out[k] *= b.dmg;
  for (const k of SIZE_KEYS) if (typeof out[k] === 'number') out[k] *= b.size;
  for (const k of DENSITY_KEYS) if (typeof out[k] === 'number') out[k] *= Math.min(2, b.size);
  return out;
}

export function combineScales(list) {
  let dmg = 1, size = 1, any = false;
  for (const b of list) {
    if (!b) continue;
    dmg *= b.dmg ?? 1; size *= b.size ?? 1; any = true;
  }
  return any && (Math.abs(dmg - 1) > 1e-4 || Math.abs(size - 1) > 1e-4) ? { dmg, size } : null;
}
