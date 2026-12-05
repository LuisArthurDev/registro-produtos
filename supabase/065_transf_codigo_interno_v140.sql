-- V140 — Conferência de Transferência: quando o Procfit não acha o EAN, a pessoa digita o código interno
-- (1 a 7 números) pelo site. A SQL 063 exigia código de 8 a 20 caracteres (só EAN ou etiqueta L).
-- Agora aceita de 1 a 20. Idempotente; não altera nenhum item já gravado.
BEGIN;
ALTER TABLE public.transf_itens DROP CONSTRAINT IF EXISTS transf_itens_codigo_check;
ALTER TABLE public.transf_itens ADD CONSTRAINT transf_itens_codigo_check CHECK (length(codigo) BETWEEN 1 AND 20);
COMMIT;
