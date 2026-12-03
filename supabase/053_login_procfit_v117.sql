-- V117 — Login do Procfit pelo site: quando o programa do PC (Conector v8.13) abre o Procfit e cai na
-- tela de login, ele pede usuário e senha na aba Romaneios. A senha fica cifrada (AES-256-GCM, chave
-- derivada da chave secreta do servidor) por no máximo 3 minutos e é apagada assim que o programa a busca.
-- Aditiva e idempotente. Rode DEPOIS da 048 a 052.
BEGIN;

ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS login_pedido_em timestamptz;
ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS login_usuario text;
ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS login_mensagem text;
ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS login_senha text;        -- cifrada; nunca em texto puro
ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS login_senha_em timestamptz;

ALTER TABLE public.romaneio_agentes ENABLE ROW LEVEL SECURITY;   -- só o servidor (chave secreta) acessa

COMMIT;
