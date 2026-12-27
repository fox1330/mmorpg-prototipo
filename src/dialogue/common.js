// ---------------------------------------------------------------------------
// Frases de reserva da conversa: usadas quando o NPC não tem as próprias (NPC novo do editor, só com `lines`)
// e nas opções que o motor acrescenta (mudar de assunto, despedir-se). Dados puros.
// ---------------------------------------------------------------------------
export const GREET = [
  { when: 'susto', text: 'Espera, deixa eu respirar. Você viu aquilo? Eu saí do chão!' },
  { when: 'susto', text: 'Tô inteiro? Conta os meus dedos aí, por favor.' },
  { when: 'susto', text: 'Se for para voar de novo, me avisa antes. Meu coração agradece.' },
  { when: 'ruina', text: 'Olha o estado disso aqui. Quem vai pagar o conserto, hein?' },
  { when: 'ruina', text: 'Cuidado onde pisa, tem pedaço de parede para todo lado.' },
  { when: 'vento', text: 'Fala alto! Com esse vento eu não escuto nada!' },
  { when: 'vento', text: 'Segura firme aí que hoje o vento tá bravo.' },
  { when: 'primeira', text: 'Oi. Acho que a gente ainda não se conhece.' },
  { when: 'primeira', text: 'Cara nova! Tudo bem por aí?' },
  { when: 'amigo', text: 'Olha quem apareceu! Já tava sentindo falta.' },
  { when: 'frio', text: 'Ah. É você.' },
  { when: 'manha', text: 'Bom dia! Já tomou café?' },
  { when: 'tarde', text: 'Boa tarde. Precisa de alguma coisa?' },
  { when: 'noite', text: 'Boa noite. Tarde para estar na rua, não acha?' },
  { when: '', text: 'Oi. Pode falar.' },
  { when: '', text: 'E aí, tudo certo?' },
];
export const CHAT = 'E as novidades, tem alguma?';
export const ENOUGH = ['Por hoje é isso. Já falei até demais.', 'Agora acabou o assunto. Sua vez.', 'De novidade é só. Passa amanhã que eu invento mais.', 'É tudo o que eu sei. Juro.'];
export const BYE = ['Até mais.', 'Se cuida.', 'A gente se vê.', 'Vai pela sombra.'];
export const BYE_ASK = ['Preciso ir. Até mais!', 'Vou indo. Se cuida.', 'É isso. Até a próxima!'];
export const BACK_ASK = ['Mudando de assunto…', 'Outra coisa…', 'Entendi. Mas me diz…'];
export const MORE_ASK = 'Tem mais uma coisa…';
// depois de uma resposta, quando a conversa volta ao começo sem fala nova
export const QUEST_ASK = {
  offer: ['Tá precisando de ajuda com alguma coisa?', 'Tem trabalho para mim?', 'Posso ajudar em algo?'],
  ready: ['Fiz o que você pediu.', 'Terminei aquele trabalho.', 'Voltei. Está feito.'],
  talk: ['Posso te perguntar uma coisa?'],
  progress: ['Como era mesmo o que você pediu?', 'Sobre aquele trabalho…'],
};
