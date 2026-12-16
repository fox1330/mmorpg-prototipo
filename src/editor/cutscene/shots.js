// Enquadramentos prontos do editor de cutscenes: posição da câmera em volta do ator (x = esquerda dele,
// y = altura, z = frente dele), altura do olhar, campo de visão e tempo depois da agulha (s).
// As medidas são para 1,7 m de altura; o editor aumenta para criaturas grandes.
const turn = (i) => [Math.sin(i * Math.PI / 2 + 0.4) * 4.5, 1.9, Math.cos(i * Math.PI / 2 + 0.4) * 4.5, 1.3, 48, i];

export const SHOTS = {
  costas: { name: 'Atrás do ator', keys: [[0.6, 2.1, -4.2, 1.4, 50]] },
  frente: { name: 'De frente', keys: [[0.5, 1.6, 3.4, 1.35, 45]] },
  close: { name: 'Close no rosto', keys: [[0.25, 1.65, 1.5, 1.6, 34]] },
  perfil: { name: 'De lado', keys: [[3.2, 1.5, 0.4, 1.3, 42]] },
  heroi: { name: 'De baixo (herói)', keys: [[0.9, 0.35, 2.6, 1.5, 46]] },
  geral: { name: 'Plano geral', keys: [[7, 4.5, 10, 1, 45]] },
  cima: { name: 'De cima', keys: [[0, 13, 0.4, 0, 45]] },
  orbita: { name: 'Órbita (4 s)', ease: 'linear', keys: [0, 1, 2, 3, 4].map(turn) },
  aproxima: { name: 'Aproximar (3 s)', keys: [[0.8, 1.9, 6, 1.4, 50, 0], [0.35, 1.65, 1.9, 1.6, 36, 3]] },
  revela: { name: 'Revelar o lugar (4 s)', keys: [[0.3, 1.7, 1.8, 1.6, 38, 0], [3, 7, 14, 1, 52, 4]] },
};
