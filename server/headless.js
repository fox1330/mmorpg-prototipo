// Ambiente mínimo para rodar os módulos do jogo no Node (sem tela).
// Os módulos criam malhas do three.js (funciona sem WebGL); só canvas/document precisam de um substituto.
const ctx = new Proxy(function () {}, { get: (t, k) => (k === 'canvas' ? {} : ctx), apply: () => ctx, set: () => true });
const fakeEl = () => ({
  width: 0, height: 0, style: { setProperty() {} }, children: [], getContext: () => ctx, addEventListener() {}, appendChild() {}, remove() {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelector: () => fakeEl(), querySelectorAll: () => [],
});
globalThis.document ??= { createElement: fakeEl, body: fakeEl(), head: fakeEl(), addEventListener() {} };
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.innerWidth ??= 1280;
globalThis.innerHeight ??= 720;
globalThis.devicePixelRatio ??= 1;
// cena falsa: o servidor não desenha
export const fakeScene = { add() {}, remove() {} };
