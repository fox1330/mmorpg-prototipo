// ---------------------------------------------------------------------------
// Roteiro de filmagem. Cada cena:
//   id, seg (segundos de jogo), aquecer (segundos antes de gravar)
//   preparar(d) → { acao(t, dt), camera(t) → { p, l, fov, roll } }     d = diretor.js
// Os quadros são gravados a 60 por segundo de jogo: a edição (editor.js) escolhe a velocidade
// (1x = normal, 0.5x = câmera lenta) sem precisar regravar.
// ---------------------------------------------------------------------------
import { criarDiretor, mix, mix3, suave, sai, limite } from './diretor.js';

const FPS = 60;
// executa cada ação uma única vez quando o tempo passa do instante marcado
function marcas(lista) {
  const feito = new Set();
  return (t) => lista.forEach(([quando, fazer], i) => { if (t >= quando && !feito.has(i)) { feito.add(i); fazer(); } });
}

export const CENAS = [
  { id: 'vila', seg: 3, aquecer: 3, preparar(d) {
    d.hora(7.1);
    d.por(d.ch, 0, 40, 0);
    return { camera: (t) => { const u = suave(t / 3.4); return { p: mix3([-52, 30, 30], [-24, 11, 48], u), l: mix3([6, 2, 84], [0, 4, 82], u), fov: 46 }; } };
  } },

  { id: 'heroi', seg: 2.5, aquecer: 1, preparar(d) {
    d.hora(17.3);
    d.por(d.ch, 0, 2, 0);
    d.andar(0, 1);
    return { camera: () => { const p = d.ch.position; return { p: [p.x + 2.1, p.y + 1.75, p.z + 4.2], l: [p.x, p.y + 1.2, p.z], fov: 48, roll: -0.05 }; } };
  } },

  { id: 'voo', seg: 2.5, aquecer: 1.2, preparar(d) {
    d.hora(17.6);
    d.por(d.ch, -40, 10, 0.6, 26);
    d.andar(0.55, 0.83, { flyToggle: true });
    return { camera: (t) => { const p = d.ch.position, u = suave(t / 2.5); return { p: [p.x - mix(3, 1.6, u), p.y + mix(1.9, 1.3, u), p.z - mix(3.4, 2.4, u)], l: [p.x + 0.7, p.y + 0.7, p.z + 1.2], fov: mix(62, 74, u), roll: mix(0.12, -0.08, u) }; } };
  } },

  { id: 'combo', seg: 2.6, aquecer: 0.6, preparar(d) {
    d.hora(15.2);
    d.por(d.ch, -16, 24, 0);
    const r = d.lutador(-16, 25.5, { frente: Math.PI });
    d.pf.target = r.life;
    const golpe = (k) => () => d.pf.command(k);
    const m = marcas([[0.05, golpe('light')], [0.3, golpe('light')], [0.62, golpe('light')], [0.95, golpe('light')], [1.55, golpe('heavy')], [1.9, golpe('heavy')]]);
    return { acao: m, camera: (t) => {
      const c = d.ch.position.clone().add(r.character.position).multiplyScalar(0.5);
      const a = mix(-1.15, -2.0, suave(t / 2.6)), R = mix(4.2, 3.3, suave(t / 1.4));
      return { p: [c.x + Math.sin(a) * R, c.y + 1.7, c.z + Math.cos(a) * R], l: [c.x, c.y + 1.05, c.z], fov: 46 };
    } };
  } },

  { id: 'aereo', seg: 3.2, aquecer: 0.6, preparar(d) {
    d.hora(15.0);
    d.por(d.ch, -16, 24, 0);
    const r = d.lutador(-16, 25.4, { frente: Math.PI, roupa: 0x2d6b3a });
    d.pf.target = r.life;
    const m = marcas([[0.05, () => d.pf.startLaunch(true)], [0.45, () => d.pf.releaseLaunch()],
      [1.05, () => d.pf.command('light')], [1.4, () => d.pf.command('light')], [1.8, () => d.pf.command('light')], [2.25, () => d.pf.command('heavy')]]);
    let alvo = null;
    return { acao: m, camera: (t, dt) => {
      const c = d.ch.position.clone().add(r.character.position).multiplyScalar(0.5);
      alvo = alvo ? alvo.lerp(c, 0.12) : c.clone();
      return { p: [alvo.x - 5.2, d.solo(-16, 24) + 1.7 + (alvo.y - d.solo(-16, 24)) * 0.5, alvo.z - 1.2], l: [alvo.x, alvo.y + 0.9, alvo.z], fov: 55, roll: -0.06 };
    } };
  } },

  { id: 'fogo', seg: 2.6, aquecer: 0.8, preparar(d) {
    d.hora(18.1);
    const casas = d.g.village.houses;
    const casa = casas.reduce((a, h) => { const p = h.obj.position; return !a || p.z < a.obj.position.z ? h : a; }, null).obj.position;
    d.por(d.ch, casa.x + 2, casa.z - 17, 0);
    const m = marcas([[0.15, () => d.lancar('fireball', [casa.x, casa.y + 2, casa.z], { escala: { size: 1.8, dmg: 6 } })]]);
    return { acao: m, camera: (t) => { const p = d.ch.position, u = suave(t / 2.6);
      return { p: [p.x + mix(3.4, 4.5, u), p.y + 1.9, p.z - mix(4.5, 3, u)], l: [casa.x, casa.y + 2.2, casa.z], fov: mix(52, 44, u) }; } };
  } },

  { id: 'raio', seg: 2.4, aquecer: 0.8, preparar(d) {
    d.hora(19.0);
    d.por(d.ch, -14, 10, 0);
    const alvo = [-14, d.solo(-14, 24), 24];
    const rivais = [[-15.6, 24.2], [-12.4, 24.8], [-14, 22.6], [-13.2, 26.2]].map(([x, z], i) => d.lutador(x, z, { frente: Math.PI, roupa: [0x7a1f1f, 0x40305a, 0x2d5d6b, 0x6b5a2d][i] }));
    const m = marcas([[0.2, () => d.lancar('lstrike', alvo, { escala: { size: 1.6, dmg: 3 } })]]);
    return { acao: m, camera: (t) => { const u = suave(t / 2.4);
      return { p: [mix(-8.5, -9.5, u), d.solo(-10, 16) + mix(1.9, 2.3, u), mix(15, 17, u)], l: [-14.5, d.solo(-14, 24) + mix(4.5, 2.5, u), 24], fov: 55, roll: -0.04 }; } };
  } },

  { id: 'tornado', seg: 4.2, aquecer: 0.4, preparar(d) {
    d.hora(16.2);
    const casas = d.g.village.houses.map((h) => h.obj.position);
    const casa = casas.reduce((a, p) => (!a || p.x > a.x ? p : a), null);
    d.por(d.ch, casa.x + 16, casa.z - 12, -1);
    const m = marcas([[0.05, () => d.lancar('wtornado', [casa.x + 2, casa.y, casa.z], { escala: { size: 2.4, dmg: 8 } })]]);
    return { acao: m, camera: (t) => { const u = suave(t / 4.2);
      return { p: [casa.x + mix(34, 26, u), casa.y + mix(7, 5, u), casa.z - mix(24, 18, u)], l: [casa.x, casa.y + mix(8, 10, u), casa.z], fov: 58 }; } };
  } },

  { id: 'buraco', seg: 3.4, aquecer: 0.6, preparar(d) {
    d.hora(19.2);
    d.por(d.ch, 16, 4, 0);
    const alvo = [16, d.solo(16, 17) + 1.5, 17];
    [[13, 18], [19, 16], [16.5, 21], [14, 14]].forEach(([x, z], i) => d.lutador(x, z, { frente: Math.PI, roupa: [0x7a1f1f, 0x40305a, 0x2d5d6b, 0x6b5a2d][i] }));
    const m = marcas([[0.1, () => d.lancar('cp_poder_2', alvo)]]);
    return { acao: m, camera: (t) => { const u = suave(t / 3.4);
      return { p: [mix(22.5, 21, u), d.solo(16, 4) + mix(3.2, 3.6, u), mix(-1, 3, u)], l: [15.5, alvo[1] + 0.8, 16], fov: 55, roll: 0.05 }; } };
  } },

  { id: 'transforma', seg: 3.2, aquecer: 0.8, preparar(d) {
    d.hora(18.2);
    d.por(d.ch, 0, 20, Math.PI);
    const m = marcas([[0.05, () => d.g.powerUp.start(d.ch, { element: 'fire' })], [1.45, () => { d.g.powerUp.release(d.ch); d.g.forms.set(d.ch, 'tiger'); }]]);
    return { acao: m, camera: (t) => { const p = d.ch.position, u = sai(t / 1.45), v = sai((t - 1.45) / 1.2);
      return { p: [p.x + mix(2.6, 0.9, u) + v * 0.6, p.y + mix(1.5, 0.7, u), p.z - mix(5.5, 3.2, u) - v * 1.8], l: [p.x, p.y + 1.35 + v * 0.35, p.z], fov: 50 + v * 8, roll: mix(0, -0.06, u) }; } };
  } },

  { id: 'kheigar', seg: 3.6, aquecer: 1.6, preparar(d) {
    d.hora(17.5);
    d.por(d.ch, -26, 14, 0);
    d.g.forms.set(d.ch, 'tiger', { quiet: true });
    const k = d.g.kheigars.spawn({ x: -26, z: 22 }, Math.PI);
    d.pf.target = k.life;
    const golpe = (q) => () => d.pf.command(q);
    const m = marcas([[0.1, golpe('light')], [0.45, golpe('light')], [0.85, golpe('light')], [1.3, golpe('heavy')], [1.9, golpe('light')], [2.3, golpe('light')], [2.7, golpe('heavy')]]);
    let c = null, eixo = null;
    return { acao: (t) => { m(t); }, camera: (t) => {
      const h = d.ch.position, o = k.character.position;
      const meio = h.clone().add(o).multiplyScalar(0.5);
      c = c ? c.lerp(meio, 0.12) : meio.clone();
      // sempre de lado em relação à linha entre os dois (ninguém esconde ninguém)
      const lado = Math.atan2(o.x - h.x, o.z - h.z) + Math.PI / 2;
      if (eixo === null) eixo = lado; else eixo += Math.atan2(Math.sin(lado - eixo), Math.cos(lado - eixo)) * 0.08;
      const longe = Math.max(7, h.distanceTo(o) * 1.1 + 4.5), ang = eixo + mix(-0.3, 0.3, suave(t / 3.6));
      return { p: [c.x + Math.sin(ang) * longe, c.y + 2.0, c.z + Math.cos(ang) * longe], l: [c.x, c.y + 1.9, c.z], fov: 50, roll: -0.04 };
    } };
  } },

  { id: 'lobo', seg: 2.2, aquecer: 2.5, preparar(d) {
    d.hora(18.9);
    d.por(d.ch, -10, 40, Math.PI);
    d.g.werewolf.settings.follow = true; d.g.werewolf.settings.speed = 4.5;
    d.g.werewolf.state.position.set(-10, d.solo(-10, 24), 24);
    return { camera: (t) => { const p = d.ch.position, w = d.g.werewolf.state.position, u = suave(t / 2.2);
      return { p: [p.x + mix(1.6, 1.1, u), p.y + 1.6, p.z + mix(3.6, 2.6, u)], l: [w.x, w.y + 1.7, w.z], fov: mix(48, 38, u), roll: 0.05 }; } };
  } },

  { id: 'colosso', seg: 3.6, aquecer: 0.3, preparar(d) {
    d.hora(18.8);
    d.por(d.ch, -2, 4, 0);
    const b = d.g.bosses.spawn('colossus', { x: -2, z: 30 }, Math.PI);
    return { camera: (t) => { const p = d.ch.position, u = suave(t / 3.6);
      return { p: [p.x + mix(3, 2, u), p.y + mix(1.7, 2.0, u), p.z + mix(2, 8, u)], l: [b.st.pos.x, b.st.pos.y + mix(5, 8.5, u), b.st.pos.z], fov: 58, roll: -0.03 }; } };
  } },

  { id: 'colosso2', seg: 4.5, aquecer: 4.5, preparar(d) {
    d.hora(18.8);
    d.por(d.ch, -2, 16, 0);
    d.g.forms.set(d.ch, 'tiger', { quiet: true });
    const b = d.g.bosses.spawn('colossus', { x: -2, z: 30 }, Math.PI);
    const tiro = () => d.lancar('fireball', [b.st.pos.x, b.st.pos.y + 7, b.st.pos.z], { escala: { size: 0.8, dmg: 4 } });
    const m = marcas([[1.2, tiro], [2.4, () => d.lancar('lstrike', [b.st.pos.x, b.st.pos.y + 8, b.st.pos.z], { escala: { size: 1.0, dmg: 3 } })], [3.6, tiro]]);
    return { acao: m, camera: (t) => { const u = suave(t / 4.5), a = mix(2.5, 3.9, u);
      return { p: [b.st.pos.x + Math.sin(a) * mix(24, 20, u), b.st.pos.y + mix(4, 9, u), b.st.pos.z + Math.cos(a) * mix(24, 20, u)], l: [b.st.pos.x, b.st.pos.y + 6, b.st.pos.z], fov: 55, roll: 0.04 }; } };
  } },

  { id: 'final', seg: 4, aquecer: 2, preparar(d) {
    d.hora(17.75);
    d.por(d.ch, 0, 12, 0);
    return { camera: (t) => { const u = suave(t / 4); const p = d.ch.position;
      return { p: [p.x - mix(1.5, 4, u), p.y + mix(2.2, 9, u), p.z - mix(4.5, 16, u)], l: [p.x, p.y + mix(2, 6, u), p.z + 40], fov: 50 }; } };
  } },
].map((c) => ({ fps: FPS, ...c }));

// chamado pelo gravar.mjs: monta a cena e define window.__quadro(i, guardar)
export async function preparar(id) {
  const cena = CENAS.find((c) => c.id === id);
  const d = await criarDiretor();
  const s = cena.preparar(d);
  const ms = 1000 / cena.fps;
  let t = -cena.aquecer;
  const passo = () => {
    d.atualizar(ms / 1000);
    d.camera = s.camera(Math.max(0, t), ms / 1000);
    window.__passo(ms);
    t += ms / 1000;
  };
  d.camera = s.camera(0, ms / 1000);
  while (t < -1e-6) passo();
  t = 0;
  window.__quadro = (i, guardar) => {
    s.acao?.(t);
    passo();
    return guardar ? d.g.renderer.domElement.toDataURL('image/jpeg', 0.93) : '';
  };
}
