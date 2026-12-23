/**
 * Ponto de entrada do app do Google Chat.
 *
 * Recebe os eventos do Chat e decide o próximo passo conforme a etapa da
 * conversa: consultar a IA (Gemini.gs), pedir uma confirmação ou abrir um
 * chamado no GLPI (Glpi.gs).
 */

/** Evento de mensagem recebida. */
function onMessage(event) {
  try {
    return tratarMensagem(event);
  } catch (erro) {
    console.log('ERRO onMessage: ' + erro);
    return respostaTexto('Tive um erro inesperado e não consegui processar sua mensagem. Nenhum chamado foi aberto. Tente de novo em alguns instantes ou, se for urgente, fale direto com o suporte de TI.');
  }
}

/** Evento disparado quando o app é adicionado a uma conversa. */
function onAddedToSpace() {
  return respostaTexto('Olá! Sou o assistente de TI da ' + SIGLA_ORGANIZACAO + '. Me conte qual é o problema que você está enfrentando que eu tento ajudar, e se não conseguir resolver, posso abrir um chamado para um técnico.');
}

/** Comando de app (reinicia o atendimento). */
function onAppCommand(event) {
  limparEstado(idDoUsuario(event));
  return respostaTexto('Atendimento reiniciado. Qual é o problema?');
}

/** Evento disparado quando o app é removido de uma conversa. */
function onRemovedFromSpace() {
  console.log('Bot removido do espaco.');
}

/** Monta a resposta no formato esperado pelo Google Chat (complemento do Workspace). */
function respostaTexto(texto) {
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text: texto } } } } };
}

/** Sem o usuário não há conversa: um ID padrão misturaria a memória de pessoas diferentes. */
function idDoUsuario(event) {
  var id = event.chat?.user?.name;
  if (!id) throw new Error('Evento do Chat sem usuário.');
  return id;
}

function nomeDoUsuario(event) {
  return limparNome(event.chat?.user?.displayName || '');
}

function textoDaMensagem(event) {
  return (event.chat?.messagePayload?.message?.text || '').trim();
}

/** Fluxo principal: a etapa da conversa define o que fazer com a mensagem. */
function tratarMensagem(event) {
  var id = idDoUsuario(event);
  var nomeUsuario = nomeDoUsuario(event);
  var texto = textoDaMensagem(event);

  if (!texto) {
    return respostaTexto('Por enquanto eu só entendo mensagens de texto. Pode me contar o problema por escrito?');
  }
  if (texto.length > MAX_CARACTERES_MENSAGEM) {
    return respostaTexto('Sua mensagem ficou muito longa para mim. Pode resumir o problema em até ' + MAX_CARACTERES_MENSAGEM + ' caracteres?');
  }

  var estado = lerEstado(id);
  var textoNormalizado = normalizar(texto);

  if (estado.etapa === ETAPA_ABRINDO) return avisarAberturaEmAndamento();
  if (estado.etapa === ETAPA_PROBLEMA) return receberProblema(id, estado, texto);

  if (estado.etapa === ETAPA_CONFIRMACAO) {
    var confirmacao = interpretarConfirmacao(textoNormalizado);
    if (confirmacao === 'sim') return abrirChamadoConfirmado(id, nomeUsuario);
    if (confirmacao === 'nao') return cancelarChamado(id, estado, texto);
  } else if (interpretarPedidoDeTecnico(textoNormalizado) === 'pedido') {
    return receberPedidoDeTecnico(id, estado, texto);
  }

  return conversarComIa(id, nomeUsuario, estado, texto);
}

/** Responde à pessoa e guarda a troca de mensagens. */
function responder(id, estado, texto, resposta) {
  registrarTroca(estado, texto, resposta);
  salvarEstado(id, estado);
  return respostaTexto(resposta);
}

/** A pessoa pediu um técnico: usa o que ela já contou ou pergunta qual é o problema. */
function receberPedidoDeTecnico(id, estado, texto) {
  var problema = juntarRelatos(estado.historico, texto);
  if (problema) return proporChamado(id, estado, texto, problema);

  estado.etapa = ETAPA_PROBLEMA;
  return responder(id, estado, texto, 'Claro! Antes, me conte em uma mensagem qual é o problema e onde ele acontece, para o técnico já chegar sabendo.');
}

/** Recebe a descrição pedida. Se ela não vier, segue assim mesmo, para não prender a pessoa. */
function receberProblema(id, estado, texto) {
  if (interpretarConfirmacao(normalizar(texto)) === 'nao') return cancelarChamado(id, estado, texto);
  return proporChamado(id, estado, texto, descreveProblema(texto) ? texto : 'Pedido de técnico, sem descrição do problema.');
}

/** Mostra o que vai no chamado e pede o "sim". */
function proporChamado(id, estado, texto, problema) {
  estado.etapa = ETAPA_CONFIRMACAO;
  estado.categoriaProposta = GLPI_CATEGORIA_PADRAO;
  estado.resumoProblema = problema.slice(0, MAX_CARACTERES_RESUMO);
  return responder(id, estado, texto, 'Posso abrir um chamado com esta descrição? (sim ou não)\n"' + estado.resumoProblema + '"');
}

function cancelarChamado(id, estado, texto) {
  voltarParaConversa(estado);
  return responder(id, estado, texto, 'Tudo bem, não vou abrir o chamado. Posso ajudar com mais alguma coisa?');
}

function voltarParaConversa(estado) {
  estado.etapa = ETAPA_CONVERSA;
  estado.categoriaProposta = null;
  estado.resumoProblema = '';
}

function avisarAberturaEmAndamento() {
  return respostaTexto('Já recebi sua confirmação e estou cuidando do chamado. O protocolo aparece aqui na conversa.');
}

/**
 * Abre o chamado e informa o protocolo. A memória só é apagada depois que o GLPI
 * confirma a abertura: se algo falhar, a pessoa pode tentar de novo sem repetir
 * o que já contou.
 */
function abrirChamadoConfirmado(id, nomeUsuario) {
  var estado = reservarAbertura(id);
  if (!estado) return avisarAberturaEmAndamento();

  var protocolo;
  try {
    protocolo = glpiAbrirChamado(nomeUsuario, estado.resumoProblema, estado.categoriaProposta);
  } catch (erro) {
    console.log('ERRO abrirChamadoConfirmado: ' + erro);
    estado.etapa = ETAPA_CONFIRMACAO;
    salvarEstado(id, estado);
    return respostaTexto('Tive um problema técnico ao abrir o chamado agora (falha de comunicação com o sistema de chamados). Não se preocupe, não perdi o que você me contou. Digite "abrir chamado" em alguns instantes para eu tentar outra vez, ou fale direto com o suporte de TI se for urgente.');
  }

  limparEstado(id);
  var link = linkDoChamado(protocolo);
  return respostaTexto('Prontinho, já abri um chamado para o suporte de TI continuar o atendimento.\nProtocolo: #' + protocolo +
    (link ? '\nAcompanhe por aqui: ' + link : '') +
    '\nVocê também pode acompanhar as atualizações pelo seu e-mail, caso prefira.');
}

/**
 * Consulta a IA e aplica o que ela sugeriu. A IA pode propor, confirmar ou
 * cancelar, mas confirmar só tem efeito quando já havia uma proposta.
 */
function conversarComIa(id, nomeUsuario, estado, texto) {
  var ia;
  try {
    var mensagens = estado.historico.slice(-MAX_HISTORICO_ENVIO).concat([{ role: 'user', parts: [{ text: texto }] }]);
    ia = consultarGemini(mensagens, estado, nomeUsuario);
  } catch (erro) {
    console.log('ERRO consultarGemini: ' + erro);
    return respostaTexto('Desculpa, tive um problema para processar sua mensagem agora. Pode tentar novamente? Se preferir, digite "falar com técnico" para abrir um chamado.');
  }

  var aguardandoConfirmacao = estado.etapa === ETAPA_CONFIRMACAO;
  if (aguardandoConfirmacao && ia.confirmar_abertura) return abrirChamadoConfirmado(id, nomeUsuario);

  if (aguardandoConfirmacao && ia.cancelar_chamado) {
    voltarParaConversa(estado);
  } else if (ia.propor_chamado) {
    estado.etapa = ETAPA_CONFIRMACAO;
    estado.categoriaProposta = mapearCategoria(ia.categoria);
    estado.resumoProblema = ia.resumo || estado.resumoProblema || texto.slice(0, MAX_CARACTERES_RESUMO);
  }
  return responder(id, estado, texto, ia.resposta);
}

/** Junta o que a pessoa contou até aqui, sem saudações nem o próprio pedido de técnico. */
function juntarRelatos(historico, textoAtual) {
  return historico
    .filter(function (mensagem) { return mensagem.role === 'user'; })
    .map(function (mensagem) { return mensagem.parts[0].text; })
    .concat(textoAtual)
    .filter(descreveProblema)
    .join(' / ');
}

/** Converte a categoria devolvida pela IA no ID de categoria do GLPI. */
function mapearCategoria(categoria) {
  if (categoria === 'senha') return GLPI_CATEGORIA_SENHA;
  if (categoria === 'impressora') return GLPI_CATEGORIA_IMPRESSORA;
  if (categoria === 'rede') return GLPI_CATEGORIA_REDE;
  if (categoria === 'academico') return GLPI_CATEGORIA_ACADEMICO;
  return GLPI_CATEGORIA_PADRAO;
}
