// ---------------------------------------------------------------------------
// Efeitos "de mentira" (servidor): mesma interface do createFX, mas não faz nada.
// Os poderes chamam fx.light/fx.burn/fx.fire.emit... à vontade; aqui tudo vira nada.
// Números lidos (ex.: fx.settings.quality) valem 0 → laços só de visual não rodam.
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
  return new Proxy({ settings }, { get: (t, k) => (k in t ? t[k] : nothing) });
}
