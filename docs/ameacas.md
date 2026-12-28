# Modelo de ameaças

O que pode dar errado de propósito neste projeto, o que já protege contra isso e o que ainda falta. Os códigos seguem o [OWASP Top 10 para aplicações com LLM](https://genai.owasp.org/llm-top-10/).

## O que proteger

- **Credenciais:** chave do Gemini, cliente OAuth e conta de serviço do GLPI.
- **Conversas:** podem trazer nome, e-mail, setor e até uma senha que a pessoa digitou sem pensar.
- **Fila de chamados:** se encher de chamados falsos, a equipe de TI para de atender os verdadeiros.

## De onde vêm dados não confiáveis

```mermaid
flowchart LR
    P["Mensagem e nome<br/>da pessoa"] --> A["Apps Script"]
    I["Resposta da IA"] --> A
    G["Resposta do GLPI"] --> A
    A --> C["Chamado no GLPI"]
    A --> R["Registros"]
```

A resposta da IA também está na lista: quem escreve a mensagem influencia o que a IA responde.

## Ameaças e medidas

| Ameaça | Medida | Teste |
|---|---|---|
| Convencer a IA a abrir chamados sem confirmação (LLM01, LLM06) | O código exige uma proposta feita em uma mensagem anterior. A IA não tem outra ação disponível | `a IA sozinha não abre chamado` |
| Esconder instruções no nome de exibição (LLM01) | O nome perde símbolos e quebras de linha e tem limite de 60 caracteres | `o nome de exibição não leva instruções` |
| Resposta da IA fora do combinado (LLM05) | Tipos, categoria e tamanho são conferidos no código, mesmo com o schema da API | `campos fora do combinado` |
| HTML ou script na descrição do chamado (LLM05) | O texto é convertido antes de ir para o GLPI | `HTML na descrição` |
| Extrair as instruções ou a base de conhecimento (LLM07) | Nada sigiloso fica nelas. A regra que manda a IA recusar é só um reforço | Não se aplica |
| Dados pessoais ou credenciais nos registros (LLM02) | Os erros levam só o código da resposta, sem o conteúdo | `os registros não guardam` |
| Uma pessoa ver ou confirmar a conversa de outra | A memória é separada pelo ID do Google Chat, e um evento sem usuário é recusado | `cada pessoa tem a própria conversa` |
| Algo dito no privado aparecer em um grupo | A memória também é separada por espaço | `o que foi dito no privado` |
| Encher a fila com chamados confirmados | No máximo 5 por pessoa em sequência. A contagem zera 6 horas depois do último | `cada pessoa abre no máximo 5` |
| Senha digitada ir para a IA, a memória ou o chamado (LLM02) | Números, símbolos e misturas de letra com número perto da palavra "senha" são trocados por um aviso antes de tudo, e a pessoa é orientada a trocar a senha | `senha digitada na conversa` e `reconhece formas comuns` |
| A IA dizer que abriu um chamado que não existe (LLM09) | Se ela confirma sem ter proposto, a resposta dela é descartada e o código faz a pergunta | `se a IA confirma o que nunca propôs` |
| Dois chamados iguais por dois "sim" seguidos | Uma trava reserva a abertura antes de chamar o GLPI | `dois "sim" seguidos` |
| Um "sim" abrir o chamado enquanto a IA ainda lê outra mensagem, e a resposta atrasada pedir a confirmação de novo | Cada atendimento tem um número, conferido com a trava antes de gravar. Se mudou, a resposta atrasada não altera a conversa | `"sim" enviado enquanto a IA lê` |
| Mensagens enormes para gastar a cota da IA (LLM10) | Limite de 2.000 caracteres por mensagem e de 8 mensagens de histórico | `longa demais` |

## O que ainda falta

- **Contagem de chamados:** fica no cache, que o Google pode limpar antes da hora. O limite segura um abuso simples, mas não é uma garantia.
- **Senhas só com letras:** passam despercebidas, assim como as escritas longe da palavra "senha". Um número chamado de matrícula ou ramal também fica, mesmo que a pessoa o use como senha sem dizer. E o assistente não consegue apagar a mensagem original do Google Chat.
- **Limite de mensagens:** não há um limite por pessoa para as consultas à IA, só para os chamados.
- **"Sim" interpretado pela IA:** quando a resposta não é um "sim" ou "não" conhecido, quem decide é a IA, e ela pode errar. O pior caso é um chamado que a própria pessoa tinha recebido como proposta.
- **Resposta perdida do GLPI:** se o GLPI criar o chamado e a conexão cair antes da resposta, uma nova tentativa cria outro.
- **Conta de serviço:** o login por usuário e senha é uma exigência do fluxo usado no GLPI. A conta deve ter permissão só para criar chamados.
