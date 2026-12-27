import * as THREE from 'three';
import { groundAt } from './terrain.js';
import { options } from './settings/options.js';

// Teclado: usa e.code para funcionar em qualquer layout (ABNT, US...).
export class Keyboard {
  constructor() {
    this.down = new Set();
    this.virtual = null; // joystick de toque (input/touch.js): { forward, right, run }
    this.jumpPressed = false;
    this.flyPressed = false;
    addEventListener('keydown', (e) => {
      // Não mover o personagem enquanto digita no painel dev
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.code === 'KeyF' && !e.repeat) this.flyPressed = true;
      if (e.code === 'Space') { if (!e.repeat) this.jumpPressed = true; e.preventDefault(); }
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    // Evita tecla "presa" ao trocar de janela
    addEventListener('blur', () => this.down.clear());
    document.addEventListener('visibilitychange', () => this.down.clear());
  }
  has(...codes) { return codes.some((c) => this.down.has(c)); }
  read() {
    const input = {
      forward: (this.has('KeyW', 'ArrowUp') ? 1 : 0) - (this.has('KeyS', 'ArrowDown') ? 1 : 0),
      right: (this.has('KeyD', 'ArrowRight') ? 1 : 0) - (this.has('KeyA', 'ArrowLeft') ? 1 : 0),
      run: this.has('ShiftLeft', 'ShiftRight'),
      jump: this.jumpPressed,
      jumpHeld: this.has('Space'), // segurando (carregar o super pulo)
      chargeJump: this.has('ShiftLeft', 'ShiftRight') || document.body.classList.contains('touch'), // celular: sem Shift, segurar o botão já carrega
      flyToggle: this.flyPressed,
      up: this.has('Space') ? 1 : 0,
      down: this.has('KeyC', 'ControlLeft', 'ControlRight') ? 1 : 0,
    };
    const v = this.virtual;
    if (v && (v.forward || v.right)) {
      input.forward = Math.max(-1, Math.min(1, input.forward + v.forward));
      input.right = Math.max(-1, Math.min(1, input.right + v.right));
      input.run = input.run || v.run;
    }
    this.jumpPressed = false;
    this.flyPressed = false;
    return input;
  }
}

// Câmera em terceira pessoa orbitando o jogador.
// Clique na tela para travar o mouse (Esc libera). Sem trava, arraste com o botão.
export class ThirdPersonCamera {
  constructor(camera, dom) {
    this.camera = camera;
    this.yaw = Math.PI;      // começa atrás do jogador (que olha para +Z)
    this.pitch = 0.35;
    this.distance = 5.2;
    this.targetDistance = 5.2;
    this.target = new THREE.Vector3();
    this.initialized = false;
    this.dragging = false;
    // Alvo travado (combate): { pos: Vector3 vivo, height } ou null. Com alvo, a câmera fica
    // atrás do jogador olhando para o alvo, deslocada para o lado (ombro) para o alvo aparecer.
    this.lock = null;
    // focus 1 = alvo no centro da tela; smooth = rapidez com que o olhar acompanha o alvo (menor = mais suave)
    this.lockSettings = { shoulder: 1.4, pitch: 0.2, focus: 1, turn: 7, distance: 6, mouse: 0.35, smooth: 7, maxTurn: 8, frame: 0.75 };
    // limite da suavização: a câmera nunca fica mais longe que isso do ponto que segue (m)
    //   lagH: horizontal (andar para trás não aproxima a câmera); lagV: vertical (pular não inclina a visão para baixo)
    //   lagLook: o olhar; distScale: o limite vertical diminui quando a câmera está perto (o ângulo aumentaria)
    this.followSettings = { lagH: 0.3, lagV: 0.35, lagLook: 0.35, distScale: 7, fovBoost: 12, fovIn: 14, fovOut: 6 };
    this.fovBoost = 0; // 0..1: quanto do aumento de campo de visão aplicar (dash)
    this.baseFov = camera.fov; this._fovExtra = 0;
    // Câmera (painel dev, aba Câmera). Rapidez: maior = mais firme; menor = mais suave.
    this.settings = {
      sensX: 1, sensY: 1, invertX: false, invertY: false,    // sensibilidade do mouse (x multiplica o padrão)
      zoomMin: 2.5, zoomMax: 16, zoomStep: 0.8, zoomSmooth: 10, // zoom (m) e rapidez para chegar na distância
      pitchMin: -0.35, pitchMax: 1.35,                       // inclinação mínima e máxima (rad)
      followH: 20, followV: 8, lookSmooth: 14,               // rapidez de seguir (horizontal, vertical) e do olhar
      shoulder: 0, lookX: 0, lookY: 0,                       // câmera para o lado (m); olhar deslocado (m)
      fov: camera.fov, groundMin: 0.4,                       // campo de visão (graus); folga do chão (m)
    };
    // Pivô: o ponto em volta do qual a câmera gira.
    //   body  = o corpo (pés + deslocamento); bone = um osso do personagem (+ deslocamento); world = ponto fixo no mundo.
    //   x = para a direita da câmera, y = para cima, z = para a frente da câmera.
    this.pivot = { mode: 'body', offX: 0, offY: 1.55, offZ: 0, bone: '', boneX: 0, boneY: 0, boneZ: 0, worldX: 0, worldY: 3, worldZ: 0 };
    this.boneResolver = null;   // (nome) => objeto 3D do osso (main.js liga no corpo do jogador)
    // luta contra gigante: { pos, height, w } liga aos poucos; levanta o olhar e abre o campo de visão para o corpo caber na tela
    this.giant = null; this._giantW = 0; this._giantP = new THREE.Vector3(); this._giantH = 12;
    this.giantSettings = { on: true, look: 0.5, dist: 6, fov: 8, death: 5 };
    this.pivotState = 'corpo';  // texto para o painel: o que está sendo seguido
    this._boneObj = null; this._boneName = ''; this._boneRetry = 0;
    this._focusPt = null; // ponto olhado no alvo (segue o alvo suavemente, inclusive ao trocar de alvo)
    this._lockBlend = 0;  // 0..1: entra e sai do foco aos poucos
    this._shoulder = 0;  // deslocamento atual (suave ao entrar/sair)
    this._lookAt = new THREE.Vector3();

    const sens = 0.0025;
    dom.addEventListener('click', () => {
      if (document.body.classList.contains('touch')) return; // celular: sem trava de mouse
      if (document.pointerLockElement !== dom) {
        // Em alguns ambientes (iframes) a trava falha; o arrastar com o mouse continua funcionando
        try { dom.requestPointerLock?.()?.catch?.(() => {}); } catch {}
      }
    });
    dom.addEventListener('mousedown', () => { this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === dom || this.dragging) {
        this.rotate(e.movementX, e.movementY);
      }
    });
    this._sens = sens;
    dom.addEventListener('wheel', (e) => {
      this.zoom(Math.sign(e.deltaY) * this.settings.zoomStep * options.camera.zoom);
      e.preventDefault();
    }, { passive: false });
  }

  // girar (pixels de mouse / dedo). Travado no alvo: só ajusta um pouco (a câmera segue o alvo)
  rotate(dx, dy) {
    const k = (this.lock ? this.lockSettings.mouse : 1) * this._sens, S = this.settings, U = options.camera; // U: preferência do jogador
    this.yaw -= dx * k * S.sensX * U.sensX * (S.invertX !== U.invertX ? -1 : 1);
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k * S.sensY * U.sensY * (S.invertY !== U.invertY ? -1 : 1), S.pitchMin, S.pitchMax);
  }
  // centro do alvo travado (para a câmera e para a mira dos poderes)
  lockCenter(out = new THREE.Vector3()) {
    if (!this.lock) return null;
    return out.copy(this.lock.pos).setY(this.lock.pos.y + (this.lock.height || 1.7) * 0.62);
  }
  zoom(d) { this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + d, this.settings.zoomMin, this.settings.zoomMax); }
  // ponto que a câmera segue (pivô): corpo, osso ou ponto fixo. yaw dá os eixos de "direita" e "frente".
  pivotPoint(playerPos, out) {
    const P = this.pivot, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const rx = cy, rz = -sy, fx = -sy, fz = -cy; // direita e frente da câmera (no plano)
    if (P.mode === 'world') { this.pivotState = 'ponto fixo'; return out.set(P.worldX, P.worldY, P.worldZ); }
    if (P.mode === 'bone' && P.bone && this.boneResolver) {
      if (this._boneName !== P.bone || (this._boneObj && !this._boneObj.parent)) { this._boneObj = null; this._boneName = P.bone; this._boneRetry = 0; }
      if (!this._boneObj && (this._boneRetry -= 1) <= 0) { this._boneObj = this.boneResolver(P.bone) || null; this._boneRetry = 30; }
      if (this._boneObj) {
        this._boneObj.updateWorldMatrix(true, false);
        this._boneObj.getWorldPosition(out);
        this.pivotState = 'osso: ' + P.bone;
        return out.set(out.x + rx * P.boneX + fx * P.boneZ, out.y + P.boneY, out.z + rz * P.boneX + fz * P.boneZ);
      }
      this.pivotState = 'osso não encontrado (usando o corpo)';
    } else this.pivotState = 'corpo';
    return out.set(playerPos.x + rx * P.offX + fx * P.offZ, playerPos.y + P.offY, playerPos.z + rz * P.offX + fz * P.offZ);
  }

  update(dt, playerPos) {
    // câmera livre (editor de mapa): quem manda é ela; ao sair, volta a seguir o jogador
    if (this.freeCam) { this.freeCam.update(dt); return; }
    const desired = this.pivotPoint(playerPos, this._desired || (this._desired = new THREE.Vector3()));
    const S = this.settings;
    if (!this.initialized) { this.target.copy(desired); this.initialized = true; this._lookSm = null; }
    // Segue rápido na horizontal, um pouco mais suave na vertical (suaviza pulos)
    const kh = 1 - Math.exp(-S.followH * dt);
    const kv = 1 - Math.exp(-S.followV * dt);
    this.target.x += (desired.x - this.target.x) * kh;
    this.target.z += (desired.z - this.target.z) * kh;
    this.target.y += (desired.y - this.target.y) * kv;
    // limite da suavização (ver followSettings)
    const FS = this.followSettings;
    if (FS.lagH > 0) {
      const lx = this.target.x - desired.x, lz = this.target.z - desired.z, lh = Math.hypot(lx, lz);
      if (lh > FS.lagH) { this.target.x = desired.x + lx / lh * FS.lagH; this.target.z = desired.z + lz / lh * FS.lagH; }
    }
    if (FS.lagV > 0) {
      const mv = FS.lagV * Math.min(1, this.distance / Math.max(1, FS.distScale));
      this.target.y = THREE.MathUtils.clamp(this.target.y, desired.y - mv, desired.y + mv);
    }

    const L = this.lockSettings;
    // extraDistance: afasta a câmera (ex.: luta contra boss gigante)
    const GS = this.giantSettings, gg = GS.on ? this.giant : null; if (gg) { this._giantP.copy(gg.pos); this._giantH = gg.height; }
    this._giantW += ((gg ? gg.w : 0) - this._giantW) * (1 - Math.exp(-2.6 * dt));
    let wantDist = this.targetDistance + (this.extraDistance || 0) + GS.dist * Math.min(1.5, this._giantW);
    if (this.lock) {
      // gira para ficar atrás do jogador, de frente para o alvo
      const dx = this.lock.pos.x - playerPos.x, dz = this.lock.pos.z - playerPos.z;
      if (Math.hypot(dx, dz) > 0.3) {
        const want = Math.atan2(-dx, -dz);
        const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
        // quase em cima/embaixo do alvo a direção muda de repente: gira menos
        const near = Math.min(1, Math.hypot(dx, dz) / 2.5);
        this.yaw += diff * (1 - Math.exp(-L.turn * near * dt));
      }
      this.pitch += (L.pitch - this.pitch) * (1 - Math.exp(-3 * dt));
      wantDist = Math.max(wantDist, L.distance + (this.extraDistance || 0));
      // um no alto e o outro no chão: afasta para caberem os dois na tela
      if (L.frame > 0) wantDist += Math.min(8, Math.max(0, Math.abs(this.lock.pos.y - playerPos.y) - 3) * 0.5);
    }
    if (this.indoor) wantDist = Math.min(wantDist, this.indoor.maxDist); // dentro de um prédio: mais perto
    this.distance += (wantDist - this.distance) * (1 - Math.exp(-S.zoomSmooth * dt));
    this._shoulder += ((this.lock ? L.shoulder : 0) - this._shoulder) * (1 - Math.exp(-6 * dt));
    const ks = 1 - Math.exp(-Math.max(0.5, L.smooth) * dt);
    this._lockBlend += ((this.lock ? 1 : 0) - this._lockBlend) * ks;
    if (this.lock) {
      // centro do alvo (mesma altura da marca do alvo na tela)
      const c = this.lockCenter(this._lockTmp || (this._lockTmp = new THREE.Vector3()));
      if (!this._focusPt) this._focusPt = this._lookSm ? this._lookSm.clone() : c.clone();
      this._focusPt.lerp(c, ks);
    } else if (this._lockBlend < 0.01) this._focusPt = null;

    const cp = Math.cos(this.pitch);
    const pos = this.camera.position;
    // direita da câmera (o jogador fica à esquerda da tela, o alvo à direita)
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const sh = this._shoulder + S.shoulder, sx = rx * sh, sz = rz * sh;
    pos.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance + sx,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance + sz,
    );
    // dentro de um prédio: a câmera não atravessa parede nem teto (src/world/interiors.js liga)
    if (this.indoor) {
      const k = this.indoor.clear(this.target, pos);
      this._indoorK = k < (this._indoorK ?? 1) ? k : (this._indoorK ?? 1) + (k - (this._indoorK ?? 1)) * (1 - Math.exp(-7 * dt));
      pos.lerpVectors(this.target, pos, Math.max(0.12, this._indoorK));
    } else this._indoorK = 1;
    // Não deixa a câmera entrar no chão
    const minY = groundAt(pos.x, pos.z, this.target.y) + S.groundMin * (this.indoor ? 0.3 : 1);
    if (pos.y < minY) pos.y = minY;
    // olha um pouco na direção do alvo (o alvo fica bem enquadrado)
    const look = this._lookAt.set(this.target.x + sx + rx * S.lookX, this.target.y + S.lookY, this.target.z + sz + rz * S.lookX);
    // travado: olha para o alvo (focus 1 = alvo bem no centro da tela)
    if (this._giantW > 0.01) { // o ponto olhado sobe até a linha da câmera passar pelo meio do gigante (só quando a câmera está virada para ele)
      const gx = this._giantP.x - pos.x, gz = this._giantP.z - pos.z, gd = Math.hypot(gx, gz) || 1, face = Math.max(0, (-Math.sin(this.yaw) * gx - Math.cos(this.yaw) * gz) / gd), dT = Math.hypot(look.x - pos.x, look.z - pos.z);
      const yy = pos.y + (this._giantP.y + this._giantH * GS.look - pos.y) * Math.min(1, dT / gd); look.y += Math.max(0, yy - look.y) * Math.min(1, this._giantW) * Math.min(1, face * face * 1.3);
    }
    if (this._focusPt) look.lerp(this._focusPt, L.focus * this._lockBlend);
    this._lookSm = this._lookSm || look.clone();
    this._lookSm.lerp(look, 1 - Math.exp(-S.lookSmooth * dt));
    if (FS.lagLook > 0) {
      const ml = FS.lagLook * Math.min(1, this.distance / Math.max(1, FS.distScale)), d = this._lookSm.distanceTo(look);
      if (d > ml) this._lookSm.lerp(look, 1 - ml / d);
    }
    // campo de visão maior durante o dash (entra rápido, sai devagar)
    const wantF = (options.camera.dashFov ? FS.fovBoost : 0) * THREE.MathUtils.clamp(this.fovBoost, 0, 1);
    this._fovExtra += (wantF - this._fovExtra) * (1 - Math.exp(-(wantF > this._fovExtra ? FS.fovIn : FS.fovOut) * dt));
    this.baseFov = options.camera.fov ?? S.fov;
    const fov = this.baseFov + this._fovExtra + GS.fov * Math.min(1, this._giantW);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    // travado: o giro tem velocidade máxima (passar por cima do alvo não vira a tela de uma vez)
    const q = this._prevQ || (this._prevQ = this.camera.quaternion.clone());
    let at = this._lookSm;
    if (this.lock && L.frame > 0) {
      // nunca perde o jogador de vista: limita o quanto a câmera sobe/desce atrás do alvo
      const dx = at.x - pos.x, dz = at.z - pos.z, h = Math.max(0.01, Math.hypot(dx, dz));
      const mine = Math.atan2(this.target.y - 0.4 - pos.y, Math.max(0.01, Math.hypot(this.target.x - pos.x, this.target.z - pos.z)));
      const max = this.camera.fov * Math.PI / 360 * L.frame, a = Math.atan2(at.y - pos.y, h);
      const k = THREE.MathUtils.clamp(a, mine - max, mine + max);
      if (k !== a) at = this._frameAt = (this._frameAt || new THREE.Vector3()).set(at.x, pos.y + Math.tan(THREE.MathUtils.clamp(k, -1.5, 1.5)) * h, at.z);
    }
    this.camera.lookAt(at);
    if (this.lock && L.maxTurn > 0) this.camera.quaternion.copy(q.rotateTowards(this.camera.quaternion, L.maxTurn * dt));
    q.copy(this.camera.quaternion);
  }
}
