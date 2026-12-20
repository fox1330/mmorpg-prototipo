// Roda DENTRO da página do jogo durante a gravação: relógio virtual (quadro a quadro, sem travadas),
// câmera de cinema, controle do personagem e captura do canvas (sem HUD).

// ---------- relógio virtual: instalado antes do jogo carregar (ver gravar.mjs) ----------
export const RELOGIO = `(() => {
  let vt = 1000, fila = [];
  performance.now = () => vt;
  window.requestAnimationFrame = (cb) => { fila.push(cb); return fila.length; };
  window.__passo = (ms) => { vt += ms; const f = fila; fila = []; for (const cb of f) cb(vt); return f.length; };
  window.__temQuadro = () => fila.length > 0;
  localStorage.setItem('mmorpg.gfx', JSON.stringify({ preset: 'Cinematográfico', scale: 1 }));
  localStorage.setItem('mmorpg.lobby', JSON.stringify({ name: 'Trailer' }));
})();`;

// ---------- diretor: usado pelas cenas (cenas.js), já dentro do jogo carregado ----------
export async function criarDiretor() {
  const g = window.__game;
  const THREE = await import('three');
  const { terrainHeight } = await import('/src/terrain.js');
  const { createDummy } = await import('/src/combat/dummy.js');
  await new Promise((r) => setTimeout(r, 1200)); // deixa o config.json e os JSON do jogo chegarem

  // fora do trailer: cenas automáticas, saco de treino do início e a cidade ainda em blocos cinza
  g.cutscenes.setData({ version: 1, scenes: [] });
  const mapa = await (await fetch('/assets/map/map.json')).json();
  g.mapObjects.set({ ...mapa, objects: (mapa.objects || []).filter((o) => String(o.id).startsWith('tr-')) });
  g.werewolf.settings.follow = false; g.werewolf.settings.attack = false;
  g.werewolf.state.position.set(-300, 0, -300);

  const solo = (x, z) => terrainHeight(x, z);
  const ch = g.player, pf = g.playerFighter, me = g.me;
  me.maxHp = 1e6; me.hp = 1e6;
  g.health.settings.playerHp = 1e6;

  // boneco de treino do início sai de cena
  g.dummy.character.position.set(-320, solo(-320, -320), -320);
  g.dummy.home.set(-320, 0, -320);
  g.dummy.settings.mode = 'saco';

  // ---------- controle do personagem ----------
  let entrada = null, giro = null;
  const original = ch.update.bind(ch);
  ch.update = (dt, i, y) => {
    original(dt, entrada ? { ...i, ...entrada } : i, giro ?? y);
    if (entrada) { entrada.jump = false; entrada.flyToggle = false; }
  };
  // anda na direção (dx,dz) do mundo
  const andar = (dx, dz, extra = {}) => { entrada = { forward: 1, right: 0, run: true, ...extra }; giro = Math.atan2(-dx, -dz); };
  const parar = (extra = {}) => { entrada = { forward: 0, right: 0, run: false, ...extra }; };

  function por(corpo, x, z, frente = 0, alto = 0) {
    corpo.position.set(x, solo(x, z) + alto, z);
    corpo.velocity.set(0, 0, 0);
    corpo.facing = frente;
  }

  // ---------- câmera de cinema ----------
  let camera = null;
  const orbitaOriginal = g.tpc.update.bind(g.tpc);
  g.tpc.update = (dt, pos) => {
    if (!camera) return orbitaOriginal(dt, pos);
    const c = camera;
    g.camera.position.set(...c.p);
    g.camera.lookAt(...c.l);
    if (c.roll) g.camera.rotateZ(c.roll);
    g.camera.fov = c.fov || 50;
    g.camera.updateProjectionMatrix();
    g.tpc.yaw = Math.atan2(c.p[0] - c.l[0], c.p[2] - c.l[2]);
  };

  // ---------- adversários ----------
  const extras = [];
  function lutador(x, z, { frente = 0, modo = 'saco', roupa = 0x7a1f1f, pele = 0xd9a577, calca = 0x26222a, hp = 1e6 } = {}) {
    const d = createDummy({ scene: g.scene, colliders: g.colliders, health: g.health, combat: g.combat, position: { x, z },
      enemy: () => pf, name: 'Rival ' + extras.length, look: { skinColor: pele, clothColor: roupa, pantsColor: calca }, mark: false, team: 'rival' + extras.length });
    Object.assign(d.settings, { mode: modo, hp, immortal: true, respawnTime: 99 });
    d.life.maxHp = hp; d.life.hp = hp;
    por(d.character, x, z, frente);
    extras.push(d);
    return d;
  }

  const lancar = (id, mira, { corpo = ch, vida = me, escala = null } = {}) => {
    const o = corpo.position.clone().setY(corpo.position.y + 1.4);
    const alvo = new THREE.Vector3(...mira);
    corpo.facing = Math.atan2(alvo.x - o.x, alvo.z - o.z);
    return g.powers.castRemote(id, { caster: corpo, casterLife: vida, aim: mira, dir: alvo.sub(o).normalize().toArray(), scale: escala });
  };

  return {
    g, THREE, ch, pf, me, solo, por, andar, parar, lutador, lancar, extras,
    hora: (h) => { g.dayNight.settings.time = h; g.dayNight.settings.paused = true; },
    set camera(c) { camera = c; },
    atualizar: (dt) => { for (const d of extras) d.update(dt); },
  };
}

// ---------- ajudas de movimento ----------
export const mix = (a, b, u) => a + (b - a) * u;
export const mix3 = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)];
export const limite = (u) => Math.max(0, Math.min(1, u));
export const suave = (u) => { u = limite(u); return u * u * (3 - 2 * u); };
export const sai = (u) => 1 - Math.pow(1 - limite(u), 3); // começa rápido e freia
