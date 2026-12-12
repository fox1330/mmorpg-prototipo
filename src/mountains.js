import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Cordilheira no horizonte: um anel de terreno em volta do mundo, com picos
// gerados por ruído "ridged" (cristas), sopé verde, rocha e neve nos cumes.
// Shader próprio: a neblina normal da cena (que acaba em ~500 m) apagaria as
// montanhas, então elas usam uma névoa atmosférica própria que só "azula"
// com a distância, combinando com a cor do horizonte do céu.
// ---------------------------------------------------------------------------

function makeNoise(seed) {
  const rnd = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    const a = rnd(xi, yi), b = rnd(xi + 1, yi), c = rnd(xi, yi + 1), d = rnd(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  // ruído de cristas: picos afiados e vales suaves
  return (x, y) => {
    let sum = 0, amp = 0.55, freq = 1, prev = 1;
    for (let o = 0; o < 6; o++) {
      let n = 1 - Math.abs(vnoise(x * freq, y * freq) * 2 - 1);
      n = n * n * prev;
      prev = n;
      sum += n * amp;
      freq *= 2.1;
      amp *= 0.5;
    }
    return sum;
  };
}

export function createMountains() {
  const settings = {
    visible: true,
    height: 0.6,     // multiplicador da altura
    sink: 70,        // quanto a base fica abaixo do chão (m): o sopé nasce atrás do horizonte
    mist: 0.7,       // neblina na base (0 = nenhuma)
    mistHeight: 90,  // altura da neblina da base (m)
    distance: 1.0,   // multiplicador da distância
    haze: 0.42,      // névoa atmosférica (0 = nítidas, 1 = somem no céu)
    snow: 0.4,       // altura relativa onde começa a neve
  };

  const INNER = 560;          // começa logo depois do fim do chão (planície continua)
  const RISE0 = 1150, RISE1 = 1800, OUTER = 3400;
  const RINGS = 70, SEGS = 512;
  const ridge = makeNoise(7);

  const pos = [];
  const hRel = [];
  const idx = [];
  let maxH = 0;
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS;
    const r = INNER + (OUTER - INNER) * Math.pow(t, 1.35); // mais anéis perto (mais detalhe)
    for (let j = 0; j <= SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      // ruído amostrado num círculo (sem emenda em 360°) + raio
      const nx = Math.cos(a) * 3.2 + r * 0.0011, nz = Math.sin(a) * 3.2 + r * 0.0007;
      const big = 0.55 + 0.45 * Math.sin(a * 3 + 1.3) * Math.cos(a * 2 - 0.4); // regiões mais altas/baixas
      const env = THREE.MathUtils.smoothstep(r, RISE0, RISE1) * (1 - 0.35 * THREE.MathUtils.smoothstep(r, 2600, OUTER));
      const h = ridge(nx, nz) * env * (260 + 360 * big);
      maxH = Math.max(maxH, h);
      pos.push(x, h, z);
      hRel.push(h);
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * (SEGS + 1) + j, b = a + SEGS + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aHeight', new THREE.Float32BufferAttribute(hRel.map((h) => h / maxH), 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const uniforms = {
    uLightDir: { value: new THREE.Vector3(0, 1, 0) },
    uLightColor: { value: new THREE.Color(1, 1, 1) },
    uAmbient: { value: new THREE.Color(0.4, 0.5, 0.6) },
    uHorizon: { value: new THREE.Color(0.6, 0.75, 0.9) },
    uBoost: { value: 1.45 },
    uHaze: { value: settings.haze },
    uSnow: { value: settings.snow },
    uFogColor: { value: new THREE.Color() },
    uMist: { value: 0.7 },
    uMistTop: { value: 20 },
    uMistBottom: { value: -70 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aHeight;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vH;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormal = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
        vH = aHeight;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      uniform vec3 uLightDir, uLightColor, uAmbient, uHorizon, uFogColor;
      uniform float uMist, uMistTop, uMistBottom;
      uniform float uBoost, uHaze, uSnow;
      varying vec3 vNormal;
      varying vec3 vWorld;
      varying float vH;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 n = normalize(vNormal);
        float slope = 1.0 - n.y;              // 0 = plano, 1 = vertical
        float jitter = (hash(floor(vWorld.xz * 0.05)) - 0.5) * 0.06;

        vec3 grass = vec3(0.16, 0.30, 0.10);
        vec3 forest = vec3(0.08, 0.17, 0.07);
        vec3 rock = vec3(0.30, 0.29, 0.28);
        vec3 snow = vec3(0.92, 0.95, 1.0);
        vec3 col = mix(grass, forest, smoothstep(0.05, 0.22, vH + jitter));
        col = mix(col, rock, smoothstep(0.22, 0.42, vH + jitter + slope * 0.4));
        float snowAmt = smoothstep(uSnow, uSnow + 0.08, vH + jitter - slope * 0.35);
        col = mix(col, snow, snowAmt);

        float diff = max(dot(n, normalize(uLightDir)), 0.0);
        vec3 lit = col * (uLightColor * diff + uAmbient);

        // névoa atmosférica: mais longe e mais baixo = mais "céu"
        float dist = length(vWorld.xz - cameraPosition.xz);
        float haze = (1.0 - exp(-dist * 0.00055)) * uHaze;
        haze *= 1.0 - 0.35 * clamp(vWorld.y / 500.0, 0.0, 1.0);
        vec3 c = mix(lit, uHorizon * uBoost, clamp(haze, 0.0, 1.0));
        // neblina rasteira na base: mesma cor da neblina do chão, some com a altura
        float mist = 1.0 - smoothstep(uMistBottom, uMistTop, vWorld.y);
        c = mix(c, uFogColor, mist * mist * uMist + (1.0 - smoothstep(0.0, 0.06, vH)));

        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // base afundada: a planície do anel fica escondida atrás da borda do chão
  mesh.position.y = -settings.sink;

  return {
    mesh,
    settings,
    update(day, skyUniforms, fog) {
      mesh.visible = settings.visible;
      mesh.scale.set(settings.distance, settings.height, settings.distance);
      mesh.position.y = -settings.sink;
      uniforms.uMist.value = settings.mist;
      uniforms.uMistBottom.value = -settings.sink;
      uniforms.uMistTop.value = -settings.sink + settings.mistHeight;
      uniforms.uHaze.value = settings.haze;
      uniforms.uSnow.value = settings.snow;
      uniforms.uLightDir.value.copy(day.lightDir);
      uniforms.uLightColor.value.copy(day.lightColor).multiplyScalar(day.lightIntensity / 2.2);
      uniforms.uAmbient.value.copy(day.zenith).multiplyScalar(0.35).add(new THREE.Color(0.06, 0.07, 0.08).multiplyScalar(day.day));
      uniforms.uHorizon.value.copy(skyUniforms.uHorizon.value);
      uniforms.uBoost.value = skyUniforms.uBoost.value;
      if (fog) uniforms.uFogColor.value.copy(fog.color);
    },
  };
}
