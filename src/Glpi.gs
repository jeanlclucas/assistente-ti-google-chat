/**
 * Integração com o GLPI (API v2, autenticação OAuth2).
 *
 * O token de acesso fica em cache até perto de expirar. Os erros levam só o
 * código da resposta, porque o corpo pode trazer o token ou dados do chamado.
 */

function glpiConfig() {
  var props = PropertiesService.getScriptProperties();
  var cfg = {
    apiUrl: props.getProperty('GLPI_API_URL'),
    clientId: props.getProperty('GLPI_CLIENT_ID'),
    clientSecret: props.getProperty('GLPI_CLIENT_SECRET'),
    usuario: props.getProperty('GLPI_USUARIO'),
    senha: props.getProperty('GLPI_SENHA')
  };
  if (!cfg.apiUrl || !cfg.clientId || !cfg.clientSecret || !cfg.usuario || !cfg.senha) {
    throw new Error('Credenciais do GLPI não configuradas nas Propriedades do Script (GLPI_API_URL, GLPI_CLIENT_ID, GLPI_CLIENT_SECRET, GLPI_USUARIO, GLPI_SENHA).');
  }
  cfg.apiUrl = cfg.apiUrl.replace(/\/$/, '');
  return cfg;
}

function linkDoChamado(protocolo) {
  var painel = PropertiesService.getScriptProperties().getProperty('GLPI_URL_PAINEL');
  return painel ? painel.replace(/\/$/, '') + '/front/ticket.form.php?id=' + protocolo : null;
}

/** Obtém (ou reaproveita do cache) o token OAuth2 do GLPI. */
function glpiObterToken(cfg) {
  var cache = CacheService.getScriptCache();
  var tokenEmCache = cache.get('glpi_access_token');
  if (tokenEmCache) return tokenEmCache;

  var resposta = UrlFetchApp.fetch(cfg.apiUrl + '/token', {
    method: 'post',
    contentType: 'application/x-www-form-urlencoded',
    payload: {
      grant_type: 'password',
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      username: cfg.usuario,
      password: cfg.senha,
      scope: 'api'
    },
    muteHttpExceptions: true
  });

  var codigo = resposta.getResponseCode();
  if (codigo < 200 || codigo >= 300) throw new Error('GLPI recusou o login: ' + codigo + '.');

  var dados = lerJson(resposta.getContentText(), 'GLPI');
  if (!dados?.access_token) throw new Error('GLPI não devolveu o token.');

  var validade = Math.max((dados.expires_in || 3600) - 60, 60); // renova 1 min antes de expirar
  cache.put('glpi_access_token', dados.access_token, validade);
  return dados.access_token;
}

function glpiEnviarChamado(cfg, chamado) {
  return UrlFetchApp.fetch(cfg.apiUrl + '/Assistance/Ticket', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + glpiObterToken(cfg) },
    payload: JSON.stringify(chamado),
    muteHttpExceptions: true
  });
}

/** Cria o chamado no GLPI e devolve o número (protocolo). */
function glpiAbrirChamado(pessoa, descricao, categoriaId) {
  var cfg = glpiConfig();
  var nome = pessoa.nome || 'usuário sem nome';
  var chamado = {
    name: 'Chamado via Chat - ' + nome,
    content: textoParaHtml(descricao + '\n\nPedido por: ' + nome + (pessoa.email ? ' (' + pessoa.email + ')' : '')),
    urgency: 3,
    impact: 3,
    priority: 3,
    type: 1,
    category: { id: categoriaId || GLPI_CATEGORIA_PADRAO }
  };

  var resposta = glpiEnviarChamado(cfg, chamado);
  if (resposta.getResponseCode() === 401) { // token vencido ou revogado: renova e repete uma vez
    CacheService.getScriptCache().remove('glpi_access_token');
    resposta = glpiEnviarChamado(cfg, chamado);
  }

  var codigo = resposta.getResponseCode();
  if (codigo < 200 || codigo >= 300) throw new Error('GLPI recusou o chamado: ' + codigo + '.');

  var id = lerJson(resposta.getContentText(), 'GLPI')?.id;
  if (!Number.isInteger(id)) throw new Error('GLPI não devolveu o número do chamado.');
  return id;
}
