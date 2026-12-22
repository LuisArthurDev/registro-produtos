-- V172: corrige o erro ao confirmar "Aprovar existentes" no Conferir relatório da Queima.
-- Causa: a conferência (SQL 046) aprova item sem preço ("Preço pendente"), mas o trigger da SQL 029 recusava qualquer
-- aprovação sem preço ("Informe validade e preço da gôndola ao aprovar ou corrigir") e o lote inteiro era desfeito.
-- Agora o trigger aceita a falta do PREÇO somente quando a aprovação vem da conferência do relatório.
-- A aprovação manual continua exigindo preço e validade. Instalar não altera dados. Pode rodar mais de uma vez.
BEGIN;
CREATE OR REPLACE FUNCTION public.exigir_gondola_aprovacao_v40()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.estado='aprovado' THEN
   RAISE EXCEPTION 'Novo lançamento na Queima deve ser pendente' USING ERRCODE='23514';
 END IF;
 IF NEW.aprovado_via_importacao IS TRUE AND NEW.origem_relatorio_chave IS NOT NULL
   AND NEW.origem_mapa='Relatório Procfit (sem lote/registro)' THEN
   RETURN NEW;
 END IF;
 -- Conferência do relatório (conferir_aprovacoes_queima_v97): sem preço fica "Preço pendente" para preencher em Editar.
 IF TG_OP='UPDATE' AND NEW.estado='aprovado' AND NEW.preco_gondola IS NULL AND NEW.validade_gondola IS NOT NULL
   AND OLD.estado='pendente' AND pg_catalog.current_setting('rv.queima_conferencia',true)='on' THEN
   RETURN NEW;
 END IF;
 IF NEW.estado='aprovado' AND
   (NEW.preco_gondola IS NULL OR NEW.validade_gondola IS NULL OR NEW.preco_gondola<0)
   AND (TG_OP='INSERT' OR OLD.estado IS DISTINCT FROM 'aprovado'
      OR OLD.preco_gondola IS DISTINCT FROM NEW.preco_gondola
      OR OLD.validade_gondola IS DISTINCT FROM NEW.validade_gondola) THEN
   RAISE EXCEPTION 'Informe validade e preço da gôndola ao aprovar ou corrigir' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;

-- A mesma função da SQL 046; muda só o aviso ao trigger em volta do UPDATE.
CREATE OR REPLACE FUNCTION public.conferir_aprovacoes_queima_v97(
 p_loja_id text,p_usuario_id uuid,p_itens jsonb,p_simular boolean DEFAULT true
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 item jsonb; v_codigo text; v_data date; v_lanc date; v_qtd integer; v_ord integer; v_preco numeric;
 v_id uuid; v_aprov integer; v_pend integer; v_acao text; v_linha integer; v_desempate boolean;
 v_amostras jsonb:='[]'::jsonb; v_contagem jsonb:='{}'::jsonb;
 v_linhas integer;
 v_usados uuid[]:=ARRAY[]::uuid[]; v_aprovados integer:=0; v_sem_preco integer:=0; v_desempatados integer:=0;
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
  v_qtd:=nullif(item->>'quantidade','')::integer;
  v_preco:=nullif(item->>'preco_gondola','')::numeric;
  v_ord:=greatest(1,coalesce(nullif(item->>'ocorrencia_validade','')::integer,nullif(item->>'ocorrencia','')::integer,1));
  v_id:=NULL;v_aprov:=0;v_pend:=0;v_desempate:=false;
  v_acao:='sem_correspondencia';
  IF (item->>'aprovado')='true' AND v_data IS NOT NULL AND v_codigo ~ '^[0-9]+$' AND v_codigo<>'0' THEN
   -- Candidatos: mesmo produto (código interno direto ou pelo EAN no catálogo) e mesma validade,
   -- somente pendentes ou aprovados (relançado/excluído é histórico).
   WITH c AS (
    SELECT q.id,q.estado,q.criado_em,q.quantidade FROM public.queima q
    WHERE q.loja_id=p_loja_id AND q.excluido_em IS NULL AND q.validade=v_data
      AND q.estado IN ('pendente','aprovado')
      AND (pg_catalog.ltrim(coalesce(q.codigo_interno,''),'0')=v_codigo
        OR EXISTS (SELECT 1 FROM public.produtos p WHERE p.ean=q.ean
         AND pg_catalog.ltrim(coalesce(p.codigo_interno,''),'0')=v_codigo)))
   SELECT count(*) FILTER (WHERE estado='aprovado' OR id=ANY(v_usados)),
          count(*) FILTER (WHERE estado='pendente' AND NOT id=ANY(v_usados))
     INTO v_aprov,v_pend FROM c;
   IF v_aprov+v_pend=0 THEN v_acao:='sem_correspondencia';
   ELSIF v_aprov>=v_ord THEN v_acao:='ja_aprovado';      -- esta linha do relatório já está coberta
   ELSIF v_pend=0 THEN v_acao:='ja_aprovado';
   ELSE
    WITH c AS (
     SELECT q.id,q.criado_em,q.quantidade FROM public.queima q
     WHERE q.loja_id=p_loja_id AND q.excluido_em IS NULL AND q.validade=v_data AND q.estado='pendente'
       AND NOT q.id=ANY(v_usados)
       AND (pg_catalog.ltrim(coalesce(q.codigo_interno,''),'0')=v_codigo
         OR EXISTS (SELECT 1 FROM public.produtos p WHERE p.ean=q.ean
          AND pg_catalog.ltrim(coalesce(p.codigo_interno,''),'0')=v_codigo)))
    SELECT c.id INTO v_id FROM c
    ORDER BY ((c.criado_em AT TIME ZONE 'America/Sao_Paulo')::date IS NOT DISTINCT FROM v_lanc) DESC,
             (c.quantidade IS NOT DISTINCT FROM v_qtd) DESC, c.criado_em, c.id
    LIMIT 1;
    v_desempate:=v_pend>1;
    v_acao:='aprovar_existente';
    v_usados:=v_usados||v_id;
    IF v_desempate THEN v_desempatados:=v_desempatados+1; END IF;
    IF v_preco IS NULL AND (SELECT q.preco_gondola FROM public.queima q WHERE q.id=v_id) IS NULL THEN
     v_sem_preco:=v_sem_preco+1;
    END IF;
    IF NOT p_simular THEN
     PERFORM pg_catalog.set_config('rv.queima_conferencia','on',true);
     UPDATE public.queima q SET estado='aprovado',validade_gondola=coalesce(q.validade_gondola,v_data),
      preco_gondola=coalesce(q.preco_gondola,v_preco),atualizado_em=now()
     WHERE q.id=v_id AND q.loja_id=p_loja_id AND q.estado='pendente' AND q.excluido_em IS NULL;
     GET DIAGNOSTICS v_linhas=ROW_COUNT;
     PERFORM pg_catalog.set_config('rv.queima_conferencia','off',true);
     IF v_linhas>0 THEN v_aprovados:=v_aprovados+1;
     ELSE v_acao:='alterado_concorrentemente'; END IF;
    END IF;
   END IF;
  END IF;
  v_contagem:=pg_catalog.jsonb_set(v_contagem,ARRAY[v_acao],
   pg_catalog.to_jsonb(coalesce((v_contagem->>v_acao)::integer,0)+1),true);
  IF pg_catalog.jsonb_array_length(v_amostras)<100 THEN
   v_amostras:=v_amostras||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'linha',v_linha,'codigo_interno',item->>'codigo_interno','validade',v_data,'acao',v_acao,
    'queima_id',v_id,'desempate',v_desempate));
  END IF;
 END LOOP;
 RETURN pg_catalog.jsonb_build_object('contagem',v_contagem,'amostras',v_amostras,
  'simulacao',p_simular,'aprovados',v_aprovados,'novos_cadastrados',0,
  'aprovados_sem_preco',v_sem_preco,'desempatados',v_desempatados,'versao','v97');
END $$;
REVOKE ALL ON FUNCTION public.conferir_aprovacoes_queima_v97(text,uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.conferir_aprovacoes_queima_v97(text,uuid,jsonb,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
