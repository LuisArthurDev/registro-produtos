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


## V105

- Aba Romaneios:
  - filtro **Cancelados**;
  - botão **Limpar cancelados** (`POST /api/romaneios/limpar` com `{situacao:'cancelada'}`);
  - **Ver itens** em cada romaneio da lista (`GET /api/romaneios/itens?conferencia_id=`).
- Cache: `registro-validades-v105-romaneio-itens-e-cancelados`.

