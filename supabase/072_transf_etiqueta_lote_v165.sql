-- V165 — Etiqueta de Lote e Validade na Conferência de Transferência.
-- Quando o romaneio já teve etiqueta L bipada, o EAN bipado depois pede lote e validade (MM/AAAA) no site. O
-- programa do PC (Conector v9.5) faz a etiqueta no Procfit ("Etiquetas de Lote Validade"), grava, abre a impressão
-- (impressora BALCAO), espera a pessoa confirmar no site, imprime e lança a etiqueta L (Codigo LV) na F1-Coleta.
-- Aditiva e idempotente.
BEGIN;

ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS lote text;
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS validade text;          -- MM/AAAA
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS etiqueta_num text;      -- nº da etiqueta no Procfit
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS etiqueta text;          -- código L lançado
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS impressao text;
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS impressora text;
ALTER TABLE public.transf_itens ADD COLUMN IF NOT EXISTS impressao_em timestamptz;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transf_itens_impressao_check') THEN
  ALTER TABLE public.transf_itens ADD CONSTRAINT transf_itens_impressao_check
   CHECK (impressao IS NULL OR impressao IN ('aguardando','confirmada','cancelada','impressa'));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'transf_itens_validade_check') THEN
  ALTER TABLE public.transf_itens ADD CONSTRAINT transf_itens_validade_check
   CHECK (validade IS NULL OR validade ~ '^(0[1-9]|1[0-2])/[0-9]{4}$');
 END IF;
END $$;

COMMIT;

-- Conferir: deve mostrar as 7 colunas novas.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'transf_itens'
   and column_name in ('lote','validade','etiqueta_num','etiqueta','impressao','impressora','impressao_em');
