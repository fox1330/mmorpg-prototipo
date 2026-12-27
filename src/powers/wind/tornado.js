import { capK, capVal, sizeCap, dmgCap } from '../scale.js';
import { shieldPush } from '../../world/shield.js';
import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { wind } from '../../wind.js';
import { vortexField } from '../../vortexfield.js';
import { suctionForce } from '../../map/carve.js';
import { RAMPS } from '../particles.js';

// Tornado (poder segurável): enquanto a tecla fica apertada, o céu fecha em volta, um funil
// desce da nuvem até o chão e anda devagar para onde a câmera aponta. Quem chega perto é
// sugado, gira em volta e sobe, levando dano (mais perto do centro = mais dano). Soltar a
// tecla (ou acabar o tempo) desfaz o tornado: o funil sobe de volta e as nuvens abrem.
//
// Cresce com a Técnica (e o Power Up): o valor "size" vem multiplicado por eles; entre 1 e
// growFull o tornado vai de pequeno e claro até enorme e escuro (largura, altura, força,
// sucção, vento na grama e escuridão: cada um tem o valor mínimo e o máximo no painel).
//
// Multiplayer: o servidor move o tornado (mira que chega do navegador), aplica o dano e manda
// a posição (ctx.net) para os navegadores, que só desenham.
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

// ---------- ruído (GLSL) ----------
const NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
`;

// ---------- funil ----------
// Cilindro aberto (y de 0 a 1). O vertex shader dá a forma: ponta fina embaixo que abre muito
// em cima (corneta), curvada entre a base (no chão) e o topo (na nuvem, que fica para trás).
// O fragment shader desenha faixas de ar girando (estrias horizontais, como na foto).
const funnelGeo = new THREE.CylinderGeometry(1, 1, 1, 56, 80, true).translate(0, 0.5, 0);
export function funnelMaterial() {
  return new THREE.ShaderMaterial({ name: 'funil',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uBottom: { value: new THREE.Vector3() }, uTop: { value: new THREE.Vector3() },
      uR0: { value: 0.5 }, uR1: { value: 6 }, uFlare: { value: 2.4 }, uReach: { value: 1 },
      uOpacity: { value: 1 }, uDark: { value: 0.3 }, uSpin: { value: 1 }, uSeed: { value: 0 }, uWobble: { value: 1 },
      uFire: { value: 0 }, uFireGlow: { value: 0.6 },
      uLight: { value: new THREE.Color(0.78, 0.8, 0.82) }, uShade: { value: new THREE.Color(0.2, 0.22, 0.25) },
    }]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime, uR0, uR1, uFlare, uWobble, uSeed;
      uniform vec3 uBottom, uTop;
      varying float vH;
      varying vec2 vDir;
      varying float vFacing;
      void main() {
        float h = position.y;
        vec2 dir = normalize(position.xz);
        // raio: ponta fina embaixo, abre em corneta perto da nuvem
        float r = uR0 + (uR1 - uR0) * pow(h, uFlare);
        // eixo: da base ao topo (o topo fica para trás, curva em S) + balanço lento
        vec3 axis = mix(uBottom, uTop, smoothstep(0.0, 1.0, h) * 0.85 + h * 0.15);
        float sway = (1.0 - h) * h * 4.0 * uWobble;
        axis.x += sin(h * 5.0 + uTime * 0.9 + uSeed) * sway * (0.6 + uR1 * 0.06);
        axis.z += cos(h * 4.1 + uTime * 0.7 + uSeed * 1.7) * sway * (0.6 + uR1 * 0.06);
        // borda ondulada (faixas de ar irregulares)
        r *= 1.0 + 0.08 * sin(h * 37.0 - uTime * 3.0 + dir.x * 3.0) + 0.05 * sin(h * 13.0 + uTime * 1.3 + uSeed);
        vec3 wp = axis + vec3(dir.x * r, 0.0, dir.y * r);
        wp.y = mix(uBottom.y, uTop.y, h);
        vH = h; vDir = dir;
        vec3 n = normalize(vec3(dir.x, 0.0, dir.y));
        vFacing = abs(dot(n, normalize(cameraPosition - wp)));
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uReach, uOpacity, uDark, uSpin, uSeed, uFire, uFireGlow;
      uniform vec3 uLight, uShade;
      varying float vH;
      varying vec2 vDir;
      varying float vFacing;
      ${NOISE}
      void main() {
        // gira mais rápido embaixo (funil fino) e as faixas sobem enroladas
        float a = atan(vDir.y, vDir.x) + uTime * uSpin * (2.6 - 1.6 * vH) + vH * 6.0;
        vec3 q = vec3(cos(a) * 1.6, sin(a) * 1.6, vH * 22.0 - uTime * 0.8 + uSeed);
        float n = fbm(q);
        float streak = fbm(vec3(cos(a) * 0.7, sin(a) * 0.7, vH * 70.0 + uSeed)); // estrias horizontais
        float dens = smoothstep(0.2, 0.7, n * 0.75 + streak * 0.45);
        // borda do funil some suave (o meio é mais denso); ponta de baixo descendo (uReach)
        float rim = smoothstep(0.0, 0.4, vFacing);
        float cut = 1.0 - uReach;
        float grow = smoothstep(cut - 0.02, cut + 0.1, vH);
        float top = 1.0 - smoothstep(0.9, 1.0, vH) * 0.6;   // entra na nuvem
        float alpha = (0.35 + 0.65 * dens) * rim * grow * top * uOpacity * (0.75 + 0.25 * uDark);
        // claro no meio, escuro nas dobras e mais escuro em cima; uDark escurece tudo
        float shade = n * 0.8 + 0.2 + vFacing * 0.25 - vH * 0.25;
        vec3 col = mix(uShade, uLight, clamp(shade, 0.0, 1.0));
        col = mix(col, uShade * 0.6, uDark * 0.55);
        // tornado de fogo: labaredas subindo enroladas (mais embaixo), fumaça escura entre elas
        if (uFire > 0.001) {
          float fl = fbm(vec3(cos(a) * 2.4, sin(a) * 2.4, vH * 30.0 - uTime * 3.0 + uSeed * 2.0));
          float fm = uFire * smoothstep(0.3, 0.72, fl + (1.0 - vH) * 0.3 * uFire) * (1.0 - vH * 0.55);
          vec3 hot = mix(vec3(0.85, 0.2, 0.03), vec3(1.0, 0.62, 0.2), smoothstep(0.45, 0.9, fl)) * (1.0 + uFireGlow * 1.4);
          col = mix(col * (1.0 - 0.55 * uFire), hot, clamp(fm * 1.4, 0.0, 1.0));
          alpha = max(alpha, clamp(fm * 1.5, 0.0, 1.0) * rim * grow * top * uOpacity);
        }
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <fog_fragment>
      }`,
  });
}

// ---------- nuvem de tempestade ----------
// Disco grande e escuro acima do tornado, girando devagar, com a base afundada no meio
// (de onde o funil sai). Duas camadas para dar volume.
const cloudGeo = new THREE.PlaneGeometry(2, 2, 64, 64).rotateX(-Math.PI / 2);
const screenGeo = new THREE.PlaneGeometry(2, 2); // quadro da tela inteira (neblina)
export function cloudMaterial() {
  return new THREE.ShaderMaterial({ name: 'nuvem',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 100 }, uSag: { value: 10 },
      uCover: { value: 0 }, uDark: { value: 0.5 }, uSeed: { value: 0 }, uHole: { value: 3 }, uFire: { value: 0 },
      uLight: { value: new THREE.Color(0.52, 0.55, 0.58) }, uShade: { value: new THREE.Color(0.1, 0.11, 0.13) },
    }]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      uniform vec3 uCenter;
      uniform float uRadius, uSag, uTime, uSeed;
      varying vec2 vP;
      varying float vD;
      void main() {
        vec2 p = position.xz * uRadius;
        float d = length(p) / uRadius;
        // base afundada no meio (nuvem de parede) + ondulação
        float y = -uSag * exp(-d * d * 18.0) + sin(p.x * 0.05 + uTime * 0.2 + uSeed) * cos(p.y * 0.04) * uRadius * 0.015;
        y += d * d * uRadius * 0.08; // borda sobe um pouco (abóbada)
        vec3 wp = uCenter + vec3(p.x, y, p.y);
        vP = p; vD = d;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uRadius, uCover, uDark, uSeed, uHole, uFire;
      uniform vec3 uLight, uShade;
      varying vec2 vP;
      varying float vD;
      ${NOISE}
      void main() {
        // gira em volta do tornado (mais rápido perto do meio)
        float r = length(vP);
        float ang = uTime * (0.25 / (1.0 + r * 0.02));
        float c = cos(ang), s = sin(ang);
        vec2 p = mat2(c, -s, s, c) * vP;
        float n = fbm(vec3(p * (3.0 / uRadius) * 4.0, uTime * 0.05 + uSeed));
        float n2 = fbm(vec3(p * (3.0 / uRadius) * 14.0, uTime * 0.12 + uSeed * 2.0));
        // cobre do meio para fora conforme uCover (0..1); a borda fica esfiapada
        float edge = 1.0 - smoothstep(uCover * 0.55, uCover, vD + (n - 0.5) * 0.35);
        float dens = edge * smoothstep(0.2, 0.6, n * 0.8 + n2 * 0.35);
        float hole = smoothstep(0.0, uHole, r);       // furinho onde o funil entra
        float alpha = clamp((0.45 + 0.55 * dens) * edge * (0.85 + 0.15 * uDark), 0.0, 0.97) * mix(0.6, 1.0, hole);
        if (alpha < 0.01) discard;
        vec3 col = mix(uShade, uLight, clamp(n2 * 0.9 + (1.0 - uDark) * 0.35, 0.0, 1.0));
        col *= 1.0 - 0.35 * uDark * (1.0 - vD);       // mais escuro no meio
        col += vec3(0.6, 0.22, 0.05) * uFire * (1.0 - smoothstep(0.0, 0.45, vD)); // fogo iluminando a nuvem por baixo
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

// ---------- linhas de ar em espiral (sucção perto do funil) ----------
// Cada linha é uma fita voltada para a câmera que corre por uma espiral logarítmica: começa
// longe (raio da sucção), gira e se fecha sobre o funil subindo um pouco. A cabeça é visível
// e o rabo some. Recalculada na CPU todo quadro (poucas linhas, poucos pontos).
const SP = 12; // pontos por linha
export function spiralMaterial() {
  return new THREE.ShaderMaterial({ name: 'espiral',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uOpacity: { value: 0.5 }, uColor: { value: new THREE.Color(0.9, 0.92, 0.94) } }]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute float aAlpha;
      varying float vA; varying float vS;
      void main() {
        vA = aAlpha; vS = uv.y;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uOpacity; uniform vec3 uColor;
      varying float vA; varying float vS;
      void main() {
        float a = vA * (1.0 - abs(vS * 2.0 - 1.0)) * uOpacity;  // borda da fita suave
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <fog_fragment>
      }`,
  });
}

// ---------- cortina de poeira e detritos ----------
// Parede de poeira girando em volta da base do funil (milhares de pontos; tudo na placa de vídeo, a CPU
// só muda o tempo). Cada ponto: ângulo, lugar na espessura (0..1), altura (0..1) e semente. Sobe girando,
// some lá em cima e volta embaixo. ~18% são detritos pequenos e escuros; o resto, nuvens de poeira.
const curtainGeos = new Map(); // quantidade → geometria (a mesma para todo tornado do mesmo tamanho)
export function curtainGeo(n, shared = true) {
  if (shared && curtainGeos.has(n)) return curtainGeos.get(n);
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([Math.random() * TAU, Math.random(), Math.random(), Math.random()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aP', new THREE.BufferAttribute(a, 4));
  if (shared) curtainGeos.set(n, g);
  return g;
}
export function curtainMaterial() {
  return new THREE.ShaderMaterial({ name: 'cortina',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uBase: { value: new THREE.Vector3() }, uTop: { value: new THREE.Vector3(0, 40, 0) }, uH: { value: 40 },
      uR: { value: 8 }, uThick: { value: 0.7 }, uHeight: { value: 15 }, uSpin: { value: 1 }, uRise: { value: 0.12 },
      uReach: { value: 1 }, uOpacity: { value: 0.55 }, uPx: { value: 600 }, uSize: { value: 3 }, uDark: { value: 0.3 }, uFire: { value: 0 },
      uLight: { value: new THREE.Color(0.62, 0.59, 0.54) }, uShade: { value: new THREE.Color(0.3, 0.28, 0.26) },
      // espiral que fecha (buraco negro): uNarrow 1 = o raio vai de uR no chão até uTopR no topo (uTop);
      // uArms > 0 = braços em espiral (uTwist: voltas do braço até o topo)
      uNarrow: { value: 0 }, uTopR: { value: 1 }, uArms: { value: 0 }, uTwist: { value: 0 },
    }]),
    transparent: true, depthWrite: false, fog: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 aP;
      uniform float uTime, uR, uThick, uHeight, uH, uSpin, uRise, uReach, uPx, uSize, uNarrow, uTopR, uArms, uTwist;
      uniform vec3 uBase, uTop;
      varying float vA; varying float vS; varying float vBig;
      void main() {
        float s = aP.w;
        float h = fract(aP.z + uTime * uRise * (0.6 + 0.8 * s));              // sobe e volta embaixo
        float y = pow(h, mix(1.7, 1.1, uNarrow)) * uHeight;                    // mais densa embaixo
        float rOpen = uR * (1.0 + (aP.y - 0.5) * uThick) * (0.7 + 0.5 * pow(h, 0.7)); // abre um pouco subindo
        float rClose = mix(uR, uTopR, pow(h, 0.55)) * (1.0 + (aP.y - 0.5) * uThick * (1.0 - 0.7 * h)); // fecha até o orbe
        float r = mix(rOpen, rClose, uNarrow);
        float a0 = aP.x, w = (0.7 + 0.6 * s) * (uR / max(0.5, r));             // mais perto do meio = mais rápido
        if (uArms > 0.5) { a0 = floor(aP.x / 6.2831853 * uArms) / uArms * 6.2831853 + (aP.y - 0.5) * 1.1 + h * uTwist * 6.2831853; w = 1.0; }
        float a = a0 + uTime * uSpin * w;
        vec3 axis = mix(uBase, uTop, clamp(y / max(1.0, uH), 0.0, 1.0) * mix(0.85, 1.0, uNarrow)); // segue a inclinação do funil
        vec3 wp = vec3(axis.x + sin(a) * r, uBase.y + y + sin(a * 3.0 + s * 20.0 + uTime) * 0.5, axis.z + cos(a) * r);
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vBig = step(0.18, s);
        float sz = mix(0.12 + 0.1 * s, uSize * (0.5 + s), vBig);                // detrito (m) · nuvem de poeira (m)
        gl_PointSize = clamp(sz * uPx / max(0.1, -mvPosition.z), 1.0, 260.0);
        vA = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.55, 1.0, h)) * uReach * smoothstep(1.5, 6.0, -mvPosition.z);
        vS = s;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uOpacity, uDark, uFire;
      uniform vec3 uLight, uShade;
      varying float vA; varying float vS; varying float vBig;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q) * 2.0;
        if (d > 1.0) discard;
        float alpha; vec3 col;
        if (vBig > 0.5) {
          // nuvem de poeira: borda irregular, cada uma de um tom
          float n = 0.5 + 0.5 * sin(q.x * 9.0 + vS * 40.0) * sin(q.y * 7.0 + vS * 31.0);
          alpha = pow(1.0 - d, 1.6) * (0.55 + 0.45 * n) * uOpacity * 0.45;
          col = mix(uShade, uLight, 0.3 + 0.6 * fract(vS * 13.7) * (0.7 + 0.3 * n));
        } else {
          alpha = (1.0 - smoothstep(0.5, 1.0, d)) * min(1.0, uOpacity * 1.8);   // detrito: pontinho escuro
          col = uShade * 0.45;
        }
        col = mix(col, uShade * 0.6, uDark * 0.5);
        col = mix(col, vec3(1.0, 0.45, 0.12) * 1.3, uFire * 0.55 * step(0.6, fract(vS * 7.3))); // tornado de fogo
        alpha *= vA;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <fog_fragment>
      }`,
  });
}

// ---------- neblina por dentro da cortina ----------
// Quadro na tela inteira (não segue o mundo): poeira cinza correndo no sentido do vento, mais forte nas bordas.
// uAmount 0..1 · uFlow: para onde o vento corre na tela (x direita, y cima)
export function dustFogMaterial() {
  return new THREE.ShaderMaterial({ name: 'neblina',
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uFlow: { value: new THREE.Vector2(1, 0) }, uAspect: { value: 1.7 },
      uColor: { value: new THREE.Color(0.5, 0.49, 0.47) }, uShade: { value: new THREE.Color(0.25, 0.24, 0.23) } },
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uAmount, uTime, uAspect;
      uniform vec2 uFlow;
      uniform vec3 uColor, uShade;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        vec2 p = vec2(vUv.x * uAspect, vUv.y);
        float n = fbm(vec3(p * 2.2 - uFlow * uTime * 0.9, uTime * 0.15));
        float n2 = fbm(vec3(p * 6.0 - uFlow * uTime * 2.4, uTime * 0.3 + 7.0));
        float streak = fbm(vec3(p.x * 1.5 - uFlow.x * uTime * 3.5, p.y * 9.0 - uFlow.y * uTime * 3.5, 3.0)); // faixas de vento
        float edge = smoothstep(0.2, 0.75, length(vUv - 0.5) * 1.3);               // mais denso nas bordas
        float a = uAmount * clamp(0.32 + 0.4 * n + 0.18 * streak + 0.3 * edge - 0.1 * n2, 0.0, 0.92);
        vec3 col = mix(uShade, uColor, clamp(n2 * 1.1 + 0.1, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
      }`,
  });
}

// cores das partículas (≤ 1: sem brilho)
const FIRE_DIM = [new THREE.Color(1.0, 0.55, 0.15), new THREE.Color(0.85, 0.25, 0.04), new THREE.Color(0.25, 0.05, 0.01)];
const DUST = [new THREE.Color(0.62, 0.58, 0.52), new THREE.Color(0.52, 0.5, 0.47), new THREE.Color(0.42, 0.41, 0.4)];
const DEBRIS = [new THREE.Color(0.3, 0.24, 0.17), new THREE.Color(0.24, 0.2, 0.15), new THREE.Color(0.2, 0.17, 0.13)];
const GRASS = [new THREE.Color(0.32, 0.5, 0.16), new THREE.Color(0.27, 0.4, 0.13), new THREE.Color(0.22, 0.3, 0.1)];

// Estoque de materiais: o tornado termina e os materiais voltam para cá em vez de serem descartados.
// Descartar apaga o shader compilado, e o próximo tornado travava o jogo compilando tudo de novo.
const matPool = new Map(); // nome → materiais livres
function takeMat(make) {
  const name = make.name, free = matPool.get(name);
  if (free?.length) {
    const m = free.pop();
    for (const [k, v] of Object.entries(m.userData.init)) { const u = m.uniforms[k].value; if (u?.copy) u.copy(v); else m.uniforms[k].value = v; }
    return m;
  }
  const m = make();
  m.userData.pool = name;
  m.userData.init = Object.fromEntries(Object.entries(m.uniforms).map(([k, u]) => [k, u.value?.clone ? u.value.clone() : u.value]));
  return m;
}
function giveMat(m) {
  if (!m?.userData.pool) return m?.dispose();
  const l = matPool.get(m.userData.pool) || [];
  if (l.length < 6) { l.push(m); matPool.set(m.userData.pool, l); } else m.dispose();
}

export function windTornado() {
  return {
    id: 'wtornado',
    name: 'Tornado',
    icon: '🌪️',
    element: 'wind',
    slot: 3,
    settings: {
      power: 30,         // dano por segundo no centro (cai até edgeDamage na borda)
      edgeDamage: 0.25,  // dano na borda do alcance (fração do dano do centro)
      cost: 30,          // essência gasta
      cooldown: 8,
      hideWeapon: true,
      maxTime: 10,       // quanto tempo pode segurar (s)
      speed: 4,          // velocidade do tornado (m/s): lento
      turn: 2.5,         // quão rápido vira na direção da mira (rad/s)
      minDist: 10,       // aparece/anda no mínimo a essa distância do personagem (m)
      maxDist: 70,       // aparece/anda no máximo a essa distância do personagem (m)
      damage: 0.8,       // dano nas casas por segundo
      bosses: false,     // levanta bosses também
      // tamanho e força: "size" vem multiplicado pela Técnica (e pelo Power Up).
      // size 1 = tornado pequeno (valores "Min"); size = growFull = tornado máximo (valores "Max")
      size: 1,
      growFull: 1.6,
      widthMin: 7,  widthMax: 22,     // largura do funil no topo (m)
      heightMin: 35, heightMax: 85,   // altura do funil / da nuvem (m)
      reachMin: 6,  reachMax: 18,     // alcance da sucção e do dano no chão (m)
      pullMin: 5,   pullMax: 14,      // força da sucção (puxa e gira)
      liftMin: 4,   liftMax: 11,      // força que levanta do chão
      windMin: 3,   windMax: 9,       // vento na grama e nas árvores
      darkMin: 0.15, darkMax: 0.9,    // escuridão do funil e das nuvens
      powerMax: 2,                    // dano extra no tamanho máximo (x)
      // aparência
      tipWidth: 0.16,    // largura da ponta de baixo (fração do topo)
      flare: 2.4,        // quanto o funil abre em corneta perto da nuvem
      opacity: 1,        // funil
      spin: 1,           // velocidade de giro do funil (x)
      clouds: 1,         // tamanho da nuvem de tempestade (x)
      storm: 1,          // escurece o céu e a luz (0 = não)
      particles: 1,      // poeira, detritos e grama (x)
      suction: 1.8,      // raio da sucção em espiral (x alcance); mais longe é só ventania
      spiralLines: 1,    // linhas de ar em espiral sendo sugadas (x)
      spiralOpacity: 0.4,// quanto as linhas aparecem
      spiralTurns: 1.3,  // voltas que o ar dá até chegar no funil
      particleSwirl: 1,  // quanto o tornado arrasta as partículas do mundo em espiral (x; 0 = nada)
      // cortina de poeira e detritos girando em volta da base (e a neblina quando a câmera entra nela)
      curtain: 1,        // quantidade de partículas na cortina (x; 0 = sem cortina)
      curtainRadius: 1,  // raio da cortina (x alcance)
      curtainThick: 0.7, // espessura da parede (fração do raio)
      curtainHeight: 1,  // altura da cortina (x)
      curtainOpacity: 0.55, // quanto a poeira tapa
      curtainSize: 1,    // tamanho das nuvens de poeira (x)
      curtainSpin: 1,    // velocidade do giro (x)
      curtainRise: 0.12, // quão rápido a poeira sobe (voltas por segundo)
      insideFog: 0.65,   // neblina cinza na tela com a câmera dentro da cortina (0 = não)
      insideDebris: 1,   // detritos voando em volta da câmera lá dentro (x; 0 = não)
      insideFlow: 1,     // velocidade da neblina correndo na tela (x)
      // prédios e objetos do mapa: o funil arranca pedaços (mais forte = mais pedaços, maiores) e os carrega
      ripMin: 5,  ripMax: 16,         // pedaços arrancados por segundo (pequeno .. máximo)
      ripSizeMin: 0.9, ripSizeMax: 2.2, // raio de cada pedaço (m)
      ripWhole: 25,      // objetos até esse volume (m³) saem inteiros (postes, bancos...) · 0 = nunca
      debrisPull: 1,     // quanto o funil carrega os destroços (x; 0 = nada)
      // sucção (gente, destroços e pedaços dos prédios): até onde puxa e a força por distância
      suckRange: 1.5,    // distância da sucção (x alcance)
      suckNear: 1.8,     // força colado no funil (x)
      suckFar: 0.25,     // força na borda da sucção (x)
      suckCurve: 1.6,    // como a força cai: 1 = em linha reta · 2+ = só forte bem perto · menos de 1 = forte até longe
      ripNear: 3,        // perto do funil arranca até N vezes mais pedaços por segundo (x)
      ripHeight: 1,      // altura em que arranca pedaços dos prédios (x altura do funil; 1 = do chão até o topo)
      // tornado de fogo: passando por chamas (gente, casas ou chão pegando fogo) ele pega fogo
      fireAbsorb: 0.12,  // quanto cada chama perto acende o tornado (por segundo)
      fireDecay: 0.03,   // quanto o fogo apaga por segundo longe das chamas
      fireReach: 1.2,    // distância em que ele sente as chamas (x alcance)
      fireDamage: 1.6,   // dano no fogo máximo (x)
      fireSpread: 1,     // põe fogo em quem é sugado e no chão por onde passa (0 = não)
      fireGlow: 0.6,     // brilho das chamas (0 = sem brilho)
      // impacto
      rumble: 0.5,       // tremor contínuo da tela perto do tornado (força; 0 = não)
      rumbleDist: 60,    // distância em que ainda se sente o tremor (m); cai até 0 nela
      landShake: 1.6,    // tremor forte quando o funil toca o chão
      landWave: 1,       // onda de choque e poeira quando toca o chão e quando desfaz (x; 0 = não)
      lightning: 1,      // raios dentro da nuvem e caindo perto do funil (x; 0 = não)
      boltDamage: 0.5,   // dano dos raios que caem no chão (fração do dano por segundo; só no servidor/solo)
      // tempos (s)
      cloudTime: 1.0,    // nuvens fechando antes do funil
      descendTime: 1.6,  // funil descendo da nuvem até o chão
      liftTime: 1.4,     // funil subindo de volta ao soltar
      raiseTime: 0.3,    // erguendo os braços
      recoverTime: 0.4,  // baixando os braços
    },

    cast(ctx, s) {
      const { fx, player, world } = ctx;
      const headless = !!world.headless, mirror = !!world.mirror;
      const g = THREE.MathUtils.clamp((s.size - 1) / Math.max(0.01, s.growFull - 1), 0, 1); // 0 pequeno .. 1 máximo
      const over = Math.max(1, s.size / Math.max(1, s.growFull));                            // passou do máximo: cresce mais um pouco
      // teto de tamanho: conta a partir do tornado recém-formado (os mínimos)
      const W = capVal(lerp(s.widthMin, s.widthMax, g) * over, s.widthMin, sizeCap(s));
      const H = capVal(lerp(s.heightMin, s.heightMax, g) * Math.sqrt(over), s.heightMin, sizeCap(s));
      const REACH = capVal(lerp(s.reachMin, s.reachMax, g) * over, s.reachMin, sizeCap(s));
      const PULL = lerp(s.pullMin, s.pullMax, g);
      const PROF = { near: s.suckNear ?? 1.8, far: s.suckFar ?? 0.25, curve: s.suckCurve ?? 1.6 }; // força por distância
      const SUCK = () => REACH * Math.max(0.2, s.suckRange ?? 1.5);                                 // distância da sucção
      const LIFT = lerp(s.liftMin, s.liftMax, g);
      const WIND = lerp(s.windMin, s.windMax, g);
      const DARK = THREE.MathUtils.clamp(lerp(s.darkMin, s.darkMax, g), 0, 1);
      const DPS = (s.power / (s.buffDmg || 1)) * capK(lerp(1, s.powerMax, g) * (s.buffDmg || 1), dmgCap(s));
      const CLOUD_R = (70 + W * 9) * s.clouds;
      const Q = () => fx.settings.quality * s.particles;

      // ---------- mira ----------
      // ponto no chão (horizontal) entre minDist e maxDist do personagem
      const clampDist = (p) => {
        const dx = p.x - player.position.x, dz = p.z - player.position.z;
        let d = Math.hypot(dx, dz);
        let nx = dx, nz = dz;
        if (d < 1e-3) { nx = Math.sin(player.facing); nz = Math.cos(player.facing); d = 1e-3; } else { nx /= d; nz /= d; }
        const c = THREE.MathUtils.clamp(d, s.minDist, Math.max(s.minDist, s.maxDist));
        p.set(player.position.x + nx * c, 0, player.position.z + nz * c);
        p.y = terrainHeight(p.x, p.z);
        return p;
      };
      // onde o raio da mira toca o chão (olhando para o céu: o mais longe permitido nessa direção)
      const aimGround = (out) => {
        const { origin: o, dir: d } = ctx.aimRay();
        const start = Math.max(0, o.distanceTo(player.position) - 1), far = start + s.maxDist * 2.5 + 20;
        let prev = start, hit = -1;
        for (let t = start; t < far; t += 1.5) {
          if (o.y + d.y * t < terrainHeight(o.x + d.x * t, o.z + d.z * t)) {
            let a = prev, b = t;
            for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (o.y + d.y * m < terrainHeight(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
            hit = b; break;
          }
          prev = t;
        }
        if (hit >= 0) out.copy(o).addScaledVector(d, hit);
        else out.set(player.position.x + d.x * 1e3, 0, player.position.z + d.z * 1e3); // céu: vai até o máximo
        return clampDist(out);
      };
      // aparece no ponto mirado (ctx.aim também acerta seres; no servidor vem do navegador)
      const pos = clampDist(ctx.aim());
      const heading = new THREE.Vector3(pos.x - player.position.x, 0, pos.z - player.position.z).normalize();
      const target = pos.clone();
      const top = pos.clone(); top.y += H;   // topo do funil (segue a base com atraso)
      const shown = pos.clone();             // posição desenhada (navegador no multiplayer: vem do servidor)
      const srv = pos.clone();

      // pose: braços erguidos para o céu, mãos girando (segura até soltar a tecla)
      const RAISE = Math.max(0.05, s.raiseTime);
      let released = false, ended = false, endT = 0;
      const action = {
        dur: 1e9, lockMove: true, blendOut: Math.max(0.1, s.recoverTime),
        face: () => Math.atan2(shown.x - player.position.x, shown.z - player.position.z),
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const up = THREE.MathUtils.smoothstep(t, 0, RAISE);
          const circ = Math.sin(t * 5) * 0.12 * up, circ2 = Math.cos(t * 5) * 0.12 * up;
          L(m.armR.rotation, 'x', -2.7 * up + circ);
          L(m.armL.rotation, 'x', -2.7 * up - circ);
          L(m.armR.rotation, 'z', 0.35 * up + circ2);
          L(m.armL.rotation, 'z', -0.35 * up + circ2);
          L(m.torso.rotation, 'x', -0.12 * up);
          L(m.legL.rotation, 'x', 0.2 * up);
          L(m.legR.rotation, 'x', -0.15 * up);
        },
      };
      player.playAction(action);
      const act = player.action; // playAction copia o objeto: guarda o que ficou no corpo
      const endPose = () => { if (player.action === act) act.dur = act.t + Math.max(0.1, s.recoverTime); };

      // ---------- desenho ----------
      const layers = [], clouds = [];
      let spiral = null, curtain = null, fog = null;
      if (!headless) {
        // funil: núcleo mais denso + casca externa mais larga e mais lenta
        const LAY = [
          { rw: 1, op: 1, spin: 1, seed: 0 },
          { rw: 1.3, op: 0.55, spin: 0.7, seed: 7.3 },
          { rw: 0.75, op: 0.7, spin: 1.4, seed: 3.1 },
        ];
        for (const l of LAY) {
          const mesh = new THREE.Mesh(funnelGeo, takeMat(funnelMaterial));
          mesh.frustumCulled = false; mesh.renderOrder = 6;
          const u = mesh.material.uniforms;
          u.uSeed.value = l.seed + Math.random() * 10; u.uDark.value = DARK; u.uFlare.value = s.flare;
          u.uLight.value.setRGB(0.8, 0.82, 0.84).lerp(new THREE.Color(0.42, 0.44, 0.47), DARK * 0.8);
          u.uShade.value.setRGB(0.32, 0.34, 0.37).lerp(new THREE.Color(0.1, 0.11, 0.12), DARK);
          ctx.scene.add(mesh);
          layers.push({ mesh, u, ...l });
        }
        // linhas de ar em espiral
        const n = Math.round(70 * s.spiralLines * Math.min(1.5, fx.settings.quality) * (0.7 + 0.6 * g));
        if (n > 0 && s.spiralOpacity > 0) {
          const geo = new THREE.BufferGeometry();
          const V = n * SP * 2;
          const uv = new Float32Array(V * 2), idx = [];
          for (let i = 0; i < n; i++) for (let j = 0; j < SP; j++) {
            const v0 = (i * SP + j) * 2;
            uv[v0 * 2 + 1] = 0; uv[v0 * 2 + 3] = 1;
            if (j < SP - 1) idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
          }
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage));
          geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(V), 1).setUsage(THREE.DynamicDrawUsage));
          geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          geo.setIndex(idx);
          const mesh = new THREE.Mesh(geo, takeMat(spiralMaterial));
          mesh.frustumCulled = false; mesh.renderOrder = 6;
          ctx.scene.add(mesh);
          const lines = [];
          for (let i = 0; i < n; i++) lines.push(newLine({}, Math.random()));
          spiral = { mesh, geo, lines, u: mesh.material.uniforms };
        }
        // cortina de poeira e detritos
        const nc = Math.round(1800 * s.curtain * Math.min(1.5, fx.settings.quality * s.particles) * (0.6 + 0.8 * g) / 50) * 50;
        if (nc > 0 && s.curtainOpacity > 0) {
          const mesh = new THREE.Points(curtainGeo(nc), takeMat(curtainMaterial));
          mesh.frustumCulled = false; mesh.renderOrder = 6;
          const u = mesh.material.uniforms;
          u.uDark.value = DARK;
          u.uLight.value.setRGB(0.66, 0.62, 0.56).lerp(new THREE.Color(0.38, 0.38, 0.39), DARK * 0.8);
          u.uShade.value.setRGB(0.34, 0.31, 0.28).lerp(new THREE.Color(0.12, 0.12, 0.13), DARK);
          mesh.onBeforeRender = (r, sc, cam) => { u.uPx.value = r.getDrawingBufferSize(_px).y * 0.5 * cam.projectionMatrix.elements[5]; };
          ctx.scene.add(mesh);
          curtain = { mesh, u, k: 0 };
        }
        // neblina na tela (só aparece com a câmera dentro da cortina)
        if (s.insideFog > 0) {
          const mesh = new THREE.Mesh(screenGeo, takeMat(dustFogMaterial));
          mesh.frustumCulled = false; mesh.renderOrder = 1000; mesh.visible = false;
          const u = mesh.material.uniforms;
          u.uColor.value.setRGB(0.56, 0.55, 0.53).lerp(new THREE.Color(0.32, 0.32, 0.33), DARK * 0.7);
          u.uShade.value.setRGB(0.3, 0.29, 0.28).lerp(new THREE.Color(0.13, 0.13, 0.14), DARK);
          ctx.scene.add(mesh);
          fog = { mesh, u, amount: 0, acc: 0 };
        }
        for (let i = 0; i < 2; i++) {
          const mesh = new THREE.Mesh(cloudGeo, takeMat(cloudMaterial));
          mesh.frustumCulled = false; mesh.renderOrder = 5;
          const u = mesh.material.uniforms;
          u.uSeed.value = Math.random() * 20; u.uDark.value = DARK; u.uRadius.value = CLOUD_R * (i ? 0.8 : 1);
          u.uLight.value.setRGB(0.6, 0.62, 0.66).lerp(new THREE.Color(0.3, 0.32, 0.35), DARK);
          u.uShade.value.setRGB(0.2, 0.21, 0.24).lerp(new THREE.Color(0.06, 0.065, 0.075), DARK);
          ctx.scene.add(mesh);
          clouds.push({ mesh, u, dy: i ? 6 + H * 0.12 : 0 });
        }
      }

      // ---------- estado ----------
      let t = 0, life = 0, reach = 0, cover = 0, dmgT = 0, netT = 0, houseT = 0, ripAcc = 0;
      let fire = 0, fireV = 0, srvFire = 0, igniteT = 0, lightT = 0, fireAcc = 0, emberAcc = 0;
      const ownFlames = new Set(); // chamas que o próprio tornado acendeu (não alimentam ele)
      const swirl = headless ? null : vortexField.add({ radius: 1, height: 1 });
      let dustAcc = 0, debrisAcc = 0, grassAcc = 0, landed = false, boltT = rnd(0.8, 1.6), waveT = 0;
      const want = new THREE.Vector3(), tmp = new THREE.Vector3(), v = new THREE.Vector3();
      const acc = new Map(); // ser → dano acumulado
      const CLOUD_T = Math.max(0.05, s.cloudTime), DESC = Math.max(0.1, s.descendTime), LIFT_T = Math.max(0.1, s.liftTime);

      function release() {
        if (released) return;
        released = true; endT = 0;
        endPose();
        if (!mirror) ctx.net({ r: 1, p: [+pos.x.toFixed(2), +pos.z.toFixed(2)] });
      }

      // linha nova: ângulo, altura e velocidade sorteados; p = quanto já andou (0 longe, 1 no funil)
      function newLine(l = {}, p = 0) {
        l.p = p; l.a0 = rnd(0, TAU); l.h = rnd(0.2, 2.5 + W * 0.15); l.v = rnd(0.35, 0.6); l.len = rnd(0.12, 0.22);
        l.w = rnd(0.05, 0.12) * (1 + g); l.op = rnd(0.5, 1);
        return l;
      }
      const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _side = new THREE.Vector3(), _view = new THREE.Vector3();
      const _px = new THREE.Vector2(), _right = new THREE.Vector3(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3();
      // ponto da espiral em p (0..1): raio fecha do raio da sucção até perto do funil, girando no sentido do vento
      function spiralAt(l, p, R, rIn, ground, out) {
        const r = rIn + (R - rIn) * Math.pow(1 - p, 1.4);
        const a = l.a0 - s.spiralTurns * TAU * Math.log(R / r) / Math.log(R / rIn);
        out.set(shown.x + Math.sin(a) * r, 0, shown.z + Math.cos(a) * r);
        out.y = Math.max(ground, terrainHeight(out.x, out.z)) + l.h + p * p * (3 + H * 0.12);
        return out;
      }
      function drawSpiral(dt, k) {
        if (!spiral) return;
        const R = REACH * s.suction, rIn = Math.max(0.6, W * 0.5 * s.tipWidth + 0.5);
        const ground = terrainHeight(shown.x, shown.z) - 50;
        const pos = spiral.geo.attributes.position.array, al = spiral.geo.attributes.aAlpha.array;
        const cam = (ctx.viewCamera || ctx.camera).position;
        spiral.u.uOpacity.value = s.spiralOpacity * k;
        let vi = 0;
        for (const l of spiral.lines) {
          l.p += dt * l.v * (0.5 + 0.5 * k) * (1 + l.p * 1.5); // acelera chegando no funil
          if (l.p >= 1) newLine(l);
          for (let j = 0; j < SP; j++) {
            const pj = Math.max(0, l.p - (j / (SP - 1)) * l.len);
            spiralAt(l, pj, R, rIn, ground, _p);
            spiralAt(l, Math.max(0, pj - 0.01), R, rIn, ground, _q);
            // fita voltada para a câmera: largura perpendicular ao caminho e à visão
            _side.subVectors(_p, _q); _view.subVectors(cam, _p);
            _side.cross(_view).normalize().multiplyScalar(l.w * (1 + pj));
            const fade = Math.min(1, l.p * 6) * Math.min(1, (1 - l.p) * 5); // entra longe, some no funil
            const a = (1 - j / (SP - 1)) * fade * l.op;
            pos[vi * 3] = _p.x - _side.x; pos[vi * 3 + 1] = _p.y - _side.y; pos[vi * 3 + 2] = _p.z - _side.z; al[vi++] = a;
            pos[vi * 3] = _p.x + _side.x; pos[vi * 3 + 1] = _p.y + _side.y; pos[vi * 3 + 2] = _p.z + _side.z; al[vi++] = a;
          }
        }
        spiral.geo.attributes.position.needsUpdate = true;
        spiral.geo.attributes.aAlpha.needsUpdate = true;
      }

      // cortina de poeira girando + neblina e detritos com a câmera lá dentro
      function drawCurtain(dt, k, base) {
        const ck = THREE.MathUtils.smoothstep(k, 0.45, 1);
        const R = REACH * s.curtainRadius, HC = Math.min(H * 0.6, (6 + W * 0.9) * s.curtainHeight);
        if (curtain) {
          const u = curtain.u;
          u.uTime.value += dt;
          u.uBase.value.copy(base); u.uTop.value.copy(top); u.uH.value = H;
          u.uR.value = R; u.uThick.value = s.curtainThick; u.uHeight.value = HC;
          u.uSpin.value = s.curtainSpin * (6 + PULL) * 1.4 / Math.max(1, R);
          u.uRise.value = s.curtainRise; u.uReach.value = ck; u.uOpacity.value = s.curtainOpacity;
          u.uSize.value = (1.6 + W * 0.12) * s.curtainSize; u.uFire.value = fireV;
          curtain.mesh.visible = ck > 0.002;
        }
        if (!fog) return;
        // a câmera está dentro? (dentro da parede ou no meio dela, abaixo do topo)
        const cam = (ctx.viewCamera || ctx.camera).position;
        const dx = cam.x - base.x, dz = cam.z - base.z, dc = Math.hypot(dx, dz);
        const out = R * (1 + s.curtainThick * 0.5) * 1.1;
        const want = (1 - THREE.MathUtils.smoothstep(dc, out * 0.8, out * 1.05)) * (1 - THREE.MathUtils.smoothstep(cam.y - base.y, HC * 0.6, HC)) * ck;
        fog.amount += (want - fog.amount) * (1 - Math.exp(-dt * 3));
        const u = fog.u, a = fog.amount * s.insideFog;
        fog.mesh.visible = a > 0.005;
        if (!fog.mesh.visible) return;
        // sentido do vento na tela: a tangente do giro no lugar da câmera
        const tx = dc > 0.01 ? dz / dc : 1, tz = dc > 0.01 ? -dx / dc : 0;
        const e = (ctx.viewCamera || ctx.camera).matrixWorld?.elements;
        if (e) { _right.set(e[0], e[1], e[2]); _up.set(e[4], e[5], e[6]); _fwd.set(-e[8], -e[9], -e[10]); } else { _right.set(1, 0, 0); _up.set(0, 1, 0); _fwd.set(0, 0, -1); }
        u.uFlow.value.set(tx * _right.x + tz * _right.z, (tx * _up.x + tz * _up.z) + 0.25).multiplyScalar(0.35 * s.insideFlow * (0.6 + 0.4 * g));
        u.uTime.value += dt; u.uAmount.value = a; u.uAspect.value = (ctx.viewCamera || ctx.camera).aspect || 1.7;
        // detritos e poeira voando em volta da câmera
        if (s.insideDebris <= 0) return;
        fog.acc += dt * 120 * fog.amount * s.insideDebris * Q();
        const spinV = (6 + PULL) * 1.5;
        while (fog.acc >= 1) {
          fog.acc -= 1;
          const ahead = rnd(1.5, 9), side = rnd(-6, 6), lift = rnd(-1.5, 3);
          _p.copy(cam).addScaledVector(_fwd, ahead).addScaledVector(_right, side).addScaledVector(_up, lift);
          v.set(tx * spinV * rnd(0.8, 1.3), rnd(1, 5), tz * spinV * rnd(0.8, 1.3)).addScaledVector(_q.set(-dx, 0, -dz).normalize(), rnd(0, 3));
          _p.addScaledVector(v, -0.15); // nasce um pouco antes, já voando
          const dust = Math.random() < 0.25;
          fx.smoke.emit({ pos: _p.clone(), vel: v.clone(), life: rnd(0.5, 1.1), size: dust ? [rnd(0.8, 1.6), rnd(2, 3.5)] : [rnd(0.06, 0.2), 0.08],
            ramp: dust ? DUST : Math.random() < 0.35 ? GRASS : DEBRIS, alpha: dust ? 0.12 : 0.95, drag: 0.3, buoyancy: dust ? 0.3 : -1.5, turbulence: 4, ground: !dust });
        }
      }

      // chamas perto da base acendem o tornado; longe delas ele apaga devagar
      function absorbFire(dt, k) {
        let sum = 0;
        const R = REACH * s.fireReach * k;
        for (const b of fx.burning || []) {
          if (ownFlames.has(b.pos)) continue;
          const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z;
          if (dx * dx + dz * dz > R * R) continue;
          sum += Math.min(1, b.left / 2) * (0.5 + Math.min(3, b.radius) * 0.5);
        }
        fire = THREE.MathUtils.clamp(fire + dt * (s.fireAbsorb * sum - s.fireDecay * (1 - Math.min(1, sum))), 0, 1);
        // esquece chamas que já apagaram
        if (ownFlames.size > 40) for (const p of ownFlames) if (!(fx.burning || []).some((b) => b.pos === p)) ownFlames.delete(p);
      }

      // ---------- impacto: tremor, ondas de choque e raios ----------
      // tremor contínuo: mantém o tremor da câmera num mínimo enquanto está perto (cai com a distância)
      function rumble(k) {
        const sh = world.shake;
        if (!sh || s.rumble <= 0 || s.rumbleDist <= 0) return;
        const d = (ctx.viewCamera || ctx.camera).position.distanceTo(tmp.set(shown.x, terrainHeight(shown.x, shown.z) + 2, shown.z));
        const near = 1 - THREE.MathUtils.smoothstep(d, 0, s.rumbleDist);
        const want = s.rumble * k * near * (0.6 + 0.4 * g) * (0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 2.1));
        if (sh.kick < want) sh.impulse(want - sh.kick);
      }
      // impulso forte com a mesma queda de distância
      function kick(amount) {
        const sh = world.shake;
        if (!sh || amount <= 0 || s.rumbleDist <= 0) return;
        const d = (ctx.viewCamera || ctx.camera).position.distanceTo(tmp.set(shown.x, terrainHeight(shown.x, shown.z), shown.z));
        const near = 1 - THREE.MathUtils.smoothstep(d, 0, s.rumbleDist * 1.6);
        if (near > 0) sh.impulse(amount * near);
      }
      // onda no chão + poeira jogada para fora + vento (toque no chão e quando desfaz)
      function groundWave(mult) {
        if (s.landWave <= 0) return;
        const m = s.landWave * mult;
        const at = new THREE.Vector3(shown.x, terrainHeight(shown.x, shown.z) + 0.2, shown.z);
        fx.ring(at, REACH * 2.2 * m, 0.9, new THREE.Color(0.75, 0.78, 0.8).multiplyScalar(0.8 + DARK * 0.3));
        fx.ring(at, REACH * 1.3 * m, 0.6, new THREE.Color(0.9, 0.9, 0.92));
        if (ctx.blast) ctx.blast({ x: at.x, z: at.z, radius: REACH * 3 * m, strength: 2.5 * m, speed: 45, duration: 1, width: 6 });
        const n = Math.round(60 * Q() * m);
        for (let i = 0; i < n; i++) {
          const a = rnd(0, TAU), r = rnd(0.2, 1) * W * 0.4;
          const x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r, sp = rnd(10, 22) * m;
          fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + rnd(0, 1), z), vel: new THREE.Vector3(Math.sin(a) * sp, rnd(0.5, 3), Math.cos(a) * sp),
            life: rnd(1.2, 2.4), size: [W * 0.2 + 1.5, W * 0.5 + 5], ramp: DUST, alpha: 0.2, drag: 1.6, buoyancy: 0.4, turbulence: 2, ground: false });
        }
      }
      // raios: dentro da nuvem (sem dano) e às vezes caindo no chão perto do funil
      function storm(dt, k) {
        if (s.lightning <= 0 || cover < 0.6) return;
        boltT -= dt * s.lightning * (0.6 + 0.8 * DARK);
        if (boltT > 0) return;
        boltT = rnd(0.5, 1.6);
        const cy = top.y + 2;
        const ground = Math.random() < 0.35 * k;
        const a = rnd(0, TAU), r = ground ? rnd(REACH * 0.8, REACH * 2.5) : rnd(0.1, 0.6) * CLOUD_R;
        const from = new THREE.Vector3(top.x + Math.sin(a) * r * (ground ? 0.5 : 1), cy - rnd(0, 4), top.z + Math.cos(a) * r * (ground ? 0.5 : 1));
        const COL = new THREE.Color(1.4, 1.6, 2.6);
        if (!ground) {
          const b = rnd(0, TAU), L = rnd(12, 30) * (1 + g);
          fx.bolt(from, from.clone().add(new THREE.Vector3(Math.sin(b) * L, rnd(-6, 2), Math.cos(b) * L)), { color: COL, width: 0.35 * (1 + g), glow: 5, dur: rnd(0.2, 0.4), branches: 3, jag: 0.3 });
          fx.light(from, 0x9fb8ff, 200, CLOUD_R * 0.6, 0.18);
          return;
        }
        const to = new THREE.Vector3(shown.x + Math.sin(a) * r, 0, shown.z + Math.cos(a) * r);
        to.y = terrainHeight(to.x, to.z);
        fx.bolt(from, to, { color: COL, width: 0.5 * (1 + g), glow: 7, dur: 0.35, branches: 4, jag: 0.25 });
        fx.light(to.clone().setY(to.y + 3), 0xa8c0ff, 500, 60, 0.25);
        fx.flash?.(to.clone().setY(to.y + 0.5), 2.5, new THREE.Color(1.5, 1.7, 2.5), 0.25);
        fx.ring(to.clone().setY(to.y + 0.15), 5, 0.4, new THREE.Color(1.2, 1.4, 2));
        fx.scorch?.(to.x, to.z, 1.6);
        if (fx.screenFlash) {
          const dc = (ctx.viewCamera || ctx.camera).position.distanceTo(to);
          if (dc < 90) fx.screenFlash(0.25 * (1 - dc / 90), 0.12, '#dfe8ff');
        }
        kick(0.6);
      }
      // dano dos raios no chão: decidido no servidor / solo (o desenho é só enfeite e aleatório)
      function boltHit(dt, k) {
        if (mirror || s.lightning <= 0 || s.boltDamage <= 0 || cover < 0.6 || !world.health) return;
        waveT -= dt * s.lightning;
        if (waveT > 0) return;
        waveT = rnd(1.5, 3);
        const list = world.health.entities.filter((e) => e !== ctx.self && e.alive && !e.safe && e.active() && !(e.kind === 'player' && ctx.self === world.playerLife && !world.headless)
          && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < REACH * 2.5);
        if (!list.length || Math.random() > 0.5 * k) return;
        const e = list[Math.floor(Math.random() * list.length)];
        ctx.damage(e, DPS * s.boltDamage, { element: 'lightning' });
      }

      function cleanup() {
        if (swirl) vortexField.remove(swirl);
        // materiais voltam para o estoque (o shader continua compilado para o próximo tornado)
        if (spiral) { ctx.scene.remove(spiral.mesh); spiral.geo.dispose(); giveMat(spiral.mesh.material); spiral = null; }
        for (const c of [curtain, fog]) if (c) { ctx.scene.remove(c.mesh); c.mesh.onBeforeRender = () => {}; giveMat(c.mesh.material); }
        curtain = fog = null;
        for (const l of [...layers, ...clouds]) { ctx.scene.remove(l.mesh); giveMat(l.mesh.material); }
        layers.length = clouds.length = 0;
      }

      // suga, gira, levanta e machuca quem está perto (servidor / jogo solo)
      function pull(dt, k) {
        const health = world.health;
        if (!health || mirror) return;
        dmgT += dt;
        const tick = dmgT >= 0.25;
        for (const e of health.entities) {
          if (e === ctx.self || !e.alive || !e.active() || e.safe || (e.kind === 'player' && ctx.self === world.playerLife && !world.headless)) continue;
          const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z;
          const d = Math.hypot(dx, dz);
          const R = SUCK() * k + e.radius, RD = REACH * k + e.radius;
          if (d > R || e.pos.y - pos.y > H * 0.6) continue;
          const f = 1 - d / R;   // 1 no centro, 0 na borda da sucção
          if (d < RD) acc.set(e, (acc.get(e) || 0) + DPS * lerp(1, s.fireDamage, fire) * (s.edgeDamage + (1 - s.edgeDamage) * (1 - d / RD)) * dt * k);
          if (!tick) continue;
          // gira em volta (tangente), puxa para dentro e levanta
          const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
          const big = e.boss && !s.bosses;
          const P = PULL * k * suctionForce(PROF, f) * (big ? 0.25 + 0.35 * f * f : 1); // força por distância (perto = muito mais forte)
          const vx = -nz * P * 1.1 - nx * P * 0.6, vz = nx * P * 1.1 - nz * P * 0.6;
          const vy = big ? 0 : LIFT * f * (0.6 + 0.8 * f) * k * (0.5 + Math.random() * 0.5);
          const amount = acc.get(e) || 0;
          acc.set(e, 0);
          const res = amount > 0 ? ctx.damage(e, amount, { element: fire > 0.5 ? 'fire' : 'wind', dk: 1 - f, knock: { x: vx * 2, z: vz * 2 } }) : null;
          if (!res?.killed) {
            e.knock(vx, vy, vz);
            // tornado de fogo: quem é sugado pega fogo
            if (fire > 0.25 && s.fireSpread > 0) {
              health.addDot(e, health.settings.fireDps * fire * s.fireSpread, 3);
              fx.burn(e.pos, { duration: 3, radius: e.radius + 0.2, height: e.height || 1.6 });
              ownFlames.add(e.pos);
            }
          }
        }
        if (tick) dmgT = 0;
        // prédios do mapa: arranca pedaços na base do funil (mais forte = mais e maiores; o navegador desenha)
        if (world.mapCarve?.rip && k > 0.5) {
          // prédio colado no funil: arranca bem mais por segundo (ripNear)
          const base0 = { x: pos.x, y: terrainHeight(pos.x, pos.z), z: pos.z }, RR = SUCK() * k;
          const near = world.mapCarve.nearest ? world.mapCarve.nearest(base0, RR) : RR;
          const fn = Math.max(0, 1 - near / Math.max(0.1, RR));
          ripAcc += dt * lerp(s.ripMin, s.ripMax, g) * over * k * (1 + Math.max(0, (s.ripNear ?? 3) - 1) * suctionForce(PROF, fn) / Math.max(0.01, PROF.near));
          if (ripAcc > 40) ripAcc = 40;
          const n = Math.min(20, Math.floor(ripAcc));
          if (n > 0 && near < RR) {
            ripAcc -= n;
            world.mapCarve.rip(base0, RR, { n, r: lerp(s.ripSizeMin, s.ripSizeMax, g), height: H * (s.ripHeight ?? 1), whole: s.ripWhole * (0.5 + g), prof: PROF, near: 1.6 });
          } else if (n > 0) ripAcc = 0; // nada perto: não acumula
        }
        // casas (o navegador no multiplayer recebe o estado das casas do servidor)
        houseT += dt;
        if (houseT >= 0.5 && world.destruction) {
          world.destruction.damageAt(pos.x, pos.z, REACH * 0.55 * k, s.damage * houseT * k * (0.5 + g), {});
          houseT = 0;
        }
      }

      function draw(dt, k) {
        // k: 0..1 quanto o funil desceu
        const ground = terrainHeight(shown.x, shown.z);
        const base = tmp.set(shown.x, ground, shown.z);
        // topo segue a base com atraso (o funil inclina para trás quando anda)
        const lag = 1 - Math.exp(-dt * 0.6);
        top.x += (shown.x - top.x) * lag; top.z += (shown.z - top.z) * lag;
        top.y = ground + H;
        for (const l of layers) {
          const u = l.u;
          u.uTime.value += dt * s.spin * l.spin;
          u.uBottom.value.copy(base);
          u.uTop.value.copy(top);
          u.uR1.value = W * 0.5 * l.rw;
          u.uR0.value = W * 0.5 * l.rw * s.tipWidth * (0.7 + 0.3 * (1 - k)) + 0.15;
          u.uReach.value = k;
          u.uOpacity.value = s.opacity * l.op;
          u.uSpin.value = 1.6 * s.spin * l.spin;
          u.uFire.value = fireV; u.uFireGlow.value = s.fireGlow;
        }
        for (const c of clouds) {
          const u = c.u;
          u.uTime.value += dt;
          u.uCenter.value.set(top.x, top.y + c.dy + 2, top.z);
          u.uCover.value = cover;
          u.uSag.value = H * 0.12 * cover;
          u.uHole.value = W * 0.4;
          u.uFire.value = fireV * cover;
        }
        // céu escuro e luz fraca perto do tornado (main.js → dayNight.setStorm)
        if (s.storm > 0 && world.setStorm) {
          const dc = Math.hypot((ctx.viewCamera || ctx.camera).position.x - shown.x, (ctx.viewCamera || ctx.camera).position.z - shown.z);
          world.setStorm(cover * (0.35 + 0.65 * DARK) * s.storm * (1 - THREE.MathUtils.smoothstep(dc, CLOUD_R * 0.5, CLOUD_R * 1.4)));
        }
        // vento local: a grama e as árvores giram e são puxadas em volta do funil
        // perto: sucção em espiral; longe (até 3x o alcance): ventania soprando para fora
        if (k > 0.02) wind.setGust(base, REACH * 3, WIND * k, 1, REACH * s.suction);
        drawSpiral(dt, k);
        drawCurtain(dt, k, base);
        // partículas do mundo (poeira, fogo, fumaça...) entram na espiral
        if (swirl) Object.assign(swirl, { x: base.x, y: base.y, z: base.z, radius: REACH * s.suction, height: H,
          spin: (6 + PULL * 1.2) * k * s.particleSwirl, pull: (2 + PULL * 0.35) * k * s.particleSwirl, lift: (2 + LIFT * 0.6) * k * s.particleSwirl,
          debris: s.debrisPull * k * (0.6 + 0.8 * g), debrisRadius: SUCK() * k, prof: PROF }); // destroços do mapa: mais forte = carrega mais e maiores
        // fogo: labaredas e brasas subindo enroladas no funil, luz laranja na base
        if (fireV > 0.03 && k > 0.5) {
          fireAcc += dt * 160 * fireV * Q();
          while (fireAcc >= 1) {
            fireAcc -= 1;
            const h = Math.pow(Math.random(), 1.8) * 0.6, a = rnd(0, TAU);
            const rr = W * 0.5 * (s.tipWidth + (1 - s.tipWidth) * Math.pow(h, s.flare)) * rnd(0.7, 1.15) + 0.3;
            const x = base.x + (top.x - base.x) * h + Math.sin(a) * rr, z = base.z + (top.z - base.z) * h + Math.cos(a) * rr;
            fx.fire.emit({ pos: new THREE.Vector3(x, base.y + h * H + 0.2, z), vel: new THREE.Vector3(Math.cos(a) * 4, rnd(2, 5), -Math.sin(a) * 4),
              life: rnd(0.5, 1.1), size: [rnd(0.8, 1.6) * (1 + g), 0.3], ramp: s.fireGlow > 0.3 ? RAMPS.fire : FIRE_DIM, alpha: 0.6, drag: 0.6, buoyancy: 2, turbulence: 2, ground: false });
          }
          emberAcc += dt * 30 * fireV * Q();
          while (emberAcc >= 1) {
            emberAcc -= 1;
            const a = rnd(0, TAU), rr = rnd(0.3, 1) * REACH;
            fx.embers.emit({ pos: new THREE.Vector3(base.x + Math.sin(a) * rr, base.y + rnd(0.2, 3), base.z + Math.cos(a) * rr), vel: new THREE.Vector3(0, rnd(1, 4), 0),
              life: rnd(1, 2.2), size: [0.12, 0.05], ramp: RAMPS.ember, drag: 0.5, buoyancy: 1.5 });
          }
          lightT -= dt;
          if (lightT <= 0 && s.fireGlow > 0) { lightT = 0.2; fx.light(new THREE.Vector3(base.x, base.y + 4, base.z), 0xff6a20, (4 + 22 * fireV) * s.fireGlow, REACH * 3, 0.3); }
        }
        // partículas na base: nuvem de poeira girando, detritos e grama arrancada
        if (k > 0.85) {
          const spinV = 6 + PULL;
          dustAcc += dt * 70 * Q() * (0.5 + g);
          while (dustAcc >= 1) {
            dustAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.3, 1) * REACH * 0.5;
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(Math.cos(a) * spinV, rnd(1, 5), -Math.sin(a) * spinV).addScaledVector(tmp.set(Math.sin(a), 0, Math.cos(a)), rnd(1, 4));
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + rnd(0, 1.5), z), vel: v.clone(), life: rnd(1, 2.2),
              size: [W * 0.25 + 1, W * 0.6 + 3], ramp: DUST, alpha: 0.12 + 0.12 * DARK, drag: 0.8, buoyancy: 0.8, turbulence: 2, ground: false });
          }
          debrisAcc += dt * 45 * Q() * (0.4 + g);
          while (debrisAcc >= 1) {
            debrisAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.3, 1.4) * W * 0.3 + 0.5, y = rnd(0, H * 0.35);
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(Math.cos(a) * spinV * 1.4, rnd(3, 9), -Math.sin(a) * spinV * 1.4);
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + y, z), vel: v.clone(), life: rnd(0.8, 1.6), size: [rnd(0.08, 0.22), 0.1],
              ramp: Math.random() < 0.4 ? GRASS : DEBRIS, alpha: 0.95, drag: 0.4, buoyancy: -2, turbulence: 4, ground: true });
          }
          // grama arrancada em volta, sendo puxada para dentro
          grassAcc += dt * 40 * Q();
          while (grassAcc >= 1) {
            grassAcc -= 1;
            const a = rnd(0, TAU), r = rnd(0.5, 1) * REACH;
            const x = shown.x + Math.sin(a) * r, z = shown.z + Math.cos(a) * r;
            v.set(-Math.sin(a) * 5 + Math.cos(a) * spinV * 0.6, rnd(2, 5), -Math.cos(a) * 5 - Math.sin(a) * spinV * 0.6);
            fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + 0.15, z), vel: v.clone(), life: rnd(0.6, 1.2), size: [0.1, 0.07],
              ramp: GRASS, alpha: 0.9, drag: 0.6, buoyancy: -3, turbulence: 3, ground: true });
          }
        }
      }

      const inst = {
        liveAim: true,
        release,
        // navegador (multiplayer): posição e fim vêm do servidor
        onNet(d) {
          if (!mirror) return;
          if (d.p) srv.set(d.p[0], 0, d.p[1]);
          if (d.f != null) srvFire = d.f;
          if (d.r) { if (!released) { released = true; endT = 0; endPose(); } }
        },
        update(dt) {
          t += dt;
          if (!released) {
            life += dt;
            if (life >= s.maxTime) release();
          }
          // desce da nuvem / sobe de volta
          if (!released) {
            cover = Math.min(1, cover + dt / CLOUD_T);
            if (t > CLOUD_T * 0.6) reach = Math.min(1, reach + dt / DESC);
          } else {
            endT += dt;
            reach = Math.max(0, reach - dt / LIFT_T);
            if (reach <= 0) cover = Math.max(0, cover - dt / CLOUD_T);
          }
          const k = THREE.MathUtils.smoothstep(reach, 0, 1);
          // anda devagar até o ponto da mira (no servidor: mira mandada pelo navegador)
          if (!released) {
            aimGround(target);
            want.set(target.x - pos.x, 0, target.z - pos.z);
            const dist = want.length();
            if (dist > 0.4) {
              const cur = Math.atan2(heading.x, heading.z), tgt = Math.atan2(want.x, want.z);
              const diff = Math.atan2(Math.sin(tgt - cur), Math.cos(tgt - cur));
              const na = cur + THREE.MathUtils.clamp(diff, -s.turn * dt, s.turn * dt);
              heading.set(Math.sin(na), 0, Math.cos(na));
              // freia chegando no ponto (e enquanto ainda está virando)
              const step = s.speed * dt * (0.3 + 0.7 * k) * Math.max(0.25, Math.cos(diff));
              pos.addScaledVector(heading, Math.min(step, dist));
            }
            clampDist(pos); shieldPush(pos, 3); // não entra na torre protegida
          }
          if (mirror) {
            // segue o servidor, com a previsão local para não ficar travado
            pos.lerp(tmp.set(srv.x, pos.y, srv.z), 1 - Math.exp(-dt * 3));
          } else {
            netT -= dt;
            if (netT <= 0 && !released) { netT = 0.25; ctx.net({ p: [+pos.x.toFixed(2), +pos.z.toFixed(2)], f: +fire.toFixed(2) }); }
          }
          shown.copy(pos);
          // fogo: o servidor (ou o jogo solo) decide; o navegador no multiplayer segue
          if (mirror) fire = srvFire;
          else if (k > 0.3) {
            absorbFire(dt, k);
            // tornado de fogo deixa o chão pegando fogo por onde passa
            igniteT -= dt;
            if (fire > 0.5 && s.fireSpread > 0 && igniteT <= 0) {
              igniteT = 0.5 / s.fireSpread;
              const a = rnd(0, TAU), rr = Math.sqrt(Math.random()) * REACH * 0.7;
              const p = new THREE.Vector3(pos.x + Math.sin(a) * rr, 0, pos.z + Math.cos(a) * rr);
              p.y = terrainHeight(p.x, p.z);
              fx.burn(p, { duration: rnd(3, 6), radius: rnd(0.6, 1.3), height: 1.2, offY: 0, rate: 0.9 });
              ownFlames.add(p);
            }
          } else fire = Math.max(0, fire - dt * s.fireDecay);
          fireV += (fire - fireV) * (1 - Math.exp(-dt * 2)) ;
          if (k > 0.3) { pull(dt, k); boltHit(dt, k); }
          if (!headless) {
            draw(dt, k);
            rumble(Math.max(k, cover * 0.3));
            storm(dt, k);
            // tocou o chão: estrondo; soltou e subiu: última onda
            if (!landed && k > 0.92) { landed = true; kick(s.landShake * (0.7 + 0.5 * g)); groundWave(1); }
            if (landed && released && k < 0.6) { landed = false; kick(s.landShake * 0.4); groundWave(0.6); }
          }
          if (released && reach <= 0 && cover <= 0) { ended = true; cleanup(); }
          inst.liveAim = !released;
          return !ended;
        },
      };
      if (mirror) srv.copy(pos);
      return inst;
    },
  };
}
