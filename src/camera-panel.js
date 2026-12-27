// Aba "Câmera" do painel dev: tudo que a câmera em terceira pessoa (src/controls.js) permite ajustar.
// ctx: { tpc, combat, player }
// Rapidez (followH, zoomSmooth...): maior = mais firme; menor = mais suave.
// Nenhum parâmetro tem limite máximo (o painel deixa digitar qualquer valor).
export function buildCameraPanel(gui, { tpc, combat, player }, grow = (c) => c) {
  const S = tpc.settings, P = tpc.pivot, FS = tpc.followSettings, L = tpc.lockSettings;

  const fs = gui.addFolder('Sensibilidade');
  grow(fs.add(S, 'sensX', 0, 5, 0.05).name('Mouse horizontal (x)'));
  grow(fs.add(S, 'sensY', 0, 5, 0.05).name('Mouse vertical (x)'));
  fs.add(S, 'invertX').name('Inverter horizontal');
  fs.add(S, 'invertY').name('Inverter vertical');
  fs.add(L, 'mouse', 0, 1, 0.01).name('Mouse mexe com alvo travado (x)');

  const fz = gui.addFolder('Distância e campo de visão');
  grow(fz.add(tpc, 'targetDistance', 1, 30, 0.1).name('Distância (m) — a roda do mouse muda').listen());
  const GG = tpc.giantSettings, fg = gui.addFolder('Luta contra gigante');
  fg.add(GG, 'on').name('Enquadrar o corpo inteiro');
  grow(fg.add(GG, 'dist', 0, 20, 0.5).name('Afasta mais (m)'));
  grow(fg.add(GG, 'fov', 0, 30, 0.5).name('Campo de visão a mais (graus)'));
  grow(fg.add(GG, 'death', 0, 15, 0.5).name('Mostra a queda dele por (s, 0 = não)'));
  grow(fg.add(GG, 'look', 0, 1, 0.01).name('Altura olhada (0 = pés, 1 = cabeça)'));
  grow(fz.add(S, 'zoomMin', 0.5, 10, 0.1).name('Zoom: mais perto (m)'));
  grow(fz.add(S, 'zoomMax', 4, 60, 0.5).name('Zoom: mais longe (m)'));
  grow(fz.add(S, 'zoomStep', 0.1, 4, 0.1).name('Zoom: passo da roda (m)'));
  grow(fz.add(S, 'zoomSmooth', 0.5, 40, 0.5).name('Zoom: rapidez para chegar'));
  grow(fz.add(S, 'fov', 20, 120, 1).name('Campo de visão (graus)'));

  const fa = gui.addFolder('Inclinação');
  grow(fa.add(S, 'pitchMin', -1.5, 0.5, 0.01).name('Olhar para cima: limite (rad)'));
  grow(fa.add(S, 'pitchMax', 0.2, 1.57, 0.01).name('Olhar para baixo: limite (rad)'));

  const fm = gui.addFolder('Suavização');
  grow(fm.add(S, 'followH', 1, 100, 0.5).name('Seguir na horizontal: rapidez'));
  grow(fm.add(S, 'followV', 1, 100, 0.5).name('Seguir na vertical: rapidez'));
  grow(fm.add(S, 'lookSmooth', 1, 100, 0.5).name('Olhar: rapidez'));
  grow(fm.add(FS, 'lagH', 0, 2, 0.01).name('Atraso horizontal máx. (m, 0 = sem limite)'));
  grow(fm.add(FS, 'lagV', 0, 2, 0.01).name('Atraso vertical máx. (m, 0 = sem limite)'));
  grow(fm.add(FS, 'lagLook', 0, 2, 0.01).name('Atraso do olhar máx. (m)'));
  grow(fm.add(FS, 'distScale', 1, 16, 0.5).name('Limite vertical encolhe abaixo de (m de distância)'));

  const fo = gui.addFolder('Deslocamento');
  grow(fo.add(S, 'shoulder', -5, 5, 0.05).name('Câmera para o lado (m)'));
  grow(fo.add(S, 'lookX', -5, 5, 0.05).name('Olhar para o lado (m)'));
  grow(fo.add(S, 'lookY', -5, 5, 0.05).name('Olhar para cima (m)'));
  grow(fo.add(S, 'groundMin', 0, 3, 0.05).name('Folga do chão (m)'));

  // pivô: o ponto no centro da câmera
  const fp = gui.addFolder('Pivô (centro da câmera)');
  fp.add(P, 'mode', { 'Corpo (pés + deslocamento)': 'body', 'Osso do personagem': 'bone', 'Ponto fixo no mundo': 'world' }).name('O que a câmera segue');
  const info = {};
  Object.defineProperty(info, 'agora', { get: () => tpc.pivotState, enumerable: true });
  fp.add(info, 'agora').name('Seguindo agora').listen().disable();
  const fb = fp.addFolder('Corpo');
  grow(fb.add(P, 'offY', -2, 6, 0.05).name('Altura a partir dos pés (m)'));
  grow(fb.add(P, 'offX', -5, 5, 0.05).name('Para a direita da câmera (m)'));
  grow(fb.add(P, 'offZ', -5, 5, 0.05).name('Para a frente da câmera (m)'));
  const fk = fp.addFolder('Osso do personagem');
  const bone = fk.add(P, 'bone').name('Nome do osso (clique para listar)');
  // lista de ossos do modelo atual (modelo importado ou boneco): sugestões ao clicar no campo
  const dl = document.createElement('datalist'); dl.id = 'cam-bones';
  bone.domElement.append(dl); bone.$input.setAttribute('list', 'cam-bones');
  const refill = () => {
    const names = [];
    player?.model?.root?.traverse((o) => { if (o.name && !o.isMesh && !o.isLight && !o.isCamera && !names.includes(o.name)) names.push(o.name); });
    dl.innerHTML = '';
    for (const n of names) { const op = document.createElement('option'); op.value = n; dl.append(op); }
  };
  bone.$input.addEventListener('focus', refill);
  grow(fk.add(P, 'boneY', -3, 3, 0.05).name('Subir a partir do osso (m)'));
  grow(fk.add(P, 'boneX', -3, 3, 0.05).name('Para a direita da câmera (m)'));
  grow(fk.add(P, 'boneZ', -3, 3, 0.05).name('Para a frente da câmera (m)'));
  const fw = fp.addFolder('Ponto fixo no mundo');
  grow(fw.add(P, 'worldX', -2000, 2000, 0.5).name('X'));
  grow(fw.add(P, 'worldY', -100, 500, 0.5).name('Y (altura)'));
  grow(fw.add(P, 'worldZ', -2000, 2000, 0.5).name('Z'));
  fw.add({ usar() { const p = player.object.position; P.worldX = +p.x.toFixed(1); P.worldY = +(p.y + 1.6).toFixed(1); P.worldZ = +p.z.toFixed(1); fw.controllersRecursive().forEach((c) => c.updateDisplay()); } }, 'usar').name('Usar a posição atual do jogador');

  const fd = gui.addFolder('Dash: campo de visão');
  grow(fd.add(FS, 'fovBoost', 0, 60, 1).name('Graus a mais'));
  grow(fd.add(FS, 'fovIn', 1, 40, 0.5).name('Rapidez para abrir'));
  grow(fd.add(FS, 'fovOut', 1, 40, 0.5).name('Rapidez para fechar'));

  const fc = gui.addFolder('Câmera travada no alvo');
  grow(fc.add(L, 'shoulder', -3, 3, 0.05).name('Para o lado (m)'));
  grow(fc.add(L, 'pitch', -0.3, 1.2, 0.01).name('Inclinação'));
  grow(fc.add(L, 'focus', 0, 1, 0.01).name('Olhar para o alvo (1 = no centro)'));
  grow(fc.add(L, 'smooth', 0.5, 30, 0.1).name('Suavidade ao seguir (menor = mais suave)'));
  grow(fc.add(L, 'turn', 0.5, 30, 0.1).name('Rapidez para virar'));
  grow(fc.add(L, 'distance', 2, 16, 0.1).name('Distância mínima'));
  grow(fc.add(L, 'maxTurn', 0, 30, 0.5).name('Giro máximo (rad/s, 0 = sem limite)'));
  grow(fc.add(L, 'frame', 0, 1, 0.01).name('Manter você na tela (0 = desliga, menor = mais no centro)'));
  grow(fc.add(combat.lockSettings, 'range', 5, 80, 1).name('Alcance para travar (m)'));
  fc.add(combat.lockSettings, 'switchOnDeath').name('Próximo alvo ao derrotar');
}
