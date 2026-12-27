/**
 * Ponto de entrada do app do Google Chat.
 *
 * Recebe os eventos do Chat e decide o próximo passo conforme a etapa da
 * conversa: consultar a IA (Gemini.gs), pedir uma confirmação ou abrir um
 * chamado no GLPI (Glpi.gs).
 */

var SEM_DESCRICAO = 'Pedido de técnico, sem descrição do problema.';

/** Evento de mensagem recebida. */
function onMessage(event) {
  try {
    return respostaTexto(tratarMensagem(event));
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
  try {
    reiniciarEstado(lerPessoa(event).idConversa);
    return respostaTexto('Atendimento reiniciado. Qual é o problema?');
  } catch (erro) {
    console.log('ERRO onAppCommand: ' + erro);
    return respostaTexto('Não consegui reiniciar o atendimento agora. Tente de novo em alguns instantes.');
  }
}

/** Evento disparado quando o app é removido de uma conversa. */
function onRemovedFromSpace() {
  console.log('Bot removido do espaco.');
}

/** Monta a resposta no formato esperado pelo Google Chat (complemento do Workspace). */
function respostaTexto(texto) {
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text: texto } } } } };
}

/** Quem enviou o evento e em qual espaço. Sem usuário não há conversa, então o evento é recusado. */
function lerPessoa(event) {
  var chat = event.chat;
  var idUsuario = chat?.user?.name;
  if (!idUsuario) throw new Error('Evento do Chat sem usuário.');

  var espaco = (chat.space || chat.messagePayload?.space || chat.appCommandPayload?.space)?.name || '';
  return {
    idUsuario: idUsuario,
    idConversa: idUsuario + '|' + espaco,
    nome: limparNome(chat.user.displayName || ''),
    email: chat.user.email || ''
  };
}

/** Em grupos, o argumentText vem sem a menção: "@Assistente sim" vira "sim". */
function textoDaMensagem(event) {
  var mensagem = event.chat.messagePayload?.message;
  return (mensagem?.argumentText ?? mensagem?.text ?? '').trim();
}

/** Confere a mensagem, esconde senhas e devolve a resposta em texto. */
function tratarMensagem(event) {
  var pessoa = lerPessoa(event);
  var original = textoDaMensagem(event);

  if (!original) return 'Por enquanto eu só entendo mensagens de texto. Pode me contar o problema por escrito?';
  if (original.length > MAX_CARACTERES_MENSAGEM) {
    return 'Sua mensagem ficou muito longa para mim. Pode resumir o problema em até ' + MAX_CARACTERES_MENSAGEM + ' caracteres?';
  }

  // A troca vem antes de tudo: a senha não chega à memória, à IA nem ao chamado.
  var texto = esconderSenhas(original);
  var resposta = responderPorEtapa(pessoa, lerEstado(pessoa.idConversa), texto);
  if (texto === original) return resposta;
  return 'Parece que você escreveu uma senha. Eu não a guardei, mas ela continua visível nesta conversa: apague a mensagem e troque a senha.\n\n' + resposta;
}

/** Fluxo principal: a etapa da conversa define o que fazer com a mensagem. */
function responderPorEtapa(pessoa, estado, texto) {
  var textoNormalizado = normalizar(texto);

  if (estado.etapa === ETAPA_ABRINDO) return avisarAberturaEmAndamento();
  if (estado.etapa === ETAPA_PROBLEMA) return receberProblema(pessoa, estado, texto);

  if (estado.etapa === ETAPA_CONFIRMACAO) {
    var confirmacao = interpretarConfirmacao(textoNormalizado);
    if (confirmacao === 'sim') return abrirChamadoConfirmado(pessoa, estado.atendimento);
    if (confirmacao === 'nao') return cancelarChamado(pessoa, estado, texto);
    return conversarComIa(pessoa, estado, texto);
  }

  if (estado.ultimoProtocolo && !estado.historico.length && RESPOSTAS_SIM.indexOf(textoNormalizado) !== -1) {
    return 'Seu chamado já está aberto. Protocolo: #' + estado.ultimoProtocolo;
  }
  if (interpretarPedidoDeTecnico(textoNormalizado) === 'pedido') return receberPedidoDeTecnico(pessoa, estado, texto);
  return conversarComIa(pessoa, estado, texto);
}

/**
 * Guarda a troca de mensagens e devolve a resposta. Se outra mensagem abriu ou
 * cancelou um chamado nesse meio tempo, a resposta perdeu o sentido e é trocada.
 */
function responder(pessoa, estado, texto, resposta, encerrou) {
  var maisNovo = salvarTroca(pessoa.idConversa, estado, texto, resposta, encerrou);
  return maisNovo ? responderAtrasada(maisNovo) : resposta;
}

function responderAtrasada(estado) {
  if (estado.etapa === ETAPA_ABRINDO) return avisarAberturaEmAndamento();
  var motivo = estado.ultimoProtocolo ? 'Seu chamado foi aberto enquanto eu lia esta mensagem. Protocolo: #' + estado.ultimoProtocolo + '.' : 'A conversa mudou enquanto eu lia esta mensagem.';
  return motivo + ' Ela ficou de fora: se for importante, me mande de novo.';
}

/** A pessoa pediu um técnico: usa o que ela já contou ou pergunta qual é o problema. */
function receberPedidoDeTecnico(pessoa, estado, texto) {
  estado.resumoProblema = juntarRelato(estado.resumoProblema, texto);
  if (estado.resumoProblema) return proporChamado(pessoa, estado, texto);

  estado.etapa = ETAPA_PROBLEMA;
  return responder(pessoa, estado, texto, 'Claro! Antes, me conte em uma mensagem qual é o problema e onde ele acontece, para o técnico já chegar sabendo.');
}

/** Recebe a descrição pedida. Se ela não vier, segue assim mesmo, para não prender a pessoa. */
function receberProblema(pessoa, estado, texto) {
  if (interpretarConfirmacao(normalizar(texto)) === 'nao') return cancelarChamado(pessoa, estado, texto);
  estado.resumoProblema = juntarRelato('', texto) || SEM_DESCRICAO;
  return proporChamado(pessoa, estado, texto);
}

/** Mostra o que vai no chamado e pede o "sim". */
function proporChamado(pessoa, estado, texto) {
  estado.etapa = ETAPA_CONFIRMACAO;
  return responder(pessoa, estado, texto, 'Posso abrir um chamado com esta descrição? (sim ou não)\n"' + estado.resumoProblema + '"');
}

function cancelarChamado(pessoa, estado, texto) {
  encerrarProblema(estado);
  return responder(pessoa, estado, texto, 'Tudo bem, não vou abrir o chamado. Posso ajudar com mais alguma coisa?', true);
}

function encerrarProblema(estado) {
  estado.etapa = ETAPA_CONVERSA;
  estado.resumoProblema = '';
  estado.categoria = null;
}

function avisarAberturaEmAndamento() {
  return 'Já recebi sua confirmação e estou cuidando do chamado. O protocolo aparece aqui na conversa.';
}

/**
 * Abre o chamado e informa o protocolo. A conversa só recomeça depois que o GLPI
 * confirma a abertura: se algo falhar, a pessoa pode tentar de novo sem repetir
 * o que já contou.
 */
function abrirChamadoConfirmado(pessoa, atendimento) {
  if (contarChamados(pessoa.idUsuario) >= MAX_CHAMADOS_POR_PESSOA) {
    return 'Você já abriu ' + MAX_CHAMADOS_POR_PESSOA + ' chamados nas últimas horas, e por segurança eu paro por aqui. Se precisar de outro, fale direto com o suporte de TI.';
  }

  var estado = reservarAbertura(pessoa.idConversa, atendimento);
  if (!estado) return avisarAberturaEmAndamento();

  var protocolo;
  try {
    protocolo = glpiAbrirChamado(pessoa, estado.resumoProblema, mapearCategoria(estado.categoria));
  } catch (erro) {
    console.log('ERRO abrirChamadoConfirmado: ' + erro);
    estado.etapa = ETAPA_CONFIRMACAO;
    salvarEstado(pessoa.idConversa, estado);
    return 'Tive um problema técnico ao abrir o chamado agora (falha de comunicação com o sistema de chamados). Não se preocupe, não perdi o que você me contou. Digite "abrir chamado" em alguns instantes para eu tentar outra vez, ou fale direto com o suporte de TI se for urgente.';
  }

  try {
    somarChamado(pessoa.idUsuario);
    salvarEstado(pessoa.idConversa, Object.assign(novoEstado(), { ultimoProtocolo: protocolo, atendimento: estado.atendimento }));
  } catch (erro) {
    // O chamado já existe: uma falha aqui não pode esconder o protocolo da pessoa.
    console.log('ERRO ao guardar o protocolo: ' + erro);
  }

  var link = linkDoChamado(protocolo);
  return 'Prontinho, já abri um chamado para o suporte de TI continuar o atendimento.\nProtocolo: #' + protocolo +
    (link ? '\nAcompanhe por aqui: ' + link : '') +
    '\nVocê também pode acompanhar as atualizações pelo seu e-mail, caso prefira.';
}

/**
 * Consulta a IA e aplica o que ela sugeriu. A IA pode propor, confirmar ou
 * cancelar, mas confirmar só tem efeito quando já havia uma proposta.
 */
function conversarComIa(pessoa, estado, texto) {
  var ia;
  try {
    var mensagens = estado.historico.slice(-MAX_HISTORICO_ENVIO).concat([{ role: 'user', parts: [{ text: texto }] }]);
    ia = consultarGemini(mensagens, estado, pessoa.nome);
  } catch (erro) {
    console.log('ERRO consultarGemini: ' + erro);
    // Guarda o relato, para a pessoa não ter que repetir se pedir um técnico.
    if (estado.etapa === ETAPA_CONVERSA) estado.resumoProblema = juntarRelato(estado.resumoProblema, texto);
    return responder(pessoa, estado, texto, 'Desculpa, tive um problema para processar sua mensagem agora. Pode tentar novamente? Se preferir, digite "falar com técnico" para abrir um chamado.');
  }

  if (estado.etapa === ETAPA_CONFIRMACAO) {
    if (ia.confirmar_abertura) return abrirChamadoConfirmado(pessoa, estado.atendimento);
    if (ia.cancelar_chamado) encerrarProblema(estado);
    else if (ia.propor_chamado) atualizarProblema(estado, ia, texto);
    return responder(pessoa, estado, texto, ia.resposta, ia.cancelar_chamado);
  }

  if (ia.confirmar_abertura) {
    // A IA deu por confirmado um chamado que nunca foi proposto. A resposta dela
    // pode dizer que abriu, então quem responde é o código, com a pergunta.
    atualizarProblema(estado, ia, texto);
    return proporChamado(pessoa, estado, texto);
  }

  if (ia.propor_chamado) {
    atualizarProblema(estado, ia, texto);
    estado.etapa = ETAPA_CONFIRMACAO;
  } else {
    estado.resumoProblema = ia.resumo; // vazio quando não há problema ou ele foi resolvido
    estado.categoria = ia.resumo ? ia.categoria : null;
  }
  return responder(pessoa, estado, texto, ia.resposta);
}

/** Troca o problema em andamento pelo que a IA entendeu, sem deixar a descrição vazia. */
function atualizarProblema(estado, ia, texto) {
  estado.resumoProblema = ia.resumo || estado.resumoProblema || juntarRelato('', texto) || SEM_DESCRICAO;
  estado.categoria = ia.categoria;
}

/** Converte a categoria devolvida pela IA no ID de categoria do GLPI. */
function mapearCategoria(categoria) {
  if (categoria === 'senha') return GLPI_CATEGORIA_SENHA;
  if (categoria === 'impressora') return GLPI_CATEGORIA_IMPRESSORA;
  if (categoria === 'rede') return GLPI_CATEGORIA_REDE;
  if (categoria === 'academico') return GLPI_CATEGORIA_ACADEMICO;
  return GLPI_CATEGORIA_PADRAO;
}
