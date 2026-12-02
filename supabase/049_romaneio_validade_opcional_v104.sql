-- V104: item F2 do romaneio sem validade (o Procfit completa a validade pelo lote).
-- Corrige bancos que rodaram a 048 antiga, com a regra romaneio_item_f2_completo (lote E validade).
-- Pode rodar mais de uma vez.
BEGIN;
ALTER TABLE public.romaneio_itens DROP CONSTRAINT IF EXISTS romaneio_item_f2_completo;
ALTER TABLE public.romaneio_itens DROP CONSTRAINT IF EXISTS romaneio_item_f2_lote;
ALTER TABLE public.romaneio_itens ADD CONSTRAINT romaneio_item_f2_lote CHECK (modo='F1' OR lote IS NOT NULL);
COMMIT;
