-- V137: botão "Conferir no PC" na conferência do romaneio. Com bloqueio_desligado = true o programa do PC
-- não bloqueia o teclado e o mouse enquanto lança os itens ("Bloquear o PC de novo" volta para false).
-- Rode uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
ALTER TABLE public.romaneio_agentes ADD COLUMN IF NOT EXISTS bloqueio_desligado boolean NOT NULL DEFAULT false;
