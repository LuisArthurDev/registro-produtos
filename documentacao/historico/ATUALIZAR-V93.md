# V93 — Segurança do login, desempenho da API e organização do código

## Ordem de instalação

1. **Supabase → SQL Editor:** execute `supabase/041_limite_login_ip_v93.sql` (aditiva; cria só a tabela
   `login_limite_ip` e a função `registrar_falha_login_ip`). Se esquecer, o login continua funcionando,
   mas sem o limite por rede (a API registra um aviso no log do Vercel).
2. Faça o push. O GitHub Actions agora roda `npm ci` + `npm run check` (lint + versão + testes).
3. O Vercel publica `public/` e `api/`. Feche e reabra o app no celular (cache `registro-validades-v93-…`).

## O que mudou

### Login e API
- **Uma consulta em vez de duas por chamada:** sessão e usuário vêm juntos (embed pela chave estrangeira
  `sessoes.usuario_id`). Se o Supabase recusar o embed, a API volta sozinha às duas consultas.
- **Limite por rede (IP):** 20 falhas em 15 minutos bloqueiam aquela rede por 15 minutos.
  O IP nunca é gravado, só o hash SHA-256. Funcionários da mesma loja compartilham a rede:
  o limite foi dimensionado para não atrapalhar o uso normal.
- **Não revela mais se o usuário existe:** com PIN errado a resposta é sempre "Credenciais inválidas".
  "Login temporariamente bloqueado" só aparece para quem acertou o PIN. Usuário inexistente gasta o mesmo
  tempo de verificação.
- **PIN de 4 ou 5 dígitos:** ainda entra, mas a pessoa é obrigada a trocar na hora (6 a 12 dígitos),
  em uma janela sem "Agora não". Fica registrado na auditoria (`login_pin_curto_troca_obrigatoria`).
  Quando ninguém mais usar PIN curto, dá para bloquear de vez.

### Correções
- Botões **Gerar TXT Procfit** (V92) mostravam o texto longo da dica; agora mostram o nome curto.
- **SQL 024 reconstruída** (o arquivo não estava no repositório). Única diferença em relação à 023:
  variável `ean` → `v_ean`. O banco atual provavelmente já tem a correção; para conferir:
  `SELECT pg_get_functiondef('public.importar_queima_xls_v40(text,uuid,text,jsonb)'::regprocedure) ~ 'v_ean';`
- A **035** nunca existiu (número pulado). Um teste garante que nenhum workflow aponte para SQL inexistente.
- **Testes com data fixa** que quebrariam com o tempo: 1 falhava desde 01/12/2026 (Queima "de mês anterior")
  e outros 8 quebrariam entre janeiro e dezembro de 2027. Todos corrigidos e conferidos com relógio simulado até 2032.

### Organização do código
- `api/index.js` dividido: `api/_lib/supabase.js` (banco), `api/_lib/regras.js` (validações),
  `api/_lib/acesso.js` (login, sessão, PIN, permissões). A pasta começa com `_` para o Vercel não criar funções extras.
- `public/assets/app.js` de **284 KB para ~90 KB**: 14 telas foram para `public/assets/telas/` com o código
  **inalterado**, recebendo as dependências por parâmetro (mesmo padrão de `organizacao-secoes.js`).
  Só foram separadas telas que não dependem de variáveis mutáveis (verificado por análise de escopo).
  Ficaram no `app.js`: núcleo (sessão, rotas, menu), Dashboard e envio de lançamento.
- **CSS:** removidas 38 declarações sobrescritas sempre por outra posterior (mesmo seletor e contexto)
  e 12 regras vazias. Os demais `!important` exigem revisão visual tela a tela (ver Pendências no README).

### Ferramentas
- **Node.js** necessário para os testes locais (`npm ci` uma vez, depois `npm run check`).
- **`npm run versao -- 94 descricao`** atualiza `?v=` dos HTML, nome do cache e a lista de pré-cache
  (gerada pelos imports: nenhum módulo fica fora do modo offline). `npm run versao` sozinho apenas confere.
- **ESLint** (`npm run lint`) com regras só de erros reais (nome indefinido, chave duplicada etc.).

## Verificação feita
- `npm run check`: lint sem erros, versão consistente, **423/423 testes**; também com relógio simulado em
  02/01/2027, 10/12/2027 e 29/02/2032.
- Comparação visual com servidor simulado (dados fictícios): 16 telas × 2 larguras **idênticas pixel a pixel**
  antes e depois da limpeza do CSS e da separação do `app.js`.
- Teste de interação no Chrome: Gerar TXT (Mapa e Conferência), aviso e limpeza de filtros, abas e paginação
  de 12 telas, sem nenhum erro de JavaScript.
- **Não testado:** Supabase real (SQL 041 e embed da sessão) e celulares. Teste login, troca de PIN curto
  e algumas telas no Vercel antes de liberar para todos.
