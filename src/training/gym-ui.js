import { GYM, MACHINES, machine, nearMachine, unlocked, waveCost, waveMini, waveTrain, waveXp, trainNeed } from './gym.js';
import { DUEL_NAME, nearDuel } from './duel.js';
import { SPOTS } from '../world/dojo.js';

// ---------------------------------------------------------------------------
// Tela do treino (só navegador): aviso perto do aparelho, os desafios de cada onda, o fôlego e o resumo.
//   const gym = createGymUI({ player, getState, G, actions, canAct, toast, shake })
//     actions: start(id) → false se não pode · wave(n, acerto) · stop() · duel() (pedir a luta)
//   gym.update(dt)     gym.busy (treinando: o jogo não lê as teclas)     gym.session { m, wave, k } (para o desenho)
//   gym.duelState({ on, win })     gym.gain('res' | 'agi', pontos, valor)
// Desafios (cada um devolve o acerto de 0 a 1): ritmo, segurar, equilibrio, sequencia.
// ---------------------------------------------------------------------------
const css = `
#gym-tip { position: fixed; left: 50%; bottom: 132px; transform: translateX(-50%); z-index: 6; display: none; padding: 8px 16px; border-radius: 14px; background: rgba(16,18,24,.82); color: #eef2f8; font: 14px "Segoe UI", system-ui, sans-serif; border: 1px solid rgba(255,255,255,.14); text-align: center; }
#gym-tip kbd { background: #e9eef6; color: #14161c; border-radius: 4px; padding: 1px 7px; font-weight: 700; margin-right: 6px; } #gym-tip small { display: block; opacity: .72; margin-top: 3px; } #gym-tip.lock { color: #ffcf9a; }
#gym { position: fixed; left: 50%; bottom: 70px; transform: translateX(-50%); z-index: 20; display: none; width: 420px; padding: 14px 18px 12px; border-radius: 16px; color: #f3f6fb; font: 500 13px "Segoe UI", system-ui, sans-serif;
  background: linear-gradient(180deg, rgba(20,23,31,.94), rgba(11,13,18,.94)); border: 1px solid rgba(255,255,255,.16); box-shadow: 0 18px 50px rgba(0,0,0,.5); }
#gym h4 { margin: 0; font: 700 15px "Segoe UI", system-ui, sans-serif; display: flex; justify-content: space-between; } #gym h4 span { opacity: .7; font-weight: 600; }
#gym .bar { height: 10px; border-radius: 6px; background: rgba(255,255,255,.1); overflow: hidden; margin: 8px 0 4px; } #gym .bar i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, #ff6a4a, #ffd35a 45%, #7fe08a); background-size: 420px 100%; }
#gym canvas { display: block; width: 100%; height: 130px; } #gym p { margin: 4px 0 0; text-align: center; opacity: .8; } #gym p kbd { background: rgba(255,255,255,.14); border-radius: 4px; padding: 0 6px; }
#gym-end { position: fixed; left: 50%; top: 24%; transform: translate(-50%, -8px); z-index: 20; opacity: 0; pointer-events: none; transition: opacity .3s, transform .3s; text-align: center; padding: 14px 26px; border-radius: 16px; background: rgba(14,16,22,.86); border: 1px solid rgba(255,255,255,.16); color: #f3f6fb; font: 600 14px "Segoe UI", system-ui, sans-serif; }
#gym-end.on { opacity: 1; transform: translate(-50%, 0); } #gym-end b { display: block; font-size: 22px; margin-bottom: 4px; } #gym-end em { font-style: normal; color: #9fe6ab; }`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- desafios ----------
const TAU = Math.PI * 2;
const MINI = {
  ritmo(n) { // anel fechando: Espaço quando encostar no círculo
    const gap = Math.max(0.82, 1.5 - n * 0.05), S = { t: 0, hit: [], fx: 0, last: 0 };
    return { tick(dt) { S.t += dt; S.fx = Math.max(0, S.fx - dt * 3); const k = Math.floor(S.t / gap); while (S.hit.length < k) S.hit.push(0); },
      key(c) { if (c !== 'Space') return; const k = Math.floor(S.t / gap), u = (S.t % gap) / gap, q = clamp(1.25 - Math.abs(u - 0.86) * 5.2, 0, 1); if (S.hit.length > k) return; S.hit[k] = q; S.last = q; S.fx = 1; },
      get q() { return S.hit.length ? S.hit.reduce((a, b) => a + b, 0) / S.hit.length : 1; },
      draw(x, w, h, col) { const u = (S.t % gap) / gap, cx = w / 2, cy = h / 2, r = 26; x.lineWidth = 5; x.strokeStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke();
        const done = S.hit.length > Math.floor(S.t / gap); if (!done) { x.lineWidth = 4; x.strokeStyle = col; x.beginPath(); x.arc(cx, cy, r + Math.max(0, (0.86 - u) * 70), 0, TAU); x.stroke(); }
        if (S.fx > 0) { x.globalAlpha = S.fx; x.fillStyle = S.last > 0.6 ? '#8ff0a0' : S.last > 0.2 ? '#ffd35a' : '#ff7a6a'; x.beginPath(); x.arc(cx, cy, r + (1 - S.fx) * 26, 0, TAU); x.fill(); x.globalAlpha = 1; } } };
  },
  segurar(n) { // força na faixa verde
    const S = { v: 0.4, dv: 0, t: 0, ok: 0, z: 0.5, seed: Math.random() * 9 }, half = Math.max(0.085, 0.17 - n * 0.008);
    return { tick(dt, down) { S.t += dt; S.dv += ((down ? 1.9 : -1.7) - S.dv * 1.6) * dt; S.v += S.dv * dt; if (S.v < 0 || S.v > 1) { S.v = clamp(S.v, 0, 1); S.dv *= -0.2; } S.z = 0.5 + Math.sin(S.t * (0.7 + n * 0.05) + S.seed) * 0.24 + Math.sin(S.t * 1.7 + S.seed) * 0.08; if (Math.abs(S.v - S.z) < half) S.ok += dt; },
      key() {}, get q() { return S.t > 0 ? S.ok / S.t : 1; },
      draw(x, w, h, col) { const X = 30, W = w - 60, y = h / 2 - 13; x.fillStyle = 'rgba(255,255,255,.1)'; x.beginPath(); x.roundRect(X, y, W, 26, 13); x.fill(); const good = Math.abs(S.v - S.z) < half; x.fillStyle = good ? 'rgba(120,235,140,.75)' : 'rgba(120,235,140,.35)'; x.beginPath(); x.roundRect(X + (S.z - half) * W, y, half * 2 * W, 26, 10); x.fill(); x.fillStyle = good ? '#fff' : col; x.beginPath(); x.roundRect(X + S.v * W - 4, y - 9, 8, 44, 4); x.fill(); } };
  },
  equilibrio(n) { // pêndulo ao contrário
    const S = { a: 0.05, v: 0, t: 0, ok: 0, l: false, r: false, seed: Math.random() * 9 };
    return { tick(dt, d, L, R) { S.t += dt; const push = (R ? 1 : 0) - (L ? 1 : 0); S.v += (S.a * (2.2 + n * 0.12) + Math.sin(S.t * 1.9 + S.seed) * (0.7 + n * 0.09) + push * 5.2 - S.v * 1.2) * dt; S.a += S.v * dt; if (Math.abs(S.a) > 1) { S.a = Math.sign(S.a); S.v *= -0.35; } if (Math.abs(S.a) < 0.34) S.ok += dt; },
      key() {}, get q() { return S.t > 0 ? S.ok / S.t : 1; },
      draw(x, w, h, col) { const cx = w / 2, cy = h - 16, R = h - 34, a = S.a * 0.95; x.fillStyle = 'rgba(120,235,140,.22)'; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, -Math.PI / 2 - 0.33, -Math.PI / 2 + 0.33); x.fill(); x.strokeStyle = Math.abs(S.a) < 0.34 ? '#fff' : col; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R); x.stroke(); x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(cx + Math.sin(a) * R, cy - Math.cos(a) * R, 10, 0, TAU); x.fill(); } };
  },
  sequencia(n) { // teclas em ordem, uma de cada vez
    const K = ['KeyW', 'KeyA', 'KeyS', 'KeyD'], gap = Math.max(0.5, 0.98 - n * 0.04), S = { t: 0, i: 0, ok: 0, tot: 0, list: [], fx: 0, good: true };
    for (let i = 0; i < 40; i++) S.list.push(K[Math.floor(Math.random() * 4)]);
    const next = (g) => { S.tot++; if (g) S.ok++; S.good = g; S.fx = 1; S.i++; S.t = 0; };
    return { tick(dt) { S.t += dt; S.fx = Math.max(0, S.fx - dt * 4); if (S.t > gap) next(false); }, key(c) { if (K.includes(c) && S.t > 0.06) next(c === S.list[S.i]); },
      get q() { return S.tot ? S.ok / S.tot : 1; },
      draw(x, w, h, col) { x.textAlign = 'center'; x.textBaseline = 'middle'; for (let j = 0; j < 5; j++) { const s = j ? 38 : 56, X = 74 + (j ? 34 + j * 56 : 0), y = h / 2; x.fillStyle = j ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.92)'; x.beginPath(); x.roundRect(X - s / 2, y - s / 2, s, s, 9); x.fill(); x.fillStyle = j ? 'rgba(255,255,255,.55)' : '#14161c'; x.font = `800 ${j ? 17 : 27}px "Segoe UI", sans-serif`; x.fillText(S.list[S.i + j].slice(3), X, y + 1); }
        x.strokeStyle = col; x.lineWidth = 4; x.beginPath(); x.roundRect(74 - 33, h / 2 - 33, 66, 66, 12); x.globalAlpha = 1 - S.t / gap; x.stroke(); x.globalAlpha = 1; if (S.fx > 0) { x.globalAlpha = S.fx * 0.5; x.fillStyle = S.good ? '#8ff0a0' : '#ff7a6a'; x.beginPath(); x.roundRect(74 - 33, h / 2 - 33, 66, 66, 12); x.fill(); x.globalAlpha = 1; } } };
  },
};

export function createGymUI({ player, getState, G = GYM, actions, canAct = () => true, shake = () => {}, isDuelBusy = () => false }) {
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const tip = document.createElement('div'); tip.id = 'gym-tip'; const box = document.createElement('div'); box.id = 'gym'; const fin = document.createElement('div'); fin.id = 'gym-end'; document.body.append(tip, box, fin);
  box.innerHTML = '<h4><b></b><span></span></h4><div class="bar"><i></i></div><canvas width="840" height="260"></canvas><p class="k"></p>';
  const [name, wv] = [box.querySelector('h4 b'), box.querySelector('h4 span')], breathEl = box.querySelector('.bar i'), cv = box.querySelector('canvas'), cx = cv.getContext('2d'), help = box.querySelector('.k');
  let near = null, duel = false, S = null, rest = 0, finT = 0, duelOn = false, tipKey = '';
  const down = new Set();
  const finish = (title, text, s = 4.5) => { fin.innerHTML = `<b>${title}</b>${text}`; fin.classList.add('on'); finT = s; };

  function start() {
    const m = near; if (!m || S || rest > 0 || !unlocked(m, getState())) return;
    if (actions.start(m.id) === false) return;
    const spot = SPOTS[m.id]; S = { m, wave: 1, t: -1.2, breath: G.breath, shown: G.breath, train: 0, xp: 0, mini: MINI[waveMini(m, 1)](1), k: 0, points: 0 };
    down.clear(); player.position.x = spot.x; player.position.z = spot.z; player.velocity.set(0, 0, 0); player.facing = spot.facing;
    // corpo firme: joelhos dobrados, braços na frente, tremendo conforme o fôlego acaba
    player.playAction({ dur: 1e9, lockMove: true, gym: true, pose(M, t) { const k = Math.min(1, t * 4), f = S ? 1 - S.shown / G.breath : 0, w = Math.sin(t * 31) * 0.03 * (0.3 + f) + (S?.k || 0) * 0.12;
      M.torso.rotation.x = (0.16 + w + f * 0.18) * k; M.armL.rotation.x = (-1.15 + w) * k; M.armR.rotation.x = (-1.15 - w) * k; M.armL.rotation.z = -0.35 * k; M.armR.rotation.z = 0.35 * k; M.legL.rotation.x = -0.4 * k; M.legR.rotation.x = 0.3 * k;
      const W = M.want; if (W) { W.elbowL = W.elbowR = 1.75; W.kneeL = 0.75; W.kneeR = 0.75; W.lockE = 1; } M.head.rotation.x = (0.1 + f * 0.25) * k; } });
    box.style.display = 'block'; tip.style.display = 'none'; tipKey = '-'; show();
  }
  function show() { name.textContent = S.m.name; wv.textContent = `Onda ${S.wave} de ${G.waves}`; const mi = waveMini(S.m, S.wave); help.innerHTML = { ritmo: '<kbd>Espaço</kbd> quando o anel encostar no círculo', segurar: 'Segure e solte <kbd>Espaço</kbd> para ficar na faixa verde', equilibrio: '<kbd>A</kbd> e <kbd>D</kbd> para manter no centro', sequencia: 'Aperte as teclas na ordem' }[mi] + ' · <kbd>E</kbd> parar'; }
  function stop(why) {
    if (!S) return; const s = S; S = null; rest = G.rest; box.style.display = 'none'; if (player.action?.gym) player.action = null; actions.stop();
    const n = why === 'fim' ? G.waves : s.wave - 1;
    finish(why === 'fim' ? 'Aguentou tudo!' : why === 'folego' ? 'Sem fôlego' : 'Treino encerrado', n > 0 ? `${n} onda${n > 1 ? 's' : ''} · <em>+${Math.round(s.train)} de treino</em> · +${s.xp} XP` : 'Nenhuma onda completa. Tente de novo!');
  }
  addEventListener('keydown', (e) => {
    if (S) {
      if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return; if (e.code === 'KeyE' || e.code === 'Escape') { stop('sair'); return; } down.add(e.code); if (S.t > 0) S.mini.key(e.code); }
      return;
    }
    if (e.code !== 'KeyE' || e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || !canAct()) return;
    if (near) { e.stopImmediatePropagation(); start(); } else if (duel && !duelOn) { e.stopImmediatePropagation(); actions.duel(); }
  }, true);
  addEventListener('keyup', (e) => down.delete(e.code), true);

  return {
    get busy() { return !!S; }, get session() { return S; }, get near() { return near || duel; }, stop,
    duelState(ev) { duelOn = !!ev.on; if (ev.on) finish('Prepare-se!', `${DUEL_NAME}: "Mostre a sua velocidade."`, 1.8); else finish(ev.win ? 'Vitória!' : 'Fim da luta', ev.win ? `${DUEL_NAME}: "Rápido. Volte quando quiser mais."` : `${DUEL_NAME}: "Desvie antes de bater. De novo, quando estiver pronto."`); },
    gain(id, n, v) { if (n > 0) finish(`+${n} ${id === 'res' ? 'Resistência' : 'Agilidade'}`, `Agora: ${v}`, 3); },
    update(dt) {
      rest = Math.max(0, rest - dt); if (finT > 0 && (finT -= dt) <= 0) fin.classList.remove('on');
      const p = player.position, s0 = getState();
      if (S) {
        if (!player.action?.gym || !s0) { stop('sair'); return; }
        S.t += dt; S.k = Math.max(0, S.k - dt * 2.5); S.shown += (S.breath - S.shown) * (1 - Math.exp(-7 * dt));
        if (S.t > 0) S.mini.tick(dt, down.has('Space'), down.has('KeyA'), down.has('KeyD'));
        const live = S.t > 0 ? waveCost(S.m, S.wave, S.mini.q, s0.attrs.res, G) * clamp(S.t / G.waveTime, 0, 1) : 0;
        const now = S.breath - live; breathEl.style.width = clamp(S.shown - live, 0, 100) / G.breath * 100 + '%';
        cx.setTransform(2, 0, 0, 2, 0, 0); cx.clearRect(0, 0, 420, 130);
        if (S.t <= 0) { cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = '800 26px "Segoe UI", sans-serif'; cx.fillText(S.wave === 1 && S.t < -0.5 ? 'Firme...' : 'Onda ' + S.wave, 210, 65); } else S.mini.draw(cx, 420, 130, S.m.color);
        if (now <= 0) { S.k = 1; shake(0.5); stop('folego'); return; }
        if (S.t >= G.waveTime) {
          const q = S.mini.q, n = S.wave; S.breath = now; S.train += waveTrain(S.m, n, q, G); S.xp += waveXp(S.m, n, G); S.k = 1; shake(0.25); actions.wave(n, q);
          if (n >= G.waves) { stop('fim'); return; }
          S.wave++; S.t = -0.35; S.mini = MINI[waveMini(S.m, S.wave)](S.wave); show();
        }
        return;
      }
      const ok = G.enabled && canAct() && p.y < -1; near = ok ? nearMachine(p, G.range) : null; duel = ok && !near && !duelOn && !isDuelBusy() && nearDuel(p);
      const key = near ? near.id + s0.attrs.res + '|' + Math.round(s0.train?.res || 0) + (rest > 0) : duel ? 'd' + s0.attrs.agi + Math.round(s0.train?.agi || 0) : '';
      if (key !== tipKey) {
        tipKey = key; tip.style.display = key ? 'block' : 'none'; tip.className = '';
        const need = (id) => `${Math.floor(s0.train?.[id] || 0)} de ${trainNeed(s0, id, G)} para o próximo ponto`;
        if (near && !unlocked(near, s0)) { tip.className = 'lock'; tip.innerHTML = `🔒 ${near.name}<small>Libera com Resistência ${near.need} (você tem ${s0.attrs.res})</small>`; }
        else if (near) tip.innerHTML = `<kbd>E</kbd>${near.name}<small>${near.text}<br>Resistência ${s0.attrs.res} · ${need('res')}</small>`;
        else if (duel) tip.innerHTML = `<kbd>E</kbd>Lutar com ${DUEL_NAME}<small>Treina Agilidade e um pouco de Resistência<br>Agilidade ${s0.attrs.agi} · ${need('agi')}</small>`;
      }
    },
  };
}
export { MACHINES };
