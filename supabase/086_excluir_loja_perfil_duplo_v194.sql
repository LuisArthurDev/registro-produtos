-- V194 (correção): a exclusão de loja (085) exigia usuarios.perfil='geral', mas o titular do
-- Painel Geral pode ser perfil duplo (perfil='admin' com acesso_geral=true, ver 011). Isso
-- barrava o próprio Administrador Geral com "Apenas o Administrador Geral pode excluir lojas".
-- Recria a RPC com a mesma checagem da alterar_pin_geral: perfil='geral' OU (admin E acesso_geral).
-- Instalar não altera dados; roda a RPC apenas quando chamada pela API. Idempotente.
BEGIN;
CREATE OR REPLACE FUNCTION public.excluir_loja_cascata_v193(p_ator uuid, p_loja text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_perfil text; v_acesso_geral boolean; v_nome text; v_existe boolean; t text; n bigint; total bigint := 0;
  resumo jsonb := '{}'::jsonb;
  fase1 text[] := ARRAY['lancamento_pendencias','movimentacoes_mapa','queima','sinalizacoes','vencidos','romaneio_itens','transf_itens'];
  fase2 text[] := ARRAY['mapa_lancamentos','romaneio_conferencias','transf_conferencias','push_dispositivos'];
  fase3 text[] := ARRAY['agente_chaves','estoque_pedidos','estoque_saldos','glp1_itens','glp1_contagens','glp1_saldos_dia','mapa_fechamentos','mapa_finalizacao_pedidos','organizacao_grupos','organizacao_secoes','produto_cadastro_procfit','romaneio_agentes','romaneio_impressoes','romaneio_notas','auditoria'];
BEGIN
  SELECT perfil, acesso_geral INTO v_perfil, v_acesso_geral
  FROM public.usuarios WHERE id=p_ator AND ativo=true AND excluido_em IS NULL;
  IF NOT (v_perfil='geral' OR (v_perfil='admin' AND v_acesso_geral=true)) THEN
    RAISE EXCEPTION 'Apenas o Administrador Geral pode excluir lojas';
  END IF;
  SELECT (count(*)>0), max(nome) INTO v_existe, v_nome FROM public.lojas WHERE id=p_loja;
  IF NOT v_existe THEN
    RAISE EXCEPTION 'Loja % não encontrada', p_loja;
  END IF;

  FOREACH t IN ARRAY (fase1 || fase2 || fase3) LOOP
    IF to_regclass('public.'||t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I WHERE loja_id = $1', t) USING p_loja;
      GET DIAGNOSTICS n = ROW_COUNT; total := total + n;
      resumo := resumo || jsonb_build_object(t, n);
    END IF;
  END LOOP;

  IF to_regclass('public.transferencias') IS NOT NULL THEN
    DELETE FROM public.transferencias WHERE loja_origem = p_loja OR loja_destino = p_loja;
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n; resumo := resumo || jsonb_build_object('transferencias', n);
  END IF;

  IF to_regclass('public.sessoes') IS NOT NULL THEN
    DELETE FROM public.sessoes WHERE usuario_id IN (SELECT id FROM public.usuarios WHERE loja_id = p_loja);
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n; resumo := resumo || jsonb_build_object('sessoes', n);
  END IF;

  DELETE FROM public.usuarios WHERE loja_id = p_loja;
  GET DIAGNOSTICS n = ROW_COUNT; total := total + n; resumo := resumo || jsonb_build_object('usuarios', n);

  DELETE FROM public.lojas WHERE id = p_loja;
  GET DIAGNOSTICS n = ROW_COUNT; resumo := resumo || jsonb_build_object('lojas', n);

  RETURN jsonb_build_object('sucesso', true, 'loja', p_loja, 'nome', v_nome, 'registros_apagados', total, 'detalhe', resumo);
END;
$$;
REVOKE ALL ON FUNCTION public.excluir_loja_cascata_v193(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.excluir_loja_cascata_v193(uuid,text) TO service_role;
COMMIT;
