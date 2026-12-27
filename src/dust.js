import * as THREE from 'three';
import { terrainHeightFast, floorBulk, LAKES } from './terrain.js';
import { wind } from './wind.js';
import { env } from './env.js';
import { vortexField } from './vortexfield.js';

// ---------------------------------------------------------------------------
// Partículas de poeira e terra (simuladas na CPU, desenhadas como pontos macios).
// - Nuvem de poeira em massa quando uma parte de construção desaba.
// - Terra levantada do chão em volta do jogador quando o vento está muito forte
//   (e em volta do redemoinho do lobisomem).
// As partículas são arrastadas pelo vento, crescem e somem aos poucos.
// Desempenho: burst() só ENFILEIRA a nuvem; nuvens perto umas das outras no mesmo quadro viram uma só
// e cada quadro solta no máximo burstBudget partículas (um prédio inteiro quebrando não trava o jogo).
// Ralos (buraco negro, vortexField.sinks) puxam a poeira e ela some ao encostar.
// ---------------------------------------------------------------------------

const MAX = 16000;
const DUST = new THREE.Color(0.58, 0.53, 0.45);
const DIRT = new THREE.Color(0.47, 0.36, 0.23);

export function createDust({ scene }) {
  const settings = {
    enabled: true,
    burst: 1.0,          // quantidade de poeira por desabamento (x)
    burstSize: 1.0,      // tamanho das nuvens de poeira (x)
    burstLife: 7,        // duração da poeira (s)
    burstBudget: 900,    // partículas novas por quadro, no máximo (desempenho)
    landing: 1.0,        // poeira quando um destroço grande bate no chão (x)
    follow: 0.35,        // a poeira de um golpe segue a velocidade do poder (x; lança, bola de fogo...)
    followMax: 50,       //   velocidade máxima herdada (m/s)
    dirt: true,          // terra levantada pelo vento forte
    dirtThreshold: 1.7,  // vento a partir do qual a terra levanta
    dirtRate: 1.0,       // quantidade de terra (x)
    dirtRadius: 35,      // raio em volta do jogador (m)
    gustDirt: true,      // terra no redemoinho do lobisomem
    opacity: 1.0,
    alive: 0,            // (só leitura)
  };

  // estado por partícula
  const pos = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const age = new Float32Array(MAX);
  const life = new Float32Array(MAX).fill(-1); // < 0 = livre
  const s0 = new Float32Array(MAX);
  const s1 = new Float32Array(MAX);
  const a0 = new Float32Array(MAX);
  const drag = new Float32Array(MAX);
  const grav = new Float32Array(MAX);
  // atributos da GPU
  const gPos = new Float32Array(MAX * 3);
  const gSize = new Float32Array(MAX);
  const gAlpha = new Float32Array(MAX);
  const gColor = new Float32Array(MAX * 3);
  let cursor = 0;
  let count = 0; // maior índice usado + 1

  const geo = new THREE.BufferGeometry();
  const attr = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr(gPos, 3));
  geo.setAttribute('aSize', attr(gSize, 1));
  geo.setAttribute('aAlpha', attr(gAlpha, 1));
  geo.setAttribute('aColor', attr(gColor, 3));
  geo.setDrawRange(0, 0);

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { uScale: { value: 500 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uOpacity: { value: 1 } },
  ]);
  uniforms.uLightTint = env.uniforms.uLightTint;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uScale;
      varying float vAlpha;
      varying vec3 vColor;
      varying float vSeed;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vSeed = fract(position.x * 1.37 + position.z * 2.71);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aAlpha <= 0.0 ? 0.0 : aSize * uScale / max(-mvPosition.z, 0.1);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uLightTint, uSunDir;
      uniform float uOpacity;
      varying float vAlpha;
      varying vec3 vColor;
      varying float vSeed;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float r = length(uv);
        if (r > 1.0) discard;
        // borda macia e "fofa" (ruído) para parecer nuvem de poeira, não um disco
        float n = vn(gl_PointCoord * 4.0 + vSeed * 17.0) * 0.6 + vn(gl_PointCoord * 9.0 - vSeed * 9.0) * 0.4;
        float a = smoothstep(1.0, 0.15, r) * (0.55 + 0.45 * n) * vAlpha * uOpacity;
        if (a < 0.01) discard;
        // iluminação simples: lado de cima mais claro (luz do sol/lua)
        float lit = 0.75 + 0.25 * clamp(-uv.y, -1.0, 1.0) * clamp(uSunDir.y * 3.0, 0.0, 1.0);
        gl_FragColor = vec4(vColor * uLightTint * lit, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  scene.add(points);

  function emit(x, y, z, vx, vy, vz, size0, size1, alpha, lifeS, col, dragK, g) {
    const i = cursor;
    cursor = (cursor + 1) % MAX;
    if (i + 1 > count) count = i + 1;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    age[i] = 0; life[i] = lifeS; s0[i] = size0; s1[i] = size1; a0[i] = alpha;
    drag[i] = dragK; grav[i] = g;
    const v = 0.88 + Math.random() * 0.24;
    gColor[i * 3] = col.r * v; gColor[i * 3 + 1] = col.g * v; gColor[i * 3 + 2] = col.b * v;
  }

  // vento (m/s) num ponto, com o redemoinho do lobisomem
  const W = { x: 0, z: 0 };
  const pw = new Float32Array(MAX * 2), pg = new Float32Array(MAX); let tick = 0; // vento e chão guardados por partícula
  // o mesmo que windAt, para as partículas da vez
  function windBulk(n, dt) {
    const u = wind.uniforms, d0 = u.uWindDir.value, bx = d0.x * wind.current * 6, bz = d0.y * wind.current * 6;
    const gp = u.uGustPos.value, gox = gp.x, goz = gp.z, gs = u.uGustStrength.value, gr = u.uGustRadius.value * 1.4;
    for (let i = 0; i < n; i++) {
      if (life[i] < 0 || ((i & 3) !== tick && age[i] > dt)) continue;
      let wx = bx, wz = bz;
      if (gs > 0) {
        const gx = pos[i * 3] - gox, gz = pos[i * 3 + 2] - goz, d = Math.sqrt(gx * gx + gz * gz), t = Math.min(1, d / gr), f = gs * (1 - t * t * (3 - 2 * t));
        if (f > 0 && d > 1e-3) { const nx = gx / d, nz = gz / d; wx += (nx * 0.8 - nz * 0.9) * f * 6; wz += (nz * 0.8 + nx * 0.9) * f * 6; }
      }
      pw[i * 2] = wx; pw[i * 2 + 1] = wz;
    }
    wind.blastBulk(pos, pw, n, life, age, tick, dt);
  }
  function windAt(x, z) {
    const u = wind.uniforms;
    const d0 = u.uWindDir.value;
    W.x = d0.x * wind.current * 6; W.z = d0.y * wind.current * 6;
    const gx = x - u.uGustPos.value.x, gz = z - u.uGustPos.value.z;
    const d = Math.hypot(gx, gz);
    const f = u.uGustStrength.value * (1 - THREE.MathUtils.smoothstep(d, 0, u.uGustRadius.value * 1.4));
    if (f > 0 && d > 1e-3) {
      const nx = gx / d, nz = gz / d;
      W.x += (nx * 0.8 - nz * 0.9) * f * 6;
      W.z += (nz * 0.8 + nx * 0.9) * f * 6;
    }
    return wind.current + f + wind.blastFast(x, z, W);
  }

  const inWater = (x, z) => LAKES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r * 0.95);

  // Nuvem de poeira de um desabamento: centro e tamanho da parte que caiu (k: quantidade x).
  // Só enfileira: as nuvens do mesmo quadro que se encostam viram uma (caixa que cobre as duas).
  const queue = [];
  function burst(center, size, k = 1, v = null) {
    if (!settings.enabled || settings.burst <= 0) return;
    // velocidade herdada do poder (limitada)
    let vx = 0, vy = 0, vz = 0;
    if (v && settings.follow > 0) {
      const vl = Math.hypot(v.x, v.y, v.z), c = (Math.min(vl, settings.followMax) / (vl || 1)) * settings.follow;
      vx = v.x * c; vy = v.y * c * 0.4; vz = v.z * c;
    }
    const x0 = center.x - size.x / 2, x1 = center.x + size.x / 2, z0 = center.z - size.z / 2, z1 = center.z + size.z / 2;
    const y0 = center.y - size.y / 2, y1 = center.y + size.y / 2;
    for (let i = Math.max(0, queue.length - 24); i < queue.length; i++) {
      const q = queue[i];
      if (x0 > q.x1 + 1.5 || x1 < q.x0 - 1.5 || z0 > q.z1 + 1.5 || z1 < q.z0 - 1.5 || y0 > q.y1 + 2 || y1 < q.y0 - 2) continue;
      if (Math.max(x1, q.x1) - Math.min(x0, q.x0) > 40 || Math.max(z1, q.z1) - Math.min(z0, q.z0) > 40) continue; // não vira uma nuvem gigante
      q.x0 = Math.min(q.x0, x0); q.x1 = Math.max(q.x1, x1); q.z0 = Math.min(q.z0, z0); q.z1 = Math.max(q.z1, z1);
      q.y0 = Math.min(q.y0, y0); q.y1 = Math.max(q.y1, y1); q.k = Math.min(4, q.k + k * 0.6);
      if (vx || vy || vz) { q.vx = (q.vx + vx) * 0.5 + vx * 0.5; q.vy = (q.vy + vy) * 0.5; q.vz = (q.vz + vz) * 0.5 + vz * 0.5; }
      return;
    }
    if (queue.length > 400) return; // limite de segurança
    queue.push({ x0, x1, y0, y1, z0, z1, k, vx, vy, vz });
  }
  // poeirinha de um destroço batendo no chão
  function puff(x, y, z, size) {
    if (!settings.enabled || settings.landing <= 0) return;
    const n = Math.min(26, Math.round((4 + size * 5) * settings.landing));
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 3;
      emit(x + Math.cos(a) * size * 0.4, y + 0.1, z + Math.sin(a) * size * 0.4, Math.cos(a) * sp, 0.3 + Math.random() * 1.2, Math.sin(a) * sp,
        (0.4 + Math.random() * 0.6) * size, (1.6 + Math.random() * 1.8) * Math.max(1, size), 0.28 + Math.random() * 0.2,
        2 + Math.random() * 2.5, DUST, 1.1, -0.1);
    }
  }
  const _ctr = new THREE.Vector3(), _sz = new THREE.Vector3();
  function flush() {
    let left = settings.burstBudget;
    while (queue.length && left > 0) {
      const q = queue[0];
      _ctr.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2);
      _sz.set(q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0);
      const n = spawnBurst(_ctr, _sz, q.k, left, q);
      left -= n;
      if (n >= 0 && left >= 0) queue.shift();
    }
  }
  function spawnBurst(center, size, kq, budget, q = null) {
    const fvx = q?.vx || 0, fvy = q?.vy || 0, fvz = q?.vz || 0;
    const vol = Math.max(1, size.x * size.y * size.z);
    const n = Math.min(budget, 600, Math.round((40 + vol * 4) * settings.burst * kq));
    const sc = settings.burstSize;
    windAt(center.x, center.z);
    for (let k = 0; k < n; k++) {
      const x = center.x + (Math.random() - 0.5) * size.x;
      const z = center.z + (Math.random() - 0.5) * size.z;
      const ground = terrainHeightFast(x, z);
      // metade sai da própria peça, metade rola pelo chão (anel de poeira em volta da casa)
      const low = Math.random() < 0.55;
      const y = low ? ground + 0.2 + Math.random() * 0.8 : center.y + (Math.random() - 0.5) * size.y;
      const dx = x - center.x, dz = z - center.z, dl = Math.hypot(dx, dz) || 1;
      const out = (low ? 2.5 : 1) + Math.random() * 3;
      const fk = (low ? 0.5 : 1) * (0.5 + Math.random()); // cada nuvem leva um pouco diferente: rastro comprido
      emit(x, y, z,
        (dx / dl) * out + W.x * 0.25 + fvx * fk, Math.random() * (low ? 0.8 : 2.2) + fvy * fk, (dz / dl) * out + W.z * 0.25 + fvz * fk,
        (0.8 + Math.random() * 1.4) * sc, (3 + Math.random() * 4.5) * sc,
        0.32 + Math.random() * 0.25, settings.burstLife * (0.6 + Math.random() * 0.6),
        DUST, 0.7 + Math.random() * 0.6, -0.15);
    }
    return n;
  }

  // ralos (buraco negro): puxa para o centro girando; devolve true se encostou (some na hora)
  function sinkPull(j, dt, sinks) {
    for (const o of sinks) {
      const dx = o.x - pos[j], dy = o.y - pos[j + 1], dz = o.z - pos[j + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > o.radius * o.radius) continue;
      const d = Math.sqrt(d2) || 0.01;
      if (d < o.eat) return true;
      const f = 1 - d / o.radius;
      // força por distância: ajuste do poder (prof: colado .. borda, curva) ou a curva padrão
      const F = o.prof ? o.prof.far + (o.prof.near - o.prof.far) * Math.pow(f, Math.max(0.05, o.prof.curve ?? 1.5)) : 0.2 + 0.4 * f + 1.4 * f * f;
      const sp = o.pull * F + 2, n = sp / d; // perto = muito mais forte
      const k = 1 - Math.exp(-dt * (o.prof ? 1 + 3 * F : 1.2 + 2 * f + 5 * f * f));
      vel[j] += (dx * n - dz * n * 0.45 - vel[j]) * k;
      vel[j + 1] += (dy * n - vel[j + 1]) * k;
      vel[j + 2] += (dz * n + dx * n * 0.45 - vel[j + 2]) * k;
    }
    return false;
  }

  const tmpV = new THREE.Vector3();
  let dirtAcc = 0, gustAcc = 0;
  function update(dt, { center, camera, renderer }) {
    points.visible = settings.enabled;
    if (!settings.enabled) return;
    // escala do tamanho do ponto em pixels (altura da tela)
    if (renderer && camera) {
      renderer.getDrawingBufferSize(tmpV);
      uniforms.uScale.value = tmpV.y * 0.5 * camera.projectionMatrix.elements[5];
    }
    uniforms.uOpacity.value = settings.opacity;
    if (queue.length) flush();
    const sinks = vortexField.sinks;

    // ---- terra levantada pelo vento forte em volta do jogador ----
    if (settings.dirt && wind.current > settings.dirtThreshold) {
      const ex = wind.current - settings.dirtThreshold;
      dirtAcc += dt * ex * 420 * settings.dirtRate;
      const R = settings.dirtRadius;
      while (dirtAcc >= 1) {
        dirtAcc -= 1;
        // mais partículas a favor do vento (de onde a terra vem) para ninguém ver "nascer do nada"
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R;
        const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
        if (inWater(x, z)) continue;
        const e = windAt(x, z);
        const ground = terrainHeightFast(x, z);
        const big = Math.random() < 0.12; // véus de poeira maiores e transparentes
        const sp = 0.6 + Math.random() * 0.5;
        emit(x, ground + 0.05 + Math.random() * (big ? 1.2 : 0.4), z,
          W.x * sp, 0.6 + Math.random() * 1.6 * (e / 2), W.z * sp,
          big ? 1.5 + Math.random() * 1.5 : 0.2 + Math.random() * 0.45,
          big ? 4 + Math.random() * 3 : 0.6 + Math.random() * 1.0,
          big ? 0.12 + Math.random() * 0.1 : 0.45 + Math.random() * 0.3,
          big ? 3 + Math.random() * 2 : 1.4 + Math.random() * 2.2,
          big ? DUST : DIRT, 1.2, big ? 0.05 : -1.2);
      }
    }
    // ---- terra no redemoinho do lobisomem ----
    const u = wind.uniforms;
    if (settings.dirt && settings.gustDirt && u.uGustStrength.value > 0.6) {
      gustAcc += dt * (u.uGustStrength.value - 0.6) * 160 * settings.dirtRate;
      const gp = u.uGustPos.value, gr = u.uGustRadius.value;
      while (gustAcc >= 1) {
        gustAcc -= 1;
        const a = Math.random() * Math.PI * 2, r = (0.3 + Math.random() * 0.8) * gr;
        const x = gp.x + Math.cos(a) * r, z = gp.z + Math.sin(a) * r;
        if (inWater(x, z)) continue;
        windAt(x, z);
        emit(x, terrainHeightFast(x, z) + 0.1, z, W.x * 0.7, 1 + Math.random() * 2.5, W.z * 0.7,
          0.25 + Math.random() * 0.5, 1 + Math.random() * 1.5, 0.4 + Math.random() * 0.3,
          1.2 + Math.random() * 1.5, DIRT, 1.5, 0.4);
      }
    }

    // ---- simulação ----
    let alive = 0;
    let top = 0;
    tick = (tick + 1) & 3;
    for (let i = 0; i < count; i++) {
      if (life[i] < 0) { gAlpha[i] = 0; continue; }
      age[i] += dt;
      if (age[i] >= life[i]) { life[i] = -1; gAlpha[i] = 0; }
    }
    windBulk(count, dt); // vento: cada partícula a cada 4 quadros
    const swirl = vortexField.list.length > 0, sink = sinks.length > 0;
    for (let i = 0; i < count; i++) {
      if (life[i] < 0) continue;
      const j = i * 3;
      const k = 1 - Math.exp(-drag[i] * dt);
      vel[j] += (pw[i * 2] - vel[j]) * k;
      vel[j + 2] += (pw[i * 2 + 1] - vel[j + 2]) * k;
      vel[j + 1] += grav[i] * dt;
      if (swirl) vortexField.applyAt(pos, vel, j, dt); // redemoinhos (Tornado)
      if (sink && sinkPull(j, dt, sinks)) { life[i] = -1; gAlpha[i] = 0; continue; } // engolida pelo buraco negro
      vel[j + 1] *= 1 - Math.min(1, 0.6 * dt);
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
    }
    floorBulk(pos, pg, count, life);
    for (let i = 0; i < count; i++) {
      if (life[i] < 0) continue;
      alive++; top = i + 1;
      const j = i * 3, t = age[i] / life[i], g = pg[i] + 0.05;
      if (pos[j + 1] < g) { pos[j + 1] = g; if (vel[j + 1] < 0) vel[j + 1] *= -0.3; }
      gPos[j] = pos[j]; gPos[j + 1] = pos[j + 1]; gPos[j + 2] = pos[j + 2];
      // cresce rápido no começo; aparece em 8% da vida e some devagar
      const grow = 1 - (1 - t) * (1 - t);
      gSize[i] = s0[i] + (s1[i] - s0[i]) * grow;
      gAlpha[i] = a0[i] * Math.min(1, t / 0.08) * (1 - t) * (1 - t * 0.3);
    }
    count = top;
    settings.alive = alive;
    geo.setDrawRange(0, count);
    if (!count) return; // nada vivo: faixa de tamanho 0 mandaria o vetor inteiro para a placa
    for (const name of ['position', 'aSize', 'aAlpha', 'aColor']) {
      const at = geo.attributes[name];
      at.clearUpdateRanges();
      at.addUpdateRange(0, count * at.itemSize);
      at.needsUpdate = true;
    }
  }

  return { settings, burst, puff, update, setSun(dir) { uniforms.uSunDir.value.copy(dir); } };
}
