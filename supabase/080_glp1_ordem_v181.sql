-- V181: ordem manual dos itens da Contagem GLP-1 (o administrador organiza como prefere contar).
-- Aditiva e idempotente: nenhuma contagem é alterada. Itens sem ordem continuam por código.
BEGIN;
ALTER TABLE public.glp1_itens ADD COLUMN IF NOT EXISTS ordem integer;
CREATE INDEX IF NOT EXISTS idx_glp1_itens_ordem ON public.glp1_itens(loja_id, ordem);
NOTIFY pgrst, 'reload schema';
COMMIT;

-- Conferir: a coluna "ordem" deve existir em glp1_itens.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'glp1_itens' and column_name = 'ordem';
