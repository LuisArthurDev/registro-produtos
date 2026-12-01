-- V94 - Finalização do mapa do ciclo feita pelo conferente (aba Funcionários).
-- Aditiva: apenas permite que a API (chave do servidor) DESFAÇA a finalização do ciclo atual,
-- para corrigir um clique no funcionário errado. Nenhum dado é alterado por esta migração.
-- A API só remove a linha do ciclo ATUAL e registra 'desfazer_finalizacao_mapa_mensal' na auditoria.
GRANT DELETE ON public.mapa_fechamentos TO service_role;
