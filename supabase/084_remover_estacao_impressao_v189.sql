-- V189: reverte a Estação de impressão (V186–V188). Remove a fila e o bucket criados em 082/083,
-- que não ficaram como o esperado. Dados da fila eram transitórios (folhas/PDF para imprimir).
drop table if exists public.impressao_fila;
delete from storage.objects where bucket_id = 'impressao';
delete from storage.buckets where id = 'impressao';
