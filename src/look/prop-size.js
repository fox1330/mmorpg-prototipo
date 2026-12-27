// tamanho natural (largura, altura, profundidade em m) das peças prontas de src/look/props.js
export const PROP_SIZE = {
  'peca-arvore': [0.6, 8.5, 0.6], 'peca-arvore2': [0.6, 7, 0.6], 'peca-poste': [0.4, 6.4, 0.4], 'peca-postinho': [0.3, 4.2, 0.3], 'peca-carro': [1.9, 1.45, 4.5], 'peca-suv': [2, 1.85, 4.8], 'peca-taxi': [1.9, 1.45, 4.5],
  'peca-onibus': [2.5, 3.1, 10], 'peca-ponto': [4.6, 2.8, 1.6], 'peca-baliza': [0.26, 0.9, 0.26], 'peca-jardineira': [2.6, 1.15, 0.9], 'peca-banco': [2, 0.9, 0.7], 'peca-lixeira': [0.6, 1, 0.6],
  'peca-semaforo': [0.35, 5.6, 0.35], 'peca-hidrante': [0.4, 0.85, 0.4], 'peca-banca': [3.4, 2.9, 2.2], 'peca-arbusto': [1.6, 1.2, 1.6], 'peca-canteiro': [2.6, 0.7, 2.6],
  'peca-ar': [0.9, 0.7, 0.4], 'peca-escada': [4.3, 3.2, 1.2], 'peca-sacada': [2.7, 1.1, 0.8], 'peca-toldo': [4.4, 1, 1.25], 'peca-placa': [0.2, 1, 1.1], 'peca-placa2': [0.2, 1.05, 1.1], 'peca-placa3': [0.2, 3.4, 1.1],
  'peca-mesa': [2, 2.7, 2], 'peca-bicicletas': [2.4, 1.05, 1.7], 'peca-jornal': [3.2, 2.8, 2.2], 'peca-correio': [0.5, 1.3, 0.46], 'peca-vaso': [0.6, 1.7, 0.6], 'peca-sacos': [1.8, 0.8, 1], 'peca-outdoor': [8.4, 5.4, 1.2],
  'peca-arco': [8, 4, 2], 'peca-arco2': [8, 4, 2], 'peca-coluna': [1.3, 4.2, 1.3], 'peca-pedra': [2.4, 1.6, 2.2], 'peca-estandarte': [0.3, 4.4, 0.3], 'peca-lenha': [2, 1, 0.8], 'peca-carroca': [2, 1.5, 3.4],
};
// peças de beco e de telhado (src/look/props-beco.js)
export const BECO_PROPS = {
  cacamba: ['caçamba de lixo', 1.9, 1.35, 1.05], latas: ['latões de lixo', 1.3, 0.95, 0.6], caixas: ['caixas de papelão', 1.5, 0.85, 0.9], paletes: ['paletes e garrafas', 1.25, 1.1, 0.95], bici: ['bicicleta encostada', 1.75, 1.05, 0.5],
  tubo: ['cano de chuva (parede)', 0.3, 12, 0.22], medidor: ['relógios de luz (parede)', 0.95, 1.6, 0.24], cartazes: ['cartazes colados (parede)', 2.5, 1.5, 0.05], varal: ['varal de roupa (entre paredes)', 3, 1.42, 0.24], luzinhas: ['cordão de luzes (entre paredes)', 3, 0.72, 0.12],
  gato: ['gato', 0.26, 0.47, 0.36], floreira: ['floreira de janela (parede)', 1.26, 0.5, 0.36], caixadagua: ["caixa d'água de madeira", 3, 5.25, 3], antena: ['antena e parabólica', 1.6, 3.5, 1.3], exaustor: ['exaustor de telhado', 3.1, 1.45, 1.6], chamine: ['chaminé de tijolo', 0.84, 1.75, 0.64],
};
for (const [k, [, w, h, d]] of Object.entries(BECO_PROPS)) PROP_SIZE['peca-' + k] = [w, h, d];
// peças de casa (src/look/props-casa.js): bairro rico e Baixada
export const CASA_PROPS = {
  'janela-nobre': ['janela de pedra com frontão', 1.78, 2.8, 0.34], 'janela-arco': ['janela em arco', 1.8, 3.1, 0.34], 'porta-nobre': ['porta dupla com lanternas', 2.6, 3.44, 0.46], balaustrada: ['balaústres de pedra', 3, 1.04, 0.4], gradil: ['gradil de ferro com lanças', 3, 1.8, 0.12],
  'coluna-nobre': ['coluna canelada', 1.2, 6, 1.2], mansarda: ['água-furtada', 1.9, 2.1, 1.6], urna: ['urna de pedra com flores', 0.9, 1.6, 0.9], hera: ['hera na parede', 4, 5, 0.3], roseira: ['roseira (cor das flores)', 2.6, 0.95, 0.95], cipreste: ['cipreste', 0.5, 6, 0.5], palmeira: ['palmeira imperial', 0.6, 10.5, 0.6], estatua: ['estátua de jardim', 1.1, 3.3, 1.1],
  'janela-grade': ['janela com grade', 1.3, 1.2, 0.24], 'janela-madeira': ['janela com folhas de madeira', 2, 1.26, 0.2], 'porta-ferro': ['porta de ferro', 1, 2.16, 0.14], 'portao-enrolar': ['portão de enrolar', 2.8, 2.58, 0.24], vergalhao: ['espera de coluna com vergalhão', 0.3, 1.5, 0.3], fios: ['fios entre postes', 17, 1.5, 0.6], 'poste-fios': ['poste de concreto com transformador', 0.4, 8, 0.4],
  tanque: ['tanque de lavar roupa', 1.2, 1.25, 0.6], 'caixa-azul': ["caixa d'água azul", 1.4, 1.35, 1.4], moto: ['moto', 0.7, 1.2, 1.9],
};
for (const [k, [, w, h, d]] of Object.entries(CASA_PROPS)) PROP_SIZE['peca-' + k] = [w, h, d];
// peças do campo (src/look/props-campo.js): sítio e beira de estrada
export const CAMPO_PROPS = {
  'cerca-campo': ['cerca de madeira', 3, 1.4, 0.2], 'muro-pedra': ['muro de pedra seca', 3, 0.98, 0.55], feno: ['rolo de feno', 1.25, 1.42, 1.44], fardos: ['fardos de feno', 2.1, 0.92, 1.5], espantalho: ['espantalho', 0.5, 2.2, 0.5], poco: ['poço de pedra', 2, 2.9, 2],
  cocho: ['cocho com água', 2, 0.65, 0.7], trator: ['trator', 1.9, 2.7, 3.6], carrinho: ['carrinho de mão', 0.7, 0.9, 1.7],
};
for (const [k, [, w, h, d]] of Object.entries(CAMPO_PROPS)) PROP_SIZE['peca-' + k] = [w, h, d];
// peças de interior (src/look/props-int.js): [nome, largura, altura, profundidade]. Costas em z = -d/2, frente para +z.
export const INT_PROPS = {
  'int-balcao': ['balcão da recepção', 6, 1.15, 1], 'int-sofa': ['sofá de couro', 2.4, 0.9, 1], 'int-poltrona': ['poltrona', 0.95, 0.85, 0.95], 'int-mesinha': ['mesa de centro', 1.3, 0.62, 0.75], 'int-planta': ['planta alta', 0.9, 1.9, 0.9],
  'int-lustre': ['lustre', 2.6, 2.1, 2.6], 'int-luz': ['luz de teto', 1.7, 0.1, 0.95], 'int-lifte': ['moldura do elevador', 2.6, 2.9, 0.16], 'int-porta': ['porta de apartamento', 1.3, 2.5, 0.12], 'int-arandela': ['arandela', 0.16, 0.42, 0.16],
  'int-quadro': ['quadro', 1.3, 0.9, 0.05], 'int-beliche': ['beliche', 2.2, 1.95, 1.15], 'int-tv': ['televisão', 1.75, 1.02, 0.08], 'int-rack': ['rack com livros e lanterna', 2.3, 0.95, 0.48], 'int-tapete': ['tapete', 3.4, 0.02, 2.5],
  'int-cortina': ['cortina', 0.9, 2.65, 0.22], 'int-bandeira': ['bandeira da máscara', 1, 1.6, 0.04], 'int-portavidro': ['porta de vidro (moldura)', 4, 2.7, 0.14], 'int-pia': ['pia com espelho', 1.5, 2.1, 0.55], 'int-privada': ['vaso sanitário', 0.45, 0.85, 0.7],
  'int-box': ['chuveiro', 1, 2.2, 1], 'int-cama': ['cama de casal', 1.8, 1.15, 2.15], 'int-cozinha': ['cozinha', 2.6, 2.3, 0.65], 'int-estante': ['estante de livros', 1.3, 2.2, 0.36], 'int-jantar': ['mesa de jantar', 1.8, 0.95, 1.8],
  'int-bar': ['balcão de bar', 4, 1.12, 0.7], 'int-garrafas': ['prateleira de garrafas', 4, 2.7, 0.42], 'int-banqueta': ['banqueta', 0.42, 0.78, 0.42], 'int-mesabar': ['mesa de bar com cadeiras', 1.9, 1.05, 0.85], 'int-gondola': ['gôndola de mercado', 2.4, 1.7, 0.85],
  'int-geladeira': ['geladeira de bebidas', 2.4, 2.15, 0.7], 'int-caixa': ['caixa (loja)', 1.9, 1.35, 0.75], 'int-arara': ['arara de roupas', 1.7, 1.55, 0.6], 'int-manequim': ['manequim', 0.5, 1.8, 0.4], 'int-sinuca': ['mesa de sinuca', 2.6, 0.9, 1.5],
  'int-jukebox': ['jukebox', 0.95, 1.55, 0.6], 'int-pendente': ['luminária pendente', 0.46, 1.3, 0.46], 'int-neon': ['neon (taça)', 1.1, 1.4, 0.06], 'int-canos': ['canos no teto', 6, 0.5, 0.9], 'int-tubo': ['lâmpada fluorescente', 1.5, 0.12, 0.2],
  'int-caixotes': ['caixotes', 1.9, 1.7, 1.3], 'int-gerador': ['gerador', 2.6, 1.7, 1.2], 'int-expositor': ['mesa de livros', 1.6, 1.05, 0.9], 'int-folha': ['folha da porta do elevador', 0.92, 2.36, 0.05], 'int-placa': ['placa de número', 0.34, 0.2, 0.03],
  'varanda': ['sacada de vidro', 4, 1.4, 1.7], 'guarda': ['guarda-corpo de vidro', 4, 1.1, 1.7], 'grade': ['guarda-corpo reto', 2, 1.1, 0.08], 'marquise': ['marquise de vidro', 9, 0.7, 4.4],
};
for (const [k, [, w, h, d]] of Object.entries(INT_PROPS)) PROP_SIZE['peca-' + k] = [w, h, d];
