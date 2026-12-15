-- V170 — Contagem GLP-1, pedido de leitura do Estoque e até 5 chaves do Conector por loja.
-- 1) agente_chaves: cada "Baixar o Conector" gera uma chave nova; a loja pode ter até 5 em uso (a que está há mais
--    tempo sem uso é apagada pelo site). A chave atual (romaneio_agentes.token_hash) entra como a primeira.
-- 2) glp1_itens: lista de produtos da Contagem GLP-1 (o administrador cadastra).
-- 3) glp1_contagens: a contagem física de cada dia × o saldo do sistema (Procfit) no momento em que foi salva.
-- 4) estoque_pedidos: o botão "Atualizar saldo agora" pede ao Conector uma leitura nova do Procfit.
-- Aditiva e idempotente. Nada é apagado.
BEGIN;

CREATE TABLE IF NOT EXISTS public.agente_chaves (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 ultimo_uso timestamptz,
 versao text
);
CREATE INDEX IF NOT EXISTS idx_agente_chaves_loja ON public.agente_chaves(loja_id);
INSERT INTO public.agente_chaves (loja_id, token_hash, criado_por, criado_em, ultimo_uso, versao)
 SELECT loja_id, token_hash, criado_por, criado_em, ultimo_contato, versao FROM public.romaneio_agentes
 ON CONFLICT (token_hash) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.glp1_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 produto_id uuid NOT NULL REFERENCES public.produtos(id),
 ativo boolean NOT NULL DEFAULT true,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE (loja_id, produto_id)
);

CREATE TABLE IF NOT EXISTS public.glp1_contagens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 data date NOT NULL,
 produto_id uuid NOT NULL REFERENCES public.produtos(id),
 sistemico numeric(14,3),
 sistemico_em timestamptz,
 fisico numeric(14,3) NOT NULL CHECK (fisico >= 0),
 diferenca numeric(14,3),
 usuario_id uuid REFERENCES public.usuarios(id),
 salvo_em timestamptz NOT NULL DEFAULT now(),
 UNIQUE (loja_id, data, produto_id)
);
CREATE INDEX IF NOT EXISTS idx_glp1_contagens_loja_data ON public.glp1_contagens(loja_id, data DESC);

CREATE TABLE IF NOT EXISTS public.estoque_pedidos (
 loja_id text PRIMARY KEY REFERENCES public.lojas(id),
 pedido_em timestamptz,
 pedido_por uuid REFERENCES public.usuarios(id),
 atendido_em timestamptz,
 mensagem text,
 codigos jsonb            -- V170: códigos internos da Contagem GLP-1 (o Conector lê só esses); nulo = estoque todo
);
ALTER TABLE public.estoque_pedidos ADD COLUMN IF NOT EXISTS codigos jsonb;

ALTER TABLE public.agente_chaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.glp1_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.glp1_contagens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estoque_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agente_chaves, public.glp1_itens, public.glp1_contagens, public.estoque_pedidos FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Conferir: deve listar as 4 tabelas e, em agente_chaves, a chave atual de cada loja.
select table_name from information_schema.tables
 where table_schema = 'public' and table_name in ('agente_chaves','glp1_itens','glp1_contagens','estoque_pedidos');
select loja_id, criado_em, ultimo_uso from public.agente_chaves order by loja_id;
