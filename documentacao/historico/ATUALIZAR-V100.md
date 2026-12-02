# V100 — Conferência de Romaneio ao vivo (fase 1: site)

**Requer a SQL 048** (`supabase/048_conferencia_romaneio_v100.sql`): cria `romaneio_conferencias`, `romaneio_itens`
e `romaneio_agentes`. Só tabelas novas; nada em mapas, Queima, estoque ou saldo muda.

## O que é
Aba **Romaneios** no Painel Conferente (só perfil administrador da loja). Substitui a digitação na tela do Procfit
*Conferencia de Rom. Transf (Checkout)*: o celular registra, o **programa ponte** no PC do Procfit lança.

1. **Nova conferência:** Romaneio + Volumes. O programa do PC dá Ctrl+I e preenche *Estoque Transferência (Romaneio)* e *Volumes*.
2. **Itens:** Quantidade (vai em *Qtde Digit*) e depois o código:
   - **EAN** (8 a 14 números) → F2-Conf.(Manual), com **lote** informado no celular. A **validade não é pedida**: o Procfit
     completa pelo lote. O produto aparece pelo catálogo do site.
     Sequência no Procfit: Qtde Digit → TAB → EAN/Cód. Interno → TAB (Descrição) → TAB → Lote → TAB (abre a próxima linha já na Qtde Digit).
   - **Etiqueta `L` + 10 números** (ex.: `L0001661386`) → F1-Coleta. O Procfit preenche produto, lote e validade.
   - Cada item vai na hora para o Procfit (ao vivo). Situação: *Enviando… → No Procfit* ou *Erro*. Pendente pode ser retirado; com erro pode ser reenviado.
3. **Finalizar (Ctrl+G):** o programa lança o que faltar, lê o **Diverg.** (seta azul copia, X fecha) e dá **Ctrl+G sempre**.
   Sem diferença → **Finalizado**; com diferença → selo **Diverg.** (corrigir no PC depois).
4. **Listas:** Finalizados · Com divergência · Todos. **Limpar romaneios feitos** só tira da lista (fica no histórico/auditoria).
5. Uma conferência em andamento por loja (o Procfit tem uma tela de conferência). Se o programa parar por erro, a conferência fica
   *Parado: conferir no PC*; resolva no Procfit e toque em **Retomar**.

## Programa do PC (fase 2)
- Painel Conferente → Romaneios → **Programa do PC → Gerar chave do programa**. A chave aparece uma vez; só o hash fica no banco.
- O programa usa `GET /api/agente/romaneios/proximo` e `POST /api/agente/romaneios/resultado` com o cabeçalho `X-Agente-Token`.
- O site mostra *Programa do PC: online* quando ele fez contato nos últimos 20 s.

## Verificação
`npm run check`: 495/495 (novo `tests/romaneios-v100.test.js`). **Não testado** com o Supabase real nem com o programa do PC (fase 2).

## V101

- Aba Romaneios: o campo **Validade** saiu do celular, porque o Procfit completa a validade pelo lote. A API continua aceitando a validade como opcional.
- Cache: `registro-validades-v101-romaneio-sem-validade`.


## V102

- A aba Romaneios aparecia vazia porque `/api/romaneios` respondia 500 em produção. O motivo: o Vercel transforma cada arquivo de `api/` em uma função própria, e o arquivo `api/romaneios.js` tomava o lugar da rewrite para `api/index.js`.
- O módulo foi movido para `api/_lib/romaneios.js`. Um teste novo impede que um arquivo solto em `api/` tenha o mesmo nome de uma rota chamada pelas telas.
- Cache: `registro-validades-v102-corrige-rota-romaneios`.


## V103

- `GET /api/agente/romaneios/proximo` devolve `ativa` (true/false). O Conector v8.1 bloqueia teclado e mouse do PC durante o romaneio e libera quando não há conferência em andamento, quando dá erro ou quando o romaneio é finalizado.
- Cache: `registro-validades-v103-romaneio-pc-bloqueado`.


## SQL 049 (rodar no Supabase)

- Se a SQL 048 foi rodada antes da V101, o banco ainda exige validade no item F2 (erro `violates check constraint romaneio_item_f2_completo`). A `supabase/049_romaneio_validade_opcional_v104.sql` troca essa regra por `romaneio_item_f2_lote`, que exige só o lote. Pode rodar mais de uma vez.


## V104

- Aba Romaneios: Finalizar, Retomar e Cancelar respondem ao toque em qualquer parte do botão, mostram "Enviando…" e o erro fica escrito abaixo dos botões. Se um aviso de confirmação antigo tiver ficado aberto, ele é fechado antes do novo.
- Cache: `registro-validades-v104-romaneio-botoes-e-sql-049`.


## V112 — itens em modal

- `abrirModal()` em `telas/romaneios.js` cria uma vez o `<dialog id="rom-itens-dialog" class="dialog dialog-wide rom-modal">`.
- O modal fecha pelo ×, pelo Esc ou com clique fora do quadro.
- Ao fechar, a linha deixa de ficar destacada.
- Conector:
  - v8.6 volta para a aba da Conferência;
  - v8.7 tem Atualizar e reinício automático;
  - v8.8 pede a senha de emergência depois do Ctrl+Shift+F12.
- Sem SQL nova. Cache: `registro-validades-v112-itens-em-modal`.

## V111 — celular e ícones

- Romaneios no celular e tablet (abaixo de 1140 px):
  - o campo Volumes e o botão Conferir ocupam uma linha inteira;
  - a marca de validade fica ao lado do número, e a borda amarela vale para a linha toda.
- `icones-acoes.js`:
  - novos ícones: badge, receipt, play, logout, menu;
  - regras para os rótulos que caíam no ícone genérico `more` (⋯).
- Gerar nota: o contador do botão muda só o texto, sem apagar o ícone (antes o rótulo aparecia duplicado).
- Sem SQL nova. Cache: `registro-validades-v111-celular-e-icones`.

## V110 — pendentes com validade primeiro

- `GET /api/romaneios` devolve, em cada pendente:
  - `com_validade`: quantidade de produtos com validade;
  - `validade_mais_proxima`.
- Os pendentes com validade vêm primeiro, da validade mais próxima para a mais distante.
- Na tela, esses romaneios têm uma barra amarela à esquerda e a marca ⏰ Validade dd/mm/aaaa.
- `importado_arquivo` não vai mais para a tela.
- Conector v8.5:
  - ícone na bandeja do Windows;
  - abre com o Windows pelo atalho em Inicializar (`pythonw`, `--oculto`);
  - não abre dois conectores ao mesmo tempo.
- Sem SQL nova. Cache: `registro-validades-v110-pendentes-com-validade`.

## V109 — pendentes em tabela e Sinalizados

- **Romaneios pendentes:**
  - Viram uma tabela igual à do Histórico: Romaneio, Produtos, Unidades, Importado em, Volumes + Conferir, Ver itens/Cancelar.
  - O nome do arquivo importado não aparece mais.
- **Paginação própria** nas tabelas de pendentes e do Histórico:
  - 15/25/50 por página;
  - mantém a página quando a tela se atualiza a cada 3 s;
  - a paginação automática do site ignora `#rom-pendentes` e `#rom-lista`.
- **Sinalizados:** `enriquecerRegistros` passa a incluir `sinalizacoes`, então a descrição vem do catálogo pelo EAN. Antes aparecia "Sem descrição cadastrada".
- Sem SQL nova. Cache: `registro-validades-v109-pendentes-tabela-sinalizados`.

## V108 — Gerar nota

- Rodar no Supabase: `supabase/051_romaneio_notas_v108.sql`. Ela cria:
  - a tabela `romaneio_notas` (uma nota ativa por loja);
  - a coluna `romaneio_conferencias.nota_id`.
- **Site:**
  - No Histórico, marque os romaneios **Finalizados** e toque em **Gerar nota**.
  - Romaneio com Diverg., cancelado ou já em nota não pode ser marcado.
- **Programa do PC (conector v8.4):**
  - Só começa quando não há conferência em andamento.
  - Troca para a tela "Geracao de Notas do Faturamento do Deposito" e faz a sequência do `nota_sequencia` no `config.json`: Ctrl+I, 151, TAB x5, 151, TAB, 805, TAB x2, 805, TAB x11.
  - Depois digita cada romaneio + ENTER.
  - No fim, avisa o site com a situação `lancada`: "finalize manualmente".
- **Botões do painel da nota:**
  - **Já finalizei no Procfit**: muda para `concluida`.
  - **Tentar de novo**: só aparece quando dá erro.
  - **Cancelar nota**: os romaneios voltam a poder entrar em outra nota.
- **Rotas:**
  - `POST /api/romaneios/notas`, `/romaneios/notas/concluir`, `/romaneios/notas/retomar`, `/romaneios/notas/cancelar`;
  - `POST /api/agente/romaneios/nota` com `{nota_id, etapa:'inicio'|'fim', sucesso, mensagem}`;
  - `/agente/romaneios/proximo` pode responder `acao:'nota'`.
- Cache: `registro-validades-v108-romaneio-gerar-nota`.
## V107 — layout da aba Romaneios

- Os pendentes aparecem em cartões com:
  - número;
  - produtos e unidades;
  - arquivo de origem;
  - campo Volumes largo com o botão Conferir;
  - Ver itens e ✕ para cancelar.
- Os formulários de nova conferência e de item usam um grid próprio (classes `rom-*` em `app.css`) e se ajustam no celular.
- Sem SQL nova. Cache: `registro-validades-v107-romaneios-novo-layout`.

## V106 — romaneios importados (Pendentes)

- Rodar no Supabase: `supabase/050_romaneios_importados_v106.sql`, que adiciona:
  - a situação `pendente`;
  - as colunas `importado`, `importado_em` e `importado_arquivo`;
  - um pendente por romaneio e loja.
- Aba Romaneios → **Importar planilha (XLS/ODS)**:
  - Colunas reconhecidas pelo cabeçalho: Código/Produto, Descrição, Quantidade/Qntd, Romaneio, Validade (opcional) e Filial (opcional).
  - Linha com o Romaneio vazio (célula mesclada) pertence ao romaneio de cima.
  - Produto repetido no mesmo romaneio soma a quantidade.
  - Linhas de outra filial são ignoradas.
  - Reimportar atualiza o pendente; romaneio já conferido ou em andamento é ignorado.
- Pendente → **Conferir** com os volumes: vai para `abrindo` e o programa do PC abre no Procfit como antes.
- Digitar o número de um romaneio pendente em "Nova conferência" também usa a lista dele.
- Bipe F2:
  - o EAN precisa estar cadastrado no site;
  - o código interno do EAN precisa estar na lista importada;
  - senão dá erro 422 e nada é lançado.
  - A etiqueta F1 continua sendo conferida pelo Procfit.
- A conferência ativa e o "Ver itens" mostram a lista importada × bipado (OK / Falta / Sobra).
- Rotas novas:
  - `POST /api/romaneios/importar`;
  - `POST /api/romaneios/abrir`;
  - `POST /api/romaneios/cancelar` também cancela um pendente;
  - `POST /api/romaneios/limpar` aceita `{situacao:'pendente'}`.
- Cache: `registro-validades-v106-romaneios-importados`.
## V105

- Aba Romaneios:
  - filtro **Cancelados**;
  - botão **Limpar cancelados** (`POST /api/romaneios/limpar` com `{situacao:'cancelada'}`);
  - **Ver itens** em cada romaneio da lista (`GET /api/romaneios/itens?conferencia_id=`).
- Cache: `registro-validades-v105-romaneio-itens-e-cancelados`.

