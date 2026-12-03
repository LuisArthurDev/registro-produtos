-- V128 — Corrigir romaneio com Diverg. pelo site.
-- "Editar" põe o romaneio de novo em conferência: o programa do PC abre a conferência que já existe no Procfit
-- (lupa/Ctrl+L → Consulta pelo romaneio → dois cliques → lápis amarelo → 6 TABs) em vez de criar uma nova. O resto é igual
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

-- Alterar o romaneio (Diverg. de item sem estoque ou com quantidade errada): o site pede, o programa do PC abre a tela
-- "Transferencia de Produtos entre Estoque" (Registro... → romaneio → lápis), acha cada produto e muda a quantidade
-- (0 = exclui a linha com o "-"). ajuste = [{produto, descricao, qtde_atual, qtde_nova}].
ALTER TABLE public.romaneio_conferencias
 ADD COLUMN IF NOT EXISTS ajuste jsonb,
 ADD COLUMN IF NOT EXISTS ajuste_situacao text,
 ADD COLUMN IF NOT EXISTS ajuste_mensagem text,
 ADD COLUMN IF NOT EXISTS ajuste_pedido_em timestamptz,
 ADD COLUMN IF NOT EXISTS ajuste_feito_em timestamptz;
ALTER TABLE public.romaneio_conferencias DROP CONSTRAINT IF EXISTS romaneio_ajuste_situacao_check;
ALTER TABLE public.romaneio_conferencias ADD CONSTRAINT romaneio_ajuste_situacao_check
 CHECK (ajuste_situacao IS NULL OR ajuste_situacao IN ('pendente','alterando','alterado','gravado','erro','cancelado'));
CREATE INDEX IF NOT EXISTS idx_romaneio_ajuste_fila ON public.romaneio_conferencias(loja_id, ajuste_pedido_em) WHERE ajuste_situacao = 'pendente';

COMMIT;
