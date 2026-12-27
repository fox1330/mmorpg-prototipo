// ---------------------------------------------------------------------------
// Protocolo do multiplayer (compartilhado entre navegador e servidor).
// Mensagens em JSON pelo WebSocket em /ws. Campo t = tipo.
//
// Navegador → servidor
//   hello    { name, admin? }                 apresenta-se (admin = senha de administrador)
//   list     {}                               pede a lista de salas
//   create   { room, password? }              cria uma sala e entra como host
//   join     { id, password? }                entra numa sala
//   leave    {}
//   in       { s, dt, f, r, run, jump, fly, up, down, yaw }   input de um quadro (s = número)
//   cmd      { s, c }                         comando antes do input s. c.t = light | heavy | dodge | weapon | lock
//                                             | cast { id, aim, dir } (poder) | talk { i, on } (conversa com aldeão)
//   set      { patches }                      mudança de configuração (só host/admin)
//   settings { all }                          estado inicial das configurações (host, ao criar)
//   admin    { a }                            botões do painel: bringDummy | bringWolf | rebuild | respawnNpcs
//   ping     { c }
//
// Servidor → navegador
//   welcome  { you }                          id e papel (admin?)
//   rooms    { list: [{ id, name, players, locked, host }] }
//   joined   { room, you: { id, role }, settings, spawn, players }
//   left     {}
//   error    { msg }
//   snap     { tm, ack, e: [estado...], w, an, np, hs, ch, env }   foto do mundo (ack = último input seu processado)
//              w lobisomem · an animais · np aldeões · hs vida das casas · ch vida das criaturas · env hora/vento
//   ev       { l: [evento...] }               hit, slam, die, rev, cast (poder), wolf (mordida), join, leave, host
//   set      { patches, from }                configuração mudou
//   role     { role }                         seu papel mudou (ex.: virou host)
//   pong     { c, s }
// ---------------------------------------------------------------------------

export const TICK_HZ = 30;          // passos de simulação do servidor por segundo
export const SNAP_HZ = 20;          // fotos do mundo por segundo
export const INTERP_DELAY = 0.1;    // atraso de interpolação dos outros (s)
export const MAX_INPUT_DT = 0.1;    // maior passo aceito de um input
export const ROLES = { host: 'host', admin: 'admin', player: 'player' };
export const canEdit = (role) => role === 'host' || role === 'admin';

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

// Estado de rede de um personagem com lutador e vida.
//   id, k (tipo: 'p' jogador, 'd' boneco), n (nome)
//   x y z, f (direção), vx vy vz, g (no chão), fl (voando)
//   hp, mh (vida máx), al (vivo), dm (como morreu)
//   w (arma), st (estado do golpe), mv (golpe), mt (tempo do golpe), tg (alvo travado: id)
//   a (ação/animação atual: [clip, t, dur] ou null), sk (acertos seguidos), cb (combo)
export function packCharacter(id, kind, name, ch, fighter, life) {
  const a = ch.action, pf = fighter?.poise?.();
  return {
    id, k: kind, n: name,
    x: r3(ch.position.x), y: r3(ch.position.y), z: r3(ch.position.z), f: r3(ch.facing),
    vx: r2(ch.velocity.x), vy: r2(ch.velocity.y), vz: r2(ch.velocity.z),
    g: ch.grounded ? 1 : 0, fl: ch.flying ? 1 : 0,
    hp: r2(life.hp), mh: r2(life.maxHp), al: life.alive ? 1 : 0, dm: life.deathMode || null,
    ...(life.maxEssence ? { es: r2(life.essence), em: r2(life.maxEssence) } : {}), // essência (poderes)
    ...(pf != null ? { pf: +pf.toFixed(2) } : {}), // barra de resistência: 0..1, -1 = quebrada (combat/poise.js)
    ...(life.level ? { lv: life.level } : {}), // level (progress.js)
    w: fighter ? fighter.weapons.id : null,
    st: fighter ? fighter.state : null, mv: fighter?.moveId || null, mt: fighter ? r3(fighter.moveT) : 0,
    tg: fighter?.target?.netId ?? null,
    a: a && a.clip ? [a.clip, r3(a.t), r3(a.dur), r3(a.blendIn ?? 0.08), r3(a.blendOut ?? 0.18)] : null,
    sk: fighter ? fighter.hitStreak : 0, cb: fighter ? fighter.combo : 0,
    cw: fighter ? r2(fighter.combatT) : 99,
  };
}

// input vazio
export const NO_INPUT = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
export function packInput(s, dt, input, yaw) {
  return { t: 'in', s, dt: r3(dt), f: input.forward, r: input.right, run: input.run ? 1 : 0, jump: input.jump ? 1 : 0, jh: input.jumpHeld ? 1 : 0, jc: input.chargeJump ? 1 : 0,
    fly: input.flyToggle ? 1 : 0, up: input.up || 0, down: input.down || 0, yaw: r3(yaw), ap: r3(input.aim || 0) };
}
export function unpackInput(m) {
  const c = (v) => Math.max(-1, Math.min(1, +v || 0));
  return {
    input: { forward: c(m.f), right: c(m.r), run: !!m.run, jump: !!m.jump, jumpHeld: !!m.jh, chargeJump: !!m.jc, flyToggle: !!m.fly, up: c(m.up), down: c(m.down), aim: Math.max(-1.6, Math.min(1.6, +m.ap || 0)) },
    yaw: +m.yaw || 0,
    dt: Math.max(0, Math.min(MAX_INPUT_DT, +m.dt || 0)),
    s: m.s | 0,
  };
}
