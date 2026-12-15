import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Controles de combate do jogador: teclas → comandos do lutador, e alvo travado pela câmera.
//   createCombatControls({ core, fighter, keybinds, tpc, camera, health, getMoveInput, isBusy, ready, send })
// send(cmd): opcional. No multiplayer cada comando também vai para o servidor
//   cmd = { t: 'light' | 'heavy' | 'weapon' | 'parry' | 'grab' } | { t: 'dodge', x, z } | { t: 'lock', id }
// ---------------------------------------------------------------------------
const camFwd = new THREE.Vector3();

export function createCombatControls({ core, fighter, keybinds, tpc, camera, health, getMoveInput, isBusy = () => false, send = null, netId = (e) => e?.netId ?? null, lockSettings = { range: 30, switchOnDeath: true } }) {
  const settings = core.settings;
  const player = fighter;

  function candidates() {
    const p = player.character.position;
    camera.getWorldDirection(camFwd);
    const out = [];
    for (const e of health.entities) {
      if (e === player.life || !e.alive || !e.active()) continue;
      const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d > lockSettings.range) continue;
      // prioridade: quem está sob a mira (centro da tela, para onde a câmera olha), não para onde o corpo está virado;
      // a distância só desempata
      const ang = Math.acos(THREE.MathUtils.clamp((dx * camFwd.x + dz * camFwd.z) / (d * Math.hypot(camFwd.x, camFwd.z) || 1), -1, 1));
      out.push({ e, score: ang * 10 + d / lockSettings.range * 0.4, ang: Math.atan2(dx, dz) });
    }
    return out.sort((a, b) => a.score - b.score);
  }
  function setLock(e) {
    if (player.target === e) return;
    player.target = e;
    tpc.lock = e ? { pos: e.pos, get height() { return e.height; } } : null;
    if (e) core.events.emit('locked', e);
    send?.({ t: 'lock', id: e ? netId(e) : null });
  }
  function toggleLock() {
    if (player.target) { setLock(null); return; }
    const c = candidates();
    if (c.length) setLock(c[0].e);
  }
  // troca para o próximo alvo (em volta, no sentido horário)
  function nextTarget(dir = 1) {
    const c = candidates();
    if (!c.length) return;
    if (!player.target) { setLock(c[0].e); return; }
    const p = player.character.position, t = player.target;
    const base = Math.atan2(t.pos.x - p.x, t.pos.z - p.z);
    let best = null, bd = 1e9;
    for (const k of c) {
      if (k.e === t) continue;
      let da = (k.ang - base) * -dir;
      while (da <= 0) da += Math.PI * 2;
      if (da < bd) { bd = da; best = k.e; }
    }
    if (best) setLock(best);
  }

  keybinds.define('combat.light', { keys: ['Mouse0'], label: 'Ataque leve (combo)', group: 'Combate' });
  keybinds.define('combat.heavy', { keys: ['Mouse2'], label: 'Ataque pesado', group: 'Combate' });
  keybinds.define('combat.dodge', { keys: ['KeyC', 'AltLeft'], label: 'Esquivar (na direção que anda)', group: 'Combate', hint: 'sem direção = para trás' });
  keybinds.define('combat.lock', { keys: ['Mouse1', 'Tab'], label: 'Travar / soltar alvo', group: 'Combate' });
  keybinds.define('combat.next', { keys: ['KeyR'], label: 'Trocar de alvo (travado)', group: 'Combate' });
  keybinds.define('combat.weapon', { keys: ['KeyX'], label: 'Sacar / guardar espada', group: 'Combate' });
  keybinds.define('combat.parry', { keys: ['KeyV'], label: 'Aparar / defender', group: 'Combate', hint: 'apertar na hora do golpe: contra-ataca; segurar: defende' });
  keybinds.define('combat.grab', { keys: ['KeyG'], label: 'Agarrar / levantar pelo pescoço', group: 'Combate', hint: 'Shift + G = avanço rápido que agarra. Segurando: clique joga no chão (pelo pescoço: soca), botão direito arremessa, C solta' });
  keybinds.doc?.('Combate', 'Apanhando ou agarrado: escapar (gasta a recarga)', ['KeyC', 'AltLeft']);

  const mouseOk = (e) => !settings.requirePointerLock || !e || !(e instanceof MouseEvent) || document.pointerLockElement === keybinds.canvas;
  const ready = () => settings.enabled && !isBusy();
  const act = (cmd, run) => { if (run()) send?.(cmd); };

  keybinds.on('combat.light', (e) => { if (ready() && mouseOk(e)) act({ t: 'light' }, () => player.command('light') || true); });
  keybinds.on('combat.heavy', (e) => {
    if (!ready() || !mouseOk(e)) return;
    // segurando pela gola ou pelo pescoço: segurar o botão direito carrega a força do arremesso
    const g = player.grab;
    if (player.state === 'grab' && g && (g.phase === 'hold' || g.phase === 'lift')) {
      act({ t: 'heavyDown' }, () => player.startThrowCharge());
      return;
    }
    act({ t: 'heavy' }, () => player.command('heavy') || true);
  });
  keybinds.onUp('combat.heavy', (e) => {
    if (!player.throwCharge) return;
    const force = player.throwForceNow();
    act({ t: 'heavyUp', force }, () => player.releaseThrowCharge());
  });
  keybinds.on('combat.dodge', () => {
    if (!ready() || player.character.flying) return;
    const mi = getMoveInput();
    const yaw = tpc.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const x = fx * mi.forward + rx * mi.right, z = fz * mi.forward + rz * mi.right;
    act({ t: 'dodge', x, z }, () => player.dodge(x, z));
  });
  keybinds.on('combat.lock', () => { if (ready()) toggleLock(); });
  keybinds.on('combat.next', () => { if (ready() && player.target) nextTarget(1); });
  keybinds.on('combat.weapon', () => { if (ready()) act({ t: 'weapon' }, () => player.toggleWeapon()); });
  // apertar = aparar (contra-ataca se o golpe chegar na janela); segurar = defender até soltar
  keybinds.on('combat.parry', () => { if (ready()) act({ t: 'parry' }, () => player.parry(true)); });
  keybinds.onUp('combat.parry', () => { if (player.state === 'parry') act({ t: 'parryUp' }, () => player.parryRelease()); });
  keybinds.on('combat.grab', () => { if (ready()) act({ t: 'grab' }, () => player.grabKey()); });

  return {
    lockSettings, setLock, toggleLock, nextTarget,
    // alvo travado: perde se morrer, sumir ou ficar longe
    update() {
      const t = player.target;
      if (t && (!t.alive || !t.active() || t.pos.distanceTo(player.character.position) > lockSettings.range * 1.3)) {
        setLock(null);
        if (lockSettings.switchOnDeath && !t.alive) { const c = candidates(); if (c.length) setLock(c[0].e); }
      }
      core.faceLocked(player);
    },
  };
}
