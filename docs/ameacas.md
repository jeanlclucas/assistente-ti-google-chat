# Modelo de ameaças

O que pode dar errado de propósito neste projeto, o que já protege contra isso e o que ainda falta. Os códigos seguem o [OWASP Top 10 para aplicações com LLM](https://genai.owasp.org/llm-top-10/).

## O que proteger

- **Credenciais:** chave do Gemini, cliente OAuth e conta de serviço do GLPI.
- **Conversas:** podem trazer nome, setor e até uma senha que a pessoa digitou sem pensar.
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
| Dois chamados iguais por dois "sim" seguidos | Uma trava reserva a abertura antes de chamar o GLPI | `dois "sim" seguidos` |
| Mensagens enormes para gastar a cota da IA (LLM10) | Limite de 2.000 caracteres por mensagem e de 8 mensagens de histórico | `longa demais` |

## O que ainda falta

- **Limite por pessoa:** quem confirmar cada proposta ainda pode abrir muitos chamados. O nome da pessoa vai no título, o que ajuda a identificar, mas não impede.
- **Senhas digitadas na conversa:** elas seguem para o Gemini e podem ir para o chamado. Falta detectar e avisar.
- **"Sim" interpretado pela IA:** quando a resposta não é um "sim" ou "não" conhecido, quem decide é a IA, e ela pode errar. O pior caso é um chamado que a própria pessoa tinha recebido como proposta.
- **Resposta perdida do GLPI:** se o GLPI criar o chamado e a conexão cair antes da resposta, uma nova tentativa cria outro.
- **Conta de serviço:** o login por usuário e senha é uma exigência do fluxo usado no GLPI. A conta deve ter permissão só para criar chamados.
