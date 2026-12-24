/**
 * Memória da conversa por usuário, guardada no CacheService do Apps Script.
 *
 * A etapa diz o que o assistente espera da próxima mensagem. Um chamado só pode
 * ser aberto a partir de ETAPA_CONFIRMACAO.
 */

var ETAPA_CONVERSA = 'conversa';       // a IA conduz o diagnóstico
var ETAPA_PROBLEMA = 'problema';       // a pessoa pediu um técnico, mas não disse o motivo
var ETAPA_CONFIRMACAO = 'confirmacao'; // falta o "sim" para abrir o chamado
var ETAPA_ABRINDO = 'abrindo';         // o "sim" chegou e o GLPI está sendo chamado

function novoEstado() {
  return { etapa: ETAPA_CONVERSA, historico: [], categoriaProposta: null, resumoProblema: '', ultimaInteracao: null };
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
  CacheService.getScriptCache().put('estado_' + id, JSON.stringify(estado), 21600); // 6 h, máximo do CacheService
}

function limparEstado(id) {
  CacheService.getScriptCache().remove('estado_' + id);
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
 * Ela dura só esta troca de etapa, porque vale para todos os usuários.
 */
function reservarAbertura(id) {
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(5000)) throw new Error('Trava ocupada ao reservar a abertura do chamado.');
  try {
    var estado = lerEstado(id);
    if (estado.etapa !== ETAPA_CONFIRMACAO) return null;
    estado.etapa = ETAPA_ABRINDO;
    salvarEstado(id, estado);
    return estado;
  } finally {
    trava.releaseLock();
  }
}
