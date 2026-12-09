-- V146: "Romaneio do Siga" (aba Romaneios > Retiradas). Romaneio concluído com a nota feita no Siga, fora do Procfit:
-- o site registra como nota já gerada, identificada pela data da inserção. Aparece só na Retirada; no
-- Imprimir documentos o PC junta apenas o Romaneio Inverso dele (sem NF-e).
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.

ALTER TABLE public.romaneio_notas
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'procfit',
  ADD COLUMN IF NOT EXISTS volumes_siga integer;

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_origem_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_origem_chk CHECK (origem IN ('procfit','siga'));

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_volumes_siga_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_volumes_siga_chk
  CHECK (volumes_siga IS NULL OR volumes_siga BETWEEN 0 AND 9999);

NOTIFY pgrst, 'reload schema';

-- Conferir: deve listar origem e volumes_siga.
SELECT column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'romaneio_notas' AND column_name IN ('origem','volumes_siga');
