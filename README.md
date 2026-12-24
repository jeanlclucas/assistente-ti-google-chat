# Assistente de Suporte de TI para Google Chat

![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?logo=google&logoColor=white)
![Gemini API](https://img.shields.io/badge/IA-Gemini%20API-8E75B2?logo=googlegemini&logoColor=white)
![GLPI](https://img.shields.io/badge/Chamados-GLPI%20API%20v2-EF7C00)
![Google Chat](https://img.shields.io/badge/Canal-Google%20Chat-00AC47?logo=googlechat&logoColor=white)
[![CI](https://github.com/jeanlclucas/assistente-ti-google-chat/actions/workflows/ci.yml/badge.svg)](https://github.com/jeanlclucas/assistente-ti-google-chat/actions/workflows/ci.yml)

Assistente virtual de suporte de TI que conversa em linguagem natural pelo **Google Chat**, resolve problemas simples de nível 1 e, quando precisa de um técnico, **abre o chamado no GLPI automaticamente**, com a confirmação do usuário.

> **English:** AI-powered IT helpdesk assistant for Google Chat. Built with Google Apps Script, it uses the Gemini API to troubleshoot common issues in natural language and automatically opens GLPI tickets when human support is needed.

## Sobre o projeto

Desenvolvi este assistente como analista de suporte de TI em uma instituição de ensino superior, para reduzir a demanda repetitiva de nível 1 (senhas, impressoras, Wi-Fi, acesso a sistemas) e fazer os chamados chegarem ao GLPI já descritos e categorizados.

Ele roda inteiro dentro do Google Workspace, sem servidor próprio: o Google Chat envia as mensagens para o Apps Script, a IA conduz o diagnóstico e o GLPI recebe o chamado quando o problema precisa de um técnico.

Esta é a versão pública do projeto. Os dados da instituição (procedimentos internos, identificadores e credenciais) foram removidos e substituídos por configurações de exemplo.

## Funcionalidades

- **Conversa natural:** entende mensagens informais e incompletas ("meu pc não liga", "tá dando erro") e faz uma pergunta de diagnóstico por vez.
- **Triagem de nível 1:** orienta o usuário com base em procedimentos configuráveis (senha, impressora, rede, sistemas acadêmicos).
- **Chamado com confirmação:** nenhum chamado é aberto sem a confirmação da pessoa, mesmo quando ela pede um técnico.
- **Pedido direto:** "falar com técnico" ou "abrir chamado" funciona mesmo com a IA fora do ar. Se a pessoa ainda não contou o problema, o assistente pergunta antes.
- **Categorização automática:** cada chamado chega ao GLPI na categoria certa, com o resumo do problema.
- **Memória por usuário:** cada pessoa tem sua própria conversa, reiniciada após 1 hora sem mensagens.
- **Resiliente a falhas:** troca de modelo de IA quando o principal está indisponível, renova o token do GLPI automaticamente e **não perde a conversa** se a abertura do chamado falhar.

## Exemplo de conversa

*Exemplo ilustrativo:*

> **Usuário:** bom dia, a impressora não está imprimindo
>
> **Assistente:** Bom dia! Você está usando um notebook ou um computador fixo da instituição?
>
> **Usuário:** notebook, estou em casa
>
> **Assistente:** Para imprimir de fora da instituição pelo notebook, é preciso estar com a VPN ativada. Pode verificar se ela está conectada?
>
> **Usuário:** tá ligada e mesmo assim não vai
>
> **Assistente:** Entendi. Posso abrir um chamado para que o suporte de TI continue o atendimento? (sim ou não)
>
> **Usuário:** sim
>
> **Assistente:** Prontinho, já abri um chamado para o suporte de TI continuar o atendimento. Protocolo: #1234

## Arquitetura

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

### Fluxo de atendimento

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
│   └── configuracao.md  # passo a passo de implantação
├── CHANGELOG.md
└── package.json
```

## Como implantar

Resumo (o passo a passo completo está em [docs/configuracao.md](docs/configuracao.md)):

1. Crie um projeto no Apps Script e copie os arquivos de `src/`.
2. Cadastre as credenciais nas **Propriedades do Script** (chave do Gemini e cliente OAuth do GLPI).
3. Personalize `src/Config.gs` com os dados e procedimentos da sua organização.
4. Ative a Google Chat API no Google Cloud e aponte o app para a implantação do Apps Script.
5. Implante uma nova versão e converse com o app no Google Chat.

## Testes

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

## Segurança

O [modelo de ameaças](docs/ameacas.md) lista o que pode dar errado de propósito, a medida para cada caso, o teste que a comprova e o que ainda falta.

## Decisões técnicas e desafios

- **Respostas estruturadas, e conferidas.** A IA responde em JSON com campos definidos por um schema, e o código decide o que fazer a partir deles. Mesmo assim, tipos, categoria e tamanho são conferidos de novo, porque a resposta da IA é influenciada por quem escreve.
- **Uma etapa por vez.** A conversa está sempre em uma de quatro etapas: conversa, problema, confirmação ou abrindo. Cada etapa define o que a próxima mensagem pode fazer, e só a confirmação leva a um chamado.
- **Um chamado por confirmação.** Dois "sim" quase juntos rodam em paralelo no Apps Script e poderiam abrir dois chamados. Uma trava (`LockService`) deixa só o primeiro reservar a abertura. Ela não cobre a chamada ao GLPI, para não fazer as outras pessoas esperarem.
- **Nenhuma ação sem confirmação.** O chamado só é aberto quando há uma proposta pendente e a pessoa confirma. O código reconhece as respostas mais comuns, como "sim" e "não", e a IA interpreta as outras. Assim, dá para abrir um chamado mesmo com a IA fora do ar.
- **Frases com "não".** A primeira versão procurava "abrir chamado" em qualquer parte da mensagem, então "não quero abrir chamado" abria um chamado. A correção reconhece a recusa, pede confirmação e tem testes para a falha não voltar.
- **Limite de 30 segundos do Google Chat.** Pelos logs do Cloud Logging, identifiquei respostas lentas e erros 503 do modelo que estouravam o tempo de resposta. A solução foi uma tentativa por modelo, com troca automática para um modelo reserva.
- **Memória preservada em falhas.** Também pelos logs, descobri que a conversa era apagada *antes* de tentar abrir o chamado: quando o GLPI falhava, o assistente "esquecia" tudo e repetia as perguntas. A memória passou a ser limpa só depois da confirmação do GLPI, e há um teste de regressão para isso.
- **Token OAuth em cache.** O token do GLPI é reaproveitado até perto de expirar. Se a API responder 401, ele é renovado e a chamada é repetida uma vez.
- **Contra respostas inventadas.** A IA recebe uma base de conhecimento explícita e a instrução de admitir quando não sabe, oferecendo um chamado em vez de inventar um procedimento.
- **Credenciais fora do código.** Chaves e senhas ficam nas Propriedades do Script e nunca vão para o repositório. A chave do Gemini é enviada no cabeçalho da chamada, porque endereços costumam aparecer em logs.

## Próximos passos

- Ficha de atendimento (equipamento, local, o que já foi tentado) para a IA nunca repetir perguntas.
- Base de conhecimento num Google Doc, editável sem mexer no código.
- Botões interativos no Chat ("Sim/Não", "Resolveu?").
- Consulta do status de um chamado pelo número.
- Registro do usuário real como requerente no GLPI.
- Painel de indicadores (atendimentos resolvidos sem chamado, categorias mais comuns).
- Resposta assíncrona para atendimentos mais longos.

## Autor

**Jean Lucas Carvalho**: assistente de TI e estudante de Ciência da Computação.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Jean%20Lucas%20Carvalho-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/jean-lucas-carvalho-4a2811154/)
[![GitHub](https://img.shields.io/badge/GitHub-jeanlclucas-181717?logo=github&logoColor=white)](https://github.com/jeanlclucas)

## Licença

[MIT](LICENSE)
