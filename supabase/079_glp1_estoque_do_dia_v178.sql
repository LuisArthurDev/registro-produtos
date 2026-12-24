-- V178: Contagem GLP-1 atualizada com o estoque importado no próprio dia.
-- estoque_saldos guarda só a última importação; aqui fica a última de CADA dia, somente dos produtos da Contagem GLP-1.
-- A API preenche a cada importação do Saldo Procfit. Aditiva e idempotente: nenhuma contagem salva é alterada.
BEGIN;
CREATE TABLE IF NOT EXISTS public.glp1_saldos_dia (
 loja_id text NOT NULL REFERENCES public.lojas(id),
 data date NOT NULL,
 produto_id uuid NOT NULL REFERENCES public.produtos(id),
 quantidade numeric(14,3) NOT NULL,
 atualizado_em timestamptz NOT NULL,
 PRIMARY KEY (loja_id, data, produto_id)
);
ALTER TABLE public.glp1_saldos_dia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.glp1_saldos_dia FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.glp1_saldos_dia TO service_role;
-- Começa com o que ainda existe: a importação mais recente de cada produto.
INSERT INTO public.glp1_saldos_dia (loja_id, data, produto_id, quantidade, atualizado_em)
 SELECT e.loja_id, (e.atualizado_em AT TIME ZONE 'America/Sao_Paulo')::date, e.produto_id, e.quantidade, e.atualizado_em
 FROM public.estoque_saldos e JOIN public.glp1_itens i ON i.loja_id = e.loja_id AND i.produto_id = e.produto_id
 WHERE e.atualizado_em IS NOT NULL
 ON CONFLICT (loja_id, data, produto_id) DO NOTHING;
NOTIFY pgrst, 'reload schema';
COMMIT;
