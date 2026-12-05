-- V139 — correção: item digitado pelo código interno (V135, 1 a 7 números) era recusado pelo banco com
-- 'new row for relation "romaneio_itens" violates check constraint "romaneio_itens_codigo_check"',
-- porque a SQL 048 exigia código de 8 a 20 caracteres (só EAN ou etiqueta). Agora aceita de 1 a 20.
-- Idempotente; não altera nenhum item já gravado.
BEGIN;
ALTER TABLE public.romaneio_itens DROP CONSTRAINT IF EXISTS romaneio_itens_codigo_check;
ALTER TABLE public.romaneio_itens ADD CONSTRAINT romaneio_itens_codigo_check CHECK (length(codigo) BETWEEN 1 AND 20);
COMMIT;
