import * as THREE from 'three';
import { TERRAIN_GLSL, TERRAIN_U } from './terrain.js';
import { wind, GUST_GLSL } from './wind.js';
import { env } from './env.js';
import { FLOWER_GLSL } from './look/fields.js';

// Grama "infinita": um campo de lâminas instanciadas que acompanha o jogador.
// Cada lâmina tem posição fixa no mundo (via mod no shader), então não "desliza".
// A distância de renderização é configurável em tempo real: as posições são guardadas
// normalizadas (0..1) e escaladas no shader; a quantidade de lâminas desenhadas acompanha
// a área para manter a densidade SEMPRE igual. Se a área pedir mais lâminas do que há
// alocadas, o buffer cresce automaticamente (sem limite fixo).
// HARD_LIMIT existe só para um valor digitado errado (ex.: 10000 m) não travar o navegador.
const HARD_LIMIT = 20_000_000;

function fillBlades(arr, from) {
  for (let i = from; i < arr.length / 4; i++) {
    arr[i * 4 + 0] = Math.random();
    arr[i * 4 + 1] = Math.random();
    arr[i * 4 + 2] = Math.random() * Math.PI * 2;
    arr[i * 4 + 3] = 0.35 + Math.random() * 0.5; // altura
  }
}

export function createGrass({ distance = 40, density = 22 } = {}) {
  const settings = {
    enabled: true,        // desenhar a grama
    quality: 'Alta',      // 'Alta' | 'Leve' (sem tremidinha/rajada local, sem SSS e sem sombra recebida: bem mais barata)
    segments: 4,          // gomos de cada lâmina (1 = triângulo, o mais leve)
    width: 1,             // largura das lâminas (x): mais largas cobrem o chão com menos lâminas
    height: 1,            // altura das lâminas (x)
    distance,   // raio (m) em volta do jogador onde a grama é desenhada
    density,    // lâminas por m²
    blades: 0,  // (só leitura) lâminas desenhadas agora
    capacity: 0, // (só leitura) lâminas alocadas na memória
    castShadows: true,    // as lâminas projetam sombra (no chão e umas nas outras)
    castDistance: 25,     // até que distância do jogador a grama projeta sombra (m)
    shadows: true,        // recebe a sombra real do sol/lua (árvores, casas, personagens)
    shadowStrength: 0.6,  // quão escura é a sombra na grama
    sss: 1.0,             // subsurface scattering: luz atravessando as lâminas (contra o sol)
    flowers: 1,           // quantidade de flores (x; 0 = nenhuma)
    sssPower: 4,          // foco do brilho (maior = só bem contra o sol)
  };
  // Geometria de um tufo: 3 lâminas finas e meio tortas, de alturas diferentes. y vai de 0 a 1 em cada uma (aHm = altura dela).
  function bladeGeometry(segs, width) {
    const verts = [], hm = [], idx = [];
    for (const [ox, oz, rot, h, lean] of [[0, 0, 0.3, 1, 0.1], [0.11, 0.07, 2.2, 0.74, -0.16], [-0.08, 0.12, 4.1, 0.56, 0.2]]) {
      const b = hm.length, c = Math.cos(rot), q = Math.sin(rot);
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, w = 0.0165 * width * (1 - t * 0.55), ln = lean * t * t, put = (x) => { verts.push(ox + x * c + ln * q, t, oz + x * q - ln * c); hm.push(h); };
        if (i < segs) { put(-w); put(w); } else put(0);
      }
      for (let i = 0; i < segs - 1; i++) { const k = b + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      const last = b + (segs - 1) * 2; idx.push(last, last + 1, last + 2);
    }
    return { verts, hm, idx };
  }

  const geo = new THREE.InstancedBufferGeometry();
  let bladeKey = ''; const blades = new Map();
  function setBlade() {
    const segs = Math.max(1, Math.min(6, Math.round(settings.segments))), w = Math.max(0.2, settings.width);
    const key = segs + '|' + w;
    if (key === bladeKey) return;
    // cada formato de lâmina é feito uma vez e guardado (trocar de qualidade só troca qual é usado)
    let b = blades.get(key);
    if (!b) {
      const { verts, hm, idx } = bladeGeometry(segs, w);
      geo.setIndex(idx);
      b = { pos: new THREE.Float32BufferAttribute(verts, 3), hm: new THREE.Float32BufferAttribute(hm, 1), idx: geo.index }; blades.set(key, b);
    }
    bladeKey = key;
    geo.setAttribute('position', b.pos); geo.setAttribute('aHm', b.hm); geo.setIndex(b.idx);
  }
  setBlade();

  let offsets = new Float32Array(0);
  // Garante espaço para `needed` lâminas; mantém as existentes e sorteia só as novas.
  function ensureCapacity(needed) {
    if (needed <= offsets.length / 4) return;
    const cap = Math.min(HARD_LIMIT, Math.ceil(needed * 1.02)); // folga para não realocar a cada passo
    const next = new Float32Array(cap * 4);
    next.set(offsets);
    fillBlades(next, offsets.length / 4);
    offsets = next;
    geo.dispose(); // libera o buffer antigo da GPU; o novo é enviado no próximo frame
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 4));
    // o three.js guarda o máximo de instâncias do primeiro buffer; zera para recalcular
    geo._maxInstanceCount = undefined;
    settings.capacity = cap;
  }

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uPush: { value: 1 },
      uSize: { value: distance * 2 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uBase: { value: new THREE.Color(0x24400f) },
      uTip: { value: new THREE.Color(0x86a545) },
      uGround: { value: new THREE.Color(0x56702c) },
      uShadowMap: { value: null },
      uShadowMatrix: { value: new THREE.Matrix4() },
      uShadowSize: { value: new THREE.Vector2(2048, 2048) },
      uShadowOn: { value: 0 },
      uShadowStrength: { value: 0.6 },
      uSSS: { value: 1 },
      uSSSPower: { value: 4 },
      uLightCol: { value: new THREE.Color(1, 1, 1) },
      uCastDist: { value: 25 },
      uHeight: { value: 1 },
      // marcas de queimado: (x, z, raio, intensidade 0..1 — perto de 1 = brasa acesa)
      uScorch: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 1, 0)) },
    },
  ]);
  // Uniforms de vento são compartilhados (merge clona, então ligamos depois)
  Object.assign(uniforms, wind.uniforms, env.uniforms, TERRAIN_U);

  const vertexShader = /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      ${TERRAIN_GLSL}
      ${GUST_GLSL}
      attribute vec4 aOffset;
      #ifdef FLOWER
      attribute vec3 aHead; attribute float aPetal; varying float vPetal;
      uniform float uFlowers;
      ${FLOWER_GLSL}
      #else
      attribute float aHm;
      #endif
      uniform float uTime;
      uniform vec3 uPlayer;
      uniform float uPush;
      uniform float uSize;
      uniform float uCastDist;
      uniform float uHeight;
      uniform vec4 uScorch[12];
      varying float vScorch;
      varying float vHeat;
      // Clareiras (sem grama): círculos e caminhos (segmentos) do vilarejo
      #define MAX_CLEAR 40
      uniform vec4 uClearArea;            // xz centro, z raio: fora disso nem testa
      uniform vec3 uClearC[MAX_CLEAR];    // x, z, raio
      uniform vec4 uClearS[MAX_CLEAR];    // ax, az, bx, bz
      uniform float uClearSW[MAX_CLEAR];  // meia-largura do caminho
      uniform int uClearCN;
      uniform int uClearSN;
      // retângulos sem grama postos no editor de mapa (terra batida)
      #define MAX_PATCH 12
      uniform vec4 uPatch[MAX_PATCH];     // x, z, meia-largura, meia-profundidade
      uniform vec2 uPatchR[MAX_PATCH];    // cos, sen do giro
      uniform int uPatchN;
      uniform sampler2D uTrail;           // trilhas (src/world/trails.js)
      float patchMask(vec2 p) {
        float m = 1.0 - texture2D(uTrail, (p + 512.0) / 1024.0).r;
        for (int i = 0; i < MAX_PATCH; i++) {
          if (i >= uPatchN) break;
          vec2 d = p - uPatch[i].xy, r = uPatchR[i];
          vec2 q = abs(vec2(d.x * r.x - d.y * r.y, d.x * r.y + d.y * r.x)) - uPatch[i].zw;
          m = min(m, smoothstep(-0.9, 0.1, max(q.x, q.y)));
        }
        return m;
      }
      float clearMask(vec2 p) {
        if (length(p - uClearArea.xy) > uClearArea.z) return 1.0;
        float m = 1.0;
        for (int i = 0; i < MAX_CLEAR; i++) {
          if (i >= uClearCN) break;
          float d = length(p - uClearC[i].xy);
          m = min(m, smoothstep(uClearC[i].z - 0.5, uClearC[i].z + 0.4, d));
        }
        for (int i = 0; i < MAX_CLEAR; i++) {
          if (i >= uClearSN) break;
          vec2 a = uClearS[i].xy, b = uClearS[i].zw;
          vec2 ab = b - a;
          float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
          float d = length(p - (a + ab * t));
          m = min(m, smoothstep(uClearSW[i] - 0.25, uClearSW[i] + 0.45, d));
        }
        return m;
      }
      uniform float uWindTime;
      uniform float uWindStrength;
      uniform vec2 uWindDir;
      varying float vH;
      varying float vRand;
      varying float vShadow;
      varying float vWind;
      varying float vFar;
      uniform mat4 uShadowMatrix;
      varying vec4 vShadowCoord;
      varying vec3 vWorldPos;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main() {
        float hs = 0.5 * uSize;
        vec2 rel = mod(aOffset.xy * uSize - uPlayer.xz + hs, uSize) - hs;
        vec2 wp = uPlayer.xz + rel;
        float dist = length(rel);
        float fade = 1.0 - smoothstep(hs * 0.7, hs * 0.98, dist);
        float rnd = hash(aOffset.xy * 1000.0);
        vec3 te = terrEdit(wp); float ge = te.y; // grama posta (1) ou tirada (-1) no editor de terreno: vale até na cidade
        float hgt = aOffset.w * uHeight * fade * mix(clearMask(wp) * patchMask(wp) * lakeMask(wp) * (1.0 - cityK(wp)), 1.0, smoothstep(0.25, 0.7, ge)) * (1.0 + clamp(ge, -1.0, 0.0)); // sem grama na cidade
        // queimado: grama baixa e preta; brasas logo depois do fogo
        float sc = 0.0, heat = 0.0;
        for (int i = 0; i < 12; i++) {
          vec4 S = uScorch[i];
          if (S.w <= 0.0) continue;
          float k = (1.0 - smoothstep(S.z * 0.55, S.z, length(wp - S.xy))) * min(S.w * 3.0, 1.0);
          if (k > sc) { sc = k; heat = k * smoothstep(0.82, 1.0, S.w); }
        }
        hgt *= mix(1.0, 0.35, sc);
        vScorch = sc;
        vHeat = heat;
        #ifdef SHADOW_DEPTH
          // no passe de sombra, só as lâminas perto do jogador (economiza GPU)
          hgt *= 1.0 - smoothstep(uCastDist * 0.8, uCastDist, dist);
        #endif

        float c = cos(aOffset.z), s = sin(aOffset.z);
        #ifdef FLOWER
        // flor: o miolo fica na ponta do caule (aHead), as pétalas em volta dele
        hgt = hgt * 1.1 + 0.02; hgt *= step(rnd, flowerField(wp) * 0.95 * uFlowers * (1.0 - 0.9 * clamp(ge, 0.0, 1.0)) + 0.02) * (1.0 - sc);
        float t = aHead.y; vec3 pp = position * (0.75 + fract(rnd * 57.0) * 0.6) * smoothstep(0.08, 0.3, hgt);
        vec3 local = vec3(aHead.x * c + aHead.z * s, t * hgt, aHead.z * c - aHead.x * s) + vec3(pp.x * c + pp.z * s, pp.y, pp.z * c - pp.x * s); local *= step(0.045, hgt);
        vPetal = aPetal;
        #else
        float t = position.y;
        hgt *= aHm; vec3 local = vec3(position.x * c + position.z * s, t * hgt, position.z * c - position.x * s); local *= step(0.02, hgt); // sem altura = nem o risco no chão
        #endif

        // Vento: onda grande (rajadas) + ondulação média + tremida fina
        vec2 wdir = normalize(uWindDir);
        float wt = uWindTime;
        float along = dot(wp, wdir);
        float gust = sin(along * 0.06 - wt * 1.1) * 0.5 + 0.5;
        gust = gust * gust;
        float wave = sin(along * 0.45 - wt * 2.4 + rnd * 1.5) * 0.5 + 0.5;
        #ifdef GRASS_LOW
        float flutter = 0.0;
        #else
        float flutter = sin(wt * 7.0 + rnd * 40.0) * 0.08 * min(uWindStrength, 1.5);
        #endif
        float wind = 0.15 + gust * 0.7 + wave * 0.25;
        float bendT = t * t;
        vec2 bend = wdir * (wind * 0.5 * uWindStrength + 0.04) * hgt * bendT;
        bend += vec2(-wdir.y, wdir.x) * flutter * hgt * t;

        // Rajada local (ex.: vento em volta do lobisomem)
        #ifndef GRASS_LOW
        bend += gustOffset(wp, uTime) * 0.55 * hgt * bendT;
        #endif

        // Jogador empurra a grama ao passar
        vec2 toP = wp - uPlayer.xz;
        float d = length(toP);
        float push = (1.0 - smoothstep(0.2, 1.1, d)) * uPush;
        bend += (toP / max(d, 0.001)) * push * 0.7 * hgt * bendT;

        // Limita a dobra para a lâmina não "esticar" em ventos fortes
        float bl = length(bend);
        bend *= min(1.0, 0.85 * hgt / max(bl, 1e-4));
        local.xz += bend;
        // Mantém o comprimento aproximado ao dobrar
        local.y -= length(bend) * 0.55 * t;

        vec3 world = vec3(wp.x, terrainHeight(wp) + te.z, wp.y) + local;
        vWorldPos = world;
        vShadowCoord = uShadowMatrix * vec4(world, 1.0);

        // Sombra falsa sob o jogador (a grama cobre a sombra real no chão)
        vShadow = 1.0 - (1.0 - smoothstep(0.0, 0.9, d)) * 0.45 * uPush;

        vH = t;
        vRand = rnd;
        vWind = gust;
        vFar = smoothstep(hs * 0.45, hs * 0.9, dist);
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `;
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    side: THREE.DoubleSide,
    vertexShader,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uBase;
      uniform vec3 uTip;
      uniform vec3 uSunDir;
      varying float vH;
      varying float vRand;
      varying float vShadow;
      varying float vWind;
      varying float vFar;
      uniform vec3 uGround;
      uniform vec3 uLightTint;
      #include <packing>
      uniform sampler2D uShadowMap;
      uniform vec2 uShadowSize;
      uniform float uShadowOn, uShadowStrength, uSSS, uSSSPower;
      uniform vec3 uLightCol;
      varying float vScorch;
      varying float vHeat;
      #ifdef FLOWER
      varying float vPetal;
      #endif
      varying vec4 vShadowCoord;
      varying vec3 vWorldPos;

      // Amostra o shadow map do sol (mesma textura das sombras normais) com PCF de 5 pontos
      float shadowAt(vec4 sc) {
        if (uShadowOn < 0.5) return 1.0;
        vec3 c = sc.xyz / sc.w;
        if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
        c.z -= 0.00025;
        vec2 tx = 1.5 / uShadowSize;
        float s = step(c.z, unpackRGBAToDepth(texture2D(uShadowMap, c.xy)));
        s += step(c.z, unpackRGBAToDepth(texture2D(uShadowMap, c.xy + vec2(tx.x, 0.0))));
        s += step(c.z, unpackRGBAToDepth(texture2D(uShadowMap, c.xy - vec2(tx.x, 0.0))));
        s += step(c.z, unpackRGBAToDepth(texture2D(uShadowMap, c.xy + vec2(0.0, tx.y))));
        s += step(c.z, unpackRGBAToDepth(texture2D(uShadowMap, c.xy - vec2(0.0, tx.y))));
        s /= 5.0;
        // some suavemente na borda da área coberta pela sombra
        float edge = smoothstep(0.0, 0.06, min(min(c.x, c.y), min(1.0 - c.x, 1.0 - c.y)));
        return mix(1.0, s, edge);
      }

      void main() {
        vec3 tip = uTip * (0.8 + vRand * 0.4);
        tip = mix(tip, vec3(0.75, 0.78, 0.35), step(0.93, vRand) * 0.6); // algumas mais secas
        vec3 col = mix(uBase, tip, smoothstep(0.0, 1.0, vH));
        #ifdef FLOWER
        float fk = fract(vRand * 91.7);
        col = mix(vec3(0.07, 0.13, 0.8), vec3(0.3, 0.14, 0.78), smoothstep(0.3, 0.9, fk)); col = mix(col, vec3(0.86, 0.84, 0.92), step(0.93, fk)); col = mix(col, vec3(0.85, 0.32, 0.5), step(0.97, fk));
        col *= 0.75 + 0.45 * vPetal; col = mix(vec3(0.9, 0.7, 0.2), col, smoothstep(0.2, 0.34, vPetal));
        #endif
        float ao = mix(0.4, 1.0, smoothstep(0.0, 0.6, vH));
        float sun = 0.7 + 0.3 * clamp(uSunDir.y, 0.0, 1.0);
        // brilho nas pontas quando a rajada passa
        col += vec3(0.08, 0.09, 0.03) * vWind * vH;
        col *= ao * sun * uLightTint;

        vec3 L = normalize(uSunDir);
        float lightUp = smoothstep(0.0, 0.12, L.y);
        #ifdef GRASS_LOW
        float sh = 1.0;
        #else
        float sh = shadowAt(vShadowCoord);
        #endif
        col *= mix(1.0, 1.0 - uShadowStrength, (1.0 - sh) * lightUp);

        // Subsurface scattering: olhando contra a luz, a lâmina fina deixa a luz passar
        // e brilha em verde-amarelado (mais forte nas pontas, nunca na sombra)
        vec3 V = normalize(vWorldPos - cameraPosition);
        float back = max(dot(V, L), 0.0);
        #ifdef GRASS_LOW
        float sss = 0.0;
        #else
        float sss = (pow(back, uSSSPower) + 0.12 * back) * uSSS;
        #endif
        sss *= smoothstep(0.15, 1.0, vH) * (0.75 + 0.5 * vRand) * sh * lightUp;
        #ifdef FLOWER
        col += col * uLightCol * sss * 0.7;
        #else
        col += vec3(0.42, 0.52, 0.1) * uLightCol * sss * 0.5;
        col = mix(col, uGround * uLightTint * mix(vec3(0.7), uLightCol * 0.8 + 0.2, 0.5), vFar * 0.7);
        #endif
        col = mix(col, vec3(0.04, 0.032, 0.025) * uLightTint, vScorch * 0.92);
        col += vec3(2.2, 0.55, 0.08) * vHeat * step(0.55, vRand) * vH; // brasas
        col *= vShadow;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  // Material de profundidade próprio: o passe de sombra usa o MESMO vento/dobra das lâminas,
  // então a sombra da grama balança junto com ela.
  mesh.customDepthMaterial = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: '#define SHADOW_DEPTH\n' + vertexShader,
    fragmentShader: /* glsl */ `
      #include <packing>
      void main() { gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }
    `,
  });
  mesh.castShadow = settings.castShadows;

  // ---------- flores: tufos de 5 florezinhas, mesmo vento e mesmas clareiras da grama ----------
  const fgeo = new THREE.InstancedBufferGeometry(), FCAP = 42000;
  {
    const pos = [], head = [], pet = [], ix = []; let s = 5; const rr = () => (s = (s * 16807) % 2147483647) / 2147483647; rr();
    for (let k = 0; k < 5; k++) {
      const hx = (rr() - 0.5) * 0.5, hz = (rr() - 0.5) * 0.5, hy = 0.95 + rr() * 0.55, tilt = rr() * 6.283, R = 0.058 + rr() * 0.022, tx = Math.cos(tilt) * 0.5, tz = Math.sin(tilt) * 0.5, b = pos.length / 3;
      const put = (x, z, y, p) => { pos.push(x, y + x * tx + z * tz, z); head.push(hx, hy, hz); pet.push(p); };
      put(0, 0, 0, 0); // miolo
      for (let i = 0; i < 10; i++) { const a = ((i >> 1) + (i % 2 ? 0.37 : -0.37)) / 5 * 6.283; put(Math.cos(a) * R, Math.sin(a) * R, 0.016, 1); }
      for (let i = 0; i < 10; i += 2) ix.push(b, b + 1 + i, b + 2 + i);
    }
    fgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fgeo.setAttribute('aHead', new THREE.Float32BufferAttribute(head, 3)); fgeo.setAttribute('aPetal', new THREE.Float32BufferAttribute(pet, 1)); fgeo.setIndex(ix);
    const off = new Float32Array(FCAP * 4); fillBlades(off, 0); fgeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 4)); fgeo.instanceCount = 0;
  }
  uniforms.uFlowers = { value: 1 };
  const fmat = new THREE.ShaderMaterial({ uniforms, fog: true, side: THREE.DoubleSide, defines: { FLOWER: '' }, vertexShader, fragmentShader: mat.fragmentShader });
  const flowers = new THREE.Mesh(fgeo, fmat); flowers.frustumCulled = false; flowers.name = 'flores';
  mesh.add(flowers);

  // Clareiras
  const MAX_CLEAR = 40;
  uniforms.uClearArea = { value: new THREE.Vector4(0, 0, -1, 0) };
  uniforms.uClearC = { value: Array.from({ length: MAX_CLEAR }, () => new THREE.Vector3()) };
  uniforms.uClearS = { value: Array.from({ length: MAX_CLEAR }, () => new THREE.Vector4()) };
  uniforms.uClearSW = { value: new Array(MAX_CLEAR).fill(0) };
  uniforms.uClearCN = { value: 0 };
  uniforms.uClearSN = { value: 0 };
  const MAX_PATCH = 12;
  uniforms.uPatch = { value: Array.from({ length: MAX_PATCH }, () => new THREE.Vector4()) };
  uniforms.uPatchR = { value: Array.from({ length: MAX_PATCH }, () => new THREE.Vector2(1, 0)) };
  uniforms.uPatchN = { value: 0 };
  const noTrail = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); noTrail.needsUpdate = true; uniforms.uTrail = { value: noTrail };
  // clareiras do mapa: [{ x, z, hx, hz, rot }]
  function setPatches(list = []) {
    list.slice(0, MAX_PATCH).forEach((p, i) => {
      uniforms.uPatch.value[i].set(p.x, p.z, p.hx, p.hz);
      uniforms.uPatchR.value[i].set(Math.cos(p.rot || 0), Math.sin(p.rot || 0));
    });
    uniforms.uPatchN.value = Math.min(list.length, MAX_PATCH);
  }
  function setClearings({ area, circles = [], segments = [] }) {
    if (circles.length > MAX_CLEAR || segments.length > MAX_CLEAR) console.warn('Grama: clareiras demais, excedentes ignoradas');
    uniforms.uClearArea.value.set(area.x, area.z, area.r, 0);
    circles.slice(0, MAX_CLEAR).forEach((c, i) => uniforms.uClearC.value[i].set(c.x, c.z, c.r));
    segments.slice(0, MAX_CLEAR).forEach((s, i) => {
      uniforms.uClearS.value[i].set(s.ax, s.az, s.bx, s.bz);
      uniforms.uClearSW.value[i] = s.halfWidth;
    });
    uniforms.uClearCN.value = Math.min(circles.length, MAX_CLEAR);
    uniforms.uClearSN.value = Math.min(segments.length, MAX_CLEAR);
  }

  let lowNow = false;
  function applySettings() {
    setBlade();
    mesh.visible = !!settings.enabled;
    uniforms.uHeight.value = Math.max(0.1, settings.height);
    const low = settings.quality === 'Leve';
    if (low !== lowNow) {
      lowNow = low;
      for (const m of [mat, fmat, mesh.customDepthMaterial]) { if (low) m.defines = { ...(m.defines || {}), GRASS_LOW: '' }; else if (m.defines) delete m.defines.GRASS_LOW; m.needsUpdate = true; }
    }
    const size = Math.max(settings.distance, 5) * 2;
    uniforms.uSize.value = size;
    let needed = Math.round(size * size * Math.max(settings.density, 0));
    if (needed > HARD_LIMIT) {
      console.warn(`Grama: ${needed} lâminas excede o limite de segurança (${HARD_LIMIT}).`);
      needed = HARD_LIMIT;
    }
    ensureCapacity(needed);
    geo.instanceCount = needed;
    settings.blades = needed;
    uniforms.uFlowers.value = Math.max(0, settings.flowers); flowers.visible = settings.flowers > 0;
    fgeo.instanceCount = Math.min(FCAP, Math.round(size * size * 4.4 * Math.min(1, settings.density / 13)));
  }
  applySettings();
  let lightRef = null, rendererRef = null;
  const scorches = []; // { x, z, r, born, life }
  let scorchClock = 0;
  function addScorch(x, z, r, life = 45) {
    scorches.push({ x, z, r, born: scorchClock, life });
    if (scorches.length > 12) scorches.shift();
  }

  return {
    mesh,
    settings,
    update(time, playerPos, pushAmount) {
      applySettings();
      uniforms.uTime.value = time;
      uniforms.uPlayer.value.copy(playerPos);
      uniforms.uPush.value = pushAmount;
      scorchClock = time;
      for (let i = 0; i < 12; i++) {
        const s = scorches[i];
        const v = uniforms.uScorch.value[i];
        if (!s) { v.w = 0; continue; }
        const age = time - s.born;
        v.set(s.x, s.z, s.r, Math.max(0, 1 - age / s.life));
      }
      uniforms.uShadowStrength.value = settings.shadowStrength;
      mesh.castShadow = settings.castShadows && settings.enabled;
      uniforms.uCastDist.value = Math.max(1, settings.castDistance);
      uniforms.uSSS.value = settings.sss;
      uniforms.uSSSPower.value = Math.max(0.5, settings.sssPower);
      if (lightRef) {
        const sm = lightRef.shadow;
        const on = settings.shadows && sm.intensity > 0 && lightRef.castShadow && sm.map;
        uniforms.uShadowOn.value = on ? 1 : 0;
        uniforms.uShadowMap.value = on ? sm.map.texture : null;
        uniforms.uShadowMatrix.value = sm.matrix; // referência: atualizada no passe de sombra
        uniforms.uShadowSize.value.copy(sm.mapSize);
        uniforms.uLightCol.value.copy(lightRef.color).multiplyScalar(lightRef.intensity / 2.6);
      }
    },
    // aquecimento: chama fn com cada variante do shader da grama (completa e leve), com sombra
    eachVariant(fn) {
      const q = settings.quality, v = mesh.visible;
      for (const k of q === 'Leve' ? ['Alta', 'Leve'] : ['Leve', 'Alta']) { settings.quality = k; applySettings(); mesh.visible = true; mesh.castShadow = true; fn(k); }
      settings.quality = q; applySettings(); mesh.visible = v; mesh.castShadow = settings.castShadows && settings.enabled;
    },
    reserve: (n) => ensureCapacity(Math.round(n)), // lugar para n lâminas desde já (graphics.js)
    setClearings,
    setPatches, setMask(t) { uniforms.uTrail.value = t; },
    addScorch,
    setSun(dir) { uniforms.uSunDir.value.copy(dir); },
    // liga a grama à luz principal (sombra + cor do SSS)
    setLight(light, renderer) { lightRef = light; rendererRef = renderer; },
  };
}
