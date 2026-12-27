// ---------------------------------------------------------------------------
// Ícones pintados dos poderes (SVG em texto, sem arquivos): brilho, camada escura, cor do elemento e miolo claro.
//   powerIcon(icone, elemento)  → HTML. O "icone" continua sendo o emoji escolhido no editor de poderes: os que têm
//   desenho aqui viram pintura; um emoji sem desenho aparece ele mesmo, com o brilho do elemento.
// ---------------------------------------------------------------------------
import { elementInfo } from '../powers/elements.js';

const FLAME = 'M31 5C35 16 49 23 50 39C51 51 43 59 32 59C21 59 13 51 14 39C15 31 20 28 22 20C25 24 27 27 29 27C26 19 28 12 31 5Z';
const flame = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="${FLAME}"/>`;
const star = (cx, cy, n, R, r, a0 = 0, j = 0) => { let d = ''; for (let i = 0; i < n * 2; i++) { const a = a0 + (i / (n * 2)) * Math.PI * 2, q = i % 2 ? r : R * (1 - j * ((i * 37) % 10) / 10); d += `${i ? 'L' : 'M'}${(cx + Math.sin(a) * q).toFixed(1)} ${(cy - Math.cos(a) * q).toFixed(1)}`; } return `<path d="${d}Z"/>`; };
const comet = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M10 44C6 34 14 26 22 24C32 18 44 12 60 4C54 18 48 28 42 36C42 48 34 56 24 56C16 56 12 52 10 44Z"/>`;
const HAND = 'M20 58C16 48 11 42 9 35C8 31 13 30 15 33L20 40L17 17C17 12 23 12 24 17L27 34L28 11C28 6 34 6 34 11L35 34L40 14C41 9 47 11 46 16L42 37L48 27C50 23 55 26 53 30C50 40 46 48 44 58Z';
const line = (d, w) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const BOLT = 'M36 3L14 36H28L22 61L50 25H35L45 3Z';

// cada desenho: [camada larga, miolo]
const ART = {
  chama: [flame(0, 0, 1), flame(13, 25, 0.58)],
  cometa: [comet(0, 0, 1), '<circle cx="25" cy="41" r="9.5"/>'],
  sol: [star(32, 32, 14, 30, 18) + '<circle cx="32" cy="32" r="17"/>', '<circle cx="32" cy="32" r="12"/>'],
  erupcao: ['<path d="M6 60L20 42L24 22C25 14 28 10 32 3C36 10 39 14 40 22L44 42L58 60Z"/><circle cx="14" cy="24" r="4"/><circle cx="51" cy="20" r="3.4"/><circle cx="47" cy="33" r="2.6"/>', '<path d="M22 60L28 40C28 28 30 20 32 14C34 20 36 28 36 40L42 60Z"/>'],
  inferno: [flame(-3, 14, 0.72) + flame(21, 14, 0.72) + flame(6, 0, 0.82), flame(19, 26, 0.42) + flame(8, 36, 0.3) + flame(38, 36, 0.3)],
  explosao: [star(32, 32, 11, 31, 14, 0.2, 0.35), star(32, 32, 9, 16, 8, 0.5, 0.3)],
  rajada: [star(32, 32, 16, 30, 7, 0.1, 0.45), '<circle cx="32" cy="32" r="7"/>'],
  onda: [line('M8 32a24 24 0 1 0 48 0a24 24 0 1 0 -48 0', 6) + star(32, 32, 8, 15, 7), '<circle cx="32" cy="32" r="6"/>'],
  palma: [`<path d="${HAND}"/>` + flame(17, 34, 0.5), flame(22, 41, 0.33)],
  impacto: [star(32, 35, 12, 30, 17, 0.1, 0.4), `<path transform="translate(13 12) scale(.6)" d="${HAND}"/>`],
  salto: ['<path d="M32 3L54 27H42V38H22V27H10Z"/><path d="M22 43H42L38 60C35 52 34 54 32 61C30 54 29 52 26 60Z"/>', '<path d="M32 12L43 25H36V34H28V25H21Z"/>'],
  barragem: [comet(-2, 24, 0.6) + comet(14, 6, 0.6) + comet(30, 26, 0.55), '<circle cx="13" cy="49" r="5"/><circle cx="29" cy="31" r="5"/><circle cx="44" cy="49" r="4.4"/>'],
  chuva: [comet(22, -4, 0.62) + comet(-2, 8, 0.6) + comet(26, 24, 0.58), '<circle cx="37" cy="21" r="5"/><circle cx="13" cy="33" r="5"/><circle cx="40" cy="48" r="4.6"/>'],
  raio: [`<path d="${BOLT}"/>`, '<path d="M35 12L22 32H32L28 48L42 29H31Z"/>'],
  trovao: [`<path transform="translate(6 -2) scale(.8)" d="${BOLT}"/>` + line('M6 46C10 58 54 58 58 46', 5), '<path d="M34 9L23 25H31L28 38L40 22H31Z"/>'],
  tempestade: ['<path d="M14 34C4 34 4 20 15 20C16 8 34 6 38 16C50 12 60 22 53 32C51 35 48 35 44 35L36 35L44 35L30 60L33 45H22L28 34Z"/>', '<path d="M32 36L26 45H34L31 54L41 39H34L37 34Z"/>'],
  tornado: [line('M10 10C24 17 44 16 55 9M14 21C26 27 42 26 51 20M20 32C28 36 40 36 46 31M25 42C31 45 37 45 42 41M29 51C32 53 36 53 38 50', 6.5), line('M20 12C30 15 40 14 48 11M25 34C31 35 36 35 41 33', 2.4)],
  espiral: [line('M32 32C32 28 38 28 38 33C38 40 26 41 25 32C24 21 41 18 46 30C51 45 30 54 19 42C8 28 22 9 40 12', 6.5), line('M46 30C51 45 30 54 19 42', 2.4)],
  sopro: [line('M5 24H38C48 24 48 10 38 11C34 11 32 14 33 17M5 35H50C62 35 60 51 49 49C45 48 44 45 45 42M5 46H28C36 46 35 57 28 56', 6), line('M12 24H36M12 35H48', 2.2)],
  buraco: [line('M4 40C10 26 52 18 60 26C64 36 20 50 6 44', 4) + '<circle cx="32" cy="32" r="18"/>', ''],
  aura: ['<path d="M32 2C34 22 42 30 62 32C42 34 34 42 32 62C30 42 22 34 2 32C22 30 30 22 32 2Z"/>' + star(51, 13, 4, 8, 2) + star(13, 51, 4, 7, 2), '<path d="M32 15C33 27 37 31 49 32C37 33 33 37 32 49C31 37 27 33 15 32C27 31 31 27 32 15Z"/>'],
  escudo: ['<path d="M32 4L56 12C57 34 50 50 32 60C14 50 7 34 8 12Z"/>', '<path d="M32 14L46 19C46 33 42 42 32 49Z"/>'],
  cura: ['<path d="M24 6H40V24H58V40H40V58H24V40H6V24H24Z"/>', '<path d="M29 14H35V29H50V35H35V50H29V35H14V29H29Z"/>'],
  corte: ['<path d="M4 58C14 30 36 10 60 4C50 24 32 46 4 58Z"/>', '<path d="M12 51C22 32 38 17 54 9C42 24 28 40 12 51Z"/>'],
  // cósmico
  gravidade: ['<path d="M28 3H36V34H46L32 53L18 34H28Z"/>' + line('M20 36C8 38 3 42 4 46C6 53 20 57 32 57C44 57 58 53 60 46C61 42 56 38 44 36', 4) + line('M22 21C12 22 9 25 10 28C12 32 20 34 26 34M42 21C52 22 55 25 54 28C52 32 44 34 38 34', 3), '<path d="M30.5 8H33.5V37H38L32 46L26 37H30.5Z"/>'],
  orbita: ['<circle cx="32" cy="32" r="13"/>' + line('M9 45C-2 36 14 18 34 13C52 9 64 15 58 27C52 40 30 52 14 50', 4) + '<circle cx="54" cy="15" r="5.5"/><circle cx="10" cy="47" r="4.5"/>', '<circle cx="30" cy="30" r="7"/>'],
  astral: [line('M10 32a22 22 0 1 0 44 0a22 22 0 1 0 -44 0', 4) + '<path d="M32 1C33 23 41 31 63 32C41 33 33 41 32 63C31 41 23 33 1 32C23 31 31 23 32 1Z"/>', '<path d="M32 15C33 28 36 31 49 32C36 33 33 36 32 49C31 36 28 33 15 32C28 31 31 28 32 15Z"/>'],
  gelo: [line('M32 4V60M8 18L56 46M8 46L56 18M24 8L32 16L40 8M24 56L32 48L40 56', 5), line('M32 14V50', 2)],
};
const MAP = { '⏬': 'gravidade', '🪐': 'orbita', '💠': 'astral', '🔥': 'chama', '☄️': 'cometa', '☄': 'cometa', '🌞': 'sol', '☀️': 'sol', '🌋': 'erupcao', '♨️': 'inferno', '♨': 'inferno', '💥': 'explosao', '🎆': 'rajada', '👏': 'palma', '🙌': 'impacto', '🤲': 'palma', '✋': 'palma', '🦘': 'salto', '🚀': 'salto', '🎇': 'barragem', '🌠': 'chuva',
  '⚡': 'raio', '🌩️': 'trovao', '🌩': 'tempestade', '⛈️': 'tempestade', '🌪️': 'tornado', '🌪': 'tornado', '🌀': 'espiral', '🌬️': 'sopro', '🌬': 'sopro', '💨': 'sopro', '🕳️': 'buraco', '🕳': 'buraco', '✨': 'aura', '🌟': 'aura', '⭐': 'aura', '🛡️': 'escudo', '🛡': 'escudo', '💚': 'cura', '➕': 'cura', '⚔️': 'corte', '🗡️': 'corte', '🗡': 'corte', '❄️': 'gelo', '❄': 'gelo', '⭕': 'onda' };
const TONES = { fire: ['#fff3c4', '#ff9a24', '#b31406'], lightning: ['#f4fbff', '#62b8ff', '#2c35c8'], wind: ['#f2fff9', '#62e0c4', '#0d6b78'], gold: ['#fffbe0', '#ffc94a', '#a85c06'] };
let uid = 0;
export function powerIcon(icon, element) {
  const kind = MAP[icon];
  const rgb = (elementInfo(element).border || '200,200,200').split(',').map(Number), mixc = (k, b) => `rgb(${rgb.map((v) => Math.round(v * k + b)).join(',')})`;
  const [hi, mid, lo] = TONES[element] || (kind === 'buraco' ? ['#f3d9ff', '#a04cf0', '#2b0a5e'] : [mixc(0.3, 178), mixc(1, 0), mixc(0.38, 0)]);
  if (!kind) return `<span class="emo" style="--gl:${mid}">${icon || '✦'}</span>`;
  const [A, B] = ART[kind], i = 'pi' + (++uid), hole = kind === 'buraco';
  return `<svg class="pic" viewBox="0 0 64 64" style="--gl:${mid}"><defs><radialGradient id="${i}b" cx=".5" cy=".55" r=".62"><stop offset="0" stop-color="${mid}" stop-opacity=".34"/><stop offset=".55" stop-color="${lo}" stop-opacity=".26"/><stop offset="1" stop-color="${lo}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${i}a" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="${lo}"/><stop offset=".45" stop-color="${mid}"/><stop offset="1" stop-color="${hi}"/></linearGradient><filter id="${i}f" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.4"/></filter></defs>
    <rect width="64" height="64" fill="url(#${i}b)"/><g transform="translate(7.5 7.5) scale(.765)"><g filter="url(#${i}f)" fill="${mid}" color="${mid}" opacity=".9">${A}</g><g fill="url(#${i}a)" color="${mid}" stroke="${lo}" stroke-opacity=".35" stroke-width=".8">${A}</g><g fill="${hi}" color="${hi}" opacity=".93">${B}</g>${hole ? '<circle cx="32" cy="32" r="13" fill="#05010c"/>' : ''}</g></svg>`;
}
