import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Movimento dos bosses gigantes (Colosso): tudo o que dá peso às poses.
//   flow(keys, t)        quadros-chave que passam sem parar em cada pose. keys = [[t, pose, jeito?], ...]
//                        jeito do trecho que CHEGA na pose: 'in' acelera até o fim (golpe) · 'out' freia · nada = curva suave
//   mirror(lado, pose)   pose escrita para o braço direito → lado certo: arm/elbow (o que bate), oarm/oelbow (o outro)
//   over(base, pose, k)  mistura: canal que a pose não usa continua o da base (o corpo não volta à posição de descanso)
//   createGait()         passos: cada pé fica plantado no mundo e dá um passo quando o corpo se afasta dele
//   createSprings()      cada junta persegue a pose com uma mola: quadril primeiro, tronco, braços, cabeça por último
//   solveLeg(...)        dobra a perna para o pé ficar onde está plantado
// Canais da pose: ver colossus.js (apply).
// ---------------------------------------------------------------------------
const clamp = THREE.MathUtils.clamp, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const at = (p, ch, i) => { const v = p[ch]; return v == null ? 0 : typeof v === 'number' ? (i ? 0 : v) : v[i] || 0; };

export function flow(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 1; while (t > keys[i][0]) i++;
  const [t0, p0] = keys[i - 1], [t1, p1, ease] = keys[i], h = Math.max(1e-6, t1 - t0), u = (t - t0) / h;
  const before = keys[i - 2], after = keys[i + 1], out = {};
  for (const ch of new Set([...Object.keys(p0), ...Object.keys(p1)])) {
    const arr = Array.isArray(p0[ch] ?? p1[ch]), r = [];
    for (let j = 0; j < (arr ? 3 : 1); j++) {
      const a = at(p0, ch, j), b = at(p1, ch, j);
      if (ease === 'in') { r.push(a + (b - a) * u ** 2.6); continue; }
      if (ease === 'out') { r.push(a + (b - a) * (1 - (1 - u) ** 2.4)); continue; }
      // Hermite que não passa do ponto: a velocidade só é zero onde o movimento vira
      const d = (b - a) / h, dA = before ? (a - at(before[1], ch, j)) / Math.max(1e-6, t0 - before[0]) : 0, dB = after ? (at(after[1], ch, j) - b) / Math.max(1e-6, after[0] - t1) : 0;
      const m0 = keys[i - 1][2] === 'in' || dA * d <= 0 ? 0 : 2 * dA * d / (dA + d), m1 = after?.[2] || dB * d <= 0 ? 0 : 2 * dB * d / (dB + d), u2 = u * u, u3 = u2 * u;
      r.push((2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b + (u3 - u2) * h * m1);
    }
    out[ch] = arr ? r : r[0];
  }
  return out;
}

const SIDE = { arm: ['armR', 'armL'], elbow: ['elbowR', 'elbowL'], oarm: ['armL', 'armR'], oelbow: ['elbowL', 'elbowR'], foot: ['sR', 'sL'], ofoot: ['sL', 'sR'] };
export function mirror(s, p) {
  const o = {}, k = s > 0 ? 0 : 1, m = s > 0 ? 1 : -1;
  for (const ch in p) {
    const v = p[ch], name = SIDE[ch]?.[k] || ch;
    if (!Array.isArray(v)) o[name] = ch === 'sway' ? v * m : v;
    else if (ch === 'foot' || ch === 'ofoot') o[name] = [v[0] * m, v[1], v[2]];
    else o[name] = [v[0], v[1] * m, v[2] * m];
  }
  return o;
}
export function over(base, pose, k) {
  const out = { ...base };
  for (const ch in pose) {
    const b = base[ch], v = pose[ch];
    if (Array.isArray(v)) out[ch] = v.map((x, i) => { const a = at(base, ch, i); return a + (x - a) * k; });
    else { const a = typeof b === 'number' ? b : 0; out[ch] = a + (v - a) * k; }
  }
  return out;
}

// ---------- molas ----------
// spec: { canal: [frequência, amortecimento] }: frequência alta = junta rápida
export function createSprings(spec, def = [20, 0.8]) {
  const S = {};
  function follow(pose, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (const ch in pose) {
      const v = pose[ch], arr = Array.isArray(v) ? v : [v], s = S[ch] ||= { x: arr.slice(), v: arr.map(() => 0) }, [w, z] = spec[ch] || def;
      for (let i = 0; i < arr.length; i++) for (let k = 0; k < n; k++) { s.v[i] = (s.v[i] + (arr[i] - s.x[i]) * w * w * h) / (1 + 2 * z * w * h + w * w * h * h); s.x[i] += s.v[i] * h; }
      pose[ch] = Array.isArray(v) ? s.x.slice() : s.x[0];
    }
    return pose;
  }
  return { follow, kick(ch, i, v) { if (S[ch]) S[ch].v[i] += v; } };
}

// ---------- passos ----------
// home: onde cada pé fica parado (m do modelo). Devolve { L:[x,y,z], R:[...], stance, stride, on } em medidas do modelo.
export function createGait({ x = 1.9, z = 0.15 } = {}) {
  const f = { L: null, R: null }, V = new THREE.Vector3(), out = { L: [-x, 0, z], R: [x, 0, z], sway: 0, bob: 0, stride: 0 }, steps = [];
  let last = 'L', air = false;
  const home = (st, s, side, o) => { const c = Math.cos(st.facing), n = Math.sin(st.facing), lx = (side === 'L' ? -x : x) * s, lz = z * s; return o.set(st.pos.x + c * lx + n * lz, 0, st.pos.z - n * lx + c * lz); };
  function reset(st, s) { for (const k of ['L', 'R']) { home(st, s, k, V); f[k] = { x: V.x, z: V.z, y: terrainHeight(V.x, V.z), yaw: st.facing, on: false, t: 0, dur: 1, lift: 0, fx: 0, fz: 0, fy: 0, fyaw: 0, h: 0 }; } }
  function update(st, s, dt) {
    steps.length = 0;
    if (!f.L || Math.hypot(f.L.x - st.pos.x, f.L.z - st.pos.z) > 14 * s) reset(st, s);
    const flying = (st.air || 0) > 0.4; if (flying || air) { reset(st, s); if (air && !flying) steps.push({ x: st.pos.x, z: st.pos.z, k: 1.6 }); } air = flying;
    const vx = st.vel.x / s, vz = st.vel.z / s, v = Math.hypot(vx, vz), dur = clamp(0.6 - 0.026 * v, 0.23, 0.6);
    for (const k of ['L', 'R']) {
      const q = f[k]; if (!q.on) continue;
      q.t += dt; const u = Math.min(1, q.t / q.dur), e = u * u * (3 - 2 * u); home(st, s, k, V);
      const lead = Math.max(0, q.dur - q.t) + q.dur * 0.55, tx = V.x + vx * s * lead, tz = V.z + vz * s * lead; // o destino acompanha o corpo até o pé cair
      q.x = q.fx + (tx - q.fx) * e; q.z = q.fz + (tz - q.fz) * e; q.yaw = q.fyaw + wrap(st.facing - q.fyaw) * e; q.y = q.fy + (terrainHeight(tx, tz) - q.fy) * e; q.h = Math.sin(Math.PI * u ** 0.85) * q.lift;
      if (u >= 1) { q.on = false; q.h = 0; q.y = terrainHeight(q.x, q.z); last = k; steps.push({ x: q.x, z: q.z, k: clamp(0.45 + v * 0.06, 0.45, 1.3) }); }
    }
    let best = null, bd = 0;
    for (const k of ['L', 'R']) { const q = f[k]; if (q.on) continue; home(st, s, k, V); let d = Math.hypot(V.x + vx * s * dur * 0.35 - q.x, V.z + vz * s * dur * 0.35 - q.z) / s + Math.abs(wrap(st.facing - q.yaw)) * 1.1; if (k !== last) d += 0.25 + v * 0.08; if (d > bd) { bd = d; best = k; } }
    const other = best && f[best === 'L' ? 'R' : 'L'];
    if (best && bd > 0.55 + v * 0.05 && (!other.on || (v > 7 && other.t / other.dur > 0.72))) { const q = f[best]; Object.assign(q, { on: true, t: 0, dur, lift: 0.55 + Math.min(1.5, v * 0.1), fx: q.x, fz: q.z, fy: q.y, fyaw: q.yaw }); }
    const c = Math.cos(st.facing), n = Math.sin(st.facing); let sway = 0, bob = 0;
    for (const k of ['L', 'R']) {
      const q = f[k], dx = (q.x - st.pos.x) / s, dz = (q.z - st.pos.z) / s, o = out[k];
      o[0] = c * dx - n * dz; o[1] = flying ? 0 : (q.y - st.pos.y) / s + q.h; o[2] = n * dx + c * dz;
      if (q.on) { const w = Math.sin(Math.PI * Math.min(1, q.t / q.dur)); sway += (k === 'L' ? 1 : -1) * w; bob += w; }
    }
    out.sway = sway; out.bob = bob; out.stride = clamp((out.R[2] - out.L[2]) / 3, -1, 1); out.yawL = wrap((f.L.yaw) - st.facing); out.yawR = wrap(f.R.yaw - st.facing); out.v = v; out.flying = flying;
    return out;
  }
  return { update, steps, out };
}

// ---------- perna ----------
// d = tornozelo − quadril (no espaço do quadril), a/b = coxa/canela, off = ângulo da canela no modelo
export function solveLeg(d, a, b, off, legs, side, hipsRot, yaw = 0, toe = 0) {
  const L = clamp(d.length(), Math.abs(a - b) + 0.3, a + b - 0.02), th = Math.acos(clamp((L * L - a * a - b * b) / (2 * a * b), -1, 1)), al = Math.atan2(b * Math.sin(th), a + b * Math.cos(th));
  const leg = legs['leg' + side], knee = legs['knee' + side], foot = legs['foot' + side], z = Math.asin(clamp(d.x / Math.max(L, d.length()), -1, 1));
  leg.rotation.set(Math.atan2(-d.z, -d.y) - al, 0, z);
  knee.rotation.set(th + off, 0, 0);
  foot.rotation.set(-(leg.rotation.x + knee.rotation.x) - hipsRot.x + toe, yaw - hipsRot.y, -z - hipsRot.z);
}
