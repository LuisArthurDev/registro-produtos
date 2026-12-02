-- V100 — Conferência de Romaneio (Procfit "Conferencia de Rom. Transf (Checkout)") feita pelo site, ao vivo.
-- O celular registra romaneio, volumes e itens; o PROGRAMA PONTE no PC da loja lê esta fila pela API
-- (chave própria, guardada só como hash), preenche o Procfit, finaliza com Ctrl+G e devolve o resultado.
-- Aditiva e idempotente: só cria tabelas novas. Nada nos mapas, Queima ou estoque é alterado.
BEGIN;

CREATE TABLE IF NOT EXISTS public.romaneio_conferencias (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 romaneio text NOT NULL CHECK (romaneio ~ '^[0-9]{1,20}$'),
 volumes integer NOT NULL CHECK (volumes BETWEEN 1 AND 9999),
 -- abrindo: aguarda o programa dar Ctrl+I e preencher o cabeçalho; aberta: recebendo itens;
 -- finalizando: pediu Ctrl+G; finalizada/divergencia: Ctrl+G feito; erro: programa parou; cancelada: só no site.
 situacao text NOT NULL DEFAULT 'abrindo'
   CHECK (situacao IN ('abrindo','aberta','finalizando','finalizada','divergencia','erro','cancelada')),
 procfit_conferencia text,
 mensagem text,
 esperado jsonb,            -- cópia da janela Diverg. (Produto, Descrição, Qtde, Conf.) lida pelo programa
 esperado_em timestamptz,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 finalizar_pedido_em timestamptz,
 finalizado_em timestamptz,
 limpo_em timestamptz,      -- "Limpar romaneios feitos" só esconde da lista
 atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Uma conferência em andamento por loja: o Procfit só tem uma tela de conferência aberta por vez.
CREATE UNIQUE INDEX IF NOT EXISTS uq_romaneio_conferencia_ativa ON public.romaneio_conferencias(loja_id)
 WHERE situacao IN ('abrindo','aberta','finalizando','erro');
CREATE INDEX IF NOT EXISTS idx_romaneio_conferencias_lista ON public.romaneio_conferencias(loja_id, criado_em DESC) WHERE limpo_em IS NULL;

CREATE TABLE IF NOT EXISTS public.romaneio_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conferencia_id uuid NOT NULL REFERENCES public.romaneio_conferencias(id) ON DELETE CASCADE,
 loja_id text NOT NULL REFERENCES public.lojas(id),
 seq integer NOT NULL CHECK (seq >= 1),
 modo text NOT NULL CHECK (modo IN ('F1','F2')),           -- F1 = etiqueta L…; F2 = EAN + lote + validade
 codigo text NOT NULL CHECK (length(codigo) BETWEEN 8 AND 20),
 quantidade integer NOT NULL CHECK (quantidade BETWEEN 1 AND 999999),
 lote text CHECK (lote IS NULL OR length(lote) BETWEEN 1 AND 100),
 validade date,
 codigo_interno text,
 descricao text,
 situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','lancado','erro','cancelado')),
 mensagem text,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 processado_em timestamptz,
 UNIQUE (conferencia_id, seq),
 -- F2 exige lote; a validade é opcional porque o Procfit costuma completá-la pelo lote.
 CONSTRAINT romaneio_item_f2_lote CHECK (modo='F1' OR lote IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_romaneio_itens_fila ON public.romaneio_itens(conferencia_id, situacao, seq);

-- Chave do programa ponte (uma por loja). Só o hash SHA-256 é guardado.
CREATE TABLE IF NOT EXISTS public.romaneio_agentes (
 loja_id text PRIMARY KEY REFERENCES public.lojas(id),
 token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 ultimo_contato timestamptz,
 versao text
);

ALTER TABLE public.romaneio_conferencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.romaneio_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.romaneio_agentes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.romaneio_conferencias, public.romaneio_itens, public.romaneio_agentes FROM PUBLIC, anon, authenticated;
-- A API do Vercel usa a chave privilegiada. Nunca expor a chave ao navegador nem ao programa ponte.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.romaneio_conferencias, public.romaneio_itens, public.romaneio_agentes TO service_role;
COMMIT;
