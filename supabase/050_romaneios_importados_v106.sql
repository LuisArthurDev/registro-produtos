-- V106 — Romaneios importados (XLS/ODS) ficam "pendentes" até alguém abrir a conferência pelo site.
-- Aditiva e idempotente. Rode DEPOIS da 048 (e da 049).
BEGIN;

-- Nova situação "pendente": importado, ainda não enviado ao Procfit (o programa do PC ignora).
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint
  WHERE conrelid = 'public.romaneio_conferencias'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%situacao%'
 LOOP EXECUTE format('ALTER TABLE public.romaneio_conferencias DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.romaneio_conferencias ADD CONSTRAINT romaneio_conferencias_situacao_check
 CHECK (situacao IN ('pendente','abrindo','aberta','finalizando','finalizada','divergencia','erro','cancelada'));

-- Lista importada: [{codigo_interno, descricao, validade (aaaa-mm-dd ou null), quantidade}]
ALTER TABLE public.romaneio_conferencias ADD COLUMN IF NOT EXISTS importado jsonb;
ALTER TABLE public.romaneio_conferencias ADD COLUMN IF NOT EXISTS importado_em timestamptz;
ALTER TABLE public.romaneio_conferencias ADD COLUMN IF NOT EXISTS importado_arquivo text;

-- Um pendente por romaneio e loja (reimportar o arquivo atualiza a lista em vez de duplicar).
CREATE UNIQUE INDEX IF NOT EXISTS uq_romaneio_pendente ON public.romaneio_conferencias(loja_id, romaneio)
 WHERE situacao = 'pendente' AND limpo_em IS NULL;

COMMIT;
