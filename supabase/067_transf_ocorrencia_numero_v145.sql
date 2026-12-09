-- V145: número da ocorrência aberta para a divergência de uma Conferência de Transferência.
alter table public.transf_conferencias add column if not exists ocorrencia_numero text;

-- Conferir: deve mostrar a coluna ocorrencia_numero.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'transf_conferencias' and column_name = 'ocorrencia_numero';
