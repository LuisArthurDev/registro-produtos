-- V139 — Conferência de Transferência (Procfit "Conferencia de Transferência na Loja"): recebimento na loja.
-- O site recebe o romaneio; o programa do PC acha o Recebimento no "Follow Up dos Romaneios _ Loja",
-- abre a conferência (Ctrl+I, Recebimento, TAB, Romaneio, TAB, TAB), espelha os itens pelo "Divergências Romaneio",
-- lança cada código bipado (EAN ou etiqueta L) e no fim lê as divergências e grava com Ctrl+G.
-- Aditiva e idempotente: só cria tabelas novas. Nada da Conferência de Romaneio (Checkout) é alterado.
BEGIN;

CREATE TABLE IF NOT EXISTS public.transf_conferencias (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 loja_id text NOT NULL REFERENCES public.lojas(id),
 romaneio text NOT NULL CHECK (romaneio ~ '^[0-9]{1,20}$'),
 -- localizar: o PC procura o Recebimento e abre a conferência; escolher: o romaneio tem mais de um Recebimento
 -- (a pessoa escolhe no site); aberta: recebendo códigos; finalizando: pediu o fim (divergências + Ctrl+G);
 -- ocorrencia: gravada COM divergência, falta abrir a ocorrência; concluida: gravada (sem divergência ou ocorrência aberta);
 -- erro: o PC parou; cancelada: cancelada no site.
 situacao text NOT NULL DEFAULT 'localizar'
   CHECK (situacao IN ('localizar','escolher','aberta','finalizando','ocorrencia','concluida','erro','cancelada','importar')),
 recebimento text CHECK (recebimento IS NULL OR recebimento ~ '^[0-9]{1,20}$'),
 recebimentos jsonb,         -- opções do Follow Up quando há mais de um Recebimento para o romaneio
 procfit_conferencia text,
 mensagem text,
 fechar_procfit boolean NOT NULL DEFAULT false,   -- cancelada no site depois de abrir no Procfit: o PC aperta o X
 esperado jsonb,             -- itens do romaneio (Divergências Romaneio): produto, descricao, qtde, conf, div
 esperado_em timestamptz,
 divergencias jsonb,         -- produtos com divergência na finalização
 -- Aba especial do site onde os produtos entram no fim (NULL = nenhuma aba: só confere no Procfit).
 aba_especial text CHECK (aba_especial IS NULL OR aba_especial IN ('Estoque','Termolabil','Psicotropicos','Antibioticos')),
 aba_lidos jsonb,            -- linhas da F1-Coleta lidas no fim (ean, lote, validade, quantidade)
 aba_resultado jsonb,        -- o que entrou (ou não) na aba especial
 ocorrencia_em timestamptz,
 ocorrencia_por uuid REFERENCES public.usuarios(id),
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 finalizar_pedido_em timestamptz,
 finalizado_em timestamptz,
 limpo_em timestamptz,
 atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Uma conferência de transferência em andamento por loja (o Procfit tem uma tela dessas aberta por vez).
-- Se a tabela já existia (versão anterior deste arquivo), refaz a regra e o índice com a situação "importar".
ALTER TABLE public.transf_conferencias DROP CONSTRAINT IF EXISTS transf_conferencias_situacao_check;
ALTER TABLE public.transf_conferencias ADD CONSTRAINT transf_conferencias_situacao_check
 CHECK (situacao IN ('localizar','escolher','aberta','finalizando','ocorrencia','concluida','erro','cancelada','importar'));
DROP INDEX IF EXISTS public.uq_transf_conferencia_ativa;
CREATE UNIQUE INDEX uq_transf_conferencia_ativa ON public.transf_conferencias(loja_id)
 WHERE situacao IN ('localizar','escolher','aberta','finalizando','erro','importar');
CREATE INDEX IF NOT EXISTS idx_transf_conferencias_lista ON public.transf_conferencias(loja_id, criado_em DESC) WHERE limpo_em IS NULL;

CREATE TABLE IF NOT EXISTS public.transf_itens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conferencia_id uuid NOT NULL REFERENCES public.transf_conferencias(id) ON DELETE CASCADE,
 loja_id text NOT NULL REFERENCES public.lojas(id),
 seq integer NOT NULL CHECK (seq >= 1),
 codigo text NOT NULL CHECK (length(codigo) BETWEEN 8 AND 20),   -- EAN ou etiqueta L + 10 números (1 bipe = 1 unidade)
 codigo_interno text,
 descricao text,
 situacao text NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente','lancado','erro','cancelado')),
 mensagem text,
 criado_por uuid REFERENCES public.usuarios(id),
 criado_em timestamptz NOT NULL DEFAULT now(),
 processado_em timestamptz,
 UNIQUE (conferencia_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_transf_itens_fila ON public.transf_itens(conferencia_id, situacao, seq);

ALTER TABLE public.transf_conferencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transf_itens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transf_conferencias, public.transf_itens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transf_conferencias, public.transf_itens TO service_role;
COMMIT;
