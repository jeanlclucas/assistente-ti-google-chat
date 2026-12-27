/**
 * Memória da conversa, guardada no CacheService do Apps Script. Cada pessoa tem
 * uma conversa por espaço: o que foi dito no privado não aparece em um grupo.
 *
 * A etapa diz o que o assistente espera da próxima mensagem. Um chamado só pode
 * ser aberto a partir de ETAPA_CONFIRMACAO.
 */

var ETAPA_CONVERSA = 'conversa';       // a IA conduz o diagnóstico
var ETAPA_PROBLEMA = 'problema';       // a pessoa pediu um técnico, mas não disse o motivo
var ETAPA_CONFIRMACAO = 'confirmacao'; // falta o "sim" para abrir o chamado
var ETAPA_ABRINDO = 'abrindo';         // o "sim" chegou e o GLPI está sendo chamado

var SEIS_HORAS_S = 21600; // máximo do CacheService

/**
 * resumoProblema e categoria descrevem o problema em andamento, e são o que vai
 * no chamado. ultimoProtocolo serve para repetir o número a quem não o viu.
 * atendimento muda quando um chamado é confirmado ou cancelado: com ele, uma
 * resposta que demorou percebe que a conversa já seguiu em frente.
 */
function novoEstado() {
  return { etapa: ETAPA_CONVERSA, historico: [], resumoProblema: '', categoria: null, ultimoProtocolo: null, atendimento: 0, ultimaInteracao: null };
}

/** Lê a memória da pessoa. Sem memória, ou depois da inatividade, começa do zero. */
function lerEstado(id) {
  var bruto = CacheService.getScriptCache().get('estado_' + id);
  if (!bruto) return novoEstado();

  var estado = Object.assign(novoEstado(), JSON.parse(bruto));
  var parado = Date.now() - estado.ultimaInteracao;
  if (parado > LIMITE_INATIVIDADE_MS) return novoEstado();

  // Se a execução caiu no meio da abertura, libera a pessoa para confirmar de novo.
  if (estado.etapa === ETAPA_ABRINDO && parado > LIMITE_ABERTURA_MS) estado.etapa = ETAPA_CONFIRMACAO;
  return estado;
}

function salvarEstado(id, estado) {
  estado.ultimaInteracao = Date.now();
  estado.historico = estado.historico.slice(-MAX_HISTORICO);
  CacheService.getScriptCache().put('estado_' + id, JSON.stringify(estado), SEIS_HORAS_S);
}

/** Começa a conversa do zero, a pedido da pessoa. */
function reiniciarEstado(id) {
  comTrava(function () {
    salvarEstado(id, Object.assign(novoEstado(), { atendimento: lerEstado(id).atendimento + 1 }));
  });
}

/**
 * Lê e grava sem que outra mensagem se misture no meio. A trava vale para todos
 * os usuários, então nada demorado, como a IA ou o GLPI, pode rodar dentro dela.
 */
function comTrava(executar) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error('Trava ocupada ao gravar a conversa.');
  try {
    return executar();
  } finally {
    trava.releaseLock();
  }
}

/**
 * Grava a troca de mensagens, a não ser que o atendimento tenha mudado enquanto a
 * resposta era preparada. Sem isso, um "sim" que chegasse enquanto a IA pensa
 * abriria o chamado, e a resposta atrasada voltaria a pedir a confirmação.
 * Devolve null se gravou, ou o estado mais novo, que foi mantido.
 */
function salvarTroca(id, estado, textoUsuario, textoResposta, encerrou) {
  return comTrava(function () {
    var atual = lerEstado(id);
    if (atual.atendimento !== estado.atendimento) return atual;
    if (encerrou) estado.atendimento += 1;
    estado.historico = atual.historico;
    registrarTroca(estado, textoUsuario, textoResposta);
    salvarEstado(id, estado);
    return null;
  });
}

/** Acrescenta ao histórico uma mensagem da pessoa e a resposta que ela recebeu. */
function registrarTroca(estado, textoUsuario, textoResposta) {
  estado.historico = estado.historico.concat([
    { role: 'user', parts: [{ text: textoUsuario }] },
    { role: 'model', parts: [{ text: textoResposta }] }
  ]);
}

/**
 * Marca o chamado como "abrindo" e devolve o estado, ou null se outra mensagem
 * já fez isso. A trava garante que dois "sim" seguidos não abram dois chamados.
 */
function reservarAbertura(id, atendimento) {
  return comTrava(function () {
    var estado = lerEstado(id);
    if (estado.etapa !== ETAPA_CONFIRMACAO || estado.atendimento !== atendimento) return null;
    estado.etapa = ETAPA_ABRINDO;
    estado.atendimento += 1;
    salvarEstado(id, estado);
    return estado;
  });
}

function contarChamados(idUsuario) {
  return Number(CacheService.getScriptCache().get('chamados_' + idUsuario)) || 0;
}

function somarChamado(idUsuario) {
  CacheService.getScriptCache().put('chamados_' + idUsuario, String(contarChamados(idUsuario) + 1), SEIS_HORAS_S);
}
