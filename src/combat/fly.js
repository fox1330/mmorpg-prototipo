import { resolve } from '../collision.js';

// ---------------------------------------------------------------------------
// Voo de quem foi arremessado (aldeões, criaturas, animais). O jogador e o boneco usam player.js,
// que chama as mesmas funções de "atravessar destruindo" daqui.
//
//   flyMove(b, dt, colisores, { radius, crash, ignore })
//     b = { pos: {x,y,z}, vel: {x,y,z} }  (a gravidade já vem aplicada em vel.y por quem chama)
//     crash = { t, min, fn(info) }         arremesso ainda valendo: bater forte = impacto (fighter.js)
//     devolve { landed, floor }            landed: chegou no chão (pos.y já encaixado em floor)
//   - anda em passos menores que o corpo: rápido demais não atravessa parede fina sem bater;
//   - colide com altura (passa por cima do que é baixo, para no que é alto);
//   - bateu forte numa parede: impacto e para; forte o bastante contra algo do mapa que quebra:
//     atravessa cavando (src/map/carve.js), perdendo velocidade a cada metro de parede.
// ---------------------------------------------------------------------------

// ---------- atravessar destruindo (compartilhado com player.js) ----------
// raio do túnel: cresce com a velocidade (bem rápido = buraco maior)
function plowR(S, v) { return S.plowRadius * Math.min(2, Math.max(1, 1 + (v - S.breakSpeed) / 120)); }
// começou a atravessar: cratera de entrada maior que o túnel (o impacto aparece na parede)
export function plowStart(cv, pos, vel = null, mid = 0.9) {
  const p = { cv, t: 0, time: 0, mul: 1, x: pos.x, y: pos.y, z: pos.z };
  if (vel) {
    const v = Math.hypot(vel.x, vel.y, vel.z), r = plowR(cv.settings, v) * 1.5;
    const l = Math.max(v, 1e-3), back = r * 0.35; // um pouco para trás: a cratera fica na face da parede
    cv.plowAt(pos.x - vel.x / l * back + vel.x / l * 0.5, pos.y + mid, pos.z - vel.z / l * back + vel.z / l * 0.5, r);
  }
  return p;
}
// cava em volta do corpo a cada ~0,7 m andados; devolve o fator de velocidade (1 = não perdeu nada)
export function plowStep(p, pos, vel, mid = 0.9) {
  const S = p.cv.settings, r = plowR(S, Math.hypot(vel.x, vel.y, vel.z));
  if (p.t > 0 && Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z) < r * 0.55) return 1;
  const vol = p.cv.plowAt(pos.x, pos.y + mid, pos.z, r);
  p.x = pos.x; p.y = pos.y; p.z = pos.z; p.t++;
  if (vol <= 0) return 1;
  // metros de parede atravessada ≈ volume quebrado / seção do túnel
  const v = Math.hypot(vel.x, vel.y, vel.z), lost = S.plowLoss * vol / (Math.PI * r * r);
  const k = v > 1e-3 ? Math.max(0, (v - lost) / v) : 0;
  vel.x *= k; vel.y *= k; vel.z *= k; p.mul *= k;
  return k;
}
// parou de atravessar: o túnel vira colisão agora (senão a caixa velha empurraria o corpo para fora)
export function plowEnd(p) { p?.cv.flush(); }
export function plowShouldEnd(p, vel, dt) {
  p.time += dt;
  return Math.hypot(vel.x, vel.y, vel.z) < p.cv.settings.plowStop || p.time > 4;
}

export function flyMove(b, dt, colliders, { radius = 0.4, crash = null, ignore = null, mid = 0.9 } = {}) {
  const pos = b.pos, vel = b.vel, cv = colliders._carver;
  if (crash && crash.t > 0) crash.t -= dt;
  const live = crash && crash.t > 0 ? crash : null;
  const fallSpeed = -vel.y;
  // empurrão de parede: tira a velocidade que entra nela; arremesso forte = impacto (ou atravessa)
  b._push ??= (n, c) => {
    const v = b.vel, vn = v.x * n.nx + v.z * n.nz;
    if (vn >= 0) return;
    if (b.plow && c.mapObj && b.plow.cv.breakable(c.mapObj)) return;
    const cr = b._crash;
    if (cr && cr.t > 0 && -vn >= cr.min) {
      const at = { kind: 'wall', speed: -vn, nx: n.nx, ny: 0, nz: n.nz, x: b.pos.x - n.nx * b._r, y: b.pos.y + b._mid, z: b.pos.z - n.nz * b._r };
      const cv2 = b._cv;
      if (!b.plow && c.mapObj && cv2?.canPlow(c.mapObj, -vn)) { b.plow = plowStart(cv2, b.pos, b.vel, b._mid); cr.fn?.({ ...at, plow: true }); return; }
      cr.t = 0;
      cr.fn?.({ ...at, destructible: !!(c.house && c.house.health > 0.15) });
      v.x = 0; v.z = 0; // bateu: para (cai reto)
      return;
    }
    v.x -= vn * n.nx; v.z -= vn * n.nz;
  };
  b._filter ??= (c) => !(b._ignore && b._ignore(c)) && !(b.plow && c.mapObj && b.plow.cv.breakable(c.mapObj));
  b._crash = live; b._cv = cv; b._r = radius; b._mid = mid; b._ignore = ignore;
  const info = (b._info ??= { c: null });

  const travel = Math.hypot(vel.x, vel.y, vel.z) * dt;
  const steps = travel > radius ? Math.min(24, Math.ceil(travel / radius)) : 1;
  let floor = 0, landed = false;
  for (let s = 0; s < steps; s++) {
    const prevY = pos.y;
    pos.x += vel.x * dt / steps; pos.y += vel.y * dt / steps; pos.z += vel.z * dt / steps;
    if (b.plow) plowStep(b.plow, pos, vel, mid);
    floor = resolve(colliders, pos, radius, { onPush: b._push, prevY, info, filter: b._filter });
    if (pos.y <= floor && vel.y <= 0) { landed = true; break; }
  }
  // caiu forte em cima de algo que quebra (telhado, laje): atravessa para baixo
  if (landed && live && !b.plow && info.c?.mapObj && cv?.canPlow(info.c.mapObj, fallSpeed)) {
    b.plow = plowStart(cv, pos, vel, mid);
    live.fn?.({ kind: 'ground', speed: fallSpeed, nx: 0, ny: 1, nz: 0, x: pos.x, y: floor, z: pos.z, plow: true });
    landed = false;
  } else if (landed) {
    pos.y = floor;
    if (b.plow) { plowEnd(b.plow); b.plow = null; }
    const sp = Math.hypot(vel.x, vel.z, Math.min(0, vel.y));
    if (live && sp >= live.min) { live.t = 0; live.fn?.({ kind: 'ground', speed: sp, nx: 0, ny: 1, nz: 0, x: pos.x, y: floor, z: pos.z }); }
  }
  if (b.plow && !landed && plowShouldEnd(b.plow, vel, dt)) { plowEnd(b.plow); b.plow = null; }
  return { landed, floor };
}
