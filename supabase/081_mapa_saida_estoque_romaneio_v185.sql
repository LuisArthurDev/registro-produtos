-- V185: duas saídas automáticas do mapa de validade.
-- 1) Retiradas (romaneio): ao finalizar, os itens com lote e validade abatem a quantidade do mapa.
-- 2) Atualizar Estoque: produto que ficou com saldo zerado sai do mapa, mas fica recuperável para conferência.

-- Motivo da exclusão do mapa. 'estoque_zerado' é recuperável (fica salvo para conferência antes de apagar);
-- 'retirada_romaneio' marca a baixa feita ao finalizar um romaneio de retirada.
ALTER TABLE public.mapa_lancamentos ADD COLUMN IF NOT EXISTS motivo_exclusao text;
COMMENT ON COLUMN public.mapa_lancamentos.motivo_exclusao IS
  'estoque_zerado: saiu do mapa pela importação de estoque zerado (recuperável até apagar); retirada_romaneio: baixado ao finalizar um romaneio.';
CREATE INDEX IF NOT EXISTS idx_mapas_motivo_exclusao
  ON public.mapa_lancamentos(loja_id, motivo_exclusao)
  WHERE excluido_em IS NOT NULL;

-- Marca quando os itens finalizados de um romaneio já abateram o mapa, para não abater de novo ao reabrir/refinalizar.
ALTER TABLE public.romaneio_conferencias ADD COLUMN IF NOT EXISTS mapa_baixado_em timestamptz;
COMMENT ON COLUMN public.romaneio_conferencias.mapa_baixado_em IS
  'Quando os itens finalizados abateram o mapa de validade (evita abater duas vezes ao reabrir e finalizar de novo).';
