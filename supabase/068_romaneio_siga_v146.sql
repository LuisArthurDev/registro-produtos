-- V146: "Romaneio do Siga" (aba Romaneios > Retiradas). Romaneio concluído e com nota feita no Siga, fora do Procfit:
-- o site registra só como nota já gerada. Ele aparece apenas na Retirada e NÃO gera nenhum documento
-- (Imprimir documentos / Verificar NF-e ficam bloqueados).
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.

ALTER TABLE public.romaneio_notas
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'procfit',
  ADD COLUMN IF NOT EXISTS nota_numero text,
  ADD COLUMN IF NOT EXISTS volumes_siga integer;

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_origem_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_origem_chk CHECK (origem IN ('procfit','siga'));

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_nota_numero_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_nota_numero_chk
  CHECK (nota_numero IS NULL OR nota_numero ~ '^[0-9]{3}\.[0-9]{3}\.[0-9]{3}$');

ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_volumes_siga_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_volumes_siga_chk
  CHECK (volumes_siga IS NULL OR volumes_siga BETWEEN 0 AND 9999);

NOTIFY pgrst, 'reload schema';

-- Conferir: deve listar origem, nota_numero e volumes_siga.
SELECT column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'romaneio_notas' AND column_name IN ('origem','nota_numero','volumes_siga');
