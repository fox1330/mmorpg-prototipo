// ---------------------------------------------------------------------------
// Desenhos do menu (SVG em texto, sem arquivos): ícones de linha e a paisagem de cada predefinição gráfica.
//   icon('graphics') → HTML     presetArt(0..4 | 'auto' | 'mine') → HTML
// A paisagem é a mesma em todas; o que muda é o que a predefinição liga (sombra, nuvens, raios, reflexo, grama).
// ---------------------------------------------------------------------------
const I = {
  home: '<path d="M12 3.2 20.8 12 12 20.8 3.2 12Z"/><path d="M12 8.4 15.6 12 12 15.6 8.4 12Z"/>',
  graphics: '<rect x="3" y="4.5" width="18" height="12.5" rx="1.5"/><path d="M8.5 20.5h7M12 17v3.5M6.5 13.5l3.2-3.6 2.6 2.7 2-2.1 3.2 3"/>',
  audio: '<path d="M4 9.6v4.8h3.4L12 18.6V5.4L7.4 9.6Z"/><path d="M15.4 9a4.2 4.2 0 0 1 0 6M18 6.4a8 8 0 0 1 0 11.2"/>',
  controls: '<path d="M7.4 7.5h9.2a4.6 4.6 0 0 1 4.5 5.4l-.6 3.2a2.4 2.4 0 0 1-4.3 1l-1.5-2H9.3l-1.5 2a2.4 2.4 0 0 1-4.3-1l-.6-3.2a4.6 4.6 0 0 1 4.5-5.4Z"/><path d="M8.6 10v3M7.1 11.5h3M15.6 10.4v.01M17.4 12.4v.01"/>',
  camera: '<path d="M3.5 8.5h3.2L8.4 6h7.2l1.7 2.5h3.2v10h-17Z"/><circle cx="12" cy="13" r="3.4"/>',
  interface: '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M6 8h5M6 10.7h3.4M8.5 16.4h7"/><circle cx="17.3" cy="8.8" r="1.7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', eye: '<path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6Z"/><circle cx="12" cy="12" r="2.7"/>',
  prev: '<path d="M14.5 6 8.5 12l6 6"/>', next: '<path d="M9.5 6l6 6-6 6"/>', reset: '<path d="M5 12a7 7 0 1 0 2.2-5.1"/><path d="M4.6 4.4v3.9h3.9"/>',
  closet: '<path d="M8.6 4 4 6.6 2.6 11l3.6 1.2V20h11.6v-7.8L21.4 11 20 6.6 15.4 4a3.5 3.5 0 0 1-6.8 0Z"/>',
  bag: '<path d="M5.5 9h13l1 11h-15Z"/><path d="M9 11V7.4a3 3 0 0 1 6 0V11"/>', tree: '<circle cx="12" cy="5" r="2"/><circle cx="6" cy="18.5" r="2"/><circle cx="18" cy="18.5" r="2"/><circle cx="12" cy="12" r="2"/><path d="M12 7v3M10.6 13.4 7.3 17M13.4 13.4l3.3 3.6"/>',
  powers: '<path d="M13 3 5.5 13.5h5L10 21l8-11h-5.4Z"/>', attrs: '<path d="M12 3.5l2.5 5.4 5.9.7-4.4 4 1.2 5.8L12 16.5l-5.2 2.9L8 13.6l-4.4-4 5.9-.7Z"/>',
  map: '<path d="M3.5 6.2 9 4l6 2.2L20.5 4v13.8L15 20l-6-2.2L3.5 20Z"/><path d="M9 4v13.8M15 6.2V20"/>', keys: '<rect x="2.8" y="6.5" width="18.4" height="11" rx="1.5"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M8 14h8"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', perf: '<path d="M3 13h4l2.5-6 4.5 11 2.6-5H21"/>', exit: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>', save: '<path d="M6 3.5h12v17l-6-4.2-6 4.2Z"/>', play: '<path d="M8 5.5v13l10.5-6.5Z"/>',
};
export const icon = (id, cls = '') => `<svg class="mi ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[id] || ''}</svg>`;

const rnd = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
function land(q, id) {
  const r = rnd(41), out = [];
  const sky = [['#8fb0cf', '#b9cad6'], ['#7fb0dc', '#c4dcea'], ['#5d9ddb', '#d3e6ee'], ['#4a8ad2', '#f2dfc0'], ['#35548f', '#f6b877']][q];
  out.push(`<defs><linearGradient id="sk${id}" x2="0" y2="1"><stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
    <radialGradient id="su${id}"><stop stop-color="#fff6d8"/><stop offset=".3" stop-color="#ffe2a0" stop-opacity=".75"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
    <linearGradient id="gr${id}" x2="0" y2="1"><stop stop-color="${['#7f9268', '#739552', '#6b9a44', '#6b9d3e', '#7a8f38'][q]}"/><stop offset="1" stop-color="${['#66774f', '#557a39', '#426f2b', '#3a6625', '#3b4f20'][q]}"/></linearGradient></defs>
    <rect width="160" height="90" fill="url(#sk${id})"/>`);
  if (q >= 2) out.push(`<circle cx="112" cy="30" r="${[0, 0, 22, 32, 42][q]}" fill="url(#su${id})"/>`);
  out.push(`<circle cx="112" cy="30" r="${q < 2 ? 6 : 7}" fill="#fff3cf"/>`);
  if (q >= 3) for (let i = 0; i < 6; i++) { const a = 1.75 + i * 0.27; out.push(`<path d="M112 30L${112 + Math.cos(a) * 130} ${30 + Math.sin(a) * 130}L${112 + Math.cos(a + 0.09) * 130} ${30 + Math.sin(a + 0.09) * 130}Z" fill="#ffe9b0" opacity="${q === 4 ? 0.2 : 0.11}"/>`); }
  const cloud = (x, y, k, o) => out.push(q < 2 ? `<ellipse cx="${x}" cy="${y}" rx="${12 * k}" ry="${3.4 * k}" fill="#fff" opacity=".7"/>`
    : `<g fill="#fff" opacity="${o}"><circle cx="${x - 8 * k}" cy="${y}" r="${4.5 * k}"/><circle cx="${x}" cy="${y - 3 * k}" r="${6.5 * k}"/><circle cx="${x + 8 * k}" cy="${y - 0.5 * k}" r="${5 * k}"/><rect x="${x - 12 * k}" y="${y}" width="${24 * k}" height="${4.4 * k}" rx="${2.2 * k}"/></g>`);
  cloud(34, 20, 1, 0.85); if (q >= 1) cloud(76, 13, 0.7, 0.7); if (q >= 3) cloud(140, 17, 0.8, 0.6);
  if (q >= 1) out.push(`<path d="M0 58 22 36 40 50 62 28 88 54 112 40 134 54 160 38V90H0Z" fill="${['', '#8ba6b4', '#7b9cb4', '#6f8fae', '#5b6590'][q]}"/>`);
  out.push(`<path d="M0 62 30 48 58 60 92 46 126 60 160 50V90H0Z" fill="${['#7d8f86', '#6f8d7a', '#5f866c', '#557c66', '#4a5a5c'][q]}"/>`);
  if (q >= 2) out.push(`<path d="M96 66C112 60 146 60 160 64V74C140 78 104 76 96 66Z" fill="${['', '', '#6fa3bd', '#5f97b8', '#e0a878'][q]}"/>`);
  if (q >= 3) out.push('<path d="M106 67h16M118 70h24M130 65h14" stroke="#fff" stroke-width=".9" opacity=".6"/>');
  out.push(`<path d="M0 66C40 58 80 72 160 72V90H0Z" fill="url(#gr${id})"/>`);
  if (q >= 1) out.push(`<path d="M38 73C24 73 6 77 0 80V84C16 80 34 77 44 74Z" fill="#1c2c14" opacity="${q >= 3 ? 0.42 : 0.28}"/>`);
  out.push(`<path d="M37 74 38.6 54h4L44 74Z" fill="#5b4128"/>`);
  const leaf = ['#6d8656', '#5c8a42', '#4f8a36', '#47822f', '#6a6a2a'][q];
  out.push(q === 0 ? `<path d="M41 26 56 42 50 58H32L26 42Z" fill="${leaf}"/>` : `<g fill="${leaf}"><circle cx="41" cy="40" r="13"/><circle cx="31" cy="48" r="9"/><circle cx="51" cy="48" r="9.5"/></g>`);
  if (q >= 2) out.push(`<g fill="${q === 4 ? '#ffc56b' : '#a6d06a'}" opacity=".55"><circle cx="46" cy="35" r="7"/><circle cx="55" cy="45" r="5"/></g>`);
  const n = [0, 16, 46, 80, 130][q];
  let d = ''; for (let i = 0; i < n; i++) { const x = r() * 160, y = 74 + r() * 17, h = 2.5 + r() * 4; d += `M${x.toFixed(1)} ${y.toFixed(1)}l${(r() * 2 - 1).toFixed(1)} -${h.toFixed(1)}`; }
  if (n) out.push(`<path d="${d}" stroke="${q === 4 ? '#c9b04e' : '#8fc156'}" stroke-width=".8" opacity=".8" fill="none"/>`);
  if (q >= 2) for (let i = 0; i < q * 5; i++) out.push(`<circle cx="${(r() * 160).toFixed(1)}" cy="${(75 + r() * 13).toFixed(1)}" r=".9" fill="${i % 2 ? '#c8b4ff' : '#fff2c0'}"/>`);
  if (q === 4) out.push('<rect width="160" height="90" fill="#1a1030" opacity=".12"/>');
  return out.join('');
}
let uid = 0;
export function presetArt(q) {
  const id = ++uid;
  if (typeof q === 'number') return `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true" ${q === 0 ? 'shape-rendering="crispEdges"' : ''}>${land(q, id)}</svg>`;
  if (q === 'auto') return `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><clipPath id="ca${id}"><path d="M0 0H62L98 90H0Z"/></clipPath></defs>${land(3, id + 'a')}<g clip-path="url(#ca${id})">${land(1, id + 'b')}</g><path d="M62 0 98 90" stroke="#f3dc9a" stroke-width="1.6"/><path d="M80 33 92 45 80 57 68 45Z" fill="#14171d" stroke="#d9b45c" stroke-width="1.6"/><path d="M76.6 42.4 74 45l2.6 2.6M83.4 42.4 86 45l-2.6 2.6" stroke="#f3dc9a" stroke-width="1.6" fill="none"/></svg>`;
  return `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="90" fill="#191d25"/><g stroke="#d9b45c" stroke-width="1.4" fill="none" opacity=".9"><path d="M80 17 108 45 80 73 52 45Z"/><path d="M80 29 96 45 80 61 64 45Z" opacity=".55"/></g><path d="M80 37l2.4 5.2 5.7.6-4.2 3.9 1.1 5.6-5-2.8-5 2.8 1.1-5.6-4.2-3.9 5.7-.6Z" fill="#f3dc9a"/></svg>`;
}
