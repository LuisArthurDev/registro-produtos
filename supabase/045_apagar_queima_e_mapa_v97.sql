-- V97: "Apagar" na Visualização → Queima (consulta).
-- Apaga (exclusão lógica) o registro da Queima E o lançamento do mapa de origem, na MESMA transação.
-- Diferente da v80: qualquer funcionário/administrador ATIVO da loja pode apagar (a consulta mostra a Queima
-- inteira da loja). Mantém as travas da v80: produto/lote/validade precisam bater, aba especial bloqueada
-- e o mapa não pode estar ligado a outra Queima ativa. Sem vínculo com o mapa: apaga só a Queima e avisa.
-- Idempotente. Não altera dados ao ser instalado.
BEGIN;
CREATE OR REPLACE FUNCTION public.excluir_queima_e_mapa_v97(
 p_loja_id text,p_usuario_id uuid,p_queima_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.queima%rowtype; m public.mapa_lancamentos%rowtype;
BEGIN
 PERFORM 1 FROM public.usuarios u
 WHERE u.id=p_usuario_id AND u.loja_id=p_loja_id AND u.ativo AND u.excluido_em IS NULL
 AND u.perfil IN ('admin','funcionario');
 IF NOT FOUND THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 SELECT * INTO q FROM public.queima WHERE id=p_queima_id AND loja_id=p_loja_id FOR UPDATE;
 IF q.id IS NULL OR q.excluido_em IS NOT NULL THEN
  RAISE EXCEPTION 'Queima inexistente ou já apagada' USING ERRCODE='23514';END IF;
 IF q.lancamento_id IS NOT NULL THEN
  SELECT * INTO m FROM public.mapa_lancamentos WHERE id=q.lancamento_id AND loja_id=p_loja_id FOR UPDATE;
 END IF;
 -- Mapa vinculado e ainda ativo: confere antes de apagar os dois.
 IF m.id IS NOT NULL AND m.excluido_em IS NULL THEN
  IF m.tipo_mapa IN ('Termolabil','Psicotropicos','Antibioticos') THEN
   RAISE EXCEPTION 'Item de aba especial: peça ao administrador para apagar' USING ERRCODE='42501';END IF;
  IF q.validade IS DISTINCT FROM m.validade OR upper(btrim(coalesce(q.lote,'')))<>upper(btrim(coalesce(m.lote,'')))
   OR (q.ean IS DISTINCT FROM m.ean AND NOT EXISTS
    (SELECT 1 FROM public.produtos p WHERE p.id=m.produto_id AND
     pg_catalog.ltrim(coalesce(p.codigo_interno,''),'0')=pg_catalog.ltrim(coalesce(q.codigo_interno,''),'0')
     AND q.codigo_interno IS NOT NULL)) THEN
   RAISE EXCEPTION 'Produto/lote/validade diferentes do mapa de origem: nada foi apagado' USING ERRCODE='23514';END IF;
  IF EXISTS(SELECT 1 FROM public.queima q2 WHERE q2.loja_id=p_loja_id
   AND q2.lancamento_id=m.id AND q2.id<>q.id AND q2.excluido_em IS NULL) THEN
   RAISE EXCEPTION 'Mapa de origem ligado a outra Queima: peça revisão ao conferente' USING ERRCODE='23514';END IF;
  UPDATE public.mapa_lancamentos SET excluido_em=now(),excluido_por=p_usuario_id,atualizado_em=now()
  WHERE id=m.id AND loja_id=p_loja_id AND excluido_em IS NULL;
 END IF;
 UPDATE public.queima SET excluido_em=now(),excluido_por=p_usuario_id,atualizado_em=now()
 WHERE id=q.id AND loja_id=p_loja_id AND excluido_em IS NULL;
 RETURN pg_catalog.jsonb_build_object('queima_id',q.id,
  'mapa_id',CASE WHEN m.id IS NOT NULL AND m.excluido_em IS NULL THEN m.id END,
  'mapa_excluido',m.id IS NOT NULL AND m.excluido_em IS NULL);
END $$;
REVOKE ALL ON FUNCTION public.excluir_queima_e_mapa_v97(text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_queima_e_mapa_v97(text,uuid,uuid) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
