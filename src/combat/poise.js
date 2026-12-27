// ---------------------------------------------------------------------------
// Barra de resistência (jogador e NPCs inimigos; o mesmo código roda no servidor).
//
// Enquanto a barra aguenta, os golpes tiram vida mas NÃO atordoam nem empurram: dá para continuar atacando.
// Cada golpe desgasta a barra: dano do golpe × (pesado: poiseHeavy) × Força de quem bate.
// Quebrou: por poiseBreakTime segundos os golpes atordoam normalmente; depois ela volta (poiseBack).
//
// Atributos (pontos): life.attrs() → { str, res, tech (combat/duel.js), base?, heavy?, delay?, rate?, open?, back? }  NPCs
//                     life.pts = { str, res, tech }  jogador (progress.js)
//   res  aumenta a barra (poisePerRes por ponto) e encurta o atordoamento (stunPerRes, até stunResMax)
//   str  desgasta mais a barra dos outros (poisePerStr por ponto)
// Quem não tem atributos (aldeões, animais) não tem barra.
//
//   poise.hit(vida, dano, vidaDeQuemBateu, { heavy }) → 'held' aguentou · 'broke' quebrou agora · 'open' sem barra
//   poise.stun(vida)  multiplicador do atordoamento   ·   poise.frac(vida)  0..1, -1 = quebrada, null = sem barra
//   poise.tick(dt)    volta com o tempo (só quem tem autoridade)   ·   poise.fill(vida)   cheia de novo
// ---------------------------------------------------------------------------
export const POISE_DEFAULTS = {
  poise: true,
  poiseBase: 25,        // barra do jogador sem nenhum ponto em Resistência
  poiseNpcBase: 10,     // barra dos inimigos sem nenhum ponto
  poisePerRes: 4,       // + por ponto de Resistência
  poisePerStr: 0.04,    // cada ponto de Força desgasta +4% a barra dos outros
  poiseHeavy: 1.5,      // golpe pesado desgasta mais (x)
  poisePower: 0.3,      // poderes: fração do dano que desgasta a barra
  poiseBreakTime: 5,    // quebrada: segundos levando golpes normalmente
  poiseBack: 0.6,       // depois volta com esta fração cheia
  poiseDelay: 4,        // sem apanhar por este tempo (s) começa a encher
  poiseRegen: 0.25,     // fração da barra que enche por segundo
  stunPerRes: 0.012,    // cada ponto de Resistência: -1,2% de tempo atordoado
  stunResMax: 0.6,      // no máximo -60%
};

export const attrsOf = (life) => life?.attrs?.() || life?.pts || null;

export function createPoise({ settings: S, health, events = null, authority = true }) {
  const max = (life) => { const a = attrsOf(life); return a ? Math.max(1, (a.base ?? (life.kind === 'player' || life.kind === 'rplayer' ? S.poiseBase : S.poiseNpcBase)) + (a.res || 0) * S.poisePerRes) : 0; };
  const str = (life) => 1 + Math.max(0, attrsOf(life)?.str || 0) * S.poisePerStr;
  function hit(life, amount, by = null, { heavy = false } = {}) {
    const a = attrsOf(life);
    if (!authority || !S.poise || !a || !life.alive || life.safe) return 'open';
    if (life.poiseOpen > 0) return 'open';
    const M = max(life);
    life.poise = Math.min(life.poise ?? M, M) - Math.max(0, amount) * (heavy ? a.heavy ?? S.poiseHeavy : 1) * str(by);
    life.poiseT = 0;
    if (life.poise > 0) return 'held';
    life.poise = 0;
    life.poiseOpen = Math.max(0.05, a.open ?? S.poiseBreakTime);
    life.onPoiseBreak?.();
    events?.emit('poiseBreak', life, by);
    return 'broke';
  }
  function fill(life) { life.poise = max(life); life.poiseOpen = 0; }
  function tick(dt) {
    if (!authority) return;
    for (const e of health.entities) {
      const a = attrsOf(e);
      if (!a) continue;
      const M = max(e);
      if (!e.alive) { e.poise = M; e.poiseOpen = 0; continue; }
      if (e.poiseOpen > 0) { e.poiseOpen -= dt; if (e.poiseOpen <= 0) { e.poiseOpen = 0; e.poise = M * (a.back ?? S.poiseBack); e.poiseT = S.poiseDelay; } continue; }
      if (e.poise === undefined || e.poise > M) e.poise = M;
      if (e.poise >= M) continue;
      e.poiseT = (e.poiseT || 0) + dt;
      if (e.poiseT > (a.delay ?? S.poiseDelay)) e.poise = Math.min(M, e.poise + (a.rate ?? M * S.poiseRegen) * dt);
    }
  }
  // no navegador do multiplayer o valor vem do servidor (life.pf)
  function frac(life) {
    if (!S.poise) return null;
    if (!authority) return life.pf ?? null;
    if (!attrsOf(life)) return null;
    return life.poiseOpen > 0 ? -1 : Math.max(0, Math.min(1, (life.poise ?? max(life)) / max(life)));
  }
  const stun = (life) => (S.poise ? 1 - Math.min(S.stunResMax, Math.max(0, attrsOf(life)?.res || 0) * S.stunPerRes) : 1);
  return { settings: S, max, str, hit, fill, tick, frac, stun };
}
// número que vai na foto da rede (undefined = sem barra)
export const packPoise = (health, life) => { const f = health.poise?.frac(life); return f == null ? undefined : +f.toFixed(2); };
