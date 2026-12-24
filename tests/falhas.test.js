/** Falhas da IA, do GLPI e do próprio Apps Script. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { criarAmbiente, ia, propostaDaIa, chamadoCriado } = require('./ambiente');

const PROPOSTA = propostaDaIa({ categoria: 'rede', resumo: 'Sem internet no laboratório 3' });

test('mantém a conversa quando o GLPI falha, e "abrir chamado" tenta de novo', () => {
  const amb = criarAmbiente({ gemini: [PROPOSTA], glpi: [{ codigo: 500, corpo: {} }, chamadoCriado(88)] });

  amb.enviar('estou sem internet no laboratório 3');
  assert.match(amb.enviar('sim'), /não perdi o que você me contou/);
  assert.match(amb.enviar('abrir chamado'), /Protocolo: #88/);
  assert.match(amb.chamados()[1].content, /^Sem internet no laboratório 3<br>/);
});

test('renova o token uma vez quando o GLPI responde 401', () => {
  const amb = criarAmbiente({ gemini: [PROPOSTA], glpi: [{ codigo: 401, corpo: {} }, chamadoCriado(10)] });

  amb.enviar('estou sem internet');
  assert.match(amb.enviar('sim'), /Protocolo: #10/);
  assert.equal(amb.chamadasToken().length, 2);
});

test('reaproveita o token do GLPI em cache entre chamados', () => {
  const amb = criarAmbiente({ glpi: [chamadoCriado(1), chamadoCriado(2)] });

  for (const usuario of ['users/1', 'users/2']) {
    amb.enviar('o mouse quebrou, abrir chamado', { usuario });
    amb.enviar('sim', { usuario });
  }

  assert.equal(amb.chamados().length, 2);
  assert.equal(amb.chamadasToken().length, 1);
  assert.equal(amb.chamadasGlpi()[0].opcoes.headers.Authorization, 'Bearer token-teste');
});

test('resposta estranha do GLPI conta como falha, e não como chamado aberto', () => {
  for (const corpo of ['<html>manutenção</html>', 'null', {}, { id: 'abc' }]) {
    const amb = criarAmbiente({ gemini: [PROPOSTA], glpi: [{ codigo: 200, corpo }] });

    amb.enviar('estou sem internet');
    assert.match(amb.enviar('sim'), /problema técnico ao abrir o chamado/);
    assert.equal(amb.estado().etapa, 'confirmacao');
  }
});

test('dois "sim" seguidos abrem um chamado só', () => {
  let segundaResposta;
  const amb = criarAmbiente({
    gemini: [PROPOSTA],
    glpi: [chamadoCriado(50)],
    aoAbrirChamado: () => { segundaResposta = amb.enviar('sim'); }
  });

  amb.enviar('estou sem internet');
  assert.match(amb.enviar('sim'), /Protocolo: #50/);
  assert.match(segundaResposta, /Já recebi sua confirmação/);
  assert.equal(amb.chamados().length, 1);
});

test('mensagens que chegam juntas só reservam a abertura uma vez', () => {
  const amb = criarAmbiente({ gemini: [PROPOSTA] });
  amb.enviar('estou sem internet');

  assert.ok(amb.ctx.reservarAbertura('users/123|spaces/privado'));
  assert.equal(amb.ctx.reservarAbertura('users/123|spaces/privado'), null);
  assert.equal(amb.trava.ocupada, false, 'a trava é sempre liberada');
});

test('abertura interrompida pode ser confirmada de novo depois de 2 minutos', () => {
  const amb = criarAmbiente({ glpi: [chamadoCriado(60)] });
  amb.definirEstado({ etapa: 'abrindo', resumoProblema: 'Sem internet', ultimaInteracao: Date.now() - 3 * 60 * 1000 });

  assert.match(amb.enviar('sim'), /Protocolo: #60/);
});

test('usa o modelo reserva quando o principal falha ou responde algo inválido', () => {
  for (const falha of [{ erro: 429 }, { erro: 503 }, { texto: '{"resposta": "cortada no me' }, { texto: '{}' }]) {
    const amb = criarAmbiente({ gemini: [falha, ia({ resposta: 'Resposta do reserva' })] });

    assert.equal(amb.enviar('meu computador está lento'), 'Resposta do reserva');
    const [principal, reserva] = amb.chamadasGemini();
    assert.match(principal.url, /models\/gemini-flash-latest:/);
    assert.match(reserva.url, /models\/gemini-flash-lite-latest:/);
  }
});

test('falha total da IA gera uma resposta amigável', () => {
  const amb = criarAmbiente({ gemini: [{ erro: 500 }, { erro: 500 }] });

  assert.match(amb.enviar('não consigo acessar o AVA'), /tive um problema para processar sua mensagem/);
  assert.ok(amb.logs.some((l) => l.startsWith('ERRO consultarGemini')));
});

test('com a IA fora do ar, o relato é guardado para o chamado', () => {
  const amb = criarAmbiente({ gemini: [{ erro: 503 }, { erro: 503 }] });

  amb.enviar('a impressora do segundo andar travou');
  assert.match(amb.enviar('falar com técnico'), /Posso abrir um chamado[^]*"a impressora do segundo andar travou"/);
});

test('o protocolo é informado mesmo se a memória falhar depois da abertura', () => {
  const amb = criarAmbiente({
    glpi: [chamadoCriado(70)],
    aoAbrirChamado: () => { amb.cache.set = () => { throw new Error('cache fora do ar'); }; }
  });

  amb.enviar('o mouse quebrou, abrir chamado');
  assert.match(amb.enviar('sim'), /Protocolo: #70/);
});

test('pede à IA uma resposta curta, com espaço para ela pensar', () => {
  const amb = criarAmbiente({ gemini: [ia()] });

  amb.enviar('oi');

  const { generationConfig } = JSON.parse(amb.chamadasGemini()[0].opcoes.payload);
  assert.equal(generationConfig.thinkingConfig.thinkingLevel, 'low');
  assert.ok(generationConfig.maxOutputTokens >= 2048);
  assert.equal('temperature' in generationConfig, false, 'parâmetro descontinuado pelo Gemini');
});

test('erro inesperado não promete um chamado que não foi aberto', () => {
  const amb = criarAmbiente();
  amb.ctx.CacheService.getScriptCache = () => { throw new Error('cache fora do ar'); };

  assert.match(amb.enviar('oi'), /Nenhum chamado foi aberto/);
});
