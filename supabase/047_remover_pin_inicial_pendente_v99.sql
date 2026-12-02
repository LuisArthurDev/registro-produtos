-- V99: a verificação de "PIN provisório" foi removida do site e da API.
-- Remove a coluna usuarios.pin_inicial_pendente (criada na SQL 039), que não é mais lida nem gravada.
-- RODE SOMENTE DEPOIS do deploy da V99: a API anterior (V98 ou menos) ainda consulta essa coluna.
-- Idempotente. Não apaga PINs nem usuários.
BEGIN;
ALTER TABLE public.usuarios DROP COLUMN IF EXISTS pin_inicial_pendente;
COMMIT;
