// ---------------------------------------------------------------------------
// Painel dev → Personagem → Roupas: loja, preços, cores, física do pano e testes.
// ---------------------------------------------------------------------------
import { CLOTHES, WARDROBE, PRICES, COLORS } from './items.js';
import { CLOTH } from './cloth.js';

export function buildWardrobePanel({ T, expandable }, wardrobe) {
  const f = T('life').addFolder('Roupas (Ateliê Noar)'), act = (k, ...a) => wardrobe.panelActions[k](...a);
  f.add(WARDROBE, 'enabled').name('Loja aberta');
  f.add(WARDROBE, 'anywhere').name('Trocar em qualquer lugar (N)');
  expandable(f.add(WARDROBE, 'priceMul', 0, 10, 0.05).name('Preços (x)'));
  const fc = f.addFolder('Capa, casaco e cachecol (vento)');
  fc.add(CLOTH, 'wind', 0, 4, 0.05).name('Força do vento (x)');
  fc.add(CLOTH, 'breeze', 0, 5, 0.05).name('Brisa constante (m/s)');
  fc.add(CLOTH, 'motion', 0, 3, 0.05).name('Correr, voar e cair (x)');
  fc.add(CLOTH, 'flutter', 0, 4, 0.05).name('Ondulação (x)');
  fc.add(CLOTH, 'gravity', 0, 3, 0.05).name('Peso (x)');
  fc.add(CLOTH, 'distance', 5, 120, 1).name('Balança até (m)');
  const fi = f.addFolder('Preços e cores'); fi.close?.();
  for (const [id, c] of Object.entries(CLOTHES)) {
    const k = fi.addFolder(c.name); k.close?.();
    if (id in PRICES) expandable(k.add(PRICES, id, 0, 100000, 10).name('Preço'));
    for (const [n, [label]] of Object.entries(c.colors)) k.addColor(COLORS, id + '.' + n).name(label).onChange(() => wardrobe.colorsChanged(id));
    k.add({ g: () => act('give', id) }, 'g').name('Ganhar (teste)');
  }
  const t = f.addFolder('Teste');
  t.add({ g: () => wardrobe.open('loja') }, 'g').name('Abrir a loja aqui');
  t.add({ g: () => act('goto') }, 'g').name('Ir ao Ateliê Noar');
  t.add({ g: () => act('giveAll') }, 'g').name('Ganhar todas');
  t.add({ g: () => act('take') }, 'g').name('Perder todas');
  return f;
}
