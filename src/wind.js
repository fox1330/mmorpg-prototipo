import * as THREE from 'three';

// Vento global: compartilhado entre grama, árvores e tremor de tela.
// uWindTime avança mais rápido quanto mais forte o vento (sem "saltos" ao mudar o slider).
// Além do vento global existe uma "rajada local" (ex.: em volta do lobisomem):
// empurra a grama/árvores para fora e em redemoinho dentro de um raio.
export const wind = {
  strength: 1.0,     // 0 = calmo, 1 = brisa, 3 = tempestade (valor base do painel)
  direction: 20,     // graus (direção base)
  // Variação natural: a direção passeia aleatoriamente em volta da base
  wander: true,
  wanderAngle: 70,   // quanto pode desviar da direção base (graus, para cada lado)
  wanderTime: 12,    // segundos médios entre mudanças de rumo
  gustiness: 0.25,   // oscilação natural da força (0..1)
  // Explosões e poderes somam força ao vento, que volta ao normal devagar
  eventGain: 0,      // quanto as ondas em cone (ex.: Palma de Fogo) somam ao vento do mundo (0 = nada:
                     // os poderes não mudam o vento geral, só empurram onde passam)
  eventMax: 2.5,     // limite da força somada
  eventDecay: 7,     // segundos para o extra sumir (~63%)
  linger: 3,         // (sucção) segundos que leva para assentar
  // Onda de choque: empurra a grama/árvores quando passa e elas voltam à posição natural
  // como uma mola amortecida (sem ficar balançando feito elástico)
  waveRecover: 0.6,  // tempo para voltar à posição natural (s)
  waveBounce: 0.15,  // rebote ao voltar (0 = volta direto, 1 = elástico)
  // Propagação: sem raio fixo. A onda sai na velocidade do poder, o ar freia ela (arrasto)
  // e ela enfraquece ao se espalhar; some sozinha quando perde a velocidade.
  waveDrag: 0.9,     // arrasto do ar (1/s): maior = para antes. Alcance ≈ velocidade / arrasto
  waveSpread: 0.7,   // perda por espalhar (0 = não perde, 1 = cai com 1/distância)
  // Alcance pela força: vento mais forte vai mais longe. A onda perde energyLoss de força a cada
  // metro; o alcance é raio do núcleo + força / energyLoss (força 6 e perda 0.15 = núcleo + 40 m).
  // Desligado: o alcance vem da velocidade e do arrasto (waveDrag), como antes.
  reachByStrength: true,
  energyLoss: 0.15,  // força perdida por metro
  // valores atuais (só leitura): use estes nos sistemas
  current: 1.0,
  currentDir: 20,
  boost: 0,
  _wOff: 0, _wTarget: 0, _wTimer: 0, _t: 0, _boostDir: new THREE.Vector2(0, 0),
  uniforms: {
    uWindTime: { value: 0 },
    uWindStrength: { value: 1 },
    uWindDir: { value: new THREE.Vector2(1, 0) },
    uGustPos: { value: new THREE.Vector3(0, -9999, 0) },
    uGustRadius: { value: 1 },
    uGustStrength: { value: 0 },
    // sucção em espiral perto do centro (ex.: Tornado): x = força (0..1), y = raio da sucção
    uGustPull: { value: new THREE.Vector2(0, 0) },
    // Ondas de choque (poderes, explosões): até 4 ao mesmo tempo.
    // A = (x, z, frente da onda, raio máximo)  B = (dir x, dir z, cos do cone ou -2 = radial, força)
    uBlastA: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uBlastB: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1, 0, -2, 0)) },
    // C = (largura do pulso, velocidade inicial, balanços/s, amortecimento; < 0 = sustentado/sucção)
    uBlastC: { value: Array.from({ length: 8 }, () => new THREE.Vector4(6, 40, 1.4, 1.6)) },
    // D = (arrasto, raio do núcleo (força cheia), espalhamento, -)
    uBlastD: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0.9, 5, 0.7, 0)) },

  },
  blasts: [],
  // Cria uma onda de vento que sai de um ponto: radial (cone = null) ou num cone (dir + ângulo)
  // height = altura do centro acima do chão: a onda é uma esfera, desce até o chão e se espalha
  addBlast({ x, z, radius = 20, strength = 5, speed = 40, duration = 1.2, dir = null, coneDeg = 60, width = 6, height = 0, drag = null, recover = null, hold = 0 }) {
    // recover: tempo de volta próprio da onda (s); hold: quanto fica empurrado antes de voltar (s)
    recover = Math.max(0.05, recover ?? this.waveRecover);
    hold = Math.max(0, hold || 0);
    // só ondas em cone (com direção) somam ao vento global e puxam a direção dele.
    // Onda radial (explosão) sopra para fora a partir do centro: somar ao vento global faria
    // o mundo inteiro soprar na direção fixa do mapa, e não a partir da explosão.
    if (dir) this.boost = Math.min(this.eventMax, this.boost + Math.abs(strength) * this.eventGain);
    if (dir) this._boostDir.x += dir.x * strength * this.eventGain, this._boostDir.y += dir.z * strength * this.eventGain;
    const linger = Math.max(0.2, this.linger);
    // sucção (força negativa) fica puxando o tempo todo; onda normal passa e balança
    const sustain = strength < 0;
    // radius (não-sucção) = tamanho da explosão: dentro dele a força é cheia
    // drag: arrasto próprio da onda (ex.: explosão calcula para chegar até onde a onda de choque vai)
    const core = Math.max(1, radius);
    if (this.reachByStrength && !sustain) {
      // a força decide até onde vai: a frente freia até parar no alcance (r = vel./arrasto)
      const reach = core + Math.abs(strength) / Math.max(0.001, this.energyLoss);
      drag = Math.max(0.01, Math.max(1, speed) / reach);
    } else drag = Math.max(0.01, drag ?? this.waveDrag);
    const life = sustain ? duration + linger : Math.log(1 / 0.03) / drag + hold + 3 * recover + 0.5;
    const b = { x, z, radius, strength, speed, duration, linger, width, age: 0, sustain, life, drag, core, spread: this.waveSpread, recover, hold,
      h: sustain ? 0 : Math.max(0, height || 0),
      dx: dir ? dir.x : 1, dz: dir ? dir.z : 0, cone: dir ? Math.cos(THREE.MathUtils.degToRad(coneDeg / 2)) : -2 };
    this.blasts.push(b);
    if (this.blasts.length > 8) this.blasts.shift();
    return b;
  },
  // Perfil da onda num ponto: à frente da onda = 0; na frente = pulso forte para fora;
  // depois que passa = balanço amortecido (vai e volta) até parar. Sucção: puxa contínuo.
  // frente da onda freada pelo ar: v(t) = v0·e^(-k·t)  →  r(t) = v0/k·(1 - e^(-k·t))
  _front(b) { return b.sustain ? Math.min(b.age * b.speed, b.radius) : b.speed / b.drag * (1 - Math.exp(-b.drag * b.age)); },
  // força que a onda tem quando chega na distância d: perde por espalhar e por frear
  // (por frear: cai em linha reta até 0 no alcance = energia perdida por metro)
  _amp(b, d) {
    const vr = 1 - d * b.drag / Math.max(1, b.speed); // velocidade que sobrou (0..1)
    if (vr <= 0) return 0;
    return Math.pow(Math.min(1, b.core / Math.max(d, 0.01)), b.spread) * Math.sqrt(vr);
  },
  // volta de mola amortecida a partir de 1 (empurrada), velocidade 0
  _springK(b) {
    const w = 4.7 / Math.max(0.05, b?.recover ?? this.waveRecover);          // freq. natural
    const z = Math.max(0.05, 1 - 0.95 * Math.min(1, Math.max(0, this.waveBounce))); // amortecimento
    return { w, z };
  },
  _spring(t, b) {
    const { w, z } = this._springK(b);
    if (z >= 0.999) return (1 + w * t) * Math.exp(-w * t);
    const q = Math.sqrt(1 - z * z), wd = w * q;
    return Math.exp(-z * w * t) * (Math.cos(wd * t) + (z / q) * Math.sin(wd * t));
  },
  _profile(b, d) {
    const front = this._front(b);
    const x = d - front;                 // > 0: ainda não chegou
    if (x > b.width) return 0;
    if (b.sustain) return 1 - THREE.MathUtils.smoothstep(d, front - b.width * 0.3, front + b.width);
    const amp = this._amp(b, d);
    if (amp <= 0) return 0;
    if (x > 0) return amp * (1 - THREE.MathUtils.smoothstep(x, 0, b.width));
    // quando a onda passou aqui (inverso de r(t)) e há quanto tempo
    const tArr = -Math.log(Math.max(1e-4, 1 - d * b.drag / Math.max(1, b.speed))) / b.drag;
    const tb = Math.max(0, b.age - tArr - (b.hold || 0)); // segura empurrado, depois volta
    return amp * this._spring(tb, b);
  },
  _blastF(b, x, z) {
    const px = x - b.x, pz = z - b.z;
    const d = Math.hypot(px, pz);
    if (b.sustain && d > b.radius) return 0;
    // distância 3D até o centro (explosão no ar): a onda chega primeiro bem embaixo
    const d3 = b.h > 0 ? Math.hypot(d, b.h) : d;
    let f = this._profile(b, d3);
    if (f === 0) return 0;
    // embaixo da explosão a onda bate de cima (achata); mais longe empurra de lado
    if (b.h > 0) f *= 0.3 + 0.7 * d / Math.max(d3, 0.01);
    f *= this._fade(b);
    if (b.sustain) f *= 1 - THREE.MathUtils.smoothstep(d, b.radius * 0.75, b.radius);
    if (b.cone > -1.5 && d > 0.5) f *= THREE.MathUtils.smoothstep((px * b.dx + pz * b.dz) / d, b.cone - 0.15, b.cone + 0.05);
    return f;
  },
  // a onda empurra forte enquanto passa e depois assenta suavemente
  _fade(b) {
    if (!b.sustain) return 1 - THREE.MathUtils.smoothstep(b.age, b.life * 0.8, b.life);
    if (b.age <= b.duration * 0.6) return 1;
    const k = (b.age - b.duration * 0.6) / (b.duration * 0.4 + b.linger);
    const s = 1 - Math.min(1, k);
    return s * s * (3 - 2 * s) * (0.35 + 0.65 * s);
  },
  // Soma o vento das ondas num ponto: adiciona a velocidade (m/s) em out.x/out.z e devolve a força
  blastAt(x, z, out) {
    let s = 0;
    for (const b of this.blasts) {
      const f = this._blastF(b, x, z);
      if (f === 0) continue;
      const px = x - b.x, pz = z - b.z, d = Math.hypot(px, pz) || 1;
      let nx = px / d, nz = pz / d;
      if (b.cone > -1.5) { nx = nx * 0.6 + b.dx * 0.4; nz = nz * 0.6 + b.dz * 0.4; }
      // balanço de volta empurra pouco as partículas (só a grama precisa voltar de verdade)
      const v = b.strength * (f > 0 ? f : f * 0.3);
      if (out) { out.x += nx * v * 6; out.z += nz * v * 6; }
      s += Math.abs(v); // força negativa = sucção (puxa para o centro)
    }
    return s;
  },
  // O mesmo que blastAt, para milhares de partículas por quadro: a força de cada onda por distância fica numa tabela
  // (refeita quando a onda anda) e o ponto só consulta. Só efeitos: corpos e golpes seguem na conta exata.
  blastFast(x, z, out) {
    let s = 0;
    for (const b of this.blasts) {
      const px = x - b.x, pz = z - b.z, d2 = px * px + pz * pz;
      let T = b._tab;
      if (!T || T.age !== b.age) T = this._table(b);
      if (d2 >= T.r2) continue;
      const d = Math.sqrt(d2), q = d * T.k, i = q | 0; let f = T.f[i] + (T.f[i + 1] - T.f[i]) * (q - i);
      if (f === 0) continue;
      const id = d > 1e-6 ? 1 / d : 1;
      let nx = px * id, nz = pz * id;
      if (b.cone > -1.5) { if (d > 0.5) f *= THREE.MathUtils.smoothstep(nx * b.dx + nz * b.dz, b.cone - 0.15, b.cone + 0.05); nx = nx * 0.6 + b.dx * 0.4; nz = nz * 0.6 + b.dz * 0.4; }
      const v = b.strength * (f > 0 ? f : f * 0.3);
      if (out) { out.x += nx * v * 6; out.z += nz * v * 6; }
      s += Math.abs(v);
    }
    return s;
  },
  // Milhares de pontos de uma vez (pos: x,y,z…): soma o vento das ondas em out (x,z…). Tudo dentro de um laço só: chamar
  // uma função por partícula criava um número novo na memória a cada conta, e a faxina disso travava quadros.
  // Só os pontos vivos da vez: i % 4 === tick, ou recém-nascidos (age <= dt).
  blastBulk(pos, out, n, life, age, tick, dt) {
    for (const b of this.blasts) {
      let T = b._tab; if (!T || T.age !== b.age) T = this._table(b);
      const F = T.f, K = T.k, r2 = T.r2, bx = b.x, bz = b.z, cone = b.cone, ux = b.dx, uz = b.dz, S = b.strength * 6;
      for (let i = 0; i < n; i++) {
        if (life[i] < 0 || ((i & 3) !== tick && age[i] > dt)) continue;
        const px = pos[i * 3] - bx, pz = pos[i * 3 + 2] - bz, d2 = px * px + pz * pz;
        if (d2 >= r2) continue;
        const d = Math.sqrt(d2), q = d * K, j = q | 0; let f = F[j] + (F[j + 1] - F[j]) * (q - j);
        if (f === 0) continue;
        const id = d > 1e-6 ? 1 / d : 1; let nx = px * id, nz = pz * id;
        if (cone > -1.5) {
          if (d > 0.5) { const u = Math.min(1, Math.max(0, (nx * ux + nz * uz - cone + 0.15) / 0.2)); f *= u * u * (3 - 2 * u); }
          nx = nx * 0.6 + ux * 0.4; nz = nz * 0.6 + uz * 0.4;
        }
        const v = S * (f > 0 ? f : f * 0.3);
        out[i * 2] += nx * v; out[i * 2 + 1] += nz * v;
      }
    }
  },
  _table(b) {
    const N = 160, T = b._tab || (b._tab = { f: new Float32Array(N + 2), age: 0, r2: 0, k: 0 });
    const r = Math.max(0.5, b.sustain ? Math.min(b.radius, this._front(b) + b.width) : this._front(b) + b.width);
    T.age = b.age; T.r2 = r * r; T.k = N / r;
    const cone = b.cone; b.cone = -2; // o cone depende do ângulo: entra na consulta
    for (let i = 0; i <= N; i++) T.f[i] = this._blastF(b, b.x + i * r / N, b.z);
    T.f[N + 1] = 0; b.cone = cone;
    return T;
  },
  update(dt) {
    const u = this.uniforms;
    this._t += dt;
    // rumo do vento passeando: escolhe um novo desvio de tempos em tempos e vira devagar
    this._wTimer -= dt;
    if (this._wTimer <= 0) {
      this._wTimer = this.wanderTime * (0.5 + Math.random());
      this._wTarget = this.wander ? (Math.random() * 2 - 1) * this.wanderAngle : 0;
    }
    if (!this.wander) this._wTarget = 0;
    this._wOff += (this._wTarget - this._wOff) * (1 - Math.exp(-dt / Math.max(1, this.wanderTime * 0.35)));
    // extra das explosões decai devagar
    const kd = Math.exp(-dt / Math.max(0.1, this.eventDecay));
    this.boost *= kd;
    this._boostDir.multiplyScalar(kd);
    // força: base + oscilação natural + extra dos eventos (tudo contínuo, sem saltos)
    const t = this._t;
    const osc = 1 + this.gustiness * (0.6 * Math.sin(t * 0.37) + 0.4 * Math.sin(t * 0.91 + 1.3));
    this.current = Math.max(0, this.strength * osc + this.boost);
    // direção: base + desvio; as ondas em cone puxam o vento para o lado delas
    const a = THREE.MathUtils.degToRad(this.direction + this._wOff);
    let dx = Math.cos(a) * Math.max(this.strength, 0.05), dz = Math.sin(a) * Math.max(this.strength, 0.05);
    dx += this._boostDir.x; dz += this._boostDir.y;
    const tgt = Math.atan2(dz, dx);
    const cur = THREE.MathUtils.degToRad(this.currentDir);
    const diff = Math.atan2(Math.sin(tgt - cur), Math.cos(tgt - cur));
    const na = cur + diff * (1 - Math.exp(-dt * 0.8)); // vira devagar
    this.currentDir = THREE.MathUtils.radToDeg(na);
    u.uWindTime.value += dt * (0.4 + this.current * 0.8);
    u.uWindStrength.value += (this.current - u.uWindStrength.value) * (1 - Math.exp(-dt * 3));
    u.uWindDir.value.set(Math.cos(na), Math.sin(na));
    // ondas de choque: envelhecem e vão para os uniforms (grama e árvores dobram com elas)
    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < b.life);
    for (let i = 0; i < 8; i++) {
      const b = this.blasts[i];
      if (!b) { u.uBlastB.value[i].w = 0; continue; }
      const fade = this._fade(b);
      u.uBlastA.value[i].set(b.x, b.z, this._front(b), b.sustain ? b.radius : b.h);
      // D.w = idade menos o tempo segurando (no shader: tempo desde que a onda passou)
      u.uBlastD.value[i].set(b.drag || 1, b.core || 1, b.spread ?? 0, b.age - (b.hold || 0));
      u.uBlastB.value[i].set(b.dx, b.dz, b.cone, b.strength * fade);
      const k = this._springK(b);
      u.uBlastC.value[i].set(b.width, Math.max(1, b.speed), k.w, b.sustain ? -1 : k.z);
    }
  },
  // pull (0..1) e pullRadius: perto do centro o vento puxa para dentro girando (espiral);
  // mais longe que pullRadius continua soprando para fora (ventania)
  setGust(pos, radius, strength, pull = 0, pullRadius = 0) {
    const u = this.uniforms;
    u.uGustPos.value.copy(pos);
    u.uGustRadius.value = Math.max(radius, 0.01);
    u.uGustStrength.value = strength;
    u.uGustPull.value.set(pull, Math.max(pullRadius, 0.01));
  },
  // Intensidade da rajada local sentida num ponto (0..strength)
  gustAt(p) {
    const u = this.uniforms;
    const d = Math.hypot(p.x - u.uGustPos.value.x, p.z - u.uGustPos.value.z);
    return u.uGustStrength.value * (1 - THREE.MathUtils.smoothstep(d, 0, u.uGustRadius.value * 1.6));
  },
};

// Trecho GLSL comum: deslocamento horizontal causado pela rajada local num ponto do mundo.
// Retorna vec2 (direção para fora + giro), já multiplicado pela força e pela queda com a distância.
export const GUST_GLSL = /* glsl */ `
uniform vec3 uGustPos;
uniform float uGustRadius;
uniform float uGustStrength;
uniform vec2 uGustPull;
uniform vec4 uBlastA[8];
uniform vec4 uBlastB[8];
uniform vec4 uBlastC[8];
uniform vec4 uBlastD[8];
// ondas de choque dos poderes: pulso que empurra para fora e deixa a grama balançando
// (vai e volta amortecido) depois que passa. C.w < 0 = sucção contínua.
vec2 blastOffset(vec2 wp) {
  vec2 acc = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 A = uBlastA[i], B = uBlastB[i], C = uBlastC[i], D = uBlastD[i];
    if (B.w == 0.0) continue;
    vec2 p = wp - A.xy;
    float d = length(p);
    float w = C.x;
    bool sus = C.w < 0.0;
    if (sus && d > A.w) continue;
    float h = sus ? 0.0 : A.w;             // altura da explosão acima do chão
    float d3 = sqrt(d * d + h * h);         // distância 3D (onda esférica)
    if (d3 > A.z + w) continue;
    float f;
    if (C.w < 0.0) {
      f = (1.0 - smoothstep(A.z - w * 0.3, A.z + w, d)) * (1.0 - smoothstep(A.w * 0.75, A.w, d));
    } else {
      // força ao chegar: espalhamento × velocidade que sobrou (o ar freia a onda)
      float vr = 1.0 - d3 * D.x / C.y;
      if (vr <= 0.0) continue;
      float amp = pow(min(1.0, D.y / max(d3, 0.01)), D.z) * sqrt(vr);
      amp *= 0.3 + 0.7 * d / max(d3, 0.01); // embaixo achata, longe empurra de lado
      float x = d3 - A.z;
      if (x > 0.0) f = amp * (1.0 - smoothstep(0.0, w, x));
      else {
        float tb = max(0.0, D.w + log(max(vr, 1e-4)) / D.x); // tempo desde que passou aqui
        // volta de mola amortecida (C.z = freq. natural, C.w = amortecimento)
        float sp;
        if (C.w >= 0.999) sp = (1.0 + C.z * tb) * exp(-C.z * tb);
        else {
          float q = sqrt(1.0 - C.w * C.w);
          sp = exp(-C.w * C.z * tb) * (cos(C.z * q * tb) + (C.w / q) * sin(C.z * q * tb));
        }
        f = amp * sp;
      }
    }
    vec2 n = p / max(d, 0.001);
    if (B.z > -1.5) f *= smoothstep(B.z - 0.15, B.z + 0.05, dot(n, B.xy));
    acc += n * f * B.w * 0.6;
  }
  return acc;
}
vec2 gustOffset(vec2 wp, float t) {
  vec2 res = blastOffset(wp);
  vec2 d = wp - uGustPos.xz;
  float dist = length(d);
  float f = 1.0 - smoothstep(0.0, uGustRadius, dist);
  if (f <= 0.0 || uGustStrength <= 0.0) return res;
  vec2 n = d / max(dist, 0.001);
  vec2 tang = vec2(-n.y, n.x);
  // ondas saindo do centro + leve pulsar
  float wave = 0.55 + 0.45 * sin(t * 7.0 - dist * 1.6);
  vec2 dir = n * 0.8 + tang * 0.6;
  // sucção: perto do centro puxa para dentro girando, com ondas correndo para o meio
  float pin = uGustPull.x * (1.0 - smoothstep(uGustPull.y * 0.55, uGustPull.y, dist));
  if (pin > 0.0) {
    float swirl = 0.6 + 0.4 * sin(t * 9.0 + dist * 1.8 + atan(d.y, d.x) * 2.0);
    dir = mix(dir, (-n * 0.75 + tang * 1.1) * swirl / max(wave, 0.1), pin);
    f = max(f, pin * (0.6 + 0.4 * (1.0 - dist / uGustPull.y)));
  }
  return res + dir * f * wave * uGustStrength;
}
`;
