-- V128 — Corrigir romaneio com Diverg. pelo site.
-- "Editar" põe o romaneio de novo em conferência: o programa do PC abre a conferência que já existe no Procfit
-- (campo Registro... → número do romaneio → lápis amarelo → 6 TABs) em vez de criar uma nova. O resto é igual
-- a uma conferência nova: bipar itens, Finalizar (lê o Diverg. e grava com Ctrl+G).
-- Item a mais: o site pede para apagar a linha no Procfit (botão "-" da barra da aba F2 → OK).
-- Aditiva e idempotente. Rode DEPOIS da 048 a 056.
BEGIN;

ALTER TABLE public.romaneio_conferencias
 ADD COLUMN IF NOT EXISTS editar_procfit text,          -- nº da conferência do Procfit sendo corrigida
 ADD COLUMN IF NOT EXISTS editado_em timestamptz;       -- quando a correção foi pedida no site

-- Itens: "apagar" = pedido ao programa do PC; "apagado" = linha apagada no Procfit.
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint
  WHERE conrelid = 'public.romaneio_itens'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%situacao%'
 LOOP EXECUTE format('ALTER TABLE public.romaneio_itens DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.romaneio_itens ADD CONSTRAINT romaneio_itens_situacao_check
 CHECK (situacao IN ('pendente','lancado','erro','cancelado','apagar','apagado'));

COMMIT;
