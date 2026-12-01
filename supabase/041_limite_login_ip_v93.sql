-- V93 - Limite de tentativas de login por rede (IP). Aditiva: não altera nem apaga dados existentes.
-- O IP NUNCA é gravado: a API guarda apenas o hash SHA-256.
-- Regra (padrão da API): 20 falhas em 15 minutos bloqueiam a rede por 15 minutos.
-- Se esta migração ainda não foi aplicada, a API registra um aviso e o login segue funcionando.
CREATE TABLE IF NOT EXISTS public.login_limite_ip (
 ip_hash text PRIMARY KEY CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
 janela_inicio timestamptz NOT NULL DEFAULT now(),
 falhas integer NOT NULL DEFAULT 0 CHECK (falhas >= 0),
 bloqueado_ate timestamptz
);
ALTER TABLE public.login_limite_ip ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.registrar_falha_login_ip(
 p_ip_hash text, p_limite integer DEFAULT 20, p_janela_min integer DEFAULT 15, p_bloqueio_min integer DEFAULT 15)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
 v_falhas integer;
 v_bloqueio timestamptz;
BEGIN
 IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 -- Atômico: duas falhas simultâneas da mesma rede nunca se perdem.
 INSERT INTO public.login_limite_ip AS l (ip_hash, janela_inicio, falhas)
 VALUES (p_ip_hash, now(), 1)
 ON CONFLICT (ip_hash) DO UPDATE SET
   falhas = CASE WHEN l.janela_inicio < now() - make_interval(mins => p_janela_min) THEN 1 ELSE l.falhas + 1 END,
   janela_inicio = CASE WHEN l.janela_inicio < now() - make_interval(mins => p_janela_min) THEN now() ELSE l.janela_inicio END
 RETURNING falhas, bloqueado_ate INTO v_falhas, v_bloqueio;
 IF v_falhas >= p_limite THEN
   UPDATE public.login_limite_ip
      SET bloqueado_ate = now() + make_interval(mins => p_bloqueio_min), falhas = 0, janela_inicio = now()
    WHERE ip_hash = p_ip_hash
   RETURNING bloqueado_ate INTO v_bloqueio;
 END IF;
 -- Limpeza oportunista: registros sem bloqueio ativo e com mais de 1 dia.
 DELETE FROM public.login_limite_ip
  WHERE janela_inicio < now() - interval '1 day' AND (bloqueado_ate IS NULL OR bloqueado_ate < now());
 RETURN v_bloqueio;
END;
$$;

REVOKE ALL ON public.login_limite_ip FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_falha_login_ip(text,integer,integer,integer) FROM PUBLIC, anon, authenticated;
-- A API do Vercel executa com a chave privilegiada. Nunca expor a chave ao navegador.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.login_limite_ip TO service_role;
GRANT EXECUTE ON FUNCTION public.registrar_falha_login_ip(text,integer,integer,integer) TO service_role;
