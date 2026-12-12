-- V163 — Produto bipado que não está no cadastro do site (Conferência de Romaneio e Conferência de Transferência):
-- o EAN entra nesta fila e o programa do PC (Conector v9.3) abre no Procfit "Cadastro de Produtos (Completo)"
-- (aba Funções → "Produtos."), digita o EAN no campo "Registro..." e lê Produto (código interno), Descrição,
-- Seções de Produtos e Grupo do Produto. O site grava o produto no cadastro (tabela produtos) e completa os itens
-- já bipados com esse EAN. Aditiva e idempotente.
BEGIN;

CREATE TABLE IF NOT EXISTS public.produto_cadastro_procfit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 ean text NOT NULL CHECK (ean ~ '^[0-9]{8,14}$'),
 situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','cadastrado','nao_encontrado','erro')),
 tentativas integer NOT NULL DEFAULT 0,
 mensagem text,
 origem text,
 codigo_interno text,
 descricao text,
 criado_em timestamptz NOT NULL DEFAULT now(),
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE (loja_id, ean)
);
CREATE INDEX IF NOT EXISTS idx_produto_cadastro_procfit_fila ON public.produto_cadastro_procfit(loja_id, criado_em)
 WHERE situacao IN ('pendente','erro');

ALTER TABLE public.produto_cadastro_procfit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.produto_cadastro_procfit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.produto_cadastro_procfit TO service_role;

COMMIT;

-- Conferir: deve mostrar a tabela.
select table_name from information_schema.tables where table_schema = 'public' and table_name = 'produto_cadastro_procfit';
