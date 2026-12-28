# Assistente de TI para Google Chat

[![CI](https://github.com/jeanlclucas/assistente-ti-google-chat/actions/workflows/ci.yml/badge.svg)](https://github.com/jeanlclucas/assistente-ti-google-chat/actions/workflows/ci.yml)

Assistente de suporte que conversa pelo **Google Chat**, orienta nos problemas mais simples e, quando precisa de um técnico, abre o chamado no **GLPI** depois da confirmação da pessoa.

![Conversa simulada: a pessoa relata um problema de Wi-Fi, confirma com um "sim" e recebe o protocolo. Ao lado, o chamado que chega ao GLPI](docs/images/conversa.png)

*Conversa simulada: as respostas da IA foram escritas para o exemplo, e o resto saiu do código deste repositório.*

**O que tem aqui:** Google Apps Script, Gemini e API do GLPI com OAuth2 · nenhum chamado sem confirmação · modelo de ameaças com testes · checagem automática a cada envio.

> **English:** IT helpdesk assistant for Google Chat, built with Google Apps Script. It uses the Gemini API to troubleshoot common issues and opens a GLPI ticket only after the user confirms.

## Sobre o projeto

Desenvolvi um chatbot de suporte para a instituição de ensino superior onde trabalho como técnico de TI. Este projeto é baseado nele: reconstruí o código em uma versão genérica, para o meu portfólio, com autorização do meu gestor. O chatbot de lá seguiu outro caminho e hoje é bem diferente. Aqui não há dados da instituição, e os procedimentos e as categorias são exemplos.

A ideia é diminuir os pedidos repetidos, como senha, impressora e Wi-Fi, e fazer os chamados chegarem ao GLPI já descritos e na categoria certa. O assistente roda dentro do Google Workspace, sem servidor próprio.

## O que ele faz

- **Entende mensagens informais**, como "meu pc não liga", e faz uma pergunta por vez.
- **Orienta nos problemas simples** com uma base de conhecimento que cada organização configura.
- **Pede confirmação antes de abrir um chamado**, mesmo quando a pessoa já pediu um técnico.
- **Funciona sem a IA no essencial:** se o Gemini estiver fora do ar, ele guarda o relato, e ainda dá para pedir um técnico e abrir o chamado.
- **Não perde a conversa** se o GLPI falhar: a pessoa tenta de novo sem repetir o que contou.
- **Protege quem conversa:** esconde senhas digitadas por engano e separa o que foi dito no privado do que aparece em um grupo.

## Como funciona

```mermaid
flowchart LR
    U["Usuário<br/>(Google Chat)"] -->|mensagem| A["Apps Script<br/>Main.gs"]
    A <-->|memória da conversa| C[("CacheService")]
    A -->|histórico + instruções| G["Gemini API"]
    G -->|JSON estruturado| A
    A -->|abre chamado| L["GLPI API v2<br/>(OAuth2)"]
    L -->|protocolo| A
    A -->|resposta| U
```

A conversa está sempre em uma etapa, e cada etapa define o que a próxima mensagem pode fazer:

```mermaid
stateDiagram-v2
    [*] --> Conversando
    Conversando --> Conversando: IA orienta ou faz perguntas
    Conversando --> AguardandoConfirmacao: IA propõe abrir chamado
    AguardandoConfirmacao --> Conversando: usuário recusa
    AguardandoConfirmacao --> AbrindoChamado: usuário confirma
    AbrindoChamado --> ChamadoAberto: GLPI devolve o protocolo
    AbrindoChamado --> AguardandoConfirmacao: GLPI indisponível (conversa preservada)
    Conversando --> AguardandoProblema: usuário pede um técnico sem dizer o motivo
    Conversando --> AguardandoConfirmacao: usuário pede um técnico e já contou o problema
    AguardandoProblema --> AguardandoConfirmacao: usuário descreve o problema
    AguardandoProblema --> Conversando: usuário desiste
    ChamadoAberto --> [*]
```

## Decisões técnicas

| Decisão | Por quê |
|---|---|
| A IA propõe, mas quem abre o chamado é o código | Uma mensagem pode convencer a IA, mas não muda a regra: só há chamado depois de uma proposta e de uma confirmação |
| "Sim" e "não" comuns são lidos pelo código | A confirmação não depende da IA, que só interpreta as outras respostas |
| A resposta da IA é conferida como qualquer dado de fora | Ela é influenciada por quem escreve, então tipos, categoria e tamanho passam por validação |
| Uma trava ao confirmar | Dois "sim" quase juntos rodam em paralelo e poderiam abrir dois chamados |
| Uma tentativa por modelo de IA, com um reserva | O Google Chat espera a resposta por cerca de 30 segundos |
| Registros só com o código do erro | O conteúdo poderia trazer mensagens, nomes ou credenciais |

## Problemas que apareceram

| Problema | Causa | Solução |
|---|---|---|
| O assistente esquecia a conversa quando o GLPI falhava | A memória era apagada antes de o chamado ser aberto, o que descobri pelos logs | Apagar só depois da confirmação do GLPI, com teste |
| "Não quero abrir chamado" abria um chamado | O código procurava "abrir chamado" em qualquer parte da frase | Reconhecer a recusa e sempre pedir confirmação, com teste |
| A IA podia dizer "chamado aberto" sem nenhum chamado existir | Se ela perguntasse "posso abrir?" sem avisar o código, o "sim" era ignorado | Se a IA confirma algo que não propôs, o código descarta a resposta dela e faz a pergunta, com teste |
| O Google Chat desistia de esperar | O modelo ficava lento ou sobrecarregado (erro 503), e havia duas tentativas | Uma tentativa por modelo e troca automática para o reserva |

## Segurança

O [modelo de ameaças](docs/ameacas.md) lista o que pode dar errado de propósito, a proteção de cada caso, o teste que a comprova e o que ainda falta. As credenciais ficam nas Propriedades do Script e nunca vão para o repositório.

## Limitações

- Os testes simulam o Google Chat, o Gemini e o GLPI. A versão 1.4 ainda não foi testada em um ambiente real.
- Uma senha só com letras, ou escrita longe da palavra "senha", não é reconhecida. Na dúvida, o assistente esconde: um número perto de "senha" pode sumir do chamado. Matrícula, ramal e protocolo ficam quando a pessoa diz o que são.
- O limite de 5 chamados por pessoa fica em cache, que o Google pode limpar antes da hora.
- O chamado é aberto pela conta de serviço, com o nome e o e-mail da pessoa na descrição, e não como solicitante.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Canal | Google Chat (app no formato de complemento do Google Workspace) |
| Back-end | Google Apps Script (runtime V8) |
| IA | Gemini API com saída estruturada (JSON Schema) |
| Chamados | GLPI API v2 com OAuth2 |
| Estado e configuração | CacheService e PropertiesService do Apps Script |
| Testes | Node.js (`node:test`) com os serviços do Google simulados |
| Qualidade | ESLint e GitHub Actions |

## Rodar os testes

Os testes rodam o código do Apps Script em Node.js 22.13 ou superior, simulando o Google Chat, a API do Gemini e o GLPI:

```bash
npm ci
npm test
npm run lint
```

- **Conversa:** cada etapa, da saudação ao protocolo, com recusas, desistências e respostas ambíguas.
- **Falhas:** IA ou GLPI fora do ar, respostas inválidas, token vencido e dois "sim" seguidos.
- **Segurança:** tentativas de enganar a IA, HTML na descrição, conversas separadas e registros sem dados pessoais.

O GitHub Actions roda tudo a cada envio.

## Como implantar

Resumo (o passo a passo completo está em [docs/configuracao.md](docs/configuracao.md)):

1. Crie um projeto no Apps Script e copie os arquivos de `src/`.
2. Cadastre as credenciais nas **Propriedades do Script** (chave do Gemini e cliente OAuth do GLPI).
3. Personalize `src/Config.gs` com os dados e procedimentos da sua organização.
4. Ative a Google Chat API no Google Cloud e aponte o app para a implantação do Apps Script.
5. Implante uma nova versão e converse com o app no Google Chat.

## Estrutura do projeto

```
assistente-ti-google-chat/
├── src/
│   ├── Config.gs        # organização, categorias do GLPI, limites e base de conhecimento
│   ├── Main.gs          # eventos do Chat e etapas do atendimento
│   ├── Estado.gs        # memória da conversa por usuário
│   ├── Texto.gs         # leitura do "sim", do "não" e dos pedidos de técnico
│   ├── Gemini.gs        # instruções da IA, chamada à API e conferência da resposta
│   ├── Glpi.gs          # autenticação OAuth2 e abertura de chamados
│   └── appsscript.json  # manifesto do Apps Script
├── tests/
│   ├── ambiente.js      # serviços do Google, Gemini e GLPI simulados
│   ├── conversa.test.js
│   ├── falhas.test.js
│   └── seguranca.test.js
├── docs/
│   ├── ameacas.md       # modelo de ameaças
│   ├── images/          # imagem deste README
│   └── configuracao.md  # passo a passo de implantação
├── CHANGELOG.md
└── package.json
```

## Próximos passos

- Registrar a pessoa como solicitante no GLPI.
- Botões de "Sim" e "Não" no Google Chat.
- Consultar o andamento de um chamado pelo número.

O que mudou em cada versão está no [CHANGELOG](CHANGELOG.md).

## Autor

**Jean Lucas Carvalho**, técnico de TI, formado em Ciência da Computação.

[LinkedIn](https://www.linkedin.com/in/jean-lucas-carvalho/) · [GitHub](https://github.com/jeanlclucas)

## Licença

[MIT](LICENSE)
