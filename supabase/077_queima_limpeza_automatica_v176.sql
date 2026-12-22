-- V176: limpeza automática da Queima e busca por nome no Item do Cestão.
-- ATENÇÃO: ao ser instalada, já exclui (exclusão lógica, com histórico na auditoria) em todas as lojas:
--  1) registro pendente ou aprovado com 2 meses ou mais e sem nenhum preço/validade da gôndola informado nesse tempo;
--  2) registro IMPORTADO do relatório quando existe outro aprovado, não importado, com o mesmo código e a mesma validade.
-- Depois a API chama a mesma função quando alguém abre a Queima. O item 1 volta quando informam a gôndola dele.
BEGIN;
ALTER TABLE public.queima ADD COLUMN IF NOT EXISTS gondola_atualizada_em timestamptz;
ALTER TABLE public.queima ADD COLUMN IF NOT EXISTS motivo_exclusao text;
COMMENT ON COLUMN public.queima.motivo_exclusao IS 'Exclusão automática: sem_gondola_2_meses (recuperável) ou importado_duplicado';

CREATE OR REPLACE FUNCTION public.marcar_gondola_atualizada_v176()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 NEW.gondola_atualizada_em:=now();
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tg_marcar_gondola_atualizada_v176 ON public.queima;
CREATE TRIGGER tg_marcar_gondola_atualizada_v176 BEFORE UPDATE OF validade_gondola,preco_gondola ON public.queima
FOR EACH ROW WHEN (OLD.validade_gondola IS DISTINCT FROM NEW.validade_gondola OR OLD.preco_gondola IS DISTINCT FROM NEW.preco_gondola)
EXECUTE FUNCTION public.marcar_gondola_atualizada_v176();

CREATE OR REPLACE FUNCTION public.limpar_queima_v176(p_loja_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_dup uuid[]; v_velhos uuid[];
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('queima_procfit_'||p_loja_id,0));

 -- Importado com outro aprovado (não importado) de mesmo código e validade: fica o outro, que tem lote.
 CREATE TEMP TABLE tmp_queima_dup_v176 ON COMMIT DROP AS
 WITH base AS (
  SELECT q.id,q.validade,q.criado_em,q.aprovado_via_importacao AS importado,q.validade_gondola,q.preco_gondola,
   coalesce(nullif(pg_catalog.ltrim(pg_catalog.btrim(q.codigo_interno),'0'),''),
            nullif(pg_catalog.ltrim(pg_catalog.btrim(p.codigo_interno),'0'),'')) AS codigo
  FROM public.queima q LEFT JOIN public.produtos p ON p.ean=q.ean
  WHERE q.loja_id=p_loja_id AND q.excluido_em IS NULL AND q.estado='aprovado' AND q.validade IS NOT NULL
 )
 SELECT DISTINCT ON (i.id) i.id,f.id AS fica,i.validade_gondola,i.preco_gondola
 FROM base i JOIN base f ON f.codigo=i.codigo AND f.validade=i.validade AND NOT f.importado
 WHERE i.importado ORDER BY i.id,f.criado_em DESC,f.id;
 -- Dados da gôndola já digitados no importado passam para o que fica, se ele não tiver.
 UPDATE public.queima q SET validade_gondola=d.validade_gondola,preco_gondola=d.preco_gondola
 FROM (SELECT DISTINCT ON (fica) fica,validade_gondola,preco_gondola FROM pg_temp.tmp_queima_dup_v176
   WHERE validade_gondola IS NOT NULL AND preco_gondola IS NOT NULL ORDER BY fica,id) d
 WHERE q.id=d.fica AND q.validade_gondola IS NULL AND q.preco_gondola IS NULL;
 WITH x AS (UPDATE public.queima q SET excluido_em=now(),motivo_exclusao='importado_duplicado',atualizado_em=now()
  FROM pg_temp.tmp_queima_dup_v176 d WHERE q.id=d.id RETURNING q.id)
 SELECT coalesce(pg_catalog.array_agg(id),'{}') INTO v_dup FROM x;
 DROP TABLE pg_temp.tmp_queima_dup_v176;

 WITH x AS (UPDATE public.queima q SET excluido_em=now(),motivo_exclusao='sem_gondola_2_meses',atualizado_em=now()
  WHERE q.loja_id=p_loja_id AND q.excluido_em IS NULL AND q.estado IN ('pendente','aprovado')
   AND q.validade_gondola IS NULL AND q.preco_gondola IS NULL
   AND greatest(q.criado_em,q.gondola_atualizada_em)<=now()-interval '2 months' RETURNING q.id)
 SELECT coalesce(pg_catalog.array_agg(id),'{}') INTO v_velhos FROM x;

 IF pg_catalog.cardinality(v_dup)+pg_catalog.cardinality(v_velhos)>0 THEN
  INSERT INTO public.auditoria(loja_id,usuario_id,acao,dados) VALUES(p_loja_id,NULL,'limpeza_automatica_queima',
   pg_catalog.jsonb_build_object('descricao',pg_catalog.format('Limpeza automática da Queima: %s sem gôndola há 2 meses, %s importados duplicados',
     pg_catalog.cardinality(v_velhos),pg_catalog.cardinality(v_dup)),
    'sem_gondola_2_meses',pg_catalog.to_jsonb(v_velhos),'importado_duplicado',pg_catalog.to_jsonb(v_dup)));
 END IF;
 RETURN pg_catalog.jsonb_build_object('sem_gondola_2_meses',pg_catalog.cardinality(v_velhos),'importado_duplicado',pg_catalog.cardinality(v_dup));
END $$;
REVOKE ALL ON FUNCTION public.limpar_queima_v176(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.limpar_queima_v176(text) TO service_role;

-- Item do Cestão pelo nome: o registro mais recente de cada produto (todas as palavras, sem acento nem maiúscula).
-- Inclui os excluídos por 2 meses sem gôndola; o registro ativo vem antes do excluído.
CREATE OR REPLACE FUNCTION public.buscar_queima_nome_v176(p_loja_id text,p_texto text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH palavras AS (
  SELECT DISTINCT w FROM pg_catalog.regexp_split_to_table(pg_catalog.translate(pg_catalog.lower(p_texto),
   'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'\s+') w WHERE w<>''
 ),base AS (
  SELECT q.*,coalesce(nullif(p.descricao,''),nullif(q.descricao_original,''),q.produto_relatorio,'') AS descricao,
   coalesce(nullif(pg_catalog.ltrim(pg_catalog.btrim(q.codigo_interno),'0'),''),
            nullif(pg_catalog.ltrim(pg_catalog.btrim(p.codigo_interno),'0'),''),q.ean,q.produto_relatorio,q.id::text) AS produto
  FROM public.queima q LEFT JOIN public.produtos p ON p.ean=q.ean
  WHERE q.loja_id=p_loja_id AND q.estado IN ('pendente','aprovado')
   AND (q.excluido_em IS NULL OR q.motivo_exclusao='sem_gondola_2_meses')
 ),achados AS (
  SELECT DISTINCT ON (b.produto) b.* FROM base b
  WHERE EXISTS (SELECT 1 FROM palavras) AND NOT EXISTS (SELECT 1 FROM palavras w WHERE pg_catalog.strpos(pg_catalog.translate(
   pg_catalog.lower(b.descricao),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),w.w)=0)
  ORDER BY b.produto,(b.excluido_em IS NULL) DESC,b.criado_em DESC,b.id
 )
 SELECT pg_catalog.jsonb_build_object('total',(SELECT count(*) FROM achados),'itens',coalesce((SELECT pg_catalog.jsonb_agg(
  pg_catalog.jsonb_build_object('id',a.id,'ean',a.ean,'codigo_interno',a.codigo_interno,'descricao',a.descricao,'lote',a.lote,'validade',a.validade,
   'quantidade',a.quantidade,'quantidade_pendente',a.quantidade_pendente,'estado',a.estado,'registro_queima',a.registro_queima,'criado_em',a.criado_em,
   'validade_gondola',a.validade_gondola,'preco_gondola',a.preco_gondola,'excluido_em',a.excluido_em) ORDER BY a.criado_em DESC,a.id)
  FROM (SELECT * FROM achados ORDER BY criado_em DESC,id LIMIT 20) a),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.buscar_queima_nome_v176(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.buscar_queima_nome_v176(text,text) TO service_role;

-- Primeira limpeza, com os números no registro de execução.
DO $$
DECLARE l record; r jsonb;
BEGIN
 FOR l IN SELECT DISTINCT loja_id FROM public.queima WHERE excluido_em IS NULL ORDER BY 1 LOOP
  r:=public.limpar_queima_v176(l.loja_id);
  RAISE NOTICE 'Queima loja %: %',l.loja_id,r;
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
