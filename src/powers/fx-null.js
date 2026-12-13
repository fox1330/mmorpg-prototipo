// ---------------------------------------------------------------------------
// Efeitos "de mentira" (servidor): mesma interface do createFX, mas não faz nada.
// Os poderes chamam fx.light/fx.burn/fx.fire.emit... à vontade; aqui tudo vira nada.
// Números lidos (ex.: fx.settings.quality) valem 0 → laços só de visual não rodam.
// Exceção: fx.burning (coisas pegando fogo) é guardado de verdade, porque poderes leem onde
// há chamas (ex.: Tornado de fogo); tickBurning(dt) apaga com o tempo (powers.update chama).
// ---------------------------------------------------------------------------
export function createNullFX() {
  const nothing = new Proxy(function () {}, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined; // não é uma promessa
      if (k === 'length') return 0;
      return nothing;
    },
    apply: () => nothing,
    set: () => true,
  });
  const settings = new Proxy({}, { get: (t, k) => (k in t ? t[k] : 0), set: (t, k, v) => ((t[k] = v), true) });
  const burning = [];
  function burn(posRef, { duration = 6, radius = 0.6, height = 1.6, offY = 0.3, rate = 1 } = {}) {
    const ex = burning.find((b) => b.pos === posRef);
    if (ex) { ex.left = Math.max(ex.left, duration); ex.total = Math.max(ex.total, duration); return; }
    burning.push({ pos: posRef, left: duration, total: duration, radius, height, offY, rate });
  }
  function tickBurning(dt) {
    for (let i = burning.length - 1; i >= 0; i--) if ((burning[i].left -= dt) <= 0) burning.splice(i, 1);
  }
  return new Proxy({ settings, burning, burn, tickBurning }, { get: (t, k) => (k in t ? t[k] : nothing) });
}
