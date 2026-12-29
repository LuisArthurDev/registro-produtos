-- V193: exclusão de loja em cascata (Painel Geral).
-- Apaga a loja e TODOS os seus dados (mapas, lançamentos, funcionários, histórico).
-- É IRREVERSÍVEL. A função é transacional: se qualquer passo falhar (ex.: uma tabela
-- nova com loja_id que não esteja listada aqui), tudo é desfeito e NADA é apagado —
-- então a operação falha de forma segura, nunca pela metade.
-- Só o Administrador Geral (perfil='geral') pode executar. Cada tabela é protegida por
-- to_regclass, de modo que tabelas já removidas (ex.: impressao_fila, SQL 084) são ignoradas.
-- Instalar não altera dados; roda a RPC apenas quando chamada pela API. Idempotente.
BEGIN;
CREATE OR REPLACE FUNCTION public.excluir_loja_cascata_v193(p_ator uuid, p_loja text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  v_perfil text; v_nome text; v_existe boolean; t text; n bigint; total bigint := 0;
  resumo jsonb := '{}'::jsonb;
  -- Ordem: filhos antes dos pais. Cada tabela abaixo é apagada por loja_id.
  -- Fase 1 — filhos de mapa_lancamentos e das conferências.
  fase1 text[] := ARRAY['lancamento_pendencias','movimentacoes_mapa','queima','sinalizacoes','vencidos','romaneio_itens','transf_itens'];
  -- Fase 2 — mapa_lancamentos, conferências e dispositivos (push_dispositivos apaga notificacao_envios em cascata).
  fase2 text[] := ARRAY['mapa_lancamentos','romaneio_conferencias','transf_conferencias','push_dispositivos'];
  -- Fase 3 — demais tabelas com loja_id (antes de usuarios).
  fase3 text[] := ARRAY['agente_chaves','estoque_pedidos','estoque_saldos','glp1_itens','glp1_contagens','glp1_saldos_dia','mapa_fechamentos','mapa_finalizacao_pedidos','organizacao_grupos','organizacao_secoes','produto_cadastro_procfit','romaneio_agentes','romaneio_impressoes','romaneio_notas','auditoria'];
BEGIN
  SELECT perfil INTO v_perfil FROM public.usuarios WHERE id=p_ator AND ativo=true AND excluido_em IS NULL;
  IF v_perfil IS DISTINCT FROM 'geral' THEN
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

  -- Transferências: a loja pode ser origem ou destino.
  IF to_regclass('public.transferencias') IS NOT NULL THEN
    DELETE FROM public.transferencias WHERE loja_origem = p_loja OR loja_destino = p_loja;
    GET DIAGNOSTICS n = ROW_COUNT; total := total + n; resumo := resumo || jsonb_build_object('transferencias', n);
  END IF;

  -- Sessões dos usuários da loja (antes de apagar os usuários).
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
