import * as THREE from 'three';
import { NIGHT } from './facade.js';

// ---------------------------------------------------------------------------
// Letreiro com texto de verdade (look "letreiro"): placa escura com o NOME do objeto escrito, aceso.
// Nome com "|" = título e linha de baixo ("ÁUREA|TECNOLOGIA"). A cor do objeto é a cor das letras.
//   signMesh(o) → malha do tamanho do objeto (w × h × d, base no chão)
// ---------------------------------------------------------------------------
const cache = new Map();
function material(text, color, ratio) {
  const key = text + '|' + color + '|' + ratio.toFixed(1); let m = cache.get(key); if (m) return m;
  const H = 160, W = Math.min(1600, Math.max(160, Math.round(H * ratio))), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), [a, b] = text.toUpperCase().split('|');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 7;
  const fit = (t, y, px, sp, w = 600) => { let s = px; do { g.font = `${w} ${s}px "Trajan Pro", "Cinzel", Georgia, serif`; g.letterSpacing = s * sp + 'px'; s -= 4; } while (g.measureText(t).width > W * 0.9 && s > 14); g.fillText(t, W / 2 + s * sp / 2, y); };
  if (b) { fit(a, H * 0.4, 96, 0.16); fit(b, H * 0.8, 36, 0.36, 500); } else fit(a, H * 0.53, 104, 0.1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  m = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.35, metalness: 0.5, emissive: 0xffffff, emissiveMap: t });
  m.userData.shared = true;
  m.onBeforeCompile = (sh) => { sh.uniforms.uMapNight = NIGHT; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uMapNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(1.1, 2.6, uMapNight);'); };
  m.customProgramCacheKey = () => 'sign1';
  cache.set(key, m); return m;
}
const EDGE = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.4, metalness: 0.5 }); EDGE.userData.shared = true;
// a caixa em 2 grupos (bordas, frentes) = 2 chamadas de desenho por letreiro; os 6 grupos do BoxGeometry davam 6
const box = (groups) => { const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); g.clearGroups(); for (const a of groups) g.addGroup(...a); return g; };
const BOX_X = box([[0, 24, 0], [24, 12, 1]]), BOX_Z = box([[12, 24, 0], [0, 12, 1]]); // faces ±x, ±y, ±z: 6 índices cada
export function signMesh(o) {
  const alongX = o.w >= o.d, f = material(o.name || ' ', o.color, Math.max(o.w, o.d) / o.h);
  const m = new THREE.Mesh(alongX ? BOX_X : BOX_Z, [EDGE, f]);
  m.scale.set(o.w, o.h, o.d); m.receiveShadow = true;
  return m;
}
