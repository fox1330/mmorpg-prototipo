import * as THREE from 'three';
import { loadModel } from './models.js';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from './terrain.js';
import { wind } from './wind.js';
import { pushOut, nearby } from './collision.js';
import { WEREWOLF_ENABLED } from './werewolf-switch.js';

// Lobisomem: anda em direção ao jogador e gera vento (rajada local + redemoinho de folhas).
// O modelo FBX não tem esqueleto/animação, então o andar é procedural (balanço do corpo).
// opts.headless: servidor (sem modelo; só a simulação). No multiplayer o navegador não simula:
// recebe o estado (applyNet) e só desenha (render).
export function createWerewolf(scene, colliders, { headless = false } = {}) {
  const settings = {
    follow: true,
    speed: 3.2,          // m/s (o jogador anda a 4.5 e corre a 8.5)
    stopDistance: 2.6,   // para a essa distância do jogador
    height: 2.7,         // altura do modelo (m)
    modelYaw: 0,         // correção de rotação do modelo (graus)
    attack: true,        // ataca o jogador quando chega perto
    attackDamage: 14,    // dano por golpe
    attackRate: 1.3,     // segundos entre golpes
    attackRange: 3.4,    // alcance do golpe (m)
    attackHeight: 2.2,   // altura máxima que ele alcança acima do chão dele (m)
  };

  const state = {
    loaded: false,
    position: new THREE.Vector3(6, 0, 28),
    velocity: new THREE.Vector3(),
    facing: Math.PI,
    phase: 0,
    root: null,
    pivot: null,
    radius: 0.7,
    loadedHeight: 0,
    stuck: 0,
    detour: 0,
    detourSide: 1,
    knock: new THREE.Vector3(), // empurrão de explosões
    hopY: 0, hopV: 0,
    dead: false,
    attackT: 0, lunge: 0,
  };
  let onAttack = null;
  state.position.y = terrainHeight(state.position.x, state.position.z);

  // desligado (werewolf-switch.js): existe só como dado, sem modelo, sem colisor e sem simulação.
  // Assim quem guarda referência a ele (painel, rede, configurações salvas) continua funcionando.
  if (!WEREWOLF_ENABLED) return inert(settings, state);

  // Colisor dinâmico: o jogador não atravessa o lobisomem (objeto atualizado a cada frame)
  const selfCollider = { x: state.position.x, z: state.position.z, r: 0.7, h: 2.6, dyn: true };
  colliders.push(selfCollider);


  async function load() {
    const m = await loadModel('./assets/models/werewolf.fbx', { height: settings.height });
    if (state.root) scene.remove(state.root);
    state.root = m.root;
    state.pivot = m.pivot;
    state.radius = Math.min(Math.max(m.radius * 0.6, 0.5), 1.5);
    state.loadedHeight = settings.height;
    scene.add(m.root);
    state.loaded = true;
  }
  const ready = headless ? Promise.resolve((state.loaded = true)) : load().catch((e) => console.error('Falha ao carregar lobisomem:', e));

  function bringNear(playerPos, playerFacing = 0) {
    const a = playerFacing + (Math.random() - 0.5) * 1.2;
    state.position.set(playerPos.x + Math.sin(a) * 18, 0, playerPos.z + Math.cos(a) * 18);
    state.position.y = terrainHeight(state.position.x, state.position.z);
    state.velocity.set(0, 0, 0);
  }

  function update(dt, playerPos, targetAlive = true) {
    if (state.dead) {
      // morto: sem colisor
      selfCollider.x = 1e6;
      state.skin?.update(dt, 'death');
      return;
    }
    simulate(dt, playerPos, targetAlive);
    render(dt);
  }

  function simulate(dt, playerPos, targetAlive) {
    // preso (combat/hold.js, life.setHeld): quem prende move a posição; a altura vira "pulo"
    if (state.held) {
      const g = terrainHeight(state.position.x, state.position.z);
      state.hopY = Math.max(0, state.position.y - g); state.hopV = 0;
      state.position.y = g;
      state.velocity.set(0, 0, 0); state.knock.set(0, 0, 0);
      selfCollider.x = 1e6;
      return;
    }

    const dx = playerPos.x - state.position.x;
    const dz = playerPos.z - state.position.z;
    const dist = Math.hypot(dx, dz);

    // Velocidade desejada: em direção ao jogador, desacelerando perto da distância de parada
    let tx = 0, tz = 0;
    if (settings.follow && dist > settings.stopDistance) {
      const slow = THREE.MathUtils.clamp((dist - settings.stopDistance) / 1.5, 0, 1);
      tx = (dx / dist) * settings.speed * slow;
      tz = (dz / dist) * settings.speed * slow;
      if (state.detour > 0) {
        // desvio: gira a direção ~80° para o lado escolhido
        state.detour -= dt;
        const s = state.detourSide;
        const rx = -tz * s, rz = tx * s;
        tx = tx * 0.2 + rx; tz = tz * 0.2 + rz;
      }
    }
    const k = 1 - Math.exp(-5 * dt);
    state.velocity.x += (tx - state.velocity.x) * k;
    state.velocity.z += (tz - state.velocity.z) * k;
    const prevX = state.position.x, prevZ = state.position.z;
    state.position.x += state.velocity.x * dt;
    state.position.z += state.velocity.z * dt;
    state.position.x += state.knock.x * dt;
    state.position.z += state.knock.z * dt;
    state.knock.multiplyScalar(Math.exp(-2.2 * dt));
    state.hopV -= 22 * dt;
    state.hopY = Math.max(0, state.hopY + state.hopV * dt);
    if (state.hopY <= 0) state.hopV = Math.max(state.hopV, 0);

    // Contorna árvores e pedras
    const R = state.radius;
    // Obstáculos baixos (cercas, hortas) ele passa por cima
    for (let pass = 0; pass < 2; pass++) {
      for (const c of nearby(colliders, state.position.x, state.position.z, R + 1.5)) if (c !== selfCollider && !c.low) pushOut(state.position, R, c);
    }
    // Preso numa parede? Contorna pelo lado por um tempo
    const moved = Math.hypot(state.position.x - prevX, state.position.z - prevZ);
    const wanted = Math.hypot(tx, tz) * dt;
    if (wanted > 0.001 && moved < wanted * 0.35) state.stuck += dt; else state.stuck = Math.max(0, state.stuck - dt * 0.5);
    if (state.stuck > 0.35) { state.detour = 1.4; state.stuck = 0; state.detourSide = Math.random() < 0.5 ? -1 : 1; }
    // Não entra no jogador
    {
      const ox = state.position.x - playerPos.x, oz = state.position.z - playerPos.z;
      const d = Math.hypot(ox, oz), min = R + 0.45;
      if (d < min && d > 1e-4) { state.position.x = playerPos.x + (ox / d) * min; state.position.z = playerPos.z + (oz / d) * min; }
    }
    state.position.x = THREE.MathUtils.clamp(state.position.x, -WORLD_HALF, WORLD_HALF);
    state.position.z = THREE.MathUtils.clamp(state.position.z, -WORLD_HALF, WORLD_ZMAX);
    state.position.y = terrainHeight(state.position.x, state.position.z);

    // Ataque: golpe com o corpo todo quando está perto do jogador
    state.attackT -= dt;
    if (settings.attack && settings.follow && targetAlive && state.loaded && dist < settings.attackRange && state.attackT <= 0
      && playerPos.y - state.position.y < settings.attackHeight && playerPos.y - state.position.y > -1.5) {
      state.attackT = settings.attackRate;
      state.lunge = 1;
      onAttack?.(settings.attackDamage, dx / Math.max(dist, 0.01), dz / Math.max(dist, 0.01));
    }
    state.lunge = Math.max(0, state.lunge - dt * 3.5);

    // Sempre olha para o jogador
    if (dist > 0.1) {
      const target = Math.atan2(dx, dz);
      let diff = Math.atan2(Math.sin(target - state.facing), Math.cos(target - state.facing));
      state.facing += diff * (1 - Math.exp(-6 * dt));
    }

    selfCollider.x = state.position.x;
    selfCollider.z = state.position.z;
    selfCollider.r = R;
  }

  // desenho: andar procedural (passos, balanço lateral e inclinação para frente)
  function render(dt) {
    // Mudou a altura no painel → reescala sem recarregar
    if (state.root && state.loadedHeight !== settings.height && state.loadedHeight > 0) {
      state.root.scale.setScalar(settings.height / state.loadedHeight);
    }
    const spd = Math.hypot(state.velocity.x, state.velocity.z);
    const moving = Math.min(spd / Math.max(settings.speed, 0.1), 1);
    state.phase += dt * (2 + spd * 2.2);
    if (state.root) {
      state.root.position.copy(state.position);
      state.root.position.y += state.hopY;
      state.root.rotation.y = state.facing + THREE.MathUtils.degToRad(settings.modelYaw);
      const p = state.pivot;
      const breathe = Math.sin(state.phase * 0.5) * 0.015;
      p.position.y = Math.abs(Math.sin(state.phase)) * 0.09 * moving + breathe;
      p.rotation.z = Math.sin(state.phase) * 0.07 * moving;
      p.rotation.x = 0.12 * moving + Math.sin(state.phase * 2) * 0.03 * moving + Math.sin(state.lunge * Math.PI) * 0.45;
    }

    state.moving = moving;
    // modelo importado (editor → Criaturas do jogo): state.skin é ligado pelo navegador (main.js)
    if (state.skin) {
      const slot = state.dead ? 'death' : state.hopY > 0.3 || state.held ? 'air' : state.lunge > 0 ? 'attack' : spd > 0.3 ? (spd > settings.speed * 1.3 ? 'run' : 'walk') : 'idle';
      state.skin.update(dt, slot, { speed: slot === 'walk' ? Math.max(0.6, Math.min(1.8, spd / Math.max(0.5, settings.speed))) : 1 });
    }
  }

  function knockback(vx, vy, vz) {
    state.knock.set(vx, 0, vz);
    state.hopV = Math.max(state.hopV, vy);
  }

  // ---------- rede ----------
  const r3 = (v) => Math.round(v * 1000) / 1000;
  function netState() {
    const p = state.position, v = state.velocity;
    return [r3(p.x), r3(p.y), r3(p.z), r3(state.facing), r3(v.x), r3(v.z), r3(state.hopY), r3(state.lunge), state.dead ? 1 : 0];
  }
  // a = estado anterior, b = novo, k = mistura (interpolação)
  function applyNet(a, b, k, dt) {
    const L = (i) => a[i] + (b[i] - a[i]) * k;
    state.position.set(L(0), L(1), L(2));
    state.facing = a[3] + Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3])) * k;
    state.velocity.set(b[4], 0, b[5]);
    state.hopY = L(6); state.lunge = b[7];
    state.dead = !!b[8];
    selfCollider.x = state.dead ? 1e6 : state.position.x; selfCollider.z = state.position.z; selfCollider.r = state.radius;
    render(dt);
  }

  return { settings, state, update, simulate, render, netState, applyNet, bringNear, ready, knockback, collider: selfCollider,
    set onAttack(f) { onAttack = f; } };
}

// o lobisomem desligado: mesma forma do de verdade, sem fazer nada
function inert(settings, state) {
  const no = () => {};
  state.dead = true; state.position.set(0, -500, 0); // longe de tudo (loaded continua false: não conta como vivo)
  return { settings, state, update: no, simulate: no, render: no, applyNet: no, bringNear: no, knockback: no, onAttack: null, disabled: true,
    netState: () => [0, -500, 0, 0, 0, 0, 0, 0, 1], ready: Promise.resolve(), collider: { x: 1e6, z: 0, r: 0, h: 0 } };
}
