-- V115 — Conferência cancelada volta para os Romaneios pendentes (para bipar de novo).
-- Esta migração devolve os romaneios JÁ cancelados (os que chegaram a ir ao Procfit).
-- Não mexe em: pendentes cancelados direto na lista (foram retirados de propósito),
-- romaneios que já têm pendente/conferência em andamento, nem romaneios já Finalizados ou com Diverg.
-- Inclui cancelados já escondidos com "Limpar cancelados". Idempotente: rodar de novo não duplica
-- (o pendente criado aqui impede a volta do mesmo romaneio outra vez).
BEGIN;

WITH alvo AS (
 SELECT DISTINCT ON (c.loja_id, c.romaneio) c.*
 FROM public.romaneio_conferencias c
 WHERE c.situacao = 'cancelada'
  AND coalesce(c.mensagem, '') NOT LIKE 'Pendente cancelado no site%'
  -- Qualquer outra linha não cancelada do mesmo romaneio (pendente, em andamento ou feito) impede a volta.
  AND NOT EXISTS (
   SELECT 1 FROM public.romaneio_conferencias o
   WHERE o.loja_id = c.loja_id AND o.romaneio = c.romaneio AND o.situacao <> 'cancelada')
 ORDER BY c.loja_id, c.romaneio, c.atualizado_em DESC
),
novos AS (
 INSERT INTO public.romaneio_conferencias (loja_id, romaneio, volumes, situacao, criado_por, importado, importado_em, importado_arquivo)
 SELECT loja_id, romaneio, coalesce(volumes, 1), 'pendente', criado_por, importado, importado_em, importado_arquivo FROM alvo
 RETURNING loja_id, romaneio
)
UPDATE public.romaneio_conferencias c SET limpo_em = now()
FROM novos n
WHERE c.loja_id = n.loja_id AND c.romaneio = n.romaneio AND c.situacao = 'cancelada' AND c.limpo_em IS NULL
 AND coalesce(c.mensagem, '') NOT LIKE 'Pendente cancelado no site%';

COMMIT;
