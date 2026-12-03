-- V127: lista os Códigos Internos que têm MAIS DE UM EAN no catálogo (Produtos EAN).
-- Somente leitura: não altera nenhum produto. Usada pelo filtro "Códigos com vários EANs".
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo sem problema.
-- O código é comparado sem zeros à esquerda (00123 = 123), como no resto do sistema.

CREATE OR REPLACE FUNCTION public.codigos_varios_eans_v127(p_limite integer DEFAULT 500)
RETURNS TABLE(codigo text, total integer, eans text[], descricoes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT pg_catalog.ltrim(btrim(p.codigo_interno),'0') AS codigo,
         count(*)::integer AS total,
         array_agg(p.ean ORDER BY p.ean) AS eans,
         array_agg(DISTINCT p.descricao) AS descricoes
  FROM public.produtos p
  WHERE pg_catalog.ltrim(coalesce(btrim(p.codigo_interno),''),'0') <> ''
  GROUP BY 1
  HAVING count(*) > 1
  ORDER BY 1
  LIMIT least(greatest(coalesce(p_limite,500),1),5000);
$$;

REVOKE ALL ON FUNCTION public.codigos_varios_eans_v127(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.codigos_varios_eans_v127(integer) TO service_role;

NOTIFY pgrst, 'reload schema';

-- Para ver direto no SQL Editor:
-- SELECT * FROM public.codigos_varios_eans_v127(5000);
