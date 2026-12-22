-- V177: a conferência do relatório da Queima passa a olhar a coluna Data (lançamento).
--  * Data mais atual do relatório: aprova o item pendente (como antes).
--  * Datas antigas: NÃO aprova; marca o item (pendente ou aprovado) como "Verificar Cestão", só para o Painel.
-- Item que já tem preço e validade da gôndola, ou que o conferente já verificou, não é marcado.
-- A API envia em cada linha: data_recente, quantidades_recentes (linhas S da data mais atual do mesmo produto e validade)
-- e ordem_data (posição da linha entre as do mesmo produto e validade, separando data atual e datas antigas).
-- Não altera nenhum registro ao ser instalada. Pode rodar de novo.
BEGIN;
ALTER TABLE public.queima ADD COLUMN IF NOT EXISTS verificar_cestao_em timestamptz;
ALTER TABLE public.queima ADD COLUMN IF NOT EXISTS cestao_verificado_em timestamptz;
COMMENT ON COLUMN public.queima.verificar_cestao_em IS 'Marcado pela conferência: linha S do relatório com Data antiga. Uso só no Painel Conferente';
COMMENT ON COLUMN public.queima.cestao_verificado_em IS 'O conferente tirou a marca Verificar Cestão; novas conferências não marcam de novo';

CREATE OR REPLACE FUNCTION public.conferir_aprovacoes_queima_v97(
 p_loja_id text,p_usuario_id uuid,p_itens jsonb,p_simular boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 item jsonb; v_codigo text; v_data date; v_lanc date; v_recente date; v_qtd integer; v_ord integer; v_n integer;
 v_qtds integer[]; v_cand uuid[]; v_atuais uuid[]; v_antigos uuid[]; q0 public.queima%ROWTYPE;
 v_id uuid; v_aprov integer; v_pend integer; v_acao text; v_linha integer; v_desempate boolean;
 v_amostras jsonb:='[]'::jsonb; v_contagem jsonb:='{}'::jsonb;
 v_linhas integer;
 v_usados uuid[]:=ARRAY[]::uuid[]; v_aprovados integer:=0; v_desempatados integer:=0;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.usuarios u WHERE u.id=p_usuario_id AND u.loja_id=p_loja_id
  AND u.perfil='admin' AND u.ativo AND u.excluido_em IS NULL) THEN
  RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) NOT BETWEEN 1 AND 10 THEN
  RAISE EXCEPTION 'Lote inválido (1 a 10)' USING ERRCODE='22023';
 END IF;
 IF NOT p_simular THEN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queima_procfit_'||p_loja_id,0));
 END IF;
 FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_itens) LOOP
  v_linha:=nullif(item->>'linha','')::integer;
  v_codigo:=coalesce(nullif(pg_catalog.ltrim(pg_catalog.btrim(item->>'codigo_interno'),'0'),''),'0');
  v_data:=nullif(item->>'validade','')::date;
  v_lanc:=nullif(item->>'data_lancamento','')::date;
  v_recente:=nullif(item->>'data_recente','')::date;
  v_qtd:=nullif(item->>'quantidade','')::integer;
  v_ord:=greatest(1,coalesce(nullif(item->>'ordem_data','')::integer,1));
  v_qtds:=ARRAY[]::integer[];
  IF pg_catalog.jsonb_typeof(item->'quantidades_recentes')='array' THEN
   SELECT coalesce(pg_catalog.array_agg(x::integer),ARRAY[]::integer[]) INTO v_qtds
   FROM pg_catalog.jsonb_array_elements_text(item->'quantidades_recentes') x;
  END IF;
  v_n:=pg_catalog.cardinality(v_qtds);
  v_id:=NULL;v_desempate:=false;
  v_acao:='sem_correspondencia';
  IF (item->>'aprovado')='true' AND v_data IS NOT NULL AND v_codigo ~ '^[0-9]+$' AND v_codigo<>'0' THEN
   -- Candidatos: mesmo produto (código interno direto ou pelo EAN no catálogo) e mesma validade, pendentes ou aprovados.
   -- Os primeiros são os da data atual (tantos quantas linhas S da data mais atual); o resto é lançamento antigo.
   SELECT coalesce(pg_catalog.array_agg(q.id ORDER BY
      ((q.criado_em AT TIME ZONE 'America/Sao_Paulo')::date IS NOT DISTINCT FROM v_recente) DESC,
      (q.quantidade=ANY(v_qtds)) DESC,q.criado_em DESC,q.id),ARRAY[]::uuid[])
   INTO v_cand FROM public.queima q
   WHERE q.loja_id=p_loja_id AND q.excluido_em IS NULL AND q.validade=v_data
     AND q.estado IN ('pendente','aprovado')
     AND (pg_catalog.ltrim(coalesce(q.codigo_interno,''),'0')=v_codigo
       OR EXISTS (SELECT 1 FROM public.produtos p WHERE p.ean=q.ean
        AND pg_catalog.ltrim(coalesce(p.codigo_interno,''),'0')=v_codigo));
   v_atuais:=v_cand[1:v_n];v_antigos:=v_cand[v_n+1:];
   IF pg_catalog.cardinality(v_cand)=0 THEN v_acao:='sem_correspondencia';
   ELSIF v_lanc IS NULL OR v_recente IS NULL THEN v_acao:='sem_data';   -- sem a Data não dá para saber: nada muda
   ELSIF v_lanc=v_recente THEN
    SELECT count(*) FILTER (WHERE q.estado='aprovado' OR q.id=ANY(v_usados)),
           count(*) FILTER (WHERE q.estado='pendente' AND NOT q.id=ANY(v_usados))
     INTO v_aprov,v_pend FROM public.queima q WHERE q.id=ANY(v_atuais);
    IF v_aprov>=v_ord OR v_pend=0 THEN v_acao:='ja_aprovado';           -- rodar o mesmo relatório de novo não aprova a mais
    ELSE
     SELECT q.id INTO v_id FROM public.queima q
     WHERE q.id=ANY(v_atuais) AND q.estado='pendente' AND NOT q.id=ANY(v_usados)
     ORDER BY (q.quantidade IS NOT DISTINCT FROM v_qtd) DESC,q.criado_em DESC,q.id LIMIT 1;
     v_desempate:=v_pend>1;
     v_acao:='aprovar_existente';
     v_usados:=v_usados||v_id;
     IF v_desempate THEN v_desempatados:=v_desempatados+1; END IF;
     IF NOT p_simular THEN
      PERFORM pg_catalog.set_config('rv.queima_conferencia','on',true);
      UPDATE public.queima q SET estado='aprovado',verificar_cestao_em=NULL,atualizado_em=now()
      WHERE q.id=v_id AND q.loja_id=p_loja_id AND q.estado='pendente' AND q.excluido_em IS NULL;
      GET DIAGNOSTICS v_linhas=ROW_COUNT;
      PERFORM pg_catalog.set_config('rv.queima_conferencia','off',true);
      IF v_linhas>0 THEN v_aprovados:=v_aprovados+1;
      ELSE v_acao:='alterado_concorrentemente'; END IF;
     END IF;
    END IF;
   ELSIF v_ord>pg_catalog.cardinality(v_antigos) THEN v_acao:='repetido_no_relatorio';
   ELSE
    -- Data antiga: a n-ésima linha antiga marca o n-ésimo lançamento mais antigo. Nunca aprova.
    v_id:=v_antigos[pg_catalog.cardinality(v_antigos)-v_ord+1];
    SELECT * INTO q0 FROM public.queima q WHERE q.id=v_id;
    IF q0.validade_gondola IS NOT NULL AND q0.preco_gondola IS NOT NULL THEN v_acao:='ja_no_cestao';
    ELSIF q0.cestao_verificado_em IS NOT NULL THEN v_acao:='cestao_ja_verificado';
    ELSIF q0.verificar_cestao_em IS NOT NULL THEN v_acao:='verificar_cestao_ja_marcado';
    ELSE
     v_acao:='verificar_cestao';
     IF NOT p_simular THEN
      UPDATE public.queima q SET verificar_cestao_em=now(),atualizado_em=now()
      WHERE q.id=v_id AND q.loja_id=p_loja_id AND q.excluido_em IS NULL;
     END IF;
    END IF;
   END IF;
  END IF;
  v_contagem:=pg_catalog.jsonb_set(v_contagem,ARRAY[v_acao],
   pg_catalog.to_jsonb(coalesce((v_contagem->>v_acao)::integer,0)+1),true);
  v_amostras:=v_amostras||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
   'linha',v_linha,'codigo_interno',item->>'codigo_interno','validade',v_data,'data_lancamento',v_lanc,'acao',v_acao,
   'queima_id',v_id,'desempate',v_desempate));
 END LOOP;
 RETURN pg_catalog.jsonb_build_object('contagem',v_contagem,'amostras',v_amostras,
  'simulacao',p_simular,'aprovados',v_aprovados,'novos_cadastrados',0,
  'desempatados',v_desempatados,'versao','v177');
END $$;
REVOKE ALL ON FUNCTION public.conferir_aprovacoes_queima_v97(text,uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.conferir_aprovacoes_queima_v97(text,uuid,jsonb,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
