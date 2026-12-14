import { fakeScene } from './headless.js';
import { wind } from '../src/wind.js';
import { createWerewolf } from '../src/werewolf.js';
import { createWindstorm } from '../src/windstorm.js';
import { createAnimals } from '../src/animals.js';
import { createNPCs } from '../src/npcs.js';
import { createDestruction } from '../src/destruction.js';
import { createBossSystem } from '../src/bosses/index.js';
import { createCreatureSystem } from '../src/creatures/index.js';

// ---------------------------------------------------------------------------
// Mundo vivo de uma sala no servidor: lobisomem, ventania, animais, aldeões e casas.
// Usa os mesmos módulos do jogo solo (sem desenhar). O navegador recebe o estado
// (snapshot) e só desenha/anima.
//
//   const world = createWorldSim({ colliders, village, health, emit, players })
//   world.update(dt, { day })   · world.snapshot()   · world.lifeById('w' | 'n3' | 'a5')
//   world.admin(acao, jogador)  · world.talk(jogador, i, on)   · world.settings → para sincronizar
// players(): lista dos jogadores da sala ({ id, character, life, fighter })
// ---------------------------------------------------------------------------

// Quanto é noite (0..1) para uma hora do dia (mesma conta do céu, src/daynight.js)
function nightAt(time, sunHeight = 62) {
  const th = ((time - 6) / 24) * Math.PI * 2;
  const sy = Math.sin(th) * Math.sin((sunHeight * Math.PI) / 180);
  const s = Math.min(1, Math.max(0, (sy + 0.28) / 0.28));
  return 1 - s * s * (3 - 2 * s);
}

export function createWorldSim({ colliders, village, health, emit, players, creatures: crData = null }) {
  const werewolf = createWerewolf(fakeScene, colliders, { headless: true });
  const windstorm = createWindstorm(fakeScene);
  windstorm.settings.target = 'nenhum';
  const animals = createAnimals({ scene: fakeScene, colliders });
  const npcs = createNPCs({ scene: fakeScene, village, colliders });
  if (crData?.npcs) npcs.setDefs(crData.npcs); // aldeões do editor (aba NPCs)
  const destruction = createDestruction(fakeScene, village.houses, { debris: false });
  let time = 0;
  // bosses: o servidor simula (IA, dano, agarrar); os navegadores desenham pelo estado e pelos eventos
  const bosses = createBossSystem({ scene: fakeScene, colliders, health, headless: true, emit,
    targets: () => players().map((p) => ({ id: p.id, life: p.life, fighter: p.fighter, character: p.character })) });

  // criaturas do catálogo (editor do admin): pontos fixos no mapa + invocações de teste
  const creatures = createCreatureSystem({ colliders, health, emit,
    targets: () => players().map((p) => ({ id: p.id, life: p.life, fighter: p.fighter, character: p.character })) });
  if (crData) { creatures.setCatalog(crData.catalog); creatures.setSpawns(crData.spawns); }

  // ---------- jogadores ----------
  const alivePlayers = () => players().filter((p) => p.life.alive);
  function nearestPlayer(pos, list = alivePlayers()) {
    let best = null, bd = Infinity;
    for (const p of list) {
      const d = p.character.position.distanceToSquared(pos);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // ---------- vida ----------
  const wolfLife = health.register({
    kind: 'werewolf', typeId: 'werewolf', name: 'Lobisomem', maxHp: health.baseHp('werewolf'), pos: werewolf.state.position,
    get height() { return werewolf.settings.height; }, radius: 0.6,
    getRoot: () => null, active: () => werewolf.state.loaded,
    knock: (vx, vy, vz) => werewolf.knockback(vx * 0.7, vy * 0.6, vz * 0.7),
    onDeath() { werewolf.state.dead = true; },
    setHeld: (on) => { werewolf.state.held = on; }, // preso (combat/hold.js)
    onRevive() {
      werewolf.state.dead = false;
      const p = nearestPlayer(werewolf.state.position, players());
      if (p) werewolf.bringNear(p.character.position, p.character.facing + Math.PI);
      werewolf.state.knock.set(0, 0, 0);
    },
  });
  wolfLife.netId = 'w';
  npcs.attachHealth(health);
  animals.attachHealth(health);
  // nomes de rede: aldeões mudam quando a quantidade muda (refeito a cada passo, é barato)
  function tagLives() {
    npcs.list.forEach((n, i) => { if (n.life) n.life.netId = 'n' + i; });
    animals.animals.forEach((a, i) => { if (a.life) a.life.netId = 'a' + i; });
  }
  tagLives();

  function lifeById(id) {
    if (id === 'w') return wolfLife;
    if (id[0] === 'B') return bosses.lifeById(id);
    if (id[0] === 'C') return creatures.lifeById(id);
    const i = +String(id).slice(1);
    if (id[0] === 'n') return npcs.list[i]?.life || null;
    if (id[0] === 'a') return animals.animals[i]?.life || null;
    return null;
  }

  // ataque do lobisomem: acerta o jogador mais perto (o navegador dele reage pelo evento)
  let wolfTarget = null;
  werewolf.onAttack = (dmg, dx, dz) => {
    const p = wolfTarget;
    if (!p || !p.life.alive) return;
    health.damage(p.life, dmg);
    if (p.life.alive) p.fighter.hurt({ stun: 0.35 }, dx * 7, dz * 7, null);
    emit({ k: 'wolf', t: p.id, dx: +dx.toFixed(3), dz: +dz.toFixed(3) });
  };

  // ---------- passo ----------
  function update(dt, { day }) {
    time += dt;
    tagLives();
    wind.update(dt);
    // lobisomem: persegue o jogador vivo mais perto
    wolfTarget = nearestPlayer(werewolf.state.position);
    werewolf.update(dt, wolfTarget ? wolfTarget.character.position : werewolf.state.position, !!wolfTarget);
    // ventania local
    {
      const t = windstorm.settings.target;
      const first = players()[0];
      const at = t === 'jogador' && first ? first.character.position : t === 'lobisomem' && wolfLife.alive ? werewolf.state.position : null;
      windstorm.update(dt, at, t === 'lobisomem' ? 0.75 + 0.25 * (werewolf.state.moving || 0) : 1);
    }
    destruction.update(dt);
    bosses.update(dt);
    creatures.update(dt);
    animals.update(dt, { werewolfPos: werewolfPos(), windStrength: wind.current, time });
    const all = players();
    npcs.update(dt, {
      playerPos: (pos) => nearestPlayer(pos, all)?.character.position || null,
      werewolfPos: werewolfPos(), dayState: { night: nightAt(day.time) }, windStrength: wind.current,
      destroyed: destruction.settings.destroyed,
    });
  }
  const werewolfPos = () => (wolfLife.alive ? werewolf.state.position : null);

  // ---------- estado para os navegadores ----------
  const r1 = (v) => Math.round(v * 10) / 10;
  function snapshot() {
    // vida das criaturas: lobisomem, aldeões, animais (vida, vida máxima)
    const hp = [];
    const add = (l) => hp.push(l ? r1(l.hp) : 0, l ? r1(l.maxHp) : 0);
    add(wolfLife);
    for (const n of npcs.list) add(n.life);
    for (const a of animals.animals) add(a.life);
    return {
      w: werewolf.netState(), bs: bosses.netState(), cr: creatures.netState(), an: animals.netState(), np: npcs.netState(), hs: destruction.netState(), ch: hp,
      ws: { w: +wind._t.toFixed(3), o: +wind._wOff.toFixed(3), b: +wind.boost.toFixed(3) },
    };
  }

  // ---------- botões do painel (host/admin) ----------
  function admin(a, p) {
    switch (a) {
      case 'rebuild': destruction.rebuild(); break;
      case 'respawnNpcs': npcs.respawn(); break;
      case 'bringWolf': if (p) werewolf.bringNear(p.character.position, p.character.facing); break;
      case 'bossClear': bosses.clear(); break;
      case 'crClear': creatures.clearTests(); break;
      case 'crRespawn': creatures.respawnAll(); break;
      default: {
        // 'bossSpawn:tipo' (na frente de quem pediu) · 'bossHurt:fração' (teste)
        const [cmd, arg] = String(a).split(':');
        if (cmd === 'bossSpawn' && p && bosses.types[arg]) {
          const f = p.character.facing, d = 45, at = p.character.position;
          bosses.spawn(arg, { x: at.x + Math.sin(f) * d, z: at.z + Math.cos(f) * d }, f + Math.PI);
        } else if (cmd === 'crSpawn' && p && creatures.defs.has(arg)) {
          // criatura de teste na frente de quem pediu
          const d = creatures.defs.get(arg), f = p.character.facing, dist = 4 + d.body.radius * 2, at = p.character.position;
          creatures.spawnTest(arg, { x: at.x + Math.sin(f) * dist, z: at.z + Math.cos(f) * dist }, f + Math.PI);
        } else if (cmd === 'bossHurt') {
          const k = Math.min(1, Math.max(0, +arg || 0));
          for (const b of bosses.list) if (b.life.alive) health.damage(b.life, b.life.maxHp * k);
        }
      }
    }
  }
  // aldeão conversando com alguém fica parado (a conversa é no navegador)
  const talking = new Map(); // jogador → aldeão
  function talk(p, i, on) {
    const prev = talking.get(p.id);
    if (prev != null) npcs.setNetTalk(prev, false);
    talking.delete(p.id);
    if (on && npcs.list[i]) { npcs.setNetTalk(i, true); talking.set(p.id, i); }
  }

  return {
    werewolf, windstorm, animals, npcs, destruction, wolfLife, bosses, creatures, lifeById, update, snapshot, admin, talk,
    // configurações deste mundo (o host/admin muda pelo painel)
    settings: {
      werewolf: werewolf.settings, windstorm: windstorm.settings, animals: animals.settings,
      npcs: npcs.settings, destruction: destruction.settings, bosses: bosses.settings,
      ...Object.fromEntries(Object.entries(bosses.types).map(([id, T]) => ['boss_' + id, { s: T.settings, a: T.attacks }])),
    },
  };
}
