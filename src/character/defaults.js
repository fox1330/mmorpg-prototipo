// ---------------------------------------------------------------------------
// Personagem do jogador: nome, aparência e elemento (sorteado na roleta da criação).
// Sem DOM: o servidor também usa (valida o que o navegador manda).
//
//   CHARACTER_DEFAULTS      configurações (painel dev → Vida → Personagem)
//   HAIR_STYLES, HAIR_COLORS, EYE_COLORS, SKIN_TONES   opções do criador
//   normalizeCharacter(c, settings) → personagem válido (ou null se não tiver nome)
//   rollElement(settings, rnd)      → id do elemento sorteado
//
// Personagem: { v: 1, name, hair, hairColor, eyes, skin, element }
// A camisa e a calça são iguais para todos (settings.shirt / settings.pants).
// ---------------------------------------------------------------------------
import { ELEMENTS } from '../powers/elements.js';

export const CHARACTER_DEFAULTS = {
  enabled: true,                              // desligado: sem criação (todos os elementos, aparência do perfil)
  oneElement: true,                           // o jogador só usa os poderes do elemento dele
  pool: ['fire', 'lightning', 'wind'],        // elementos que a roleta pode sortear
  shirt: '#f4f4f4',                           // camisa branca
  pants: '#161616',                           // calça preta
  spinTime: 4.2,                              // s: quanto a roleta gira
};

export const HAIR_STYLES = [
  { id: 'curto', name: 'Curto' },
  { id: 'espetado', name: 'Espetado' },
  { id: 'longo', name: 'Longo' },
  { id: 'rabo', name: 'Rabo de cavalo' },
  { id: 'moicano', name: 'Moicano' },
  { id: 'careca', name: 'Careca' },
];
export const HAIR_COLORS = ['#1b1612', '#4a2e1c', '#8a5a2b', '#d9b45a', '#b8452a', '#e8e4dc', '#3a5bd0', '#7a3fb8'];
export const EYE_COLORS = ['#3b2414', '#121212', '#2f6fd6', '#2f9a4a', '#b07a2a', '#7d8a96', '#8a3fd0', '#c0302a'];
export const SKIN_TONES = ['#f6d5b8', '#f0c9a0', '#d9a77c', '#b98258', '#8d5a3a', '#5e3a24'];

const hex = (v, list) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : list[0]);

export function normalizeCharacter(c, s = CHARACTER_DEFAULTS) {
  if (!c || typeof c !== 'object') return null;
  const name = String(c.name || '').replace(/[<>{}]/g, '').trim().slice(0, 20);
  if (!name) return null;
  return {
    v: 1,
    name,
    hair: HAIR_STYLES.some((h) => h.id === c.hair) ? c.hair : HAIR_STYLES[0].id,
    hairColor: hex(c.hairColor, HAIR_COLORS),
    eyes: hex(c.eyes, EYE_COLORS),
    skin: hex(c.skin, SKIN_TONES),
    element: ELEMENTS[c.element] ? c.element : (s.pool[0] || 'fire'), // só elementos que existem (powers/elements.js)
  };
}

export function rollElement(s = CHARACTER_DEFAULTS, rnd = Math.random) {
  const pool = s.pool?.length ? s.pool : ['fire'];
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}
