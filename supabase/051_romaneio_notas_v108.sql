-- V108 — "Gerar nota": o programa do PC lança os romaneios escolhidos na tela
-- "Geracao de Notas do Faturamento do Deposito" do Procfit; a finalização da nota é manual.
-- Aditiva e idempotente. Rode DEPOIS da 048/049/050.
BEGIN;

CREATE TABLE IF NOT EXISTS public.romaneio_notas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 situacao text NOT NULL DEFAULT 'pendente'
  CHECK (situacao IN ('pendente','gerando','lancada','erro','concluida','cancelada')),
 romaneios text[] NOT NULL CHECK (cardinality(romaneios) BETWEEN 1 AND 200),
 mensagem text,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 lancada_em timestamptz,
 concluida_em timestamptz
);
-- Uma nota na fila/sendo lançada por loja.
CREATE UNIQUE INDEX IF NOT EXISTS uq_romaneio_nota_ativa ON public.romaneio_notas(loja_id)
 WHERE situacao IN ('pendente','gerando','erro');
CREATE INDEX IF NOT EXISTS ix_romaneio_notas_loja ON public.romaneio_notas(loja_id, criado_em DESC);

ALTER TABLE public.romaneio_notas ENABLE ROW LEVEL SECURITY;   -- só o servidor (chave secreta) acessa

-- Romaneio que já entrou numa nota.
ALTER TABLE public.romaneio_conferencias ADD COLUMN IF NOT EXISTS nota_id uuid REFERENCES public.romaneio_notas(id);

COMMIT;
