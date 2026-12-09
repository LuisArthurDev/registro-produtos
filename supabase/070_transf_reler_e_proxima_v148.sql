-- V148 — Conferência de Transferência.
-- 1) "Puxar divergência do Procfit" na ocorrência: o site pede (reler_pedido_em) e o programa do PC abre a conferência
--    pelo Registro, lê o Divergências Romaneio de novo e devolve: sem divergência → concluída sem ocorrência;
--    com divergência → a lista é atualizada.
alter table public.transf_conferencias add column if not exists reler_pedido_em timestamptz;
alter table public.transf_conferencias add column if not exists relido_em timestamptz;

-- 2) Depois de tocar em Finalizar já dá para começar a conferência de outro romaneio (online e na fila offline):
--    só UMA conferência recebendo códigos por loja; as que já pediram a finalização não contam.
drop index if exists public.uq_transf_conferencia_ativa;
create unique index uq_transf_conferencia_ativa on public.transf_conferencias(loja_id)
 where situacao in ('localizar','escolher','aberta','finalizando','erro','importar') and finalizar_pedido_em is null;

-- Conferir: deve mostrar as duas colunas e o índice com "finalizar_pedido_em IS NULL".
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'transf_conferencias' and column_name in ('reler_pedido_em','relido_em');
select indexdef from pg_indexes where indexname = 'uq_transf_conferencia_ativa';
