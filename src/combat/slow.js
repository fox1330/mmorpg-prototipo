// ---------------------------------------------------------------------------
// Lentidão e resistência (reutilizável: poderes do editor, armadilhas...). Roda no servidor também.
//   applySlow(life, k, tempo)   anda a k (0..1) da velocidade por "tempo" segundos
//                               (jogadores/boneco: player.js; criaturas: creatures/sim.js)
//   resistanceOf(life, elem)    0..1: o maior entre Resistência (atributo/formas), resistência ao
//                               elemento e o quanto ignora empurrões (bosses, criaturas pesadas)
// ---------------------------------------------------------------------------
export function applySlow(life, k, time) {
  if (!life?.alive || life.safe) return;
  const s = life.body || life;
  if (!s.slow || s.slow.k >= k) s.slow = { k, t: Math.max(time, s.slow?.t || 0) };
}

export function resistanceOf(life, element = '') {
  if (!life) return 0;
  const er = life.elementResist?.[element] || 0;
  return Math.min(1, Math.max(0, life.resist || 0, er, life.knockResist || 0, life.boss ? 0.8 : 0));
}
