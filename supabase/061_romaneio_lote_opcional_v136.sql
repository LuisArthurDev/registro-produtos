-- V136: item F2 do romaneio pode ser salvo sem lote (produto sem lote; o programa do PC passa a célula Lote vazia).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
ALTER TABLE public.romaneio_itens DROP CONSTRAINT IF EXISTS romaneio_item_f2_lote;
ALTER TABLE public.romaneio_itens DROP CONSTRAINT IF EXISTS romaneio_item_f2_completo;
