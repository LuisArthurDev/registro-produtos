-- V188: Fila de Impressão aceita documentos (PDF) enviados por upload, além das folhas de Retirada.
-- Os arquivos ficam no Storage do Supabase (bucket privado "impressao"); a fila guarda só o caminho.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('impressao', 'impressao', false, 3145728, array['application/pdf'])
on conflict (id) do nothing;

-- 'documento' passa a ser um tipo válido de item da fila (82 criou só romaneios/malotes).
alter table public.impressao_fila drop constraint if exists impressao_fila_tipo_check;
alter table public.impressao_fila add constraint impressao_fila_tipo_check
  check (tipo in ('romaneios', 'malotes', 'documento'));
-- Para documento, o payload guarda {arquivo:{nome,caminho,tamanho}} — sem novas colunas.
