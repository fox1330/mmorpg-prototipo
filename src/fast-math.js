// ---------------------------------------------------------------------------
// Math.hypot do navegador é lento e cria um número novo na memória a cada chamada; o jogo mede distâncias milhares de
// vezes por quadro. Com 2 ou 3 números (sempre o caso aqui) uma raiz simples dá o mesmo valor (diferença só na 15ª casa).
// Importado antes de tudo em main.js. Só no navegador: o servidor continua com a função original.
// ---------------------------------------------------------------------------
const full = Math.hypot;
Math.hypot = function hypot(a, b, c) {
  const n = arguments.length;
  if (n === 2) return Math.sqrt(a * a + b * b);
  if (n === 3) return Math.sqrt(a * a + b * b + c * c);
  return full.apply(Math, arguments);
};
