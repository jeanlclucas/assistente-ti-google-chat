/**
 * Ponto de entrada do app do Google Chat.
 *
 * Recebe os eventos do Chat, conduz a conversa com o apoio da IA (Gemini.gs) e,
 * quando necessário, escala o atendimento para um chamado no GLPI (Glpi.gs).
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
function onAddedToSpace(event) {
  return respostaTexto('Olá! Sou o assistente de TI da ' + SIGLA_ORGANIZACAO + '. Me conte qual é o problema que você está enfrentando que eu tento ajudar, e se não conseguir resolver, posso abrir um chamado para um técnico.');
}

/** Comando de app (reinicia o atendimento). */
function onAppCommand(event) {
  limparEstado(idDoUsuario(event));
  return respostaTexto('Atendimento reiniciado. Qual é o problema?');
}

/** Evento disparado quando o app é removido de uma conversa. */
function onRemovedFromSpace(event) {
  console.log('Bot removido do espaco.');
}

/** Monta a resposta no formato esperado pelo Google Chat (complemento do Workspace). */
function respostaTexto(texto) {
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message: { text: texto } } } } };
}

function idDoUsuario(event) {
  return event.chat && event.chat.user && event.chat.user.name ? event.chat.user.name : 'desconhecido';
}

function nomeDoUsuario(event) {
  return event.chat && event.chat.user && event.chat.user.displayName ? event.chat.user.displayName : '';
}

function textoDaMensagem(event) {
  return event.chat && event.chat.messagePayload && event.chat.messagePayload.message && event.chat.messagePayload.message.text ? event.chat.messagePayload.message.text : '';
}

var PEDIDOS_DE_TECNICO = ['abrir chamado', 'abrir um chamado', 'abrir o chamado', 'falar com tecnico', 'falar com um tecnico', 'atendente humano', 'quero um tecnico'];

var RESPOSTAS_SIM = ['sim', 's', 'ss', 'claro', 'ok', 'pode', 'pode sim', 'pode abrir', 'pode ser', 'quero', 'quero sim', 'confirmo', 'por favor', 'sim por favor', 'sim pode', 'sim pode abrir', 'sim quero', 'pode abrir sim', 'claro pode abrir'];

var RESPOSTAS_NAO = ['nao', 'n', 'nao quero', 'nao precisa', 'nao obrigado', 'nao obrigada', 'nao pode', 'agora nao', 'ainda nao', 'deixa', 'deixa pra la', 'cancela', 'cancelar'];

/** Deixa o texto em minúsculas, sem acentos nem pontuação, para comparar frases. */
function normalizar(texto) {
  return texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Procura um pedido de técnico na frase. Devolve 'pedido', 'recusa' (quando há
 * um "não" ligado ao pedido, como em "não quero abrir chamado") ou null.
 */
function interpretarPedidoDeTecnico(textoNormalizado) {
  for (var i = 0; i < PEDIDOS_DE_TECNICO.length; i++) {
    var posicao = textoNormalizado.indexOf(PEDIDOS_DE_TECNICO[i]);
    if (posicao === -1) continue;
    var antes = textoNormalizado.slice(0, posicao);
    return /\bnao( (quero|queria|preciso|precisa|precisava|vou|pode|e para))?( mais)? $/.test(antes) ? 'recusa' : 'pedido';
  }
  return null;
}

/**
 * Interpreta a resposta à pergunta "posso abrir um chamado?". O "sim" só vale
 * quando a mensagem inteira é uma confirmação conhecida: "e se eu abrir chamado
 * amanhã?" não abre nada. Na dúvida devolve null, e quem interpreta é a IA.
 */
function interpretarConfirmacao(textoNormalizado) {
  if (RESPOSTAS_SIM.indexOf(textoNormalizado) !== -1) return 'sim';
  if (RESPOSTAS_NAO.indexOf(textoNormalizado) !== -1) return 'nao';
  var semSim = textoNormalizado.replace(/^sim /, '');
  var pedidoPuro = semSim.replace(/^(pode|quero) /, '');
  if (PEDIDOS_DE_TECNICO.indexOf(semSim) !== -1 || PEDIDOS_DE_TECNICO.indexOf(pedidoPuro) !== -1) return 'sim';
  return interpretarPedidoDeTecnico(textoNormalizado) === 'recusa' ? 'nao' : null;
}

/** Guarda no histórico uma troca de mensagens que não passou pela IA. */
function registrarTroca(estado, textoUsuario, textoResposta) {
  estado.historico = estado.historico.concat([
    { role: 'user', parts: [{ text: textoUsuario }] },
    { role: 'model', parts: [{ text: textoResposta }] }
  ]);
}

function cancelarProposta(estado) {
  estado.aguardandoConfirmacao = false;
  estado.categoriaProposta = null;
  estado.resumoProblema = '';
}

/**
 * Fluxo principal de atendimento.
 *
 * 1. Recupera a memória da conversa (reinicia após inatividade).
 * 2. Se há uma proposta de chamado, trata o "sim" e o "não" no próprio código.
 * 3. Se o usuário pedir um técnico, pergunta se pode abrir o chamado.
 * 4. Nos outros casos, consulta a IA, que responde em JSON estruturado.
 *
 * O chamado só é aberto com uma proposta pendente e a confirmação do usuário. Os
 * passos 2 e 3 não dependem da IA e funcionam mesmo com ela fora do ar.
 */
function tratarMensagem(event) {
  var id = idDoUsuario(event);
  var nomeUsuario = nomeDoUsuario(event);
  var texto = textoDaMensagem(event).trim();
  var textoNormalizado = normalizar(texto);

  var estado = lerEstado(id);
  if (estado.ultimaInteracao && (Date.now() - estado.ultimaInteracao) > LIMITE_INATIVIDADE_MS) {
    limparEstado(id);
    estado = { historico: [], aguardandoConfirmacao: false, categoriaProposta: null, resumoProblema: '', ultimaInteracao: null };
  }

  if (estado.aguardandoConfirmacao) {
    var confirmacao = interpretarConfirmacao(textoNormalizado);
    if (confirmacao === 'sim') {
      return escalarParaGlpi(id, nomeUsuario, estado.resumoProblema || texto, estado.categoriaProposta);
    }
    if (confirmacao === 'nao') {
      var respostaRecusa = 'Tudo bem, não vou abrir o chamado. Posso ajudar com mais alguma coisa?';
      cancelarProposta(estado);
      registrarTroca(estado, texto, respostaRecusa);
      salvarEstado(id, estado);
      return respostaTexto(respostaRecusa);
    }
  } else if (interpretarPedidoDeTecnico(textoNormalizado) === 'pedido') {
    var pergunta = 'Posso abrir um chamado para um técnico continuar o atendimento? (sim ou não)';
    estado.aguardandoConfirmacao = true;
    estado.categoriaProposta = GLPI_CATEGORIA_PADRAO;
    estado.resumoProblema = resumirHistorico(estado.historico) || texto;
    registrarTroca(estado, texto, pergunta);
    salvarEstado(id, estado);
    return respostaTexto(pergunta);
  }

  var contentsParaEnviar = estado.historico.slice(-MAX_HISTORICO_ENVIO).concat([{ role: 'user', parts: [{ text: texto }] }]);

  var ia;
  try {
    ia = consultarGemini(contentsParaEnviar, estado, nomeUsuario);
  } catch (erroIa) {
    console.log('ERRO consultarGemini: ' + erroIa);
    return respostaTexto('Desculpa, tive um problema para processar sua mensagem agora. Pode tentar novamente? Se preferir, digite "falar com técnico" para abrir um chamado.');
  }

  var respostaFinal = ia.resposta || 'Não entendi bem, pode explicar de outro jeito?';
  estado.historico = contentsParaEnviar.concat([{ role: 'model', parts: [{ text: respostaFinal }] }]);

  if (estado.aguardandoConfirmacao && ia.confirmar_abertura) {
    var categoriaFinal = estado.categoriaProposta || mapearCategoria(ia.categoria);
    var resumoFinal = estado.resumoProblema || ia.resumo || texto;
    salvarEstado(id, estado);
    return escalarParaGlpi(id, nomeUsuario, resumoFinal, categoriaFinal);
  }

  if (estado.aguardandoConfirmacao && ia.cancelar_chamado) {
    cancelarProposta(estado);
    salvarEstado(id, estado);
    return respostaTexto(respostaFinal);
  }

  if (!estado.aguardandoConfirmacao && ia.propor_chamado) {
    estado.aguardandoConfirmacao = true;
    estado.categoriaProposta = mapearCategoria(ia.categoria);
    estado.resumoProblema = ia.resumo || texto;
    salvarEstado(id, estado);
    return respostaTexto(respostaFinal);
  }

  salvarEstado(id, estado);
  return respostaTexto(respostaFinal);
}

/** Junta as mensagens do usuário para usar como descrição do chamado. */
function resumirHistorico(historico) {
  if (!historico || !historico.length) return '';
  var mensagensUsuario = [];
  for (var i = 0; i < historico.length; i++) {
    if (historico[i].role === 'user' && historico[i].parts && historico[i].parts[0]) {
      mensagensUsuario.push(historico[i].parts[0].text);
    }
  }
  return mensagensUsuario.join(' / ').slice(0, 500);
}

/** Converte a categoria devolvida pela IA no ID de categoria do GLPI. */
function mapearCategoria(categoria) {
  if (categoria === 'senha') return GLPI_CATEGORIA_SENHA;
  if (categoria === 'impressora') return GLPI_CATEGORIA_IMPRESSORA;
  if (categoria === 'rede') return GLPI_CATEGORIA_REDE;
  if (categoria === 'academico') return GLPI_CATEGORIA_ACADEMICO;
  return GLPI_CATEGORIA_PADRAO;
}
