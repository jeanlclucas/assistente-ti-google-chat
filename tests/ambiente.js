/**
 * Ambiente de testes: roda o código do Apps Script em Node, com os serviços do
 * Google (cache, trava, propriedades e rede) simulados em memória.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PASTA_SRC = path.join(__dirname, '..', 'src');
const ARQUIVOS = fs.readdirSync(PASTA_SRC).filter((nome) => nome.endsWith('.gs'));

const PROPRIEDADES = {
  GEMINI_API_KEY: 'chave-teste',
  GLPI_API_URL: 'https://glpi.exemplo.com/api.php/v2',
  GLPI_CLIENT_ID: 'cliente',
  GLPI_CLIENT_SECRET: 'segredo-teste',
  GLPI_USUARIO: 'bot',
  GLPI_SENHA: 'senha-teste',
  GLPI_URL_PAINEL: 'https://glpi.exemplo.com'
};

const CHAVE_ESTADO = 'estado_users/123|spaces/privado';

/** Resposta da IA no formato combinado. Cada teste muda só os campos que importam. */
const ia = (campos) => ({
  resposta: 'Certo!',
  propor_chamado: false,
  confirmar_abertura: false,
  cancelar_chamado: false,
  categoria: 'outro',
  resumo: '',
  ...campos
});

const propostaDaIa = (campos) => ia({ resposta: 'Posso abrir um chamado? (sim ou não)', propor_chamado: true, ...campos });

/**
 * gemini: respostas da IA, em ordem. { erro: 503 } simula uma falha e
 *         { texto: '...' } devolve um conteúdo cru.
 * glpi:   respostas da criação de chamado, em ordem: { codigo, corpo }.
 * aoAbrirChamado: executado enquanto o GLPI "processa" o chamado.
 * aoConsultarIa: executado enquanto a IA "pensa".
 */
function criarAmbiente({ gemini = [], glpi = [], props = {}, aoAbrirChamado = () => {}, aoConsultarIa = () => {} } = {}) {
  const cache = new Map();
  const chamadas = [];
  const logs = [];
  const trava = { ocupada: false };
  const filaGemini = [...gemini];
  const filaGlpi = [...glpi];

  const resposta = (codigo, corpo) => ({
    getResponseCode: () => codigo,
    getContentText: () => (typeof corpo === 'string' ? corpo : JSON.stringify(corpo))
  });

  const responderGemini = () => {
    const r = filaGemini.shift();
    if (!r) throw new Error('Chamada inesperada ao Gemini');
    aoConsultarIa();
    if (r.erro) return resposta(r.erro, { error: 'simulado' });
    return resposta(200, { candidates: [{ content: { parts: [{ text: r.texto ?? JSON.stringify(r) }] } }] });
  };

  const responderGlpi = () => {
    const r = filaGlpi.shift();
    if (!r) throw new Error('Chamada inesperada ao GLPI');
    aoAbrirChamado();
    return resposta(r.codigo, r.corpo);
  };

  const ctx = {
    console: { log: (m) => logs.push(String(m)) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cache.get(k) ?? null,
        put: (k, v) => cache.set(k, v),
        remove: (k) => cache.delete(k)
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => (trava.ocupada ? false : (trava.ocupada = true)),
        releaseLock: () => { trava.ocupada = false; }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => ({ ...PROPRIEDADES, ...props })[k] ?? null })
    },
    UrlFetchApp: {
      fetch: (url, opcoes) => {
        chamadas.push({ url, opcoes });
        if (url.includes('generativelanguage.googleapis.com')) return responderGemini();
        if (url.endsWith('/token')) return resposta(200, { access_token: 'token-teste', expires_in: 3600 });
        if (url.endsWith('/Assistance/Ticket')) return responderGlpi();
        throw new Error('URL inesperada: ' + url);
      }
    }
  };

  vm.createContext(ctx);
  for (const arquivo of ARQUIVOS) {
    vm.runInContext(fs.readFileSync(path.join(PASTA_SRC, arquivo), 'utf8'), ctx, { filename: arquivo });
  }

  const textoDe = (r) => r.hostAppDataAction.chatDataAction.createMessageAction.message.text;
  const chamadasPara = (trecho) => chamadas.filter((c) => c.url.includes(trecho));

  return {
    ctx,
    cache,
    logs,
    trava,
    enviarEvento: (evento) => textoDe(ctx.onMessage(evento)),
    enviar: (texto, { usuario = 'users/123', nome = 'Maria', email, espaco = 'spaces/privado', argumentText } = {}) =>
      textoDe(ctx.onMessage({
        chat: {
          user: { name: usuario, displayName: nome, email },
          space: { name: espaco },
          messagePayload: { message: { text: texto, argumentText } }
        }
      })),
    estado: () => JSON.parse(cache.get(CHAVE_ESTADO) ?? 'null'),
    definirEstado: (estado) => cache.set(CHAVE_ESTADO, JSON.stringify(estado)),
    chamadasGemini: () => chamadasPara('generativelanguage'),
    chamadasToken: () => chamadasPara('/token'),
    chamados: () => chamadasPara('/Assistance/Ticket').map((c) => JSON.parse(c.opcoes.payload)),
    chamadasGlpi: () => chamadasPara('/Assistance/Ticket')
  };
}

const chamadoCriado = (id) => ({ codigo: 201, corpo: { id } });

module.exports = { criarAmbiente, ia, propostaDaIa, chamadoCriado };
