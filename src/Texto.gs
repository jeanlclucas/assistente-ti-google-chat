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

/** Quantas palavras depois de "senha" ainda podem ser a senha: "a senha do wifi da sala de reunião Abc12345". */
var PALAVRAS_DEPOIS_DA_SENHA = 8;

// O que vem depois destas palavras costuma ser um lugar ou um aparelho.
var PALAVRAS_ANTES_DE_LUGAR = ['no', 'na', 'do', 'da', 'em', 'para', 'pelo', 'pela', 'pc', 'computador', 'notebook', 'sala', 'bloco', 'laboratorio', 'numero', 'versao', 'erro'];

// Números que o técnico precisa ver no chamado, mesmo em uma conversa sobre senha.
var NUMEROS_DE_CADASTRO = ['matricula', 'ra', 'ramal', 'telefone', 'patrimonio', 'chamado', 'protocolo'];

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
 * Diz se a palavra parece uma senha:
 * - 'forte': letras com símbolo, como Teste@ ou P@ssw0rd;
 * - 'fraca': letras com números ou só números, como Abc12345 ou 01021990. Um
 *   computador, um ramal ou um protocolo também podem ser assim;
 * - null: não parece uma senha.
 */
function tipoDeSenha(palavra) {
  if (/^https?:|^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(palavra)) return null; // endereço ou e-mail
  if (/^(windows|office)\d+$/i.test(palavra)) return null;
  var temLetra = /\p{L}/u.test(palavra);
  var temNumero = /\d/.test(palavra);
  if (temLetra && palavra.length >= 5 && /[@#$%&*!+]/.test(palavra)) return 'forte';
  if (temLetra && temNumero && palavra.length >= 6) return 'fraca';
  if (/^\d{4,}$/.test(palavra) || /^\d{1,4}([/.-]\d{1,4}){2,}$/.test(palavra)) return 'fraca';
  return null;
}

/**
 * Diz se a palavra na posição i foi apresentada como matrícula, ramal ou outro
 * número de cadastro: "matrícula 20231234", "minha matrícula é 20231234".
 *
 * O nome nem sempre basta. Em "a senha da matrícula é 998877" e em "senha e
 * matrícula: 998877 20231234", o número logo depois é a senha. Em "minha senha é
 * a matrícula 20231234", a senha é a própria matrícula.
 */
function ehNumeroDeCadastro(partes, i) {
  var ehPalavra = function (posicao, formato) { return posicao >= 0 && formato.test(partes[posicao]); };
  var colado = /^([^:=]+)[:=]+\d+[^\p{L}\d]*$/u.exec(partes[i]); // "matrícula:20231234"
  var nome = colado ? i : i - 2;
  var soNumeros = /^\d+([/.-]\d+)*[^\p{L}\d]*$/u.test(partes[i]);
  // Pula o que liga o nome ao número: "é", ":", "nº", "do aluno".
  while (!colado && soNumeros && ehPalavra(nome, /^(é|eh|era|a|o|n[º°.:]*|n[úu]mero:?|d[oa]|alun[oa]:?|[:=-]+)$/i)) nome -= 2;
  if (nome < 0) return false;
  var escrito = colado ? colado[1] : partes[nome];
  if (/[.!?,;]$/.test(escrito) || NUMEROS_DE_CADASTRO.indexOf(normalizar(escrito)) === -1) return false;

  var juntos = !colado && nome === i - 2 && !/[:=]$/.test(escrito);
  if (!colado && !soNumeros && !juntos) return false;

  var antes = nome - 2;
  while (ehPalavra(antes, /^(a|o|minha|meu)$/i)) antes -= 2;
  if (ehPalavra(antes, /^(é|eh|era)$/i)) {
    return !ehPalavra(antes - 2, /^(senhas?|password)$/i) && !ehPalavra(antes - 4, /^(senhas?|password)$/i);
  }
  var numeroDa = ehPalavra(antes, /^d[oea]$/i) && ehPalavra(antes - 2, /^(n[º°.]*|n[úu]mero)$/i);
  return juntos || numeroDa || !ehPalavra(antes, /^(d[oea]s?|n[oa]s?|pel[oa]|com|e|ou|como|[/+&])$/i);
}

/**
 * Troca por um aviso as senhas que aparecem perto da palavra "senha", como em
 * "minha senha é Abc123", "a senha do wifi Abc12345 não conecta" ou "usei
 * Abc12345 como senha". Na dúvida, esconde: perder um número atrapalha menos do
 * que mandar uma senha para a IA. Uma senha só com letras passa despercebida.
 */
function esconderSenhas(texto) {
  // As posições pares são palavras e as ímpares são os espaços entre elas.
  var partes = texto.split(/(\s+)/);
  var limpas = partes.map(function (parte) {
    return parte.replace(/^["'“‘(*]+|["'”’).,;:!?*]+$/g, '');
  });
  var mencoes = [];
  limpas.forEach(function (palavra, i) {
    if (/^(senhas?|password)([:=]|$)/i.test(palavra)) mencoes.push(i);
  });

  var esconder = {};
  var marcar = function (i) { esconder[i] = true; };
  var ehLugar = function (i) {
    return (i >= 2 && PALAVRAS_ANTES_DE_LUGAR.indexOf(normalizar(partes[i - 2])) !== -1) || ehNumeroDeCadastro(partes, i);
  };

  mencoes.forEach(function (mencao) {
    // "senha:Abc123", tudo junto.
    var colada = /^[^:=]+[:=]+(.+)$/.exec(limpas[mencao]);
    if (colada && /[\d@#$%&*!_+]/.test(colada[1])) marcar(mencao);

    // Depois da palavra "senha", até o fim da frase.
    var anunciada = /[:=]$/.test(partes[mencao]);
    var fimDaFrase = /[.!?]$/.test(partes[mencao]);
    for (var i = mencao + 2; i <= mencao + 2 * PALAVRAS_DEPOIS_DA_SENHA && i < partes.length && !fimDaFrase; i += 2) {
      var tipo = tipoDeSenha(limpas[i]);
      // "a senha é 123": o que vem logo depois do "é" é a senha, mesmo curta.
      if (anunciada && /[\d@#$%&*!_+]/.test(limpas[i]) && !ehNumeroDeCadastro(partes, i)) marcar(i);
      else if (tipo === 'forte' || (tipo && !ehLugar(i))) marcar(i);
      anunciada = /^(é|eh|era|[:=]+)$/i.test(partes[i]) || /[:=]$/.test(partes[i]) || (anunciada && /^(a|o|essa|esta|isso|assim)$/i.test(limpas[i]));
      fimDaFrase = /[.!?]$/.test(partes[i]);
    }

    // Antes dela: "usei Abc12345 como senha", "Abc12345 é a minha senha".
    var j = mencao - 2;
    var afirmada = false; // "a matrícula 20231234 é a senha": aí a matrícula também é uma senha.
    while (j >= 0 && /^(é|eh|era|a|minha|nossa|como|de|na)$/i.test(partes[j])) {
      if (/^(é|eh|era|como)$/i.test(partes[j])) afirmada = true;
      j -= 2;
    }
    if (j >= 0 && !/[,;.!?]$/.test(partes[j]) && tipoDeSenha(limpas[j]) && (afirmada || !ehLugar(j))) marcar(j);
  });

  // Letras, números e símbolo juntos: em uma conversa sobre senha, vale em qualquer lugar.
  if (mencoes.length) {
    limpas.forEach(function (palavra, i) {
      if (tipoDeSenha(palavra) === 'forte' && /\d/.test(palavra)) marcar(i);
    });
  }

  return partes.map(function (parte, i) {
    if (!esconder[i]) return parte;
    var antes = /^(senhas?|password)[:=]+/i.exec(parte);
    return (antes ? antes[0] : '') + SENHA_ESCONDIDA + (/[.,;?]$/.exec(parte) || [''])[0];
  }).join('');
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
