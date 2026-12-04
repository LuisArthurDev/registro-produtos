-- V131 — Documentos (Romaneio Inverso + NF-e) guardados até imprimir.
-- • O PDF juntado pelo programa do PC não é mais descartado: fica guardado até a pessoa visualizar e imprimir, e é
--   apagado 24 h depois da impressão (o site faz a limpeza). Vários PDFs podem esperar ao mesmo tempo, então sai a
--   regra de "um pedido de documentos ativo por loja" da SQL 058.
-- Aditiva e idempotente. Rode DEPOIS da 058.
BEGIN;

DROP INDEX IF EXISTS public.uq_romaneio_impressao_ativa;
CREATE INDEX IF NOT EXISTS ix_romaneio_impressoes_fila ON public.romaneio_impressoes(loja_id, situacao, criado_em);
-- Limpeza dos PDFs impressos há mais de 24 h.
CREATE INDEX IF NOT EXISTS ix_romaneio_impressoes_guardados ON public.romaneio_impressoes(loja_id, feita_em)
 WHERE situacao = 'impressa' AND arquivo IS NOT NULL;

COMMIT;
