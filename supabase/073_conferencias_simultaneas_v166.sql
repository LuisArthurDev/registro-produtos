-- V166 — Conferências simultâneas (opção A: fila no PC).
-- Várias pessoas (cada uma no seu login) conferem romaneios de transferência ao mesmo tempo: cada uma vê a sua e as
-- outras ficam minimizadas. Os bipes ficam guardados no site e o programa do PC lança no Procfit uma conferência de
-- cada vez, na ordem em que foram criadas. Antes só podia haver UMA conferência recebendo códigos por loja; agora o
-- limite é o mesmo romaneio não estar em duas conferências ao mesmo tempo.
-- Aditiva e idempotente.
BEGIN;

DROP INDEX IF EXISTS public.uq_transf_conferencia_ativa;
CREATE UNIQUE INDEX IF NOT EXISTS uq_transf_romaneio_ativo ON public.transf_conferencias(loja_id, romaneio)
 WHERE situacao IN ('localizar','escolher','aberta','finalizando','erro','importar');

-- Editar a conferência pelo site quando houver ocorrência (esqueceu de bipar algo): o PC abre a conferência gravada
-- pelo Registro, aperta o lápis, lança o que faltou e grava de novo. editar_em = quando a edição foi pedida.
ALTER TABLE public.transf_conferencias ADD COLUMN IF NOT EXISTS editar_em timestamptz;

COMMIT;

select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'transf_conferencias' and column_name = 'editar_em';
-- Conferir: deve mostrar só uq_transf_romaneio_ativo.
select indexname, indexdef from pg_indexes
 where tablename = 'transf_conferencias' and indexname in ('uq_transf_conferencia_ativa','uq_transf_romaneio_ativo');
