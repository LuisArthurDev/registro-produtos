-- V118 — Fila de romaneios: com uma conferência em andamento no Procfit, o próximo romaneio entra
-- como "fila". O celular já bipa os itens dele; quando a conferência atual termina, o programa do PC
-- abre o primeiro da fila sozinho. A regra "uma conferência no Procfit por loja" continua a mesma.
-- Aditiva e idempotente. Rode DEPOIS da 048 a 053.
BEGIN;

DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint
  WHERE conrelid = 'public.romaneio_conferencias'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%situacao%'
 LOOP EXECUTE format('ALTER TABLE public.romaneio_conferencias DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.romaneio_conferencias ADD CONSTRAINT romaneio_conferencias_situacao_check
 CHECK (situacao IN ('pendente','fila','abrindo','aberta','finalizando','finalizada','divergencia','erro','cancelada'));

-- Um mesmo romaneio não pode estar duas vezes na fila/em andamento na mesma loja.
CREATE UNIQUE INDEX IF NOT EXISTS uq_romaneio_em_andamento ON public.romaneio_conferencias(loja_id, romaneio)
 WHERE situacao IN ('fila','abrindo','aberta','finalizando','erro');
CREATE INDEX IF NOT EXISTS idx_romaneio_fila ON public.romaneio_conferencias(loja_id, criado_em) WHERE situacao = 'fila';

COMMIT;
