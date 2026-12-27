import { powerIcon } from '../ui/icons.js';
import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { options } from '../settings/options.js';
import { inShield, noPowersAt, shieldRay, shieldClamp } from '../world/shield.js';
import { wind } from '../wind.js';
import { withCaster, coverOf, touchBarriers } from './barrier.js';
import { createFX } from './fx.js';
import { createExplosions } from './explosion.js';
import { sealed } from '../combat/press.js';
import { castCost, payCost, powerCost, COST_DEFAULTS } from './cost.js';
import { scaleSettings, combineScales, CAP_KEYS } from './scale.js';
import { ELEMENTS, ELEMENT_IDS, elementInfo } from './elements.js';

// ---------------------------------------------------------------------------
// Sistema de poderes modular.
//
// Um poder é um objeto simples registrado com powers.register(def):
//   {
//     id, name, icon, element: 'fire', slot: 1,   // tecla 1..3 do elemento ativo (Q troca)
//     settings: { cooldown, ... },            // aparece sozinho no painel dev
//     cast(ctx) -> instância { update(dt) -> true enquanto vivo }
//   }
// O ctx dá acesso a tudo que um poder precisa:
//   ctx.fx      efeitos (partículas, flashes, luzes, queimar, marcas)
//   ctx.hit()   aplica dano/empurrão/fogo no mundo (aldeões, animais, casas, lobisomem)
//   ctx.blast() onda de vento (dobra grama/árvores, arrasta poeira e destroços)
//   ctx.aim()   ponto mirado pela câmera
//   ctx.player, ctx.camera, ctx.scene, ctx.shake(amount, pos)
//   ctx.aimRay()  raio da mira { origin, dir } (muda enquanto o poder dura: no multiplayer vem do navegador)
//   ctx.damage(vida, valor, opts)  dano direto num ser (quem lançou não se acerta)
//   ctx.self      vida de quem lançou · ctx.world.mirror  true = só desenha (o servidor decide)
//   ctx.drain(valor)  gasta essência enquanto dura (false = acabou) · ctx.sound(src, { volume, pitch, pos })
//   ctx.net(dados) servidor → navegadores: chega em inst.onNet(dados) do mesmo poder lá
// Instância (opcional): liveAim (manda a mira ao servidor enquanto dura), recast() (tecla de novo),
//   onNet(dados), release() (soltou a tecla: poderes seguráveis, ex.: Tornado).
// Técnicas com níveis: family: 'fogo-punho', tier: 1..3 (mesma tecla). A tecla usa o nível mais alto
//   liberado (slotPower); a barra mostra só ele. hidden: true = fora da barra e das teclas (só NPCs/cutscenes).
// Novos poderes: crie um arquivo em powers/<elemento>/ e registre em all.js.
// ---------------------------------------------------------------------------

const _ray = new THREE.Raycaster();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// scene = cena dos efeitos (fica por cima das nuvens); worldScene = cena do mundo (luzes, marcas)
export function createPowerSystem({ scene, worldScene = scene, camera, player, world, fx: customFx = null }) {
  const fx = customFx || createFX(scene, worldScene); // servidor: createNullFX()
  // explosão reutilizável (clarão → onda de choque → fumaça): ctx.explode(pos, { radius, element, power })
  const explosions = createExplosions(fx, { camera, scene });
  explosions.hooks.onChunks = (p, R, k) => world.mapCarve?.spray?.(p, R, k); // pedaços de chão (mapa, só no navegador)
  const settings = {
    enabled: true,
    damage: 1,        // multiplicador global de dano nas casas
    force: 1,         // multiplicador global de empurrão
    noCooldown: false,
    hud: true,
    showLocked: false,  // barra: mostra as técnicas ainda bloqueadas (com cadeado); desligado = só as liberadas
    crosshair: true,
    followFocus: true, // com alvo travado, os poderes vão nele (não na mira)
    element: 'fire',  // elemento ativo (tecla Q troca)
    lifeDamage: 1,    // multiplicador global do dano na vida
    freeCast: false,  // poderes não gastam essência
    ...COST_DEFAULTS, // sem essência: gasta vida (cost.js)
  };
  const elementOrder = [...ELEMENT_IDS]; // elementos de elements.js (mesmo sem poderes ainda)
  const registry = [];
  const active = [];
  const houseFire = new Map(); // casa → posição fixa (para não acender fogos duplicados)

  // ---------- mira ----------
  const AIM_NDC_Y = 0.12; // mira um pouco acima do centro (o boneco fica no centro)
  // Alvo focado (combate): world.focus() → ponto no centro do alvo ou null. Com foco, todos os
  // poderes do jogador vão no alvo, não na mira (settings.followFocus desliga)
  const _fc = new THREE.Vector3();
  function focusPoint() {
    if (!settings.followFocus) return null;
    return world.focus?.(_fc) || null;
  }
  function aim(maxDist = 320) {
    const f = focusPoint();
    if (f) return shieldClamp(_v2.copy(player.position).setY(player.position.y + 1.2), f.clone());
    _ray.setFromCamera(new THREE.Vector2(0, AIM_NDC_Y), camera);
    const o = _ray.ray.origin, d = _ray.ray.direction;
    // pula o trecho entre a câmera e o jogador
    const start = Math.max(0, o.distanceTo(player.position) - 1);
    // alvos vivos (aldeões, animais, lobisomem)
    let best = maxDist;
    const targets = world.targets();
    for (const t of targets) {
      _v.set(t.x, t.y + 1, t.z).sub(o);
      const along = _v.dot(d);
      if (along < start || along > best) continue;
      const perp2 = _v.lengthSq() - along * along;
      if (perp2 < 1.2 * 1.2) best = along;
    }
    // chão (marcha simples)
    let prev = start;
    for (let s = start; s < best; s += 2) {
      const y = o.y + d.y * s;
      if (y < terrainHeight(o.x + d.x * s, o.z + d.z * s)) {
        let a = prev, b = s;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m < terrainHeight(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m;
        }
        best = b;
        break;
      }
      prev = s;
    }
    // campo de força da torre: quem mira de fora acerta o campo, não o que está lá dentro
    if (!inShield(player.position)) { const from = _v2.copy(o).addScaledVector(d, start), to = o.clone().addScaledVector(d, best); best = start + (best - start) * shieldRay(from, to); }
    return o.clone().addScaledVector(d, best);
  }
  // raio da mira (câmera passando pela mira): { origin, dir }
  function aimRay() {
    const f = focusPoint();
    if (f) return { origin: camera.position.clone(), dir: f.clone().sub(camera.position).normalize() };
    _ray.setFromCamera(new THREE.Vector2(0, AIM_NDC_Y), camera);
    return { origin: _ray.ray.origin.clone(), dir: _ray.ray.direction.clone() };
  }

  // ---------- efeitos no mundo ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  // Aplica um golpe em área no mundo.
  //   sphere: distância 3D a partir de center (explosões no ar)
  //   vTol:   alcance vertical (cone/anel na altura do personagem)
  //   status: 'fire' (pega fogo), 'shock' (eletrocutado) ou null
  //   element: elemento do golpe (muda como o ser morre; padrão: o do status). 'wind' = cortado/arremessado
  //   touch: este golpe pode bater numa barreira (campo, órbita) e ser cobrado dela (padrão: explosões)
  //   onHit(pos): chamado para cada alvo atingido (ex.: arcos elétricos até ele)
  //   power:  dano na vida no centro do golpe (cai com a distância até edge (30%) na borda)
  //   reach:  alcance total do golpe (ondas que crescem chamam hit várias vezes com radius = frente atual)
  const SHAPES = {
    npc: { radius: 0.3, height: 1.8, offY: 0.2, rate: 0.7 },
    animal: { radius: 0.55, height: 1.3, offY: 0.3, rate: 0.8 },
    werewolf: { radius: 0.6, height: 2.6, offY: 0.3, rate: 1.1 },
    house: { radius: 2.8, height: 4, offY: 0, rate: 2.6 },
  };
  function hit({ center, radius, minR = 0, force = 10, damage = 1, dir = null, coneDeg = null, sphere = false, vTol = Infinity,
    status = 'fire', burn = true, burnTime = 6, onHit = null, onKill = null, power = null, reach = null, exclude = undefined, element: elementOpt = null, once = null, edge = 0.3, spare = null, vel = null, up = 4, touch = !dir && minR <= 0 }) {
    if (inShield(center, -0.05)) { world.mapCarve?.shield?.(center, radius); return 0; } // dentro da zona protegida o golpe não existe
    if (!burn) status = null;
    vel = vel || impactVel; // velocidade do poder no impacto (destroços e poeira seguem junto)
    const coneCos = dir && coneDeg ? Math.cos(THREE.MathUtils.degToRad(coneDeg / 2)) : -2;
    const opts = { dir, coneCos, minR, sphere, vTol, y: center.y };
    const F = force * settings.force;
    const R = Math.max(0.1, reach || radius);
    const self = exclude === undefined ? world.playerLife : exclude;
    const P = (power ?? force * 4) * settings.lifeDamage * (world.health?.might?.(self) ?? 1); // enfraquecido (Campo Astral): bate menos
    const element = elementOpt || (status === 'shock' ? 'shock' : 'fire');
    const health = world.health;
    let count = 0;
    const cols = world.colliders;
    const touched = cols?._barriers?.length && P > 0 && touch ? touchBarriers(cols, center, radius, P) : null; // projétil estourou na barreira de alguém
    const visual = (p, kind) => {
      if (!status) return;
      const big = kind === 'house', T = burnTime * (big ? 2.2 : rnd(0.6, 1.1));
      const shape = SHAPES[kind] || SHAPES.npc;
      if (status === 'shock') fx.shock(p, { ...shape, duration: Math.min(T, big ? 5 : 3.5) });
      else fx.burn(p, { ...shape, duration: T });
      return T;
    };
    // seres vivos (tudo que está registrado no sistema de vida, menos quem lançou)
    if (health) for (const e of health.entities) {
      if (e === self || (exclude === undefined && e.kind === 'player') || !e.alive || !e.active() || e.safe || spare?.(e)) continue;
      const cy = e.pos.y + e.height * 0.5;
      const dx = e.pos.x - center.x, dz = e.pos.z - center.z, dy = cy - center.y;
      if (Math.abs(dy) > vTol + e.height * 0.5) continue;
      const dh = Math.hypot(dx, dz);
      const d = Math.max(0, (sphere ? Math.hypot(dx, dy, dz) : dh) - e.radius);
      if (d > radius || d < minR) continue;
      const nx = dh > 0.01 ? dx / dh : 1, nz = dh > 0.01 ? dz / dh : 0;
      if (dir && coneCos > -1.5 && dh > 1 && nx * dir.x + nz * dir.z < coneCos) continue;
      if (once) { if (once.has(e)) continue; once.add(e); } // onda que avança: um acerto por alvo (o empurrão jogava o alvo de volta na frente dela)
      count++;
      const dk = Math.min(1, d / R);
      let cover = cols?._barriers?.length ? coverOf(cols, center, e) : 1; // a barreira dele segurou o golpe
      // campo protetor: golpe vindo de fora (sem estourar na cúpula) também é defendido e cobrado
      if (e.ward?.block && !touched?.includes(e)) { const c = health.block(e, self, P * (1 - (1 - edge) * dk), center); if (c != null) cover = Math.min(cover, c); }
      const f = F * (1 - dk * 0.6) * cover;
      const ox = dir ? dir.x * 0.6 + nx * 0.4 : nx, oz = dir ? dir.z * 0.6 + nz * 0.4 : nz;
      onHit?.(e.pos);
      const res = health.damage(e, P * (1 - (1 - edge) * dk) * cover, { dk: cover < 1 ? 1 : dk, element, knock: { x: ox * f, z: oz * f } });
      if (res.killed) { onKill?.(e.pos); continue; }
      if (health.poise && P > 0) health.poise.hit(e, P * (1 - (1 - edge) * dk) * health.poise.settings.poisePower, null); // desgasta um pouco a barra de resistência
      if (cover < 1) continue;
      e.knock(ox * f, up + f * 0.45, oz * f);
      const T = visual(e.pos, e.kind);
      if (T) health.addDot(e, element === 'shock' ? health.settings.shockDps : health.settings.fireDps, T);
    }
    // objetos do mapa (cidade): cratera só onde o golpe encostou; ondas (reach) quebram onde a frente passa (src/map/carve.js)
    if (world.mapCarve && damage > 0) count += world.mapCarve.hit(center, radius, { dir, coneCos, minR, power: damage * settings.damage, wave: !!reach || minR > 0, vTol, reach: R, blast: sphere && !reach && minR <= 0, vel });
    for (const h of world.destruction.damageAt(center.x, center.z, radius, damage * settings.damage, opts)) {
      const key = Math.round(h.x) + ',' + Math.round(h.z);
      let p = houseFire.get(key);
      if (!p) { p = h; houseFire.set(key, p); }
      count++;
      onHit?.(p);
      visual(p, 'house');
    }
    return count;
  }

  // Raio do círculo onde uma esfera (centro, raio) encosta no chão (0 = não alcança)
  function groundReach(center, radius) {
    const h = center.y - terrainHeight(center.x, center.z);
    return h >= radius ? 0 : Math.sqrt(Math.max(0, radius * radius - Math.max(0, h) * Math.max(0, h)));
  }

  // focos de fogo no chão (grama pegando fogo)
  function groundFires(center, radius, n, { dir = null, coneDeg = 360, minR = 0, duration = 6 } = {}) {
    const base = dir ? Math.atan2(dir.x, dir.z) : 0;
    const half = THREE.MathUtils.degToRad(coneDeg / 2);
    for (let i = 0; i < n; i++) {
      const a = dir ? base + rnd(-half, half) : rnd(0, Math.PI * 2);
      const r = minR + Math.sqrt(Math.random()) * (radius - minR);
      const x = center.x + Math.sin(a) * r, z = center.z + Math.cos(a) * r;
      if (inShield({ x, y: 1, z })) continue;
      fx.burn(new THREE.Vector3(x, terrainHeight(x, z), z), { duration: duration * rnd(0.6, 1.2), radius: rnd(0.6, 1.4), height: 1.2, offY: 0, rate: 0.9 });
    }
  }

  // opts.y (altura do centro no mundo): explosão no ar → onda esférica que desce até o chão
  function blast(opts) {
    if (opts.y != null && opts.height == null) opts.height = Math.max(0, opts.y - terrainHeight(opts.x, opts.z));
    return wind.addBlast(opts);
  }

  let impactVel = null; // ver impact()
  let quiet = false; // aquecimento: os poderes lançados longe não tremem a tela nem mexem no vento
  function shake(amount, pos = null) {
    if (!world.shake || quiet) return;
    const d = pos ? pos.distanceTo(camera.position) : 0;
    world.shake.impulse(amount / (1 + d * d * 0.0015));
  }

  function scorch(x, z, r, ...o) {
    if (inShield({ x, y: 1, z })) return;
    world.grass?.addScorch(x, z, o[1] ? r : Math.min(r, fx.settings.scorchSize), o[0] || fx.settings.scorchLife * 1.5);
    fx.scorch(x, z, r * 0.8, ...o);
  }

  // dano direto num ser (ex.: alvo preso)
  function damageLife(e, amount, opts = {}, self = world.playerLife) {
    if (!world.health || !e || e === self || !e.alive || e.safe || self?.safe || !(amount > 0)) return { killed: false };
    amount *= settings.lifeDamage * (world.health.might?.(self) ?? 1);
    const pass = e.ward?.block ? world.health.block(e, self, amount) : null; // campo protetor: golpe de fora
    if (pass != null) { amount *= pass; if (!(amount > 0)) return { killed: false, blocked: true }; }
    return world.health.damage(e, amount, { dk: 1, ...opts });
  }

  // Impacto com velocidade: o projétil (lança, bola de fogo, projéteis do editor...) chama
  //   ctx.impact(vel, () => { ctx.explode(...); ctx.hit(...); })
  // e tudo dentro (fumaça, fagulhas, destroços dos prédios e poeira) herda um pouco da velocidade dele.
  function impact(vel, fn) {
    const was = impactVel;
    impactVel = vel && Number.isFinite(vel.x) ? vel : null;
    try { return fn(); } finally { impactVel = was; }
  }
  const explodeV = (pos, o = {}) => explosions.explode(pos, o.vel || !impactVel ? o : { ...o, vel: impactVel });
  const ctx = { fx, explode: explodeV, impact, hit, blast, aim, aimRay, damage: damageLife, shake, scorch, groundFires, groundReach, player, camera, viewCamera: camera, scene, worldScene, world,
    get assetBase() { return world.assetBase || ''; },
    power: (id) => registry.find((p) => p.id === id) || null, // outro poder registrado (eventos do editor: "lançar outro poder")
    sound: (src, o) => world.playSound?.(src, o),
    // gasto contínuo de essência de quem lançou; false = acabou (o servidor decide; o navegador prevê o do jogador)
    drain(amount, life = this.self) {
      if (settings.freeCast || !life || !(amount > 0) || (world.mirror && life !== world.playerLife)) return true;
      life.essence = Math.max(0, (life.essence || 0) - amount);
      life.channelT = 0.25; // gastando: não regenera (health.js)
      return life.essence > 0;
    },
    seal: (life) => sealLife(life),
    get self() { return world.playerLife; }, net: () => {} };

  // ficou sem poderes (press.seal, Aumento Gravitacional): o que estava conjurando ou segurando para na hora
  let powerUpRef = null;
  const abortOne = (a) => (a.wrap || ((f) => f()))(() => (a.inst.abort ? a.inst.abort() : a.inst.release?.()));
  function sealLife(life) {
    for (const a of [...active]) if (a.self === life) { abortOne(a); world.onPowerNet?.(a.body, a.id, { ab: 1 }); }
    for (const b of [life?.body, life?.figure]) if (b) {
      powerUpRef?.cancel?.(b);
      if (b.action?.power && b.action.dur) b.action.dur = Math.min(b.action.dur, b.action.t + 0.15); // a pose do poder acaba
    }
  }

  // ---------- arma guardada durante o poder ----------
  // Poder com settings.hideWeapon: a arma da mão vai para as costas enquanto a pose do poder
  // durar (o corpo fica com a mão livre) e volta sozinha no fim. Vale para qualquer poder novo.
  const stowedBy = []; // { holder, body, action }
  function stowFor(p, body, s) {
    const holder = body?.model?.weaponHolder;
    if (!s.hideWeapon || !holder || !body.action || stowedBy.some((x) => x.body === body && x.action === body.action)) return;
    holder.stow(true);
    stowedBy.push({ holder, body, action: body.action });
  }
  function updateStowed() {
    for (let i = stowedBy.length - 1; i >= 0; i--) {
      const x = stowedBy[i];
      if (x.body.action === x.action) continue; // a pose do poder ainda está rodando
      stowedBy.splice(i, 1);
      if (!stowedBy.some((y) => y.holder === x.holder)) x.holder.stow(false);
    }
  }

  // ---------- registro e uso ----------
  function register(def) {
    const p = { element: 'fire', slot: registry.length + 1, ...def, cooldownLeft: 0, uses: 0 };
    p.settings = def.settings || {};
    if (p.settings.cooldown === undefined) p.settings.cooldown = 1;
    for (const k of CAP_KEYS) p.settings[k] ??= 0; // tetos de tamanho e dano (scale.js); 0 = sem limite
    if (!elementOrder.includes(p.element)) elementOrder.push(p.element);
    registry.push(p);
    if (!p.hidden) hud.add(p);
    return p;
  }

  // tira um poder (poderes do editor trocados ao vivo). Quem já está no ar termina normalmente.
  // poder que a tecla (slot) do elemento lança agora: o nível mais alto liberado da técnica
  // (nada liberado: o nível mais baixo, para a barra mostrar o cadeado)
  function slotPower(element, slot) {
    const mine = world.slotChoice?.(element, slot); // o jogador montou a barra (loadout.js): null = tecla vazia
    if (mine !== undefined) return mine;
    let best = null, low = null;
    for (const p of registry) {
      if (p.hidden || p.element !== element || p.slot !== slot) continue;
      if (!low || (p.tier || 1) < (low.tier || 1)) low = p;
      if ((!world.canUse || world.canUse(p)) && (!best || (p.tier || 1) > (best.tier || 1))) best = p;
    }
    return best || low;
  }

  function unregister(id) {
    const i = registry.findIndex((p) => p.id === id);
    if (i < 0) return false;
    hud.remove(registry[i]);
    registry.splice(i, 1);
    return true;
  }
  // lista de elementos (Q troca): os do código + os do editor + os de algum poder
  function setElements(ids) {
    const all = [...new Set([...ids, ...registry.map((p) => p.element)])];
    elementOrder.splice(0, elementOrder.length, ...all);
    if (!elementOrder.includes(settings.element)) settings.element = elementOrder[0] || 'fire';
    hud.restyle();
  }

  function cycleElement(step = 1) {
    // personagem de um elemento só (src/character/): fica nele, Q não troca
    const fixed = world.fixedElement?.();
    if (fixed) { if (settings.element !== fixed) { settings.element = fixed; hud.flashElement(); } return; }
    if (!elementOrder.length) return;
    // pula elementos sem nenhum poder liberado (se algum elemento tiver)
    const open = (el) => registry.some((p) => p.element === el && (!world.canUse || world.canUse(p)));
    const anyOpen = elementOrder.some(open);
    let i = elementOrder.indexOf(settings.element);
    for (let n = 0; n < elementOrder.length; n++) {
      i = (i + step + elementOrder.length) % elementOrder.length;
      if (!anyOpen || open(elementOrder[i])) break;
    }
    settings.element = elementOrder[i];
    hud.flashElement();
  }

  // câmera vista pelos poderes do jogador: igual à real, mas com alvo focado a direção é jogador → alvo
  const castCam = {
    get position() { return camera.position; },
    getWorldDirection(v) {
      const f = focusPoint();
      if (!f) return camera.getWorldDirection(v);
      v.copy(f).sub(player.position); v.y -= 1.2; // do peito do jogador
      return v.lengthSq() > 1e-4 ? v.normalize() : camera.getWorldDirection(v);
    },
  };
  // marca o corpo por 0,6 s: a ação (playAction) criada pelo poder leva o id da skill
  function tagPower(body, id) { if (body && body.playAction && body.update) {
    const p = registry.find((x) => x.id === id);
    body.powerTag = { id, t: 0.6 + (+p?.settings?.castTime || 0), anim: p?.def?.anim || null }; // anim: animação escolhida no editor
  } }
  function use(id) {
    const p = typeof id === 'string' ? registry.find((x) => x.id === id) : id;
    if (!p || !settings.enabled) return false;
    // dentro da Torre Áurea ninguém usa poderes (src/world/shield.js)
    if (noPowersAt(player.position)) { hud.deny(p); world.onShielded?.(); return false; }
    if (sealed(world.playerLife)) { hud.deny(p); world.onSealed?.(p); return false; } // esmagado pela gravidade: sem poderes
    // poder ainda ativo que aceita a tecla de novo (ex.: soltar o alvo preso)
    const live = active.find((a) => a.body === player && a.id === p.id && a.inst.recast);
    if (live) { live.inst.recast(); world.onRecast?.(p); return true; }
    if (p.cooldownLeft > 0 && !settings.noCooldown) { hud.deny(p); return false; }
    // ainda bloqueado (unlocks.js: level e quests)
    if (world.canUse && !world.canUse(p)) { hud.deny(p); world.onLocked?.(p); return false; }
    if (player.action) return false; // ainda terminando outra ação
    const me = world.playerLife;
    if (me && !me.alive) return false;
    // essência; faltando, desgasta a vida (cost.js)
    const c = castCost(me, powerCost(me, p.settings), settings);
    if (!c.ok) { hud.deny(p); world.onNoEssence?.(c.reason); return false; }
    if (me) payCost(me, c, world.health?.drain);
    // multiplayer: avisa antes de lançar (mira e direção da câmera no momento)
    if (world.onCast) world.onCast(p, { aim: aim(), dir: castCam.getWorldDirection(new THREE.Vector3()), from: player.position.clone(), ray: aimRay() });
    // Power Up, Técnica...: o poder sai maior e mais forte
    tagPower(player, p.id);
    const inst = withCaster(player, () => p.cast({ ...ctx, camera: castCam, self: world.playerLife, net: (d) => world.onPowerNet?.(player, p.id, d) }, scaleSettings(p.settings, scaleOf(player))));
    if (inst) active.push({ update: (dt) => inst.update(dt), inst, body: player, id: p.id, self: world.playerLife });
    stowFor(p, player, p.settings);
    p.cooldownLeft = p.settings.cooldown;
    p.uses++;
    hud.flash(p);
    return true;
  }

  // Lança um poder por OUTRO corpo (multiplayer): mesmo poder, no corpo dele, com a mira dele.
  //   servidor: calcula o golpe de verdade (casterLife não se acerta)
  //   navegador: desenha o poder dos outros jogadores (o dano vem do servidor)
  // wrap(fn) roda cada passo do poder.
  // scale: { dmg, size } do Power Up de quem lançou (ou null)
  // aimRay: () => { origin, dir } mira que muda enquanto o poder dura (servidor: vem do navegador)
  // spare(vida) → true: o poder não acerta esse ser (ex.: criaturas não se acertam entre si)
  function castRemote(id, { caster, casterLife = null, aim: aimPt, dir, scale = null, wrap = (fn) => fn(), aimRay: liveRay = null, spare = null }) {
    const p = registry.find((x) => x.id === id);
    if (!p || !caster) return false;
    if (!world.mirror && sealed(casterLife)) return false; // esmagado pela gravidade: sem poderes
    const d = new THREE.Vector3().fromArray(dir || [0, 0, 1]).normalize();
    const a = shieldClamp(_v2.copy(caster.position).setY(caster.position.y + 1.2), new THREE.Vector3().fromArray(aimPt || [0, 0, 0]));
    const fakeCam = { position: caster.position.clone().addScaledVector(d, -4).setY(caster.position.y + 2), getWorldDirection: (v) => v.copy(d) };
    const ray = () => liveRay?.() || { origin: fakeCam.position.clone(), dir: d.clone() };
    const ctxR = { ...ctx, player: caster, camera: fakeCam, aim: () => a.clone(), hit: (o) => hit({ ...o, exclude: casterLife, spare: o.spare && spare ? (e) => spare(e) || o.spare(e) : (o.spare || spare) }),
      shake: (n, at) => shake(n, at || caster.position), // de outro corpo: sempre pela distância até ele
      aimRay: ray, damage: (e, n, o) => (spare?.(e) ? { killed: false } : damageLife(e, n, o, casterLife)), self: casterLife, spare, net: (dd) => world.onPowerNet?.(caster, p.id, dd) };
    const s = scaleSettings(p.settings, scale);
    tagPower(caster, p.id);
    const inst = wrap(() => withCaster(caster, () => p.cast(ctxR, s)));
    stowFor(p, caster, p.settings);
    if (inst) active.push({ update: (dt) => wrap(() => inst.update(dt)), inst, body: caster, id: p.id, wrap, self: casterLife });
    return p;
  }
  // poder ativo de um corpo (o mais recente)
  function activeOf(body, id) {
    for (let i = active.length - 1; i >= 0; i--) if (active[i].body === body && active[i].id === id) return active[i];
    return null;
  }
  // mensagem do servidor para o poder ativo de um corpo (inst.onNet)
  function deliver(body, id, data) {
    const a = activeOf(body, id);
    if (data?.ab && a) { abortOne(a); return true; } // cortado pela gravidade (sealLife)
    if (a?.inst.onNet) (a.wrap || ((f) => f()))(() => a.inst.onNet(data));
    return !!a;
  }
  // tecla de novo, vinda de outro lugar (servidor: o navegador pediu)
  function recastRemote(body, id) {
    const a = activeOf(body, id);
    if (a?.inst.recast) (a.wrap || ((f) => f()))(() => a.inst.recast());
  }

  // soltar a tecla do poder (poderes seguráveis): inst.release() e avisa o servidor
  function release(id) {
    const a = activeOf(player, id);
    if (!a?.inst.release) return;
    a.inst.release();
    world.onRelease?.(id);
  }
  // soltou vinda de outro lugar (servidor: o navegador soltou a tecla)
  function releaseRemote(body, id) {
    const a = activeOf(body, id);
    if (a?.inst.release) (a.wrap || ((f) => f()))(() => a.inst.release());
  }
  const keyPower = new Map(); // tecla apertada → poder que ela lançou

  addEventListener('keyup', (e) => {
    const id = keyPower.get(e.code);
    if (id === undefined) return;
    keyPower.delete(e.code);
    release(id);
  });
  addEventListener('blur', () => { for (const id of keyPower.values()) release(id); keyPower.clear(); });

  addEventListener('keydown', (e) => {
    if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (world.isBusy?.()) return;
    if (e.code === 'KeyQ') { cycleElement(1); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (!m) return;
    const p = slotPower(settings.element, +m[2]);
    if (p && use(p)) keyPower.set(e.code, p.id);
  });

  let aimSendT = 0;
  function update(dt, renderer) {
    for (const p of registry) p.cooldownLeft = Math.max(0, p.cooldownLeft - dt);
    // poder próprio que segue a mira: manda o raio (multiplayer) umas 20 vezes por segundo
    aimSendT -= dt;
    if (world.onAim && aimSendT <= 0 && active.some((a) => a.body === player && a.inst.liveAim)) { aimSendT = 0.05; world.onAim(aimRay()); }
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      if (a.inst.release && !a.calm && noPowersAt(a.body.position)) { a.calm = true; a.inst.release(); } // entrou na torre segurando um poder: ele acaba
      if (!withCaster(a.body, () => a.update(dt))) active.splice(i, 1);
    }
    explosions.update(dt);
    updateStowed();
    if (!world.headless) { fx.update(dt, camera, renderer); hud.update(); }
    else fx.tickBurning?.(dt); // servidor: só conta o tempo das chamas (fx-null.js)
  }

  // ---------- HUD (barra de poderes + mira) ----------
  const hud = (() => {
    const css = document.createElement('style');
    css.textContent = `
      #powerbar { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; gap: 10px; z-index: 5; pointer-events: none; font-family: system-ui, sans-serif; }
      #powerbar .slot { position: relative; width: 58px; height: 58px; border-radius: 12px; background: rgba(20,12,8,.62); border: 2px solid rgba(255,170,80,.55); box-shadow: 0 2px 10px rgba(0,0,0,.35); overflow: hidden; transition: transform .12s, border-color .12s; }
      #powerbar .slot .ic { position: absolute; inset: 0; display: grid; place-items: center; font-size: 27px; }
      #powerbar .slot .key { position: absolute; left: 5px; top: 3px; font-size: 11px; font-weight: 700; color: #ffd9a8; text-shadow: 0 1px 2px #000; }
      #powerbar .slot .cd { position: absolute; inset: 0; background: conic-gradient(rgba(0,0,0,.68) var(--p), transparent 0); }
      #powerbar .slot .t { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; font-weight: 700; font-size: 15px; text-shadow: 0 1px 3px #000; }
      #powerbar .slot .nm { position: absolute; left: 0; right: 0; bottom: 2px; text-align: center; font-size: 9px; color: #ffe6c8; text-shadow: 0 1px 2px #000; white-space: nowrap; }
      #powerbar .slot.ready { border-color: rgba(255,190,90,.95); }
      #powerbar .slot.fire { transform: scale(1.12); border-color: #fff3c0; }
      #powerbar .slot.deny { border-color: #ff4a3a; }
      #powerbar .slot.locked { filter: grayscale(1) brightness(.55); }
      #powerbar .slot .lk { position: absolute; inset: 0; display: none; place-items: center; font: 800 11px system-ui, sans-serif; color: #ffd9a8; text-shadow: 0 1px 3px #000; padding-top: 22px; }
      #powerbar .slot.locked .lk { display: grid; }
      #powerbar .slot.locked .lk::before { content: '🔒'; position: absolute; top: 12px; font-size: 18px; filter: none; }
      #powerel { position: fixed; left: 50%; bottom: 84px; transform: translateX(-50%); z-index: 5; pointer-events: none; font: 700 12px system-ui, sans-serif; color: #ffe6c8; text-shadow: 0 1px 3px #000; padding: 3px 10px; border-radius: 10px; background: rgba(20,12,8,.5); transition: transform .15s; }
      #powerel.pop { transform: translateX(-50%) scale(1.2); }
      #crosshair { position: fixed; left: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px; border-radius: 50%; background: rgba(255,230,200,.9); box-shadow: 0 0 0 2px rgba(0,0,0,.35); z-index: 5; pointer-events: none; }
    `;
    document.head.appendChild(css);
    // cores de cada elemento na barra (refeito quando o editor cria um elemento)
    const elCss = document.createElement('style');
    document.head.appendChild(elCss);
    const restyle = () => {
      elCss.textContent = Object.entries(ELEMENTS).filter(([id]) => id !== 'fire').map(([id, e]) => `
      #powerbar .slot.${id} { border-color: rgba(${e.border},.6); background: rgba(${e.bg},.62); }
      #powerbar .slot.${id}.ready { border-color: rgba(${e.border},.95); }`).join('');
    };
    restyle();
    const bar = document.createElement('div');
    bar.id = 'powerbar';
    document.body.appendChild(bar);
    const cross = document.createElement('div');
    cross.id = 'crosshair';
    cross.style.top = `${(1 - (AIM_NDC_Y + 1) / 2) * 100}%`;
    document.body.appendChild(cross);
    const elLabel = document.createElement('div');
    elLabel.id = 'powerel';
    document.body.appendChild(elLabel);
    const slots = new Map();
    return {
      restyle,
      remove(p) { slots.get(p)?.el.remove(); slots.delete(p); },
      flashElement() { elLabel.classList.add('pop'); setTimeout(() => elLabel.classList.remove('pop'), 180); },
      add(p) {
        const el = document.createElement('div');
        el.className = 'slot ' + p.element;
        el.innerHTML = `<div class="ic">${powerIcon(p.icon, p.element)}</div><div class="cd"></div><div class="t"></div><div class="key">${p.slot}</div><div class="nm">${p.name}</div><div class="lk"></div>`;
        bar.appendChild(el);
        slots.set(p, { el, cd: el.querySelector('.cd'), t: el.querySelector('.t'), key: el.querySelector('.key'), n: 0, lk: el.querySelector('.lk') });
      },
      flash(p) { const s = slots.get(p); if (!s) return; s.el.classList.add('cast'); setTimeout(() => s.el.classList.remove('cast'), 200); elLabel.dataset.cast = p.name; elLabel.dataset.until = performance.now() + 1300; },
      deny(p) { const s = slots.get(p); if (!s) return; s.el.classList.add('deny'); setTimeout(() => s.el.classList.remove('deny'), 200); },
      update() {
        bar.style.display = settings.hud ? 'flex' : 'none';
        const E = elementInfo(settings.element);
        elLabel.style.display = settings.hud ? 'block' : 'none';
        const free = (p) => !world.canUse || world.canUse(p);
        const none = !registry.some((p) => !p.hidden && p.element === settings.element && (settings.showLocked || free(p)));
        const text = performance.now() < (+elLabel.dataset.until || 0) ? elLabel.dataset.cast : `${E.icon} ${E.name}${none ? ' · sem poderes ainda' : ''}${elementOrder.length > 1 ? '  ·  Q troca' : ''}`;
        if (elLabel.dataset.t !== text) { // só mexe no DOM quando muda
          elLabel.dataset.t = text;
          elLabel.textContent = text;
        }
        cross.style.display = settings.hud && settings.crosshair && options.ui.crosshair && !focusPoint() ? 'block' : 'none'; // com alvo focado, a marca do alvo é a mira
        const shown = new Map(); // poder → tecla em que ele está
        for (let n = 1; n <= 9; n++) { const sp = slotPower(settings.element, n); if (sp && !shown.has(sp) && (settings.showLocked || free(sp))) shown.set(sp, n); }
        for (const [p, s] of slots) {
          const vis = shown.has(p) ? '' : 'none';
          if (s.el.style.display !== vis) s.el.style.display = vis;
          if (vis) continue; // escondido: outro elemento ou outro nível da técnica
          const n = shown.get(p);
          if (s.n !== n) { s.n = n; s.el.style.order = n; s.key.textContent = n; }
          const left = settings.noCooldown ? 0 : p.cooldownLeft;
          const k = p.settings.cooldown > 0 ? left / p.settings.cooldown : 0;
          s.cd.style.setProperty('--p', `${k * 100}%`);
          s.t.textContent = left > 0.05 ? left.toFixed(left < 1 ? 1 : 0) : '';
          const locked = !!world.canUse && !world.canUse(p);
          s.el.classList.toggle('ready', left <= 0 && !locked);
          if (s.el.classList.contains('locked') !== locked) s.el.classList.toggle('locked', locked);
          if (locked) { const t = world.lockLabel?.(p) || ''; if (s.lk.textContent !== t) s.lk.textContent = t; }
        }
      },
    };
  })();

  // Aquecimento dos efeitos: os poderes criam materiais na hora do uso, e a GPU compila o shader
  // na primeira vez que ele aparece (no meio da luta = travada). Aqui cada poder é lançado uma vez
  // bem longe do mundo e roda alguns passos; onStep compila o que existe em cada passo.
  function warmup({ steps = 40, dt = 1 / 30, onStep = null } = {}) {
    if (world.headless || !registry.length) return;
    // boneco falso longe do mundo (o poder não toca no jogador de verdade)
    const far = new THREE.Vector3(3000, 0, 3000);
    far.y = terrainHeight(far.x, far.z);
    const dummy = {
      position: far, velocity: new THREE.Vector3(), facing: 0, action: null, selfCollider: null,
      playAction(a) { this.action = { t: 0, ...a }; },
      warm: true, // aquecimento: poderes que esperam o servidor (gravity.js) aparecem mesmo assim
      handPos(side = "R", out = new THREE.Vector3()) { return out.copy(this.position).add({ x: side === "R" ? 0.4 : -0.4, y: 1.3, z: 0.3 }); },
    };
    quiet = true;
    const windWas = { boost: wind.boost, bx: wind._boostDir?.x, by: wind._boostDir?.y, n: wind.blasts.length };
    for (const p of registry) {
      try { castRemote(p.id, { caster: dummy, aim: [far.x + 14, far.y, far.z], dir: [1, 0, 0] }); }
      catch (e) { console.warn("[poderes] aquecimento:", p.id, e); }
    }
    for (let i = 0; i < steps; i++) { update(dt); onStep?.(i); }
    for (const a of active) if (a.body === dummy) a.inst.release?.(); // poderes seguráveis acabam aqui
    // termina AGORA (ainda no carregamento) tudo que o aquecimento lançou: senão tornados, domínios de fogo etc.
    // continuam rodando lá longe depois de entrar e comem dezenas de ms por quadro
    for (let it = 0; it < 1500; it++) {
      let left = 0;
      for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i];
        if (a.body !== dummy) continue;
        if (!a.update(0.1)) active.splice(i, 1); else left++;
      }
      if (!left) break;
    }
    for (let i = active.length - 1; i >= 0; i--) if (active[i].body === dummy) active.splice(i, 1); // os teimosos saem da lista
    for (let i = 0; i < 60 && explosions.settings.count > 0; i++) explosions.update(0.5); // explosões do aquecimento terminam
    fx.clearParticles?.(); // e as partículas que elas deixaram lá longe somem (dezenas de milhares por quadro)
    quiet = false;
    // o vento volta ao que era (as ondas dos poderes de aquecimento não chegam no mundo)
    wind.boost = windWas.boost; if (wind._boostDir) wind._boostDir.set(windWas.bx, windWas.by); wind.blasts.length = Math.min(wind.blasts.length, windWas.n);
    world.shake && (world.shake.kick = 0);
  }

  // Quanto o poder de um corpo aumenta: Power Up (attachPowerUp) × body.powerScale (atributo
  // Técnica, progress.js) × outros que entrarem com addScale(fn(corpo) → { dmg, size } | null)
  const scalers = [(body) => body?.powerScale || null];
  function addScale(fn) { scalers.push(fn); }
  function scaleOf(body) { return combineScales(scalers.map((f) => f(body))); }
  // quanto os poderes ativos do jogador afastam a câmera (m)
  const camPull = () => { let k = 0; for (const a of active) if (a.body === player && a.inst.camPull > k) k = a.inst.camPull; return k; };
  function attachPowerUp(pu) { powerUpRef = pu; addScale((body) => pu.buffOf(body)); }

  return { get assetBase() { return world.assetBase || ''; }, settings, fx, explosions, ctx, register, unregister, setElements, use, castRemote, deliver, recastRemote, release, releaseRemote, activeOf, update, warmup, attachPowerUp, camPull, addScale, scaleOf, cycleElement, slotPower, elements: elementOrder, list: registry, active };
}
