-- V189: reverte a Estação de impressão (V186–V188). Remove a fila criada em 082.
-- O bucket "impressao" (083) não pode ser apagado por SQL — o Supabase bloqueia a exclusão
-- direta das tabelas de Storage (gatilho storage.protect_delete). Ele fica vazio, privado e
-- sem uso (nenhuma tela o acessa). Se quiser removê-lo de vez, dá para apagar pelo painel do Supabase.
drop table if exists public.impressao_fila;
