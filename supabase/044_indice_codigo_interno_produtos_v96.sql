-- V96 - Importação de Queima ODS/XLS sem "tempo excedido".
-- Aditiva: apenas um índice. Não altera dados nem funções.
-- A importação (importar_queima_xls_v40) e a conciliação do relatório procuram o produto, LINHA A LINHA, por
--   ltrim(coalesce(codigo_interno,''),'0') = ltrim(<código do relatório>,'0')
-- Sem índice nessa expressão, cada linha lia o catálogo inteiro; com centenas de linhas a chamada passava do
-- limite da API (26 s). O índice abaixo usa exatamente a mesma expressão (o mesmo padrão do índice da 030 na Queima).
CREATE INDEX IF NOT EXISTS idx_produtos_codigo_normalizado_v96
 ON public.produtos (pg_catalog.ltrim(coalesce(codigo_interno,''),'0'));
ANALYZE public.produtos;
