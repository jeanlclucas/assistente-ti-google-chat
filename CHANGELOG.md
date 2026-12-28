# Histórico de versões

## [1.4.1] — dezembro/2026

- **Correção:** em "a senha não entra, minha matrícula é 20231234", a matrícula era apagada como se fosse uma senha. O técnico ficava sem o número, e a pessoa recebia um aviso errado. O mesmo acontecia com ramal, telefone, patrimônio, chamado e protocolo.
- **Segurança:** em "minha senha é a matrícula 20231234" e "usei a matrícula 20231234 como senha", o número agora é escondido.
- Testes: de 52 para 53.

## [1.4.0] — dezembro/2026

- **Segurança:** senhas passavam inteiras em frases como "minha senha 01021990 não funciona", "a senha Teste@ não entra" e "a senha do wifi Abc12345 não conecta". Agora o código olha as palavras em volta de "senha", e não só a seguinte.
- **Correção:** um "sim" enviado enquanto a IA ainda lia outra mensagem podia abrir dois chamados. A resposta atrasada não muda mais uma conversa que já seguiu em frente.
- Duas mensagens lidas ao mesmo tempo ficam as duas no histórico.
- Testes: de 47 para 52.

## [1.3.0] — dezembro/2026

- **Correção:** a IA podia dizer "chamado aberto" sem nenhum chamado existir. Se ela confirma algo que não propôs, o código faz a pergunta.
- **Correção:** com a IA fora do ar, o relato da pessoa era perdido, e o assistente perguntava tudo de novo.
- **Correção:** a memória era a mesma no privado e nos grupos. Agora cada espaço tem a sua conversa, e a menção ao assistente não atrapalha o "sim".
- **Correção:** a descrição do chamado cortava a parte mais recente e incluía problemas já resolvidos.
- **Gemini:** mais espaço para a resposta, porque o raciocínio do modelo conta no limite, e sem `temperature`, que foi descontinuado.
- **Segurança:** senhas com número ou símbolo são escondidas, e cada pessoa abre no máximo 5 chamados em sequência.
- O chamado leva o nome e o e-mail de quem pediu, e um "sim" repetido mostra o protocolo de novo.
- Testes: de 34 para 47.

## [1.2.0] — dezembro/2026

- Quem pede um técnico sem dizer o motivo agora é perguntado sobre o problema, e vê a descrição antes de confirmar.
- Dois "sim" seguidos não abrem mais dois chamados.
- Respostas da IA e do GLPI são conferidas. Uma resposta inválida da IA também aciona o modelo reserva.
- **Segurança:** registros sem mensagens, nomes ou credenciais, HTML tratado na descrição e nome de exibição limpo antes de ir para a IA.
- Modelo de ameaças em `docs/ameacas.md`.
- Testes separados por assunto (de 18 para 34), ESLint e checagem automática no GitHub.
- Licença MIT.

## [1.1.0] — dezembro/2026

- **Correção:** "não quero abrir chamado" abria um chamado. Agora a recusa é reconhecida, e todo pedido de técnico passa por uma confirmação.
- **Correção:** em um erro inesperado, a mensagem prometia um chamado que não era aberto.
- **Segurança:** a chave do Gemini saiu do endereço da chamada e vai no cabeçalho.
- O "sim" e o "não" mais comuns são reconhecidos pelo código, então a confirmação funciona mesmo com a IA fora do ar.
- Testes: de 8 para 18.

## [1.0.0] — versão pública (setembro/2026)

- Código organizado em módulos: `Config`, `Main`, `Estado`, `Gemini` e `Glpi`.
- Dados institucionais removidos; nome da organização, categorias e base de conhecimento passam a ser configurados em `Config.gs`.
- Testes automatizados simulando o Google Chat, a API do Gemini e o GLPI.
- Guia de implantação em `docs/configuracao.md`.

## Histórico do desenvolvimento

Versões implantadas no Apps Script durante o desenvolvimento em ambiente real.

### Versão 24 — 22/09/2026
- **Correção:** a memória da conversa só é apagada depois que o GLPI confirma a abertura do chamado. Antes, uma falha na abertura fazia o assistente "esquecer" tudo e repetir as perguntas.
- Mensagem de falha mais clara, avisando que nada se perdeu e que dá para tentar de novo.

### Versão 23 — 22/09/2026
- **Correção:** uma tentativa por modelo de IA (antes eram duas), para não estourar o tempo de resposta do Google Chat quando o modelo está lento ou sobrecarregado.

### Versão 22 — 18/09/2026
- Melhorias nas instruções da IA (Wi-Fi, regra contra respostas inventadas) e de eficiência (histórico limitado a 8 mensagens, limite de tokens de resposta).

### Versão 21 — 15/09/2026
- Integração com o GLPI reescrita para a API v2 com OAuth2 (client_id/secret + password grant).

### Versão 20 — 15/09/2026
- Modelo principal com fallback automático para um modelo reserva, contra sobrecarga da API.

### Versão 18 — 15/09/2026
- Atualização do modelo do Gemini (versão anterior descontinuada).

### Versão 17 — 15/09/2026
- **Integração com a API Gemini:** o fluxo de regras fixas foi substituído por um técnico virtual com IA que entende linguagem natural.

### Versão 16 — 14/09/2026
- Saudação e cordialidade; reinício do atendimento após 1 hora de inatividade.

### Versão 15 — 14/09/2026
- Mapeamento de categorias do GLPI por tipo de problema (senha, impressora, rede, acadêmico, padrão).

### Versão 14 — 14/09/2026
- Fluxo de senha com autoatendimento, fluxos de rede, acadêmico e genérico, e integração completa com o GLPI.

### Versão 13 — 14/09/2026
- Diferencia notebook e computador fixo no fluxo de impressora, pede confirmação antes de abrir chamado e devolve protocolo, link e aviso de e-mail.

### Versão 12 — 14/09/2026
- Triagem de nível 1 (senha, impressora/VPN, fluxo genérico) e escalonamento automático para o GLPI via API REST.

### Versão 11 — 14/09/2026
- Formato de resposta ajustado para o modo complemento do Google Workspace.

### Versões 5 a 10 — julho/2026
- Protótipo inicial com fluxo de regras fixas.
