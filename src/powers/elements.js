// ---------------------------------------------------------------------------
// Elementos dos poderes. Um elemento listado aqui já aparece na troca (tecla Q), no painel dev,
// na cor da barra de poderes e no Power Up, mesmo antes de ter poderes próprios.
// Novo elemento: acrescente aqui; os poderes dele usam element: '<id>' (powers/<id>/...).
//   name, icon      rótulo na tela
//   border, bg      cores do quadrado do poder na barra
// As cores dos efeitos ficam junto de cada efeito (powerup.js, explosion.js).
// ---------------------------------------------------------------------------
export const ELEMENTS = {
  fire: { name: 'Fogo', icon: '🔥', border: '255,170,80', bg: '20,12,8' },
  lightning: { name: 'Relâmpago', icon: '⚡', border: '140,190,255', bg: '8,14,30' },
  wind: { name: 'Vento', icon: '🌪️', border: '150,235,205', bg: '8,24,22' },
};

export const ELEMENT_IDS = Object.keys(ELEMENTS);
export const elementInfo = (id) => ELEMENTS[id] || { name: id, icon: '✦', border: '255,170,80', bg: '20,12,8' };
