-- V96 - Funcionário SINALIZA que terminou o mapa do ciclo; o conferente ACEITA ou RECUSA.
-- Aditiva: cria só a tabela de pedidos. A finalização aceita continua em mapa_fechamentos (V91/V94).
-- Um pedido por funcionário e ciclo (20 → 19). Recusar pede revisão; o funcionário pode sinalizar de novo.
CREATE TABLE IF NOT EXISTS public.mapa_finalizacao_pedidos (
 loja_id text NOT NULL REFERENCES public.lojas(id),
 funcionario_id uuid NOT NULL REFERENCES public.usuarios(id),
 ciclo_inicio date NOT NULL,
 situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','aceito','recusado')),
 solicitado_em timestamptz NOT NULL DEFAULT now(),
 respondido_em timestamptz,
 respondido_por uuid REFERENCES public.usuarios(id),
 PRIMARY KEY (loja_id, funcionario_id, ciclo_inicio),
 CONSTRAINT pedido_ciclo_dia20 CHECK (EXTRACT(day FROM ciclo_inicio)=20)
);
CREATE INDEX IF NOT EXISTS idx_mapa_pedidos_loja_ciclo ON public.mapa_finalizacao_pedidos(loja_id, ciclo_inicio, situacao);
ALTER TABLE public.mapa_finalizacao_pedidos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mapa_finalizacao_pedidos FROM PUBLIC, anon, authenticated;
-- A API do Vercel executa com a chave privilegiada. Nunca expor a chave ao navegador.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mapa_finalizacao_pedidos TO service_role;
