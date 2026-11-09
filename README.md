# Gabarito de bloqueios – 360 Suítes

Substitui o cenário do Make "[Guesty] Gabarito de bloqueios – diário 8h". A lógica é a mesma (Regras → status → correção do motivo na Guesty); a planilha mãe continua sendo a interface da equipe.

## Estrutura
- `src/index.js`: orquestra (token → listings → calendário → leitura fresca da planilha → correções → escrita única)
- `src/gabarito.js`: regras e status (lógica pura, coberta por testes)
- `src/corrigir.js`: checagem de reserva + PUT + conferência
- `src/setup.js`: cria abas e cabeçalhos que faltarem (não apaga nada)
- `.github/workflows/gabarito.yml`: agendamento diário 07:47 BRT + botão "Run workflow"

## Configuração (uma vez)
1. Google Cloud: crie um projeto → ative a **Google Sheets API** → crie uma **Service Account** → gere uma chave JSON.
2. Compartilhe as DUAS planilhas (mãe e Tokens) com o e-mail da service account como **Editor** (a Tokens pode ser Leitor).
3. GitHub → Settings → Secrets and variables → Actions:
   - Secret `GOOGLE_CREDENTIALS` = conteúdo inteiro do JSON
   - Variables `PLANILHA_ID` e `TOKENS_PLANILHA_ID` (opcionais; os IDs atuais já são o padrão)
4. Local (VS Code): `cp .env.example .env`, ajuste, e rode `node --env-file=.env src/setup.js` e depois `node --env-file=.env src/index.js` com `MODO_FORCADO=SIMULAÇÃO`.
5. Desligue o cenário no Make só depois de 2–3 execuções em SIMULAÇÃO batendo com ele.
