import * as THREE from 'three';
import { env } from './env.js';

// ---------------------------------------------------------------------------
// Ciclo de dia e noite.
// Calcula a posição do sol/lua pela hora e ajusta: luz direcional (sol de dia,
// lua de noite), luz ambiente, cores do céu, neblina, estrelas, tinta das
// superfícies com shader próprio e as cores das nuvens.
// ---------------------------------------------------------------------------

const C = (hex) => new THREE.Color(hex);
const PAL = {
  dayZenith: C(0x1f5fc4), dayHorizon: C(0x9cc4ea),
  sunsetZenith: C(0x4a5aa8), sunsetHorizon: C(0xf0a184),
  nightZenith: C(0x050c22), nightHorizon: C(0x1a2a4a),
  sunDay: C(0xfff1d6), sunLow: C(0xff9048),
  moon: C(0xb4c6ff),
  hemiDay: C(0xdbe6f2), hemiNight: C(0x5066a0),
  groundDay: C(0x4a6b2a), groundNight: C(0x1e2a24),
};

const smooth = THREE.MathUtils.smoothstep;

export function createDayNight({ sunLight, hemiLight, scene, sky }) {
  const settings = {
    time: 10,          // hora do dia (0–24)
    dayMinutes: 12,    // duração de um dia inteiro em minutos reais
    paused: false,
    sunHeight: 62,     // altura máxima do sol ao meio-dia (graus)
    direction: 95,     // direção do nascente/poente (graus)
    sunIntensity: 4.2,
    moonIntensity: 0.9,
    nightLight: 1.0,   // claridade da noite (luz ambiente azulada; 0 = breu)
    stars: 1.0,
    hemi: 0.6,         // luz ambiente extra (o resto vem do céu: src/look/env-light.js)
  };

  const state = {
    sunDir: new THREE.Vector3(0, 1, 0),
    moonDir: new THREE.Vector3(0, -1, 0),
    lightDir: new THREE.Vector3(0, 1, 0), // direção da luz que projeta sombra (sol ou lua)
    day: 1, night: 0, sunset: 0,
    storm: 0, // céu fechado de tempestade (0..1): escurece sol, céu, névoa e nuvens (setStorm)
    zenith: new THREE.Color(), horizon: new THREE.Color(),
    sunColor: new THREE.Color(), lightColor: new THREE.Color(), lightIntensity: 1,
    cloudLit: new THREE.Color(), cloudAmbient: new THREE.Color(),
  };

  const tmp = new THREE.Color();

  function compute() {
    const t = settings.time;
    // 6h nasce, 12h no alto, 18h se põe, 0h meia-noite (sol no ponto mais baixo)
    const th = ((t - 6) / 24) * Math.PI * 2;
    const maxEl = THREE.MathUtils.degToRad(settings.sunHeight);
    const az = THREE.MathUtils.degToRad(settings.direction);
    const x = Math.cos(th), y = Math.sin(th) * Math.sin(maxEl), z = Math.sin(th) * Math.cos(maxEl);
    // gira pela direção configurada
    state.sunDir.set(x * Math.cos(az) + z * Math.sin(az), y, -x * Math.sin(az) + z * Math.cos(az)).normalize();
    state.moonDir.copy(state.sunDir).negate();

    const sy = state.sunDir.y;
    const day = smooth(sy, -0.08, 0.2);
    const twilight = smooth(sy, -0.28, 0.0);
    const sunset = (1 - smooth(sy, 0.0, 0.3)) * smooth(sy, -0.22, 0.0);
    state.day = day; state.sunset = sunset; state.night = 1 - twilight;

    // Céu
    state.zenith.copy(PAL.nightZenith).lerp(PAL.dayZenith, day).lerp(PAL.sunsetZenith, sunset * 0.45);
    state.horizon.copy(PAL.nightHorizon).lerp(PAL.dayHorizon, day).lerp(PAL.sunsetHorizon, sunset * 0.85);
    // um pouco de azul do crepúsculo antes de escurecer de vez
    state.zenith.lerp(PAL.sunsetZenith, (twilight - day) * 0.4);

    // Sol x lua
    state.sunColor.copy(PAL.sunLow).lerp(PAL.sunDay, smooth(sy, 0.02, 0.35));
    const sunI = settings.sunIntensity * smooth(sy, -0.04, 0.12);
    const moonI = settings.moonIntensity * smooth(state.moonDir.y, 0.0, 0.2);
    if (sunI >= moonI) {
      state.lightDir.copy(state.sunDir);
      state.lightColor.copy(state.sunColor);
      state.lightIntensity = sunI;
    } else {
      state.lightDir.copy(state.moonDir);
      state.lightColor.copy(PAL.moon);
      state.lightIntensity = moonI;
    }
    // a sombra precisa de uma luz acima do horizonte
    if (state.lightDir.y < 0.05) state.lightDir.y = 0.05;
    state.lightDir.normalize();

    // Nuvens
    state.cloudLit.copy(PAL.moon).multiplyScalar(0.22).lerp(state.sunColor, day).multiplyScalar(0.25 + 0.95 * day);
    state.cloudLit.lerp(tmp.setRGB(0.95, 0.42, 0.34), sunset * 0.75);
    state.cloudAmbient.copy(state.zenith).multiplyScalar(0.7).add(tmp.copy(state.horizon).multiplyScalar(0.35));

    // tempestade (ex.: Tornado): céu cinza-chumbo, luz fraca, nuvens escuras
    const k = state.storm;
    if (k > 0.001) {
      const gray = tmp.setRGB(0.26, 0.29, 0.32).multiplyScalar(0.3 + 0.7 * day);
      state.zenith.lerp(gray, k * 0.85);
      state.horizon.lerp(gray.multiplyScalar(1.35), k * 0.75);
      state.lightIntensity *= 1 - 0.7 * k;
      state.cloudLit.multiplyScalar(1 - 0.6 * k);
      state.cloudAmbient.multiplyScalar(1 - 0.45 * k);
    }
  }

  function apply() {
    sunLight.color.copy(state.lightColor);
    sunLight.intensity = state.lightIntensity;

    hemiLight.color.copy(PAL.hemiNight).lerp(PAL.hemiDay, state.day).lerp(PAL.sunsetHorizon, state.sunset * 0.3);
    hemiLight.groundColor.copy(PAL.groundNight).lerp(PAL.groundDay, state.day);
    // noite: luz ambiente azul clara o bastante para enxergar o caminho (nightLight)
    const nightAmb = 0.55 * settings.nightLight;
    hemiLight.intensity = settings.hemi * (nightAmb + (1 - nightAmb) * state.day) * (1 - 0.35 * state.storm);

    if (scene.fog) scene.fog.color.copy(state.horizon).multiplyScalar(0.95);

    // superfícies com shader próprio (grama, folhas)
    const tint = env.uniforms.uLightTint.value;
    const nl = Math.min(1, settings.nightLight);
    tint.setRGB(0.12 + 0.2 * nl, 0.15 + 0.23 * nl, 0.27 + 0.27 * nl).lerp(tmp.setRGB(1, 1, 1), state.day);
    tint.multiply(tmp.setRGB(1, 1, 1).lerp(tmp.clone().setRGB(1.05, 0.8, 0.62), state.sunset));
    tint.multiplyScalar(1 - 0.35 * state.storm);

    sky.setState({
      sunDir: state.sunDir, moonDir: state.moonDir,
      zenith: state.zenith, horizon: state.horizon,
      sunColor: state.sunColor,
      sunVisible: smooth(state.sunDir.y, -0.06, 0.02),
      moonVisible: smooth(state.moonDir.y, -0.04, 0.05),
      night: state.night * settings.stars,
      sunset: state.sunset,
    });
  }

  // tempestade: chamar todo quadro enquanto dura (some sozinha quando para de chamar)
  let stormWant = 0;
  function setStorm(k) { stormWant = Math.max(stormWant, Math.min(1, k)); }

  function update(dt) {
    state.storm += (stormWant - state.storm) * (1 - Math.exp(-dt * 1.2));
    stormWant = 0;
    if (!settings.paused) {
      settings.time += (dt * 24) / Math.max(settings.dayMinutes * 60, 1);
      if (settings.time >= 24) settings.time -= 24;
    }
    compute();
    apply();
  }

  compute();
  return { settings, state, update, setStorm };
}
