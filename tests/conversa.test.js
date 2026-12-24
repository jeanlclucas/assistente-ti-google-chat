/** Etapas da conversa: diagnóstico, descrição do problema e confirmação. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbiente, ia, propostaDaIa, chamadoCriado } = require('./ambiente');

test('responde a uma saudação usando a IA e guarda o histórico', () => {
  const amb = criarAmbiente({ gemini: [ia({ resposta: 'Olá, Maria! Qual é o problema?' })] });

  assert.equal(amb.enviar('bom dia'), 'Olá, Maria! Qual é o problema?');
  assert.equal(amb.estado().historico.length, 2);
  assert.equal(amb.estado().etapa, 'conversa');
});

test('fluxo completo: a IA propõe, a pessoa confirma e o chamado é aberto', () => {
  const amb = criarAmbiente({
    gemini: [propostaDaIa({ categoria: 'impressora', resumo: 'Impressora do bloco B não imprime' })],
    glpi: [chamadoCriado(123)]
  });

  amb.enviar('a impressora do bloco B não imprime');
  assert.equal(amb.estado().etapa, 'confirmacao');
  assert.equal(amb.chamados().length, 0);

  const texto = amb.enviar('sim');

  assert.match(texto, /Protocolo: #123/);
  assert.match(texto, /ticket\.form\.php\?id=123/);
  assert.deepEqual(amb.estado().historico, [], 'a conversa recomeça depois que o chamado é aberto');
  assert.equal(amb.chamados()[0].content, 'Impressora do bloco B não imprime<br><br>Pedido por: Maria');
  assert.equal(amb.chamados()[0].category.id, amb.ctx.GLPI_CATEGORIA_IMPRESSORA);
});

test('confirmação com outras palavras é interpretada pela IA', () => {
  const amb = criarAmbiente({ gemini: [propostaDaIa({ resumo: 'Tela preta' }), ia({ confirmar_abertura: true })], glpi: [chamadoCriado(5)] });

  amb.enviar('a tela do computador está preta');
  assert.match(amb.enviar('manda bala, por gentileza'), /Protocolo: #5/);
});

test('pedido de técnico sem contexto pergunta qual é o problema antes de propor', () => {
  const amb = criarAmbiente({ glpi: [chamadoCriado(77)] });

  assert.match(amb.enviar('Bom dia, quero falar com técnico'), /qual é o problema/);
  assert.equal(amb.estado().etapa, 'problema');

  assert.match(amb.enviar('o projetor da sala 12 não liga'), /Posso abrir um chamado[^]*"o projetor da sala 12 não liga"/);
  assert.match(amb.enviar('Sim, pode abrir!'), /Protocolo: #77/);

  assert.equal(amb.chamadasGemini().length, 0, 'todo o caminho funciona sem a IA');
  assert.match(amb.chamados()[0].content, /^o projetor da sala 12 não liga<br>/);
});

test('quem insiste no técnico sem contar o problema não fica preso', () => {
  const amb = criarAmbiente();

  amb.enviar('abrir chamado');
  assert.match(amb.enviar('quero um técnico'), /Posso abrir um chamado[^]*sem descrição do problema/);
});

test('dá para desistir na hora de contar o problema', () => {
  const amb = criarAmbiente();

  amb.enviar('abrir chamado');
  assert.match(amb.enviar('deixa pra lá'), /não vou abrir o chamado/);
  assert.equal(amb.estado().etapa, 'conversa');
});

test('pedido de técnico aproveita o resumo e a categoria da IA', () => {
  const amb = criarAmbiente({ gemini: [ia({ resumo: 'Wi-Fi cai toda hora', categoria: 'rede' })], glpi: [chamadoCriado(4)] });

  amb.enviar('o wi-fi cai toda hora');
  assert.match(amb.enviar('já reiniciei e nada, quero um técnico'), /"Wi-Fi cai toda hora \/ já reiniciei e nada, quero um técnico"/);

  amb.enviar('sim');
  assert.equal(amb.chamados()[0].category.id, amb.ctx.GLPI_CATEGORIA_REDE);
});

test('problema já resolvido não entra no chamado seguinte', () => {
  const amb = criarAmbiente({ gemini: [ia({ resumo: 'Wi-Fi caiu', categoria: 'rede' }), ia({ resumo: '' })], glpi: [chamadoCriado(4)] });

  amb.enviar('o wi-fi caiu');
  amb.enviar('voltou, obrigada');
  assert.match(amb.enviar('o monitor queimou, abrir chamado'), /"o monitor queimou, abrir chamado"/);

  amb.enviar('sim');
  assert.equal(amb.chamados()[0].category.id, amb.ctx.GLPI_CATEGORIA_PADRAO);
});

test('descrição longa perde o começo, e não o que a pessoa contou por último', () => {
  const amb = criarAmbiente({ gemini: [ia({ resumo: 'a'.repeat(500) })] });

  amb.enviar('problema longo');
  const texto = amb.enviar('agora saiu fumaça, abrir chamado');

  assert.match(texto, /agora saiu fumaça, abrir chamado"$/);
  assert.equal(amb.estado().resumoProblema.length, 500);
});

test('se a IA confirma o que nunca propôs, o código pergunta em vez de dizer que abriu', () => {
  const amb = criarAmbiente({
    gemini: [
      ia({ resposta: 'Posso abrir um chamado? (sim ou não)', resumo: 'Computador não liga' }),
      ia({ resposta: 'Pronto, chamado aberto!', confirmar_abertura: true, resumo: 'Computador não liga' })
    ],
    glpi: [chamadoCriado(15)]
  });

  amb.enviar('meu computador não liga');
  assert.match(amb.enviar('sim'), /Posso abrir um chamado com esta descrição[^]*"Computador não liga"/);
  assert.match(amb.enviar('sim'), /Protocolo: #15/);
});

test('"sim" repetido depois da abertura mostra o protocolo de novo', () => {
  const amb = criarAmbiente({ gemini: [ia({ resposta: 'O teclado é sem fio?' }), ia({ resposta: 'Entendi.' })], glpi: [chamadoCriado(31)] });

  amb.enviar('o mouse quebrou, abrir chamado');
  amb.enviar('sim');

  assert.equal(amb.enviar('sim'), 'Seu chamado já está aberto. Protocolo: #31');

  amb.enviar('agora o teclado falhou');
  assert.equal(amb.enviar('sim'), 'Entendi.', 'em outro assunto, o "sim" responde à nova pergunta');
});

test('em grupos, a menção ao assistente não atrapalha o "sim"', () => {
  const amb = criarAmbiente({ glpi: [chamadoCriado(8)] });
  const enviar = (texto) => amb.enviar('@Assistente de TI ' + texto, { espaco: 'spaces/grupo', argumentText: ' ' + texto });

  enviar('o mouse quebrou, abrir chamado');
  assert.match(enviar('sim'), /Protocolo: #8/);
});

test('quem diz que não quer abrir chamado continua a conversa', () => {
  for (const frase of ['não quero abrir chamado, só uma dúvida', 'nao precisa abrir chamado', 'Não quero um técnico']) {
    const amb = criarAmbiente({ gemini: [ia({ resposta: 'Claro, qual é a dúvida?' })] });

    assert.equal(amb.enviar(frase), 'Claro, qual é a dúvida?', frase);
    assert.equal(amb.estado().etapa, 'conversa', frase);
  }
});

test('recusar a abertura cancela a proposta sem consultar a IA', () => {
  for (const recusa of ['não', 'Não, obrigado.', 'não quero abrir chamado']) {
    const amb = criarAmbiente();

    amb.enviar('a impressora travou, abrir chamado');
    assert.match(amb.enviar(recusa), /não vou abrir o chamado/, recusa);
    assert.equal(amb.estado().etapa, 'conversa', recusa);
  }
});

test('um "sim" solto, sem proposta, não abre nada', () => {
  const amb = criarAmbiente({ gemini: [ia({ confirmar_abertura: true })] });

  assert.match(amb.enviar('sim'), /Posso abrir um chamado[^]*sem descrição/);
  assert.equal(amb.chamados().length, 0);
});

test('resposta que não é um "sim" ou "não" claro vai para a IA', () => {
  for (const frase of ['sim, mas antes me diz quanto tempo demora', 'e se eu abrir chamado amanhã?', 'não sei se quero abrir chamado']) {
    const amb = criarAmbiente({ gemini: [ia({ resposta: 'Entendi. Posso abrir? (sim ou não)' })] });

    amb.enviar('a impressora travou, abrir chamado');
    assert.equal(amb.enviar(frase), 'Entendi. Posso abrir? (sim ou não)', frase);
    assert.equal(amb.chamados().length, 0, frase);
    assert.equal(amb.estado().etapa, 'confirmacao', frase);
  }
});

test('repetir o pedido de técnico vale como "sim" à pergunta', () => {
  for (const frase of ['abrir chamado', 'pode abrir o chamado', 'Quero falar com técnico', 'quero um técnico', 'sim, pode abrir um chamado']) {
    const amb = criarAmbiente({ glpi: [chamadoCriado(9)] });

    amb.enviar('a impressora travou, abrir chamado');
    assert.match(amb.enviar(frase), /Protocolo: #9/, frase);
  }
});

test('correção durante a confirmação atualiza o resumo do chamado', () => {
  const amb = criarAmbiente({
    gemini: [propostaDaIa({ resumo: 'Projetor da sala 12' }), propostaDaIa({ resumo: 'Projetor da sala 21' })],
    glpi: [chamadoCriado(3)]
  });

  amb.enviar('o projetor da sala 12 queimou');
  amb.enviar('errei, é na sala 21');
  amb.enviar('sim');

  assert.match(amb.chamados()[0].content, /^Projetor da sala 21<br>/);
});

test('reinicia a conversa depois de 1 hora sem mensagens', () => {
  const amb = criarAmbiente({ gemini: [ia()] });
  amb.definirEstado({
    etapa: 'confirmacao',
    historico: [{ role: 'user', parts: [{ text: 'mensagem antiga' }] }],
    resumoProblema: 'problema antigo',
    ultimaInteracao: Date.now() - 2 * 60 * 60 * 1000
  });

  amb.enviar('sim');

  assert.equal(amb.chamados().length, 0, 'um "sim" atrasado não abre o chamado antigo');
  assert.equal(JSON.parse(amb.chamadasGemini()[0].opcoes.payload).contents.length, 1);
});

test('mensagem sem texto ou longa demais recebe uma orientação', () => {
  const amb = criarAmbiente();

  assert.match(amb.enviar('   '), /só entendo mensagens de texto/);
  assert.match(amb.enviar('a'.repeat(2001)), /muito longa/);
  assert.equal(amb.chamadasGemini().length, 0);
});
