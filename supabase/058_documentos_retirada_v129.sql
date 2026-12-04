-- V129 — Retiradas: Motivo da NF-e (StandBy), Imprimir documentos pelo PC e apagar Depósito de Faturamento.
-- • nfe_situacao: o programa do PC abre a NF de Faturamento do 1º romaneio e lê o Motivo. "104-Lote processado" =
--   processada (pode entrar na Retirada e imprimir os documentos); qualquer outro = standby (nota não gerada).
-- • romaneio_impressoes: pedido do site para o PC juntar Romaneio Inverso + NF-e de cada romaneio num PDF, na ordem
--   Romaneio Inverso 1 > NF-e 1 > Romaneio Inverso 2 > NF-e 2…; depois de visualizar, a pessoa manda imprimir.
-- • romaneio_agentes.impressoras: lista de impressoras do PC (o site mostra para escolher).
-- • situacao 'apagada': Depósito de Faturamento apagado no site (o Procfit não é mexido); os romaneios dele somem também.
-- Aditiva e idempotente. Rode DEPOIS da 048 a 057.
BEGIN;

ALTER TABLE public.romaneio_notas
 ADD COLUMN IF NOT EXISTS nfe_situacao text,
 ADD COLUMN IF NOT EXISTS nfe_motivo text,
 ADD COLUMN IF NOT EXISTS nfe_mensagem text,
 ADD COLUMN IF NOT EXISTS nfe_verificar_em timestamptz,
 ADD COLUMN IF NOT EXISTS nfe_verificada_em timestamptz,
 ADD COLUMN IF NOT EXISTS apagada_em timestamptz,
 ADD COLUMN IF NOT EXISTS apagada_por uuid REFERENCES public.usuarios(id);
ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_nfe_situacao_chk;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_nfe_situacao_chk
 CHECK (nfe_situacao IS NULL OR nfe_situacao IN ('verificar','verificando','processada','standby'));
CREATE INDEX IF NOT EXISTS idx_romaneio_notas_nfe_fila ON public.romaneio_notas(loja_id, nfe_verificar_em)
 WHERE nfe_situacao = 'verificar';

-- situacao ganha 'apagada'.
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint
  WHERE conrelid = 'public.romaneio_notas'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%situacao%'
   AND pg_get_constraintdef(oid) NOT ILIKE '%nfe_situacao%'
 LOOP EXECUTE format('ALTER TABLE public.romaneio_notas DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.romaneio_notas ADD CONSTRAINT romaneio_notas_situacao_check
 CHECK (situacao IN ('pendente','gerando','lancada','erro','concluida','cancelada','apagada'));

ALTER TABLE public.romaneio_agentes
 ADD COLUMN IF NOT EXISTS impressoras jsonb,
 ADD COLUMN IF NOT EXISTS impressora_padrao text,
 ADD COLUMN IF NOT EXISTS impressoras_em timestamptz,
 -- Fila offline: com a fila pausada o programa do PC não pega nada (o PC fica livre para outra pessoa);
 -- o site guarda tudo e "Enviar fila ao Conector" despausa.
 ADD COLUMN IF NOT EXISTS fila_pausada boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS fila_pausada_em timestamptz,
 ADD COLUMN IF NOT EXISTS fila_pausada_por uuid REFERENCES public.usuarios(id);

CREATE TABLE IF NOT EXISTS public.romaneio_impressoes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 notas uuid[] NOT NULL CHECK (cardinality(notas) BETWEEN 1 AND 100),
 impressora text NOT NULL CHECK (char_length(impressora) BETWEEN 1 AND 200),
 situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','imprimindo','impressa','erro','cancelada')),
 mensagem text,
 progresso text,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 atualizado_em timestamptz NOT NULL DEFAULT now(),
 feita_em timestamptz
);
-- V130: duas etapas — o PC junta os documentos num PDF (sem imprimir) → a pessoa visualiza no site, escolhe a
-- impressora e aperta Imprimir. pendente → coletando → pronta → imprimir → imprimindo → impressa (erro / cancelada).
-- A impressora só é escolhida na 2ª etapa; o PDF juntado fica no Storage (bucket privado romaneio-documentos).
ALTER TABLE public.romaneio_impressoes
 ADD COLUMN IF NOT EXISTS arquivo text,
 ADD COLUMN IF NOT EXISTS paginas integer,
 ALTER COLUMN impressora DROP NOT NULL;
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.romaneio_impressoes'::regclass AND contype = 'c'
  AND (pg_get_constraintdef(oid) ILIKE '%situacao%' OR pg_get_constraintdef(oid) ILIKE '%impressora%')
 LOOP EXECUTE format('ALTER TABLE public.romaneio_impressoes DROP CONSTRAINT %I', r.conname); END LOOP;
END $$;
ALTER TABLE public.romaneio_impressoes ADD CONSTRAINT romaneio_impressoes_situacao_check
 CHECK (situacao IN ('pendente','coletando','pronta','imprimir','imprimindo','impressa','erro','cancelada'));
ALTER TABLE public.romaneio_impressoes ADD CONSTRAINT romaneio_impressoes_impressora_check
 CHECK (impressora IS NULL OR char_length(impressora) BETWEEN 1 AND 200);
-- Um pedido de documentos ativo por loja (juntando, esperando impressão, imprimindo ou parado com erro).
DROP INDEX IF EXISTS public.uq_romaneio_impressao_ativa;
CREATE UNIQUE INDEX uq_romaneio_impressao_ativa ON public.romaneio_impressoes(loja_id)
 WHERE situacao IN ('pendente','coletando','pronta','imprimir','imprimindo','erro');
-- Bucket privado do PDF juntado (só o servidor gera links de 10 min para ver/subir).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('romaneio-documentos', 'romaneio-documentos', false, 52428800, ARRAY['application/pdf'])
ON CONFLICT (id) DO NOTHING;
CREATE INDEX IF NOT EXISTS ix_romaneio_impressoes_loja ON public.romaneio_impressoes(loja_id, criado_em DESC);
ALTER TABLE public.romaneio_impressoes ENABLE ROW LEVEL SECURITY;   -- só o servidor (chave secreta) acessa
REVOKE ALL ON public.romaneio_impressoes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.romaneio_impressoes TO service_role;

COMMIT;
