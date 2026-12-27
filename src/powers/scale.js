// ---------------------------------------------------------------------------
// Poder maior / mais forte: multiplica as configurações de um poder na hora de lançar.
// Quem aumenta (Power Up, atributo Técnica...) devolve { dmg, size }; os valores se multiplicam.
//   scaleSettings(settings, { dmg, size }) → cópia com dano e tamanho multiplicados
//   combineScales([{dmg,size}, null, ...]) → { dmg, size } | null (null = nada muda)
// pu: true = Power Up ativo (o poder usa os tetos "com Power Up")
// ---------------------------------------------------------------------------
export const DMG_KEYS = ['power', 'damage', 'force', 'zonePower'];
export const SIZE_KEYS = ['diameter', 'radius', 'size', 'range', 'length', 'vacuumRadius', 'wind', 'area'];
export const DENSITY_KEYS = ['flames', 'arcs', 'trail', 'holdArcs'];

// Tetos de cada poder, em vezes o normal (0 = sem limite):
//   maxSizeK / maxDmgK          ao lançar (Técnica, transformação...)
//   maxSizePuK / maxDmgPuK      ao lançar com o Power Up ativo (0 = usa o teto acima)
//   maxSizeHoldK / maxDmgHoldK  segurando ou crescendo com o tempo: a carga PARTE do tamanho lançado e vai até aqui
//                               (0 = a carga não tem teto próprio). Nunca encolhe: teto menor que o lançado = não cresce.
export const sizeCap = (s) => (s.buffPu && s.maxSizePuK > 0 ? s.maxSizePuK : s.maxSizeK);
export const dmgCap = (s) => (s.buffPu && s.maxDmgPuK > 0 ? s.maxDmgPuK : s.maxDmgK);
// valor já lançado (v) crescendo mul vezes, até cap × o normal (base)
export const growVal = (v, mul, base, cap) => (mul <= 1 || !(cap > 0) || !(base > 0) ? v * mul : Math.max(v, Math.min(v * mul, base * cap)));
export const growSize = (v, mul, base, s) => growVal(v, mul, base, s.maxSizeHoldK);
export const growDmg = (v, mul, base, s) => growVal(v, mul, base, s.maxDmgHoldK);
// poderes que carregam segurando a tecla ou crescem enquanto duram (só eles têm os tetos "ao segurar")
export const canGrow = (d) => !!d && (d.kind === 'orb' ? d.growTo > 1 : d.kind === 'spray' ? d.heatTime > 0 : d.kind === 'gravity' ? d.coverK > 0 : !['beam', 'vortex', 'grab', 'orbit', 'field', 'game'].includes(d.kind) && !!d.chargeHold);
export const CAP_KEYS = ['maxSizeK', 'maxDmgK', 'maxSizePuK', 'maxDmgPuK'], HOLD_CAP_KEYS = ['maxSizeHoldK', 'maxDmgHoldK'];
export const capK = (k, cap) => (cap > 0 ? Math.min(k, Math.max(1, cap)) : k);
export const capVal = (v, base, cap) => (cap > 0 && base > 0 ? Math.min(v, base * Math.max(1, cap)) : v);

export function scaleSettings(s, buff) {
  if (!buff) return s;
  const out = { ...s, buffPu: !!buff.pu };
  const b = { dmg: capK(buff.dmg, dmgCap(out)), size: capK(buff.size, sizeCap(out)) };
  out.buffDmg = b.dmg; out.buffSize = b.size;
  for (const k of DMG_KEYS) if (typeof out[k] === 'number') out[k] *= b.dmg;
  for (const k of SIZE_KEYS) if (typeof out[k] === 'number') out[k] *= b.size;
  for (const k of DENSITY_KEYS) if (typeof out[k] === 'number') out[k] *= Math.min(2, b.size);
  return out;
}

export function combineScales(list) {
  let dmg = 1, size = 1, any = false, pu = false;
  for (const b of list) {
    if (!b) continue;
    dmg *= b.dmg ?? 1; size *= b.size ?? 1; any = true; if (b.pu) pu = true;
  }
  return any && (Math.abs(dmg - 1) > 1e-4 || Math.abs(size - 1) > 1e-4) ? { dmg, size, ...(pu ? { pu } : {}) } : null;
}
