-- V144 — Troca de mapas entre dois funcionários (troca definitiva de seções).
-- Mapa inteiro: tudo o que é do X vai para o Y e tudo o que é do Y vai para o X.
-- Por partes: só os lançamentos das Seções e/ou Grupos marcados (de cada um dos dois) trocam de dono.
-- Opcional: troca também o responsável no quadro "Seções por Grupo" (todos os grupos dos dois no mapa inteiro;
-- só os grupos marcados na troca por partes).
-- Uma transação só: troca tudo ou nada. Não altera quantidade, lote, validade, mês nem exclusões. Auditado.
-- Idempotente (CREATE OR REPLACE): pode rodar de novo.
BEGIN;

CREATE OR REPLACE FUNCTION public.trocar_mapas_v144(
 p_administrador uuid, p_loja text, p_a uuid, p_b uuid,
 p_todo boolean, p_secoes text[], p_grupos text[], p_trocar_quadro boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.usuarios%ROWTYPE; b public.usuarios%ROWTYPE;
DECLARE secoes text[]; grupos text[]; de_a integer; de_b integer; quadro integer := 0; ids_a uuid[]; ids_b uuid[];
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.usuarios WHERE id=p_administrador AND loja_id=p_loja AND perfil='admin' AND ativo=true AND excluido_em IS NULL)
 THEN RAISE EXCEPTION 'Permissão negada'; END IF;
 IF p_a IS NULL OR p_b IS NULL OR p_a=p_b THEN RAISE EXCEPTION 'Escolha dois funcionários diferentes'; END IF;
 -- Ordem fixa dos bloqueios (evita travar com outra troca ao contrário ao mesmo tempo).
 PERFORM 1 FROM public.usuarios WHERE id IN (p_a,p_b) ORDER BY id FOR UPDATE;
 SELECT * INTO a FROM public.usuarios WHERE id=p_a AND loja_id=p_loja AND perfil='funcionario' AND ativo=true AND excluido_em IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'O primeiro funcionário precisa estar ativo nesta loja'; END IF;
 SELECT * INTO b FROM public.usuarios WHERE id=p_b AND loja_id=p_loja AND perfil='funcionario' AND ativo=true AND excluido_em IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'O segundo funcionário precisa estar ativo nesta loja'; END IF;

 secoes := ARRAY(SELECT DISTINCT lower(btrim(x)) FROM unnest(coalesce(p_secoes,'{}'::text[])) x WHERE btrim(coalesce(x,''))<>'');
 grupos := ARRAY(SELECT DISTINCT lower(btrim(x)) FROM unnest(coalesce(p_grupos,'{}'::text[])) x WHERE btrim(coalesce(x,''))<>'');
 IF NOT coalesce(p_todo,false) AND cardinality(secoes)+cardinality(grupos)=0 THEN
  RAISE EXCEPTION 'Marque pelo menos uma seção ou um grupo (ou escolha o mapa inteiro)'; END IF;
 IF cardinality(secoes)>300 OR cardinality(grupos)>300 THEN RAISE EXCEPTION 'Seções ou grupos demais na seleção'; END IF;

 WITH candidatos AS (
  SELECT m.id, CASE WHEN m.funcionario_id=a.id OR (m.funcionario_id IS NULL AND m.mapa_nome=a.nome) THEN 'a' ELSE 'b' END AS dono
  FROM public.mapa_lancamentos m
  LEFT JOIN public.produtos p ON p.id=m.produto_id
  LEFT JOIN public.produtos pe ON pe.ean=m.ean AND m.produto_id IS NULL
  WHERE m.loja_id=p_loja AND m.tipo_mapa='funcionario' AND m.excluido_em IS NULL
   AND (m.funcionario_id IN (a.id,b.id) OR (m.funcionario_id IS NULL AND m.mapa_nome IN (a.nome,b.nome)))
   AND (coalesce(p_todo,false)
    OR lower(btrim(coalesce(p.secao,pe.secao,''))) = ANY(secoes)
    OR lower(btrim(coalesce(p.grupo,pe.grupo,''))) = ANY(grupos))
  FOR UPDATE OF m
 ), trocados AS (
  UPDATE public.mapa_lancamentos m
  SET funcionario_id=CASE WHEN c.dono='a' THEN b.id ELSE a.id END,
      mapa_nome=CASE WHEN c.dono='a' THEN b.nome ELSE a.nome END,
      atualizado_em=now()
  FROM candidatos c WHERE m.id=c.id RETURNING m.id, c.dono
 )
 SELECT count(*) FILTER (WHERE dono='a'), count(*) FILTER (WHERE dono='b'),
        array_agg(id) FILTER (WHERE dono='a'), array_agg(id) FILTER (WHERE dono='b')
   INTO de_a, de_b, ids_a, ids_b FROM trocados;

 IF coalesce(p_trocar_quadro,false) THEN
  WITH q AS (
   UPDATE public.organizacao_grupos
   SET responsavel_id=CASE WHEN responsavel_id=a.id THEN b.id ELSE a.id END, atualizado_por=p_administrador, atualizado_em=now()
   WHERE loja_id=p_loja AND responsavel_id IN (a.id,b.id)
    AND (coalesce(p_todo,false) OR lower(btrim(grupo_chave)) = ANY(grupos))
   RETURNING 1
  ) SELECT count(*) INTO quadro FROM q;
 END IF;

 IF de_a+de_b=0 AND quadro=0 THEN RAISE EXCEPTION 'Nenhum lançamento dos dois funcionários nas seções/grupos escolhidos'; END IF;

 INSERT INTO public.auditoria(loja_id,usuario_id,acao,dados) VALUES(p_loja,p_administrador,'trocar_mapas',
  jsonb_build_object('funcionario_a_id',a.id,'funcionario_a_nome',a.nome,'funcionario_b_id',b.id,'funcionario_b_nome',b.nome,
   'mapa_inteiro',coalesce(p_todo,false),'secoes',secoes,'grupos',grupos,'trocar_quadro',coalesce(p_trocar_quadro,false),
   'de_a_para_b',de_a,'de_b_para_a',de_b,'grupos_quadro',quadro,'ids_de_a',ids_a,'ids_de_b',ids_b));
 RETURN jsonb_build_object('sucesso',true,'de_a_para_b',de_a,'de_b_para_a',de_b,'grupos_quadro',quadro);
END $$;

REVOKE ALL ON FUNCTION public.trocar_mapas_v144(uuid,text,uuid,uuid,boolean,text[],text[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.trocar_mapas_v144(uuid,text,uuid,uuid,boolean,text[],text[],boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
