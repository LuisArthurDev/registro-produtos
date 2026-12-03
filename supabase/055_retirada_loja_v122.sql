-- V122: formulário "Retirada de Loja" da nota gerada (aba Romaneios > Retiradas).
-- O programa do PC (v8.16) lê na Geração de Notas o "Depósito Faturamento" e a "Empresa Destino".
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.

ALTER TABLE public.romaneio_notas
  ADD COLUMN IF NOT EXISTS deposito_faturamento text,
  ADD COLUMN IF NOT EXISTS destino text,
  ADD COLUMN IF NOT EXISTS destino_nome text;

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_deposito_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_deposito_chk
  CHECK (deposito_faturamento IS NULL OR deposito_faturamento ~ '^[0-9]{1,15}$');

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_destino_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_destino_chk
  CHECK (destino IS NULL OR destino ~ '^[0-9]{1,10}$');

NOTIFY pgrst, 'reload schema';
