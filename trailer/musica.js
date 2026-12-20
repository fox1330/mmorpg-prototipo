// Trilha original do trailer, sintetizada com WebAudio (nada de música de terceiros).
// 128 BPM, Lá menor: introdução calma → subida → virada (batida) → quebra → clímax → final.
import { BPM, BATIDAS } from './roteiro.js';

export async function criarTrilha(efeitos) {
  const taxa = 48000, B = 60 / BPM, dur = BATIDAS * B;
  const ac = new OfflineAudioContext(2, Math.round(dur * taxa), taxa);
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
  const mestre = ac.createGain();
  mestre.gain.setValueAtTime(0.9, 0); mestre.gain.setValueAtTime(0.9, dur - 1.2); mestre.gain.linearRampToValueAtTime(0, dur - 0.02);
  comp.connect(mestre); mestre.connect(ac.destination);

  let semente = 7;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const ruido = ac.createBuffer(1, taxa * 2, taxa);
  for (let i = 0, a = ruido.getChannelData(0); i < a.length; i++) a[i] = rnd() * 2 - 1;

  const ganho = (t, pico, ataque, cai, saida = comp) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(pico, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ataque + cai);
    g.connect(saida);
    return g;
  };
  const tom = (t, tipo, f, pico, ataque, cai, { ate = null, filtro = null, pan = 0, desafina = 0 } = {}) => {
    const o = ac.createOscillator(); o.type = tipo;
    o.frequency.setValueAtTime(f, t);
    if (ate) o.frequency.exponentialRampToValueAtTime(ate, t + ataque + cai);
    o.detune.value = desafina;
    let n = o;
    if (filtro) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(filtro[0], t); fl.frequency.exponentialRampToValueAtTime(filtro[1], t + ataque + cai); fl.Q.value = 4; n.connect(fl); n = fl; }
    const p = ac.createStereoPanner(); p.pan.value = pan;
    n.connect(p); p.connect(ganho(t, pico, ataque, cai));
    o.start(t); o.stop(t + ataque + cai + 0.05);
  };
  const chiado = (t, pico, ataque, cai, tipo, f0, f1 = f0, pan = 0) => {
    const s = ac.createBufferSource(); s.buffer = ruido; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = tipo;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + ataque + cai);
    const p = ac.createStereoPanner(); p.pan.value = pan;
    s.connect(fl); fl.connect(p); p.connect(ganho(t, pico, ataque, cai));
    s.start(t, rnd()); s.stop(t + ataque + cai + 0.05);
  };

  const bumbo = (t, v = 1) => { tom(t, 'sine', 150, 0.95 * v, 0.002, 0.32, { ate: 42 }); chiado(t, 0.15 * v, 0.001, 0.015, 'highpass', 3000); };
  const caixa = (t, v = 1) => { chiado(t, 0.42 * v, 0.001, 0.17, 'bandpass', 1900); tom(t, 'triangle', 210, 0.3 * v, 0.001, 0.1, { ate: 150 }); };
  const chimbal = (t, v = 1, aberto = false) => chiado(t, 0.13 * v, 0.001, aberto ? 0.18 : 0.04, 'highpass', 8000, 8000, 0.25);
  const impacto = (t, v = 1) => { tom(t, 'sine', 90, 0.9 * v, 0.003, 1.1, { ate: 28 }); chiado(t, 0.4 * v, 0.002, 0.9, 'lowpass', 2600, 120); };
  const prato = (t, v = 1) => chiado(t, 0.2 * v, 0.002, 1.3, 'highpass', 5200, 3800, -0.2);
  const subida = (t, d, v = 1) => { chiado(t, 0.3 * v, d, 0.03, 'bandpass', 300, 7000); tom(t, 'sawtooth', 110, 0.07 * v, d, 0.03, { ate: 880 }); };
  const sopro = (t) => chiado(t - 0.12, 0.22, 0.12, 0.14, 'bandpass', 700, 4200);

  // acordes: Am – F – C – G (um por compasso)
  const ACORDES = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]];
  const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
  for (let c = 0; c < 16; c++) {
    const t = c * 4 * B, ac3 = ACORDES[c % 4], calmo = c < 4 || c === 9;
    for (const n of ac3) for (const d of [-9, 9]) tom(t, 'sawtooth', hz(n), calmo ? 0.07 : 0.022, calmo ? 0.5 : 0.05, 4 * B, { filtro: calmo ? [500, 1800] : [2400, 900], pan: d / 14, desafina: d });
  }
  for (let b = 0; b < BATIDAS; b += 0.5) {
    const t = b * B, comp4 = Math.floor(b / 4), raiz = ACORDES[comp4 % 4][0] - 24;
    const intro = b < 8, subindo = b >= 8 && b < 16, quebra = b >= 36 && b < 40, fim = b >= 58;
    // melodia em arpejo
    const nota = ACORDES[comp4 % 4][[0, 1, 2, 1, 2, 0, 1, 2][(b * 2) % 8]] + 12;
    if (!fim && !quebra) tom(t, 'square', hz(nota), intro ? 0.045 : 0.035, 0.004, 0.2, { filtro: [4200, 700], pan: (b % 1) ? 0.45 : -0.45 });
    if (fim || quebra || intro) continue;
    if (subindo) {
      if (b % 1 === 0) bumbo(t, 0.6);
      chimbal(t, 0.6);
      tom(t, 'sawtooth', hz(raiz), 0.16, 0.005, 0.2, { filtro: [700, 200] });
      continue;
    }
    if (b % 1 === 0) bumbo(t);
    if (b % 2 === 1) caixa(t);
    chimbal(t, b % 1 ? 1 : 0.55, b % 1 === 0.5);
    chimbal(t + B / 4, 0.45);
    tom(t, 'sawtooth', hz(raiz + (b % 1 ? 12 : 0)), 0.28, 0.004, 0.21, { filtro: [1500, 220] });
    tom(t, 'sine', hz(raiz), 0.3, 0.004, 0.22);
  }
  // viradas e pontuações
  for (let i = 0; i < 8; i++) caixa((14 + i * 0.25) * B, 0.3 + i * 0.09);
  for (let i = 0; i < 16; i++) caixa((54 + i * 0.25) * B, 0.25 + i * 0.05);
  subida(12 * B, 4 * B); subida(37 * B, 3 * B, 0.9); subida(54 * B, 4 * B);
  impacto(0, 0.6); impacto(16 * B); prato(16 * B); impacto(32 * B, 0.7); prato(32 * B); impacto(40 * B); prato(40 * B);
  impacto(46 * B, 0.8); impacto(58 * B, 1.1); prato(58 * B, 1.2);
  for (const n of [45, 57, 60, 64, 69]) for (const d of [-8, 8]) tom(58 * B, 'sawtooth', hz(n), 0.07, 1.6, 2.4, { filtro: [3800, 900], pan: d / 12, desafina: d });
  for (let b = 58; b < 63; b++) { impacto(b * B, 0.3); tom(b * B, 'square', hz(81), 0.05, 0.004, 0.5, { filtro: [4000, 900] }); }

  // efeitos presos à imagem
  for (const e of efeitos) {
    if (e.som === 'sopro') sopro(e.t);
    else if (e.som === 'soco') { tom(e.t, 'sine', 180, 0.55, 0.001, 0.14, { ate: 55 }); chiado(e.t, 0.4, 0.001, 0.07, 'bandpass', 2600, 900); }
    else if (e.som === 'explosao') { chiado(e.t, 0.5, 0.004, 0.8, 'lowpass', 3000, 100); tom(e.t, 'sine', 70, 0.5, 0.004, 0.6, { ate: 30 }); }
    else if (e.som === 'trovao') { chiado(e.t, 0.55, 0.002, 0.12, 'highpass', 2000); chiado(e.t + 0.04, 0.45, 0.02, 1.0, 'lowpass', 900, 90); }
  }
  return ac.startRendering();
}
