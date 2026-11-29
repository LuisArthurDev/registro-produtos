-- V91 - ciclo mensal 20 a 19. Executar após backup do banco.
-- A conclusão é armazenada por ciclo; nenhum cron apaga marcações anteriores.
CREATE TABLE IF NOT EXISTS public.mapa_fechamentos (
 loja_id text NOT NULL REFERENCES public.lojas(id),
 funcionario_id uuid NOT NULL REFERENCES public.usuarios(id),
 ciclo_inicio date NOT NULL,
 finalizado_em timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(loja_id, funcionario_id, ciclo_inicio),
 CONSTRAINT ciclo_mapa_dia20 CHECK (EXTRACT(day FROM ciclo_inicio)=20)
);
CREATE INDEX IF NOT EXISTS idx_mapas_ciclo_funcionario_data
 ON public.mapa_lancamentos(loja_id, funcionario_id, criado_em)
 WHERE tipo_mapa='funcionario';
CREATE INDEX IF NOT EXISTS idx_mapa_fechamentos_loja_periodo ON public.mapa_fechamentos(loja_id,ciclo_inicio);

CREATE OR REPLACE FUNCTION public.resumo_ciclo_mapa_v91(p_loja text,p_inicio date,p_usuario uuid DEFAULT NULL)
RETURNS TABLE(usuario_id uuid, nome text, ativo boolean, lancamentos bigint, bipados bigint, media_historica numeric, ciclos_com_historico integer, finalizado_em timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
 SELECT u.id, u.nome, u.ativo, atual.lancamentos, digitados.bipados,
   COALESCE(hist.media_historica,0)::numeric, COALESCE(hist.ciclos_com_historico,0)::integer,
   f.finalizado_em
 FROM public.usuarios u
 CROSS JOIN LATERAL (
   SELECT count(*)::bigint AS lancamentos FROM public.mapa_lancamentos m
   WHERE m.loja_id=p_loja AND (m.funcionario_id=u.id OR (m.funcionario_id IS NULL AND m.mapa_nome=u.nome)) AND m.tipo_mapa='funcionario'
     AND m.criado_em >= (p_inicio::timestamp AT TIME ZONE 'America/Sao_Paulo')
     AND m.criado_em < ((p_inicio+interval '1 month')::timestamp AT TIME ZONE 'America/Sao_Paulo')
 ) atual
 CROSS JOIN LATERAL (
   SELECT count(*)::bigint AS bipados FROM public.auditoria a
   WHERE a.loja_id=p_loja AND a.usuario_id=u.id AND a.acao='lancamento'
     AND a.criado_em >= (p_inicio::timestamp AT TIME ZONE 'America/Sao_Paulo')
     AND a.criado_em < ((p_inicio+interval '1 month')::timestamp AT TIME ZONE 'America/Sao_Paulo')
 ) digitados
 LEFT JOIN LATERAL (
   SELECT round(avg(p.quantidade),1) AS media_historica, count(*)::integer AS ciclos_com_historico
   FROM (
    SELECT periodos.inicio, count(m.id)::bigint AS quantidade
    FROM generate_series(1,3) n
    CROSS JOIN LATERAL (SELECT (p_inicio - (n * interval '1 month'))::date AS inicio) periodos
    LEFT JOIN public.mapa_lancamentos m ON m.loja_id=p_loja
      AND m.tipo_mapa='funcionario'
      AND (m.funcionario_id=u.id OR (m.funcionario_id IS NULL AND m.mapa_nome=u.nome))
      AND m.criado_em >= (periodos.inicio::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND m.criado_em < ((periodos.inicio + interval '1 month')::timestamp AT TIME ZONE 'America/Sao_Paulo')
    GROUP BY periodos.inicio
   ) p WHERE p.quantidade>0
 ) hist ON true
 LEFT JOIN public.mapa_fechamentos f
   ON f.loja_id=p_loja AND f.funcionario_id=u.id AND f.ciclo_inicio=p_inicio
 WHERE u.loja_id=p_loja AND u.perfil='funcionario'
   AND u.excluido_em IS NULL AND (p_usuario IS NULL OR u.id=p_usuario)
 ORDER BY u.nome;
$$;
REVOKE ALL ON public.mapa_fechamentos FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resumo_ciclo_mapa_v91(text,date,uuid) FROM PUBLIC, anon, authenticated;
-- A API do Vercel executa com a chave privilegiada. Nunca expor a chave ao navegador.
GRANT SELECT,INSERT,UPDATE ON public.mapa_fechamentos TO service_role;
GRANT EXECUTE ON FUNCTION public.resumo_ciclo_mapa_v91(text,date,uuid) TO service_role;

-- Consultas mais frequentes do painel, sem alterar o conteúdo das tabelas.
CREATE INDEX IF NOT EXISTS idx_auditoria_loja_data_v91
 ON public.auditoria(loja_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_mapas_ativos_loja_validade_v91
 ON public.mapa_lancamentos(loja_id, validade, id) WHERE excluido_em IS NULL;
CREATE INDEX IF NOT EXISTS idx_mapas_ativos_duplicidade_v91
 ON public.mapa_lancamentos(loja_id, ean, lote, validade) WHERE excluido_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_auditoria_atividade_funcionario_v91 ON public.auditoria(loja_id,usuario_id,criado_em) WHERE acao='lancamento';
