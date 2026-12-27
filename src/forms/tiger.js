import * as THREE from 'three';
import { NOISE_PARS, NOISE_U, noiseTex } from '../look/noise.js';
import { keepShader } from '../look/keep-shader.js';
import { tigerGeos, SASH } from './tiger-body.js';

// ---------------------------------------------------------------------------
// Forma "Tigre": homem-tigre enorme e musculoso, pelo laranja com listras pretas pintadas, peito e barriga creme,
// olhos vermelhos acesos, dois chifres negros finos e calça branca larga com faixa pendurada na frente.
// O corpo é esculpido em src/forms/tiger-body.js e montado nos MESMOS pivôs do boneco (pernas + joelhos, tronco,
// cabeça, braços + cotovelos): animações, golpes, poderes e armas continuam funcionando.
//   build(model) → { meshes: [...], update(dt, body) }   (model = buildModel() do player.js)
//   tigerFur({ fur, cream, ink, glow }) pelo com outras cores (o Kheigar usa: preto com listras de lava)
// Cada material tem userData.part (fur, pants, sash, horn, eye, nose, claw): quem quiser trocar as cores usa isso.
// ---------------------------------------------------------------------------
const C = { fur: 0xdf9148, cream: 0xefd5a6, ink: 0x14100e, pants: 0xd9d8d6, sash: 0xeceae6, horn: 0x17171a, eye: 0xe00604, nose: 0x7d4a35, claw: 0x3a2a20 };

export function tigerFur({ fur = C.fur, cream = C.cream, ink = C.ink, glow = 0x000000, roughness = 0.72 } = {}) {
  if (typeof HTMLCanvasElement !== 'undefined') noiseTex();
  const m = new THREE.MeshStandardMaterial({ color: fur, roughness });
  const U = { uCream: { value: new THREE.Color(cream) }, uInk: { value: new THREE.Color(ink) }, uGlow: { value: new THREE.Color(glow) }, tNoise: NOISE_U };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFur;\nvarying vec3 vFur, vTp, vTn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = aFur; vTp = position; vTn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFur, vTp, vTn;\nuniform vec3 uCream, uInk, uGlow;\nfloat inkM;\n' + NOISE_PARS)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 w = abs(vTn); vec2 q = w.x > w.z ? vTp.zy : vTp.xy;
        vec4 a = nz(q + vTp.z * 0.3, 0.42), b = nz(q * vec2(2.6, 1.0), 0.12);
        float e = (a.g - 0.5) * 0.009 + (b.b - 0.5) * 0.0022;              // borda de pincel
        inkM = 1.0 - smoothstep(-0.0012, 0.0016, vFur.x + e);
        float cr = smoothstep(-0.012, 0.012, vFur.y + (a.r - 0.5) * 0.03 + (b.b - 0.5) * 0.008);
        vec3 f = diffuseColor.rgb * (0.86 + 0.2 * a.r + 0.12 * b.b);
        f = mix(f, uCream * (0.93 + 0.1 * b.b), cr);
        f *= mix(vec3(0.5, 0.3, 0.2), vec3(1.0), smoothstep(0.1, 0.95, vFur.z)); // dobras dos músculos: sombra quente
        diffuseColor.rgb = mix(f, uInk * (0.8 + 0.6 * b.b), inkM);
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * inkM;');
  };
  m.customProgramCacheKey = () => 'tigerfur3';
  m.userData.part = 'fur';
  return keepShader(m);
}

let MATS = null; // materiais compartilhados por todos os tigres (menos shaders e memória)
function mats() {
  if (MATS) return MATS;
  const m = (part, color, roughness, extra = {}) => { const x = new THREE.MeshStandardMaterial({ color, roughness, ...extra }); x.userData.part = part; return x; };
  MATS = {
    fur: tigerFur(), pants: m('pants', C.pants, 0.88, { vertexColors: true }), sash: m('sash', C.sash, 0.85, { vertexColors: true }), knot: m('sash', C.sash, 0.85),
    horn: m('horn', C.horn, 0.32), eye: m('eye', C.eye, 0.25, { emissive: C.eye, emissiveIntensity: 1.5 }), pupil: m('pupil', 0x120000, 0.2), nose: m('nose', C.nose, 0.45), claw: m('claw', C.claw, 0.35),
  };
  return MATS;
}

export function buildTiger(model) {
  const M = mats(), G = tigerGeos(), meshes = [];
  const mk = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; o.userData.form = 'tiger';
    parent.add(o); meshes.push(o); return o;
  };
  const T = model.torso, H = new THREE.Group(); H.scale.setScalar(1.1); H.position.y = -0.012; model.head.add(H);
  mk(T, G.torso, M.fur); mk(T, G.pelvis, M.pants); mk(T, G.band, M.sash);
  mk(H, G.head, M.fur); mk(H, G.ears, M.fur); mk(H, G.horns, M.horn); mk(H, G.nose, M.nose).castShadow = false;
  for (const s of [-1, 1]) {
    const e = mk(H, G.eye, M.eye, s * 0.046, 0.137, 0.0955); e.scale.set(0.0185, 0.013, 0.012); e.rotation.set(0, s * 0.35, s * 0.22); e.castShadow = false;
    const p = mk(H, G.eye, M.pupil, s * 0.047, 0.137, 0.1068); p.scale.set(0.003, 0.0065, 0.002); p.castShadow = false;
  }
  [[model.armL, model.elbowL], [model.armR, model.elbowR]].forEach(([A, E], i) => {
    mk(A, G.upper[i], M.fur);
    const y = E ? 0 : -0.3, F = E || A; mk(F, G.fore[i], M.fur, 0, y); mk(F, G.hand[i], M.claw, 0, y).castShadow = false;
  });
  [[model.legL, model.kneeL], [model.legR, model.kneeR]].forEach(([L, K], i) => {
    mk(L, G.thigh[i], M.pants);
    const y = K ? 0 : -0.44, N = K || L; mk(N, G.shin[i], M.pants, 0, y); mk(N, G.foot[i], M.fur, 0, y); mk(N, G.toes[i], M.claw, 0, y).castShadow = false;
  });
  // nó e pano pendurado na frente (3 dobras)
  const knot = mk(T, G.knot, M.knot, 0, 0.122, 0.163); knot.scale.set(0.05, 0.036, 0.02);
  const joints = [];
  let parent = T;
  SASH.forEach((len, i) => {
    const j = new THREE.Group(); if (i) j.position.y = -SASH[i - 1]; else j.position.set(0, 0.118, 0.176);
    parent.add(j); mk(j, G.sash[i], M.sash); joints.push(j); parent = j;
  });

  let time = Math.random() * 10, lift = 0;
  return {
    meshes,
    // o pano da frente acompanha a perna que avança e balança com a corrida e o vento
    update(dt, body) {
      time += dt;
      const sp = body ? Math.min(1, Math.hypot(body.velocity.x, body.velocity.z) / 8) : 0;
      const fwd = Math.max(0, -model.legL.rotation.x, -model.legR.rotation.x) - model.torso.rotation.x;
      lift += (Math.min(1.5, Math.max(-0.1, fwd)) - lift) * (1 - Math.exp(-16 * dt));
      const sway = Math.sin(time * 1.7) * 0.03 + Math.sin(time * (5 + sp * 6)) * 0.07 * sp;
      joints[0].rotation.set(-0.12 - lift * 0.9, 0, sway * 0.5);
      joints[1].rotation.set(-0.03 + sway * 0.8, 0, sway * 0.6);
      joints[2].rotation.set(0.12 + lift * 0.75 + Math.sin(time * 2.3 - 1) * 0.04, 0, sway * 0.7);
    },
  };
}

export const tiger = {
  id: 'tiger',
  name: 'Tigre',
  icon: '🐯',
  build: buildTiger,
  // valores padrão (painel dev): como chega na forma e quanto fica mais forte
  defaults: {
    minLevel: 1,    // level mínimo
    minTech: 0,      // pontos mínimos em Técnica
    scale: 1.3,       // tamanho do corpo (x)
    punch: 1.8,       // dano dos golpes (x)
    power: 1.5,       // dano dos poderes (x)
    size: 1.25,       // tamanho dos poderes (x)
    resist: 0.35,     // menos dano sofrido (0..0.9)
    run: 1.40,        // velocidade de corrida (x)
  },
  // pede: level e técnica
  eligible: (st, s) => !!st && st.level >= s.minLevel && (st.attrs?.tech || 0) >= s.minTech,
};
