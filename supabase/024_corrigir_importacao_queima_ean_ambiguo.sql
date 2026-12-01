-- SQL 024 (V42) — RECONSTRUÍDA em 01/12/2026 a partir da função da SQL 023.
-- O arquivo original não estava no repositório; o workflow e o README (v42) o referenciavam.
-- Correção documentada na v42: a variável interna `ean` passa a se chamar `v_ean`,
-- evitando SQLSTATE 42702 (referência ambígua com a coluna ean de produtos/mapa_lancamentos).
-- Única diferença em relação à 023: o nome da variável. Não altera dados.
-- Banco que JÁ recebeu a 024 original: não precisa rodar de novo. Para conferir, no SQL Editor:
--   SELECT pg_get_functiondef('public.importar_queima_xls_v40(text,uuid,text,jsonb)'::regprocedure) ~ 'v_ean';
CREATE OR REPLACE FUNCTION public.importar_queima_xls_v40(
 p_loja_id text,p_usuario_id uuid,p_registro text,p_itens jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE raw jsonb;codigo text;v_ean text;ean_lido text;
lote text;validade date;qtd integer;motivo integer;linha integer;
qtd_linhas integer;qtd_catalogo integer;especial boolean;
importados integer:=0;vencidos integer:=0;prazo_curto integer:=0;duplicados integer:=0;
sem_catalogo integer:=0;formulas integer:=0;invalidos integer:=0;abas_especiais integer:=0;
novo_id uuid;
BEGIN
 IF p_registro !~ '^[0-9]{1,20}$' THEN RAISE EXCEPTION 'Registro da Queima inválido' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(p_itens) IS DISTINCT FROM 'array' OR jsonb_array_length(p_itens) NOT BETWEEN 1 AND 3000 THEN
  RAISE EXCEPTION 'Envie de 1 a 3000 linhas XLS' USING ERRCODE='22023';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.usuarios u WHERE u.id=p_usuario_id AND u.loja_id=p_loja_id
   AND u.perfil='admin' AND u.ativo=true) THEN RAISE EXCEPTION 'Usuário não autorizado' USING ERRCODE='42501'; END IF;
 FOR raw IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
  IF jsonb_typeof(raw) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Linha XLS inválida' USING ERRCODE='22023';END IF;
  codigo:=trim(raw->>'codigo_interno');ean_lido:=trim(raw->>'ean');
  lote:=trim(raw->>'lote');linha:=(raw->>'linha')::integer;
  qtd:=(raw->>'quantidade')::integer;motivo:=(raw->>'motivo')::integer;
  IF (raw->>'validade') IS NULL OR (raw->>'validade') !~ '^\d{4}-\d{2}-\d{2}$' THEN
   invalidos:=invalidos+1;CONTINUE;END IF;
  validade:=(raw->>'validade')::date;
  IF motivo IS DISTINCT FROM 4 OR qtd IS NULL OR qtd<=0 OR qtd>999999 OR linha<2
    OR linha IS NULL OR lote IS NULL OR lote='' OR length(lote)>100
    OR (coalesce(codigo,'')='' AND coalesce(ean_lido,'')='') THEN
   invalidos:=invalidos+1;CONTINUE;END IF;
  IF validade < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
   vencidos:=vencidos+1;CONTINUE;END IF;
  IF validade < ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 7) THEN
   prazo_curto:=prazo_curto+1;CONTINUE;END IF;
  IF EXISTS(SELECT 1 FROM public.queima q WHERE q.loja_id=p_loja_id AND q.registro_queima=p_registro AND q.linha_importada=linha) THEN
   duplicados:=duplicados+1;CONTINUE;END IF;
  -- Prioridade do relatório Procfit: Produto é Código Interno. EAN pode vir em branco.
  IF coalesce(codigo,'')<>'' THEN
    SELECT count(DISTINCT p.ean),min(p.ean) INTO qtd_catalogo,v_ean
    FROM public.produtos p WHERE ltrim(coalesce(p.codigo_interno,''),'0')=ltrim(codigo,'0');
    IF qtd_catalogo<>1 THEN sem_catalogo:=sem_catalogo+1;CONTINUE;END IF;
    IF ean_lido<>'' AND ean_lido IS NOT NULL AND ean_lido IS DISTINCT FROM v_ean THEN
      invalidos:=invalidos+1;CONTINUE;END IF;
  ELSE
    v_ean:=ean_lido;
  END IF;
  IF v_ean !~ '^\d{8,14}$' OR NOT EXISTS(SELECT 1 FROM public.produtos p WHERE p.ean=v_ean) THEN
   sem_catalogo:=sem_catalogo+1;CONTINUE;END IF;
  SELECT coalesce(p.formula_especial,false) INTO especial FROM public.produtos p WHERE p.ean=v_ean LIMIT 1;
  IF especial THEN formulas:=formulas+1;CONTINUE;END IF;
  -- Mesmo por XLS, não contornar a restrição de abas especiais do mapa:
  -- apenas produtos com pelo menos uma origem comum/Estoque podem entrar.
  IF EXISTS(SELECT 1 FROM public.mapa_lancamentos m WHERE m.loja_id=p_loja_id AND m.ean=v_ean
     AND m.excluido_em IS NULL AND (m.tipo_mapa IN('Termolabil','Psicotropicos','Antibioticos')
     OR m.mapa_nome IN('Termolabil','Psicotropicos','Antibioticos')))
  AND NOT EXISTS(SELECT 1 FROM public.mapa_lancamentos m WHERE m.loja_id=p_loja_id AND m.ean=v_ean
     AND m.excluido_em IS NULL AND coalesce(m.tipo_mapa,'') NOT IN('Termolabil','Psicotropicos','Antibioticos')
     AND coalesce(m.mapa_nome,'') NOT IN('Termolabil','Psicotropicos','Antibioticos')) THEN
    abas_especiais:=abas_especiais+1;CONTINUE;
  END IF;
  novo_id:=NULL;
  INSERT INTO public.queima(loja_id,ean,lote,validade,quantidade,motivo,estado,origem_mapa,
     usuario_id,registro_queima,linha_importada)
  VALUES(p_loja_id,v_ean,lote,validade,qtd,'4','pendente','XLS Procfit',p_usuario_id,p_registro,linha)
  ON CONFLICT DO NOTHING RETURNING id INTO novo_id;
  IF novo_id IS NULL THEN duplicados:=duplicados+1;ELSE importados:=importados+1;END IF;
 END LOOP;
 RETURN jsonb_build_object('registro',p_registro,'importados',importados,
  'ignorados_vencidos',vencidos,'ignorados_prazo_insuficiente',prazo_curto,'ignorados_duplicados',duplicados,
  'ignorados_sem_catalogo',sem_catalogo,'ignorados_formula_especial',formulas,
  'ignorados_invalidos',invalidos,'ignorados_abas_especiais',abas_especiais,'total',jsonb_array_length(p_itens));
END $$;

REVOKE ALL ON FUNCTION public.importar_queima_xls_v40(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.importar_queima_xls_v40(text,uuid,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
