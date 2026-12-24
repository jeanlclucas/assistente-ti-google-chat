/**
 * Leitura e limpeza de textos.
 *
 * São funções puras: recebem um texto e devolvem um resultado, sem acessar a
 * memória da conversa nem serviços externos.
 */

var PEDIDOS_DE_TECNICO = ['abrir chamado', 'abrir um chamado', 'abrir o chamado', 'falar com tecnico', 'falar com um tecnico', 'atendente humano', 'quero um tecnico'];

var RESPOSTAS_SIM = ['sim', 's', 'ss', 'claro', 'ok', 'pode', 'pode sim', 'pode abrir', 'pode ser', 'quero', 'quero sim', 'confirmo', 'por favor', 'sim por favor', 'sim pode', 'sim pode abrir', 'sim quero', 'pode abrir sim', 'claro pode abrir'];

var RESPOSTAS_NAO = ['nao', 'n', 'nao quero', 'nao precisa', 'nao obrigado', 'nao obrigada', 'nao pode', 'agora nao', 'ainda nao', 'deixa', 'deixa pra la', 'cancela', 'cancelar'];

// Palavras de saudação e de pedido, que sozinhas não dizem qual é o problema.
var PALAVRAS_SEM_DETALHE = ['oi', 'ola', 'bom', 'boa', 'dia', 'tarde', 'noite', 'tudo', 'bem', 'sim', 'nao', 'ok', 'obrigado', 'obrigada', 'por', 'favor', 'eu', 'quero', 'queria', 'preciso', 'gostaria', 'pode', 'de', 'um', 'uma', 'o', 'a', 'com', 'ajuda', 'suporte', 'ti'];

var SENHA_ESCONDIDA = '[senha removida]';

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

/** Diz se a mensagem conta algo sobre o problema, além de saudar ou pedir um técnico. */
function descreveProblema(texto) {
  var resto = normalizar(texto);
  if (interpretarConfirmacao(resto)) return false;
  PEDIDOS_DE_TECNICO.forEach(function (pedido) {
    resto = resto.replace(pedido, ' ');
  });
  return resto.split(' ').some(function (palavra) {
    return palavra && PALAVRAS_SEM_DETALHE.indexOf(palavra) === -1;
  });
}

/** Mantém só letras, espaços, pontos, hífens e apóstrofos, em até 60 caracteres. */
function limparNome(nome) {
  return nome.replace(/[^\p{L}\p{M} .'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/**
 * Prepara a descrição para o GLPI, que a guarda em HTML: o que a pessoa escreveu
 * continua sendo texto, e as quebras de linha são mantidas.
 */
function textoParaHtml(texto) {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '<br>');
}

/**
 * Esconde senhas escritas como "minha senha é Abc123", "senha: Abc123" ou "a senha
 * Abc123 não entra". Só age quando a palavra tem número ou símbolo, para não
 * apagar "a senha é inválida". Uma senha só com letras passa despercebida.
 */
function esconderSenhas(texto) {
  return texto
    .replace(/((?:senha|password)[^\n.!?:=]{0,30}?(?:\s(?:é|eh|era)\s+|\s*[:=]\s*))(\S+)/gi, function (trecho, antes, palavra) {
      return /[\d@#$%&*!_+]/.test(palavra.replace(/[.,;!?)]+$/, '')) ? antes + SENHA_ESCONDIDA : trecho;
    })
    .replace(/((?:senha|password)\s+)(?=\S*\d)(?=\S*[a-z])\S{6,}/gi, '$1' + SENHA_ESCONDIDA);
}

/** Acrescenta a mensagem ao que já se sabe do problema. Se passar do limite, corta o mais antigo. */
function juntarRelato(resumo, texto) {
  if (!descreveProblema(texto)) return resumo;
  var completo = resumo ? resumo + ' / ' + texto : texto;
  if (completo.length <= MAX_CARACTERES_RESUMO) return completo;
  return '…' + completo.slice(1 - MAX_CARACTERES_RESUMO);
}

/**
 * Lê um JSON sem repetir o conteúdo no erro. A mensagem original do JSON.parse
 * traz um trecho do texto, que iria parar nos registros.
 */
function lerJson(texto, origem) {
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error(origem + ' devolveu um JSON inválido.');
  }
}
