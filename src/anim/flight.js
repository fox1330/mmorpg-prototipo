import { unfinishRig, wantOf } from './gait.js';
import { setWrist } from './wrist.js';

// ---------------------------------------------------------------------------
// Poses do voo (jogador, outros jogadores e atores de cena).
//
//   flight(model, estado, dt, { vx, vy, vz, facing, speed, fastSpeed })
//
//   parado      flutua ereto: braços abertos, pernas juntas, peito aberto e o corpo subindo e descendo devagar
//   cruzeiro    o corpo deita na direção do movimento; braços para trás e abertos, pernas juntas atrás
//   rápido      (Shift) corpo quase reto na horizontal, um punho à frente e o outro braço colado
//   sobe/desce  subindo fecha os braços; descendo abre mais e dobra um pouco os joelhos
//   curva, freio  o corpo rola para dentro da curva; ao frear, o peito sobe e os braços abrem
//
// As pernas são presas na raiz do boneco, não no tronco: para ficarem na linha do corpo giram para o MESMO lado do
// tronco (perna .x positivo = para trás). Elas seguem um pouco depois dele, como se fossem arrastadas pelo ar.
// Ajustes: painel dev → Personagem → Voo → Pose do voo.
// ---------------------------------------------------------------------------
export const FLIGHT = {
  arms: 1.0,       // abertura dos braços parado (x)
  knee: 1.0,       // joelho levantado parado (x)
  palms: 1.0,      // palmas para cima parado (0 = mão normal)
  chest: 1.0,      // peito estufado parado (x)
  chin: 1.0,       // cabeça inclinada para baixo parado (x)
  float: 1.0,      // sobe e desce e balanço parado (x)
  lean: 1.0,       // quanto o corpo deita ao voar (x)
  roll: 1.0,       // quanto rola nas curvas (x)
  brake: 1.0,      // peito para cima ao frear (x)
  flutter: 1.0,    // tremor das pernas no vento (x)
  smooth: 1.0,     // rapidez para mudar de pose (x)
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
const sstep = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// peito estufado: as peças do tronco (corpo e roupa) ganham volume para a frente. k: 0 = normal, 1 = estufado
export function setChest(m, k) {
  if (k < 0.002 && !m.chest) return;
  m.chest = k < 0.002 ? 0 : k;
  for (const o of m.torso.children) {
    if (!o.isMesh) continue; // cabeça e braços são grupos: não mudam
    const b = o.userData.size || (o.userData.size = o.scale.clone());
    o.scale.set(b.x * (1 + 0.035 * m.chest), b.y, b.z * (1 + 0.11 * m.chest));
  }
}

export function flight(m, s, dt, { vx = 0, vy = 0, vz = 0, facing = 0, speed = 14, fastSpeed = 34, busy = false } = {}) {
  unfinishRig(m);
  const F = FLIGHT, W = wantOf(m), hip = m.hipY ?? 0.92, ease = (r) => 1 - Math.exp(-r * F.smooth * dt);
  if (s.t === undefined || s.gap) { s.t ??= Math.random() * 40; s.face = facing; s.fwd = 0; s.turn = 0; s.acc = 0; s.gap = false; }
  s.t += dt; const t = s.t;
  // velocidade para a frente e para o lado, curva e freio (suavizados: pela rede a velocidade chega em degraus)
  const sn = Math.sin(facing), cs = Math.cos(facing), fwd = vx * sn + vz * cs, side = vx * cs - vz * sn;
  if (dt > 0) {
    const d = Math.atan2(Math.sin(facing - s.face), Math.cos(facing - s.face)), acc = (fwd - s.fwd) / dt;
    s.turn += (clamp(d / dt, -6, 6) - s.turn) * (1 - Math.exp(-7 * dt)); s.acc += (clamp(acc, -600, 600) - s.acc) * (1 - Math.exp(-7 * dt));
  }
  s.face = facing; s.fwd = fwd;

  const hs = Math.max(0, fwd), go = sstep(hs, 0.5, speed * 0.8), fast = sstep(hs, speed * 1.15, mix(speed, fastSpeed, 0.75)), back = clamp(-fwd / speed, 0, 1);
  const up = clamp(vy / 10, 0, 1) * (1 - go), down = clamp(-vy / 10, 0, 1) * (1 - go), still = 1 - go, brake = clamp(-s.acc / 60, 0, 1) * F.brake * (1 - fast * 0.5);
  // ângulo do corpo: aponta para onde vai (subindo fica mais em pé, mergulhando passa da horizontal)
  const dir = clamp(Math.atan2(hs, vy + 1e-3), 0, 1.95) / (Math.PI / 2);
  const lean = (go * mix(0.98, 1.42, fast) * dir - back * 0.35) * F.lean - brake * 0.5;
  const breath = Math.sin(t * 1.25), roll = clamp(-s.turn * 0.16, -0.75, 0.75) * go * F.roll, tilt = clamp(-side / speed, -1, 1) * 0.35;

  const k = ease(6.5), kl = ease(4.6), L = (o, a, v, q = k) => { o[a] += (v - o[a]) * q; };
  // ---------- tronco ----------
  s.chest = (s.chest || 0) + ((busy ? 0 : still) * F.chest - (s.chest || 0)) * k; setChest(m, s.chest);
  L(m.torso.rotation, 'x', lean - (0.07 + 0.08 * F.chest + breath * 0.018 * F.float) * still - up * 0.06 + down * 0.1);
  L(m.torso.rotation, 'y', roll);
  L(m.torso.rotation, 'z', tilt + roll * 0.25 + Math.sin(t * 0.7) * 0.022 * still * F.float);
  // nunca abaixo do quadril: senão a correção do chão dobraria os joelhos para a frente
  m.torso.position.y = hip + 0.075 + (Math.sin(t * 1.25 - 0.6) * mix(0.07, 0.03, go)) * Math.min(1, F.float);
  // ---------- pernas: juntas, na linha do corpo ----------
  const body = Math.max(0, lean) * 0.98, fl = (0.022 * still + 0.045 * go + 0.03 * fast) * F.flutter, w = mix(1.4, 8, go);
  for (const [i, leg] of [m.legL, m.legR].entries()) {
    const q = i ? 1 : -1;
    L(leg.rotation, 'x', body - (i ? 0.42 * F.knee : -0.04) * still * (1 - down) + 0.05 * still + 0.05 * go + up * 0.08 - down * 0.12 - back * 0.2 + Math.sin(t * w + i * 2.3) * fl, kl);
    L(leg.rotation, 'y', 0, kl);
    L(leg.rotation, 'z', -q * mix(0.045, 0.03, go) - tilt * 0.6 + roll * 0.12, kl);
  }
  // parado: um joelho sobe e a outra perna fica esticada (pose de herói)
  W.kneeL = mix(0.06, 0.05, go) + down * 0.3 + brake * 0.25; W.kneeR = mix(0.24 + 1.2 * F.knee * (1 - down), 0.3 * (1 - fast) + 0.08, go) + down * 0.4 + brake * 0.35;
  // ---------- braços ----------
  const open = (0.58 + breath * 0.04 * F.float) * F.arms, wide = clamp(open + down * 0.35 - up * 0.3 + brake * 0.35, 0.1, 1.7);
  const swept = 0.42 + brake * 0.6, sway = Math.sin(t * 6.5) * 0.02 * go * F.flutter;
  L(m.armL.rotation, 'x', mix(0.06 + 0.12 * F.chest + up * 0.2, mix(0.42, 0.12, fast) - brake * 0.3, go) + sway);
  L(m.armR.rotation, 'x', mix(0.06 + 0.12 * F.chest + up * 0.2, mix(0.42, -2.98, fast) - brake * 0.3 * (1 - fast), go) - sway);
  L(m.armL.rotation, 'z', -mix(wide, mix(swept, 0.1, fast), go)); L(m.armR.rotation, 'z', mix(wide, mix(swept, 0.06, fast), go));
  L(m.armL.rotation, 'y', 0); L(m.armR.rotation, 'y', 0);
  // o cotovelo também abre para o lado: antebraços quase na horizontal, mãos longe do corpo
  const flare = busy ? 0 : (0.62 + breath * 0.03) * still * F.arms * (1 - up * 0.6);
  if (m.elbowL) { L(m.elbowL.rotation, 'z', -flare); L(m.elbowR.rotation, 'z', flare); }
  s.palm = (s.palm || 0) + ((busy ? 0 : clamp(still * F.palms * (1 - up), 0, 1)) - (s.palm || 0)) * k; setWrist(m, s.palm);
  W.elbowL = mix(0.42, mix(0.2, 0.06, fast), go) + brake * 0.2; W.elbowR = mix(0.42, 0.2, go) + brake * 0.2; W.lockE = 0;
  // ---------- cabeça: olha para onde vai ----------
  L(m.head.rotation, 'x', clamp(-(m.torso.rotation.x) * 0.62, -0.85, 0.3) + 0.31 * F.chin * still - up * 0.22 + down * 0.25); L(m.head.rotation, 'y', -roll * 0.35 + Math.sin(t * 0.31) * Math.sin(t * 0.83) * 0.22 * still); L(m.head.rotation, 'z', -roll * 0.2);
}
