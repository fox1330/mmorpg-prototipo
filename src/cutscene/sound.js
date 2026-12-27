// ---------------------------------------------------------------------------
// Sons das cutscenes (só navegador). Dois tipos:
//   'synth:boom'     efeito feito na hora com o Web Audio (lista SOUNDS em defaults.js), sem arquivo
//   'file:nome.mp3'  arquivo enviado pelo editor (assets/cutscenes/audio/)
//   const audio = createCutsceneAudio({ base })
//   const s = audio.play(src, { volume, pitch, loop, fadeIn, fadeOut, dur, offset, auto })   s.stop()   s.setRate(x)
// O navegador só libera som depois do primeiro clique/tecla na página (o lobby já conta).
// ---------------------------------------------------------------------------
import { options, onOption } from '../settings/options.js';

export const audioUrl = (base, file) => `${base || ''}assets/cutscenes/audio/${encodeURIComponent(file)}`;

// channel: volume do menu que vale aqui ('scenes' | 'powers' | 'ui')
let sharedAC = null, sharedNoise = null; // um aparelho de som para todos os canais (criar cada um travava uns 50 ms)
export function createCutsceneAudio({ base = () => '', channel = 'scenes' } = {}) {
  const settings = { volume: 1 };
  const level = () => { const a = options.audio; return a.muteHidden && document.hidden ? 0 : settings.volume * a.master * (a[channel] ?? 1); };
  const fade = () => { if (ac) master.gain.setTargetAtTime(level(), ac.currentTime, 0.03); };
  onOption((g) => { if (g === 'audio') fade(); });
  document.addEventListener('visibilitychange', fade);
  let ac = null, master = null, noiseBuf = null;
  const files = new Map(); // url → Promise<AudioBuffer>
  const live = new Set();

  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = sharedAC || (sharedAC = new AC());
      master = ac.createGain();
      master.gain.value = level();
      master.connect(ac.destination);
      if (!sharedNoise) {
        sharedNoise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = sharedNoise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      noiseBuf = sharedNoise;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  function load(file) {
    const url = audioUrl(base(), file);
    if (!files.has(url)) {
      const p = fetch(url).then((r) => { if (!r.ok) throw new Error('som não encontrado: ' + file); return r.arrayBuffer(); }).then((b) => ctx().decodeAudioData(b));
      p.catch(() => files.delete(url)); // deu erro: tenta de novo na próxima
      files.set(url, p);
    }
    return files.get(url);
  }

  // ---------- peças ----------
  const osc = (type, f, out) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(out); return o; };
  function noise(out, filter = 'lowpass', f = 800, q = 0.7) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const b = ac.createBiquadFilter(); b.type = filter; b.frequency.value = f; b.Q.value = q;
    s.connect(b); b.connect(out);
    return { s, f: b.frequency };
  }
  const env = (out, peak, a, d, t0) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
    g.connect(out);
    return g;
  };
  // cada um: (saída, começo, duração do bloco, tom) → fontes a parar no fim
  const SYNTH = {
    // toques do menu (não aparecem na lista do editor)
    tick(out, t, D, k) { return [osc('sine', 1250 * k, env(out, 0.16, 0.002, 0.045, t)), osc('triangle', 620 * k, env(out, 0.1, 0.002, 0.03, t))]; },
    open(out, t, D, k) { return [392, 587].map((f, i) => osc('sine', f * k, env(out, 0.16, 0.01, 0.22, t + i * 0.05))); },
    shut(out, t, D, k) { return [523, 349].map((f, i) => osc('sine', f * k, env(out, 0.13, 0.01, 0.16, t + i * 0.045))); },
    boom(out, t, D, k) {
      const g = env(out, 1, 0.005, 1.4, t), o = osc('sine', 110 * k, g);
      o.frequency.exponentialRampToValueAtTime(28 * k, t + 0.9);
      const n = noise(env(out, 0.9, 0.004, 1.1, t), 'lowpass', 1800 * k); n.f.exponentialRampToValueAtTime(90, t + 1);
      return [o, n.s];
    },
    impact(out, t, D, k) {
      const o = osc('triangle', 180 * k, env(out, 1, 0.002, 0.28, t)); o.frequency.exponentialRampToValueAtTime(45 * k, t + 0.2);
      return [o, noise(env(out, 0.6, 0.001, 0.09, t), 'bandpass', 1500 * k).s];
    },
    hit(out, t, D, k) { return [noise(env(out, 0.9, 0.001, 0.08, t), 'bandpass', 900 * k, 1.2).s, osc('sine', 95 * k, env(out, 0.7, 0.002, 0.13, t))]; },
    whoosh(out, t, D, k) {
      const d = Math.min(D, 1.2), n = noise(env(out, 0.6, d * 0.45, d * 0.55, t), 'bandpass', 300 * k, 1.5);
      n.f.exponentialRampToValueAtTime(2600 * k, t + d * 0.5); n.f.exponentialRampToValueAtTime(250 * k, t + d);
      return [n.s];
    },
    thunder(out, t, D, k) {
      const a = noise(env(out, 1, 0.005, 0.25, t), 'highpass', 900 * k).s, b = noise(env(out, 0.9, 0.12, 3, t + 0.08), 'lowpass', 260 * k), c = noise(env(out, 0.6, 0.3, 2, t + 0.9), 'lowpass', 160 * k).s;
      b.f.exponentialRampToValueAtTime(70, t + 3);
      return [a, b.s, c];
    },
    rumble(out, t, D, k) {
      const g = ac.createGain(); g.gain.value = 0.8; g.connect(out);
      const l = osc('sine', 5, (() => { const x = ac.createGain(); x.gain.value = 0.3; x.connect(g.gain); return x; })());
      return [noise(g, 'lowpass', 110 * k).s, osc('sine', 38 * k, g), l];
    },
    riser(out, t, D, k) {
      const g = ac.createGain(); g.gain.setValueAtTime(0.02, t); g.gain.exponentialRampToValueAtTime(0.5, t + D); g.connect(out);
      const o = osc('sawtooth', 110 * k, g), n = noise(g, 'bandpass', 300, 1.5);
      o.frequency.exponentialRampToValueAtTime(880 * k, t + D); n.f.exponentialRampToValueAtTime(5000, t + D);
      return [o, n.s];
    },
    heartbeat(out, t, D, k) {
      const list = [];
      for (let i = 0; i < Math.min(200, Math.ceil(D / (0.9 / k))); i++) for (const [dt, v] of [[0, 1], [0.22 / k, 0.7]]) {
        const at = t + i * 0.9 / k + dt, o = osc('sine', 62, env(out, v, 0.01, 0.16, at)); o.frequency.setValueAtTime(62, at); o.frequency.exponentialRampToValueAtTime(36, at + 0.15);
        list.push(o);
      }
      return list;
    },
    bell(out, t, D, k) { return [1, 2.0, 2.76, 5.4].map((m, i) => osc('sine', 220 * k * m, env(out, 0.45 / (i + 1), 0.004, 3.2 / (i * 0.6 + 1), t))); },
    drone(out, t, D, k) {
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320 * k; f.connect(out);
      const g = ac.createGain(); g.gain.value = 0.22; g.connect(f);
      return [55, 55.4, 82.2, 110.6].map((x) => osc('sawtooth', x * k, g));
    },
    wind(out, t, D, k) {
      const g = ac.createGain(); g.gain.value = 0.35; g.connect(out);
      const n = noise(g, 'bandpass', 420 * k, 0.8), m = ac.createGain(); m.gain.value = 180; m.connect(n.f);
      return [n.s, osc('sine', 0.23, m)];
    },
    magic(out, t, D, k) {
      return [523, 659, 784, 1047, 1319].map((f, i) => { const at = t + i * 0.07, o = osc('sine', f * k, env(out, 0.28, 0.01, 0.7, at)); return o; });
    },
  };

  function play(src, { volume = 1, pitch = 1, loop = false, fadeIn = 0, fadeOut = 0.1, dur = 2, offset = 0, auto = true } = {}) {
    if (!ctx()) return { stop() {}, setRate() {} };
    const [kind, name] = [src.slice(0, src.indexOf(':')), src.slice(src.indexOf(':') + 1)];
    const g = ac.createGain();
    const now = ac.currentTime;
    if (fadeIn > offset) { g.gain.setValueAtTime(volume * offset / fadeIn, now); g.gain.linearRampToValueAtTime(volume, now + fadeIn - offset); } else g.gain.value = volume;
    g.connect(master);
    let nodes = [], stopped = false, buf = null, rate = 1;
    const h = {
      stop(fade = fadeOut) {
        if (stopped) return;
        stopped = true; live.delete(h);
        const t = ac.currentTime;
        g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade);
        for (const n of nodes) try { n.stop(t + fade + 0.02); } catch { /* já parou */ }
        setTimeout(() => g.disconnect(), (fade + 0.3) * 1000);
      },
      // câmera lenta: o arquivo toca mais devagar junto com a cena
      setRate(r) { if (Math.abs(r - rate) < 0.01) return; rate = r; if (buf) buf.playbackRate.value = pitch * Math.max(0.05, r); },
    };
    live.add(h);
    if (kind === 'synth') {
      const f = SYNTH[name];
      // efeito curto que já passou (a cena começou no meio): não toca de novo
      const bg = ['rumble', 'drone', 'wind', 'heartbeat', 'riser'].includes(name);
      if (f && (bg || offset < 0.15)) {
        const D = Math.max(0.1, dur - offset);
        nodes = f(g, now, D, pitch); for (const n of nodes) n.start();
        // os sons de fundo não acabam sozinhos: param em 'dur' (os curtos esperam a cauda). auto: false = quem chamou para
        if (auto) setTimeout(() => h.stop(0.25), (bg ? D : Math.max(D, 4)) * 1000);
      }
    } else if (kind === 'file' && name) {
      load(name).then((b) => {
        if (stopped) return;
        const late = ac.currentTime - now;
        const at = (offset + late) * pitch;
        if (!loop && at >= b.duration) return;
        buf = ac.createBufferSource(); buf.buffer = b; buf.loop = loop; buf.playbackRate.value = pitch * Math.max(0.05, rate); buf.connect(g);
        buf.start(0, at % b.duration);
        nodes = [buf];
      }).catch((e) => console.warn('[cutscene] som:', e.message));
    }
    return h;
  }
  return {
    settings, play,
    warm() { ctx(); }, // no carregamento: criar o áudio leva uns 50 ms, e era no primeiro menu aberto
    preload(src) { if (src?.startsWith('file:') && src.length > 5 && ctx()) return load(src.slice(5)).catch(() => null); return null; },
    durationOf: (file) => load(file).then((b) => b.duration),
    stopAll(fade = 0.15) { for (const h of [...live]) h.stop(fade); },
    setVolume(v) { settings.volume = v; fade(); },
  };
}
