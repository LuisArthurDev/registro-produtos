-- V147: romaneios do Siga inseridos juntos viram UM Depósito de Faturamento (como uma nota do Procfit com vários
-- romaneios), com os volumes de cada romaneio em volumes_siga_lista (mesma ordem de "romaneios"). Volume mínimo 1.
-- Também CORRIGE o que já foi lançado separado: os do Siga com a mesma loja, a mesma pessoa e o MESMO horário de
-- inserção (foram enviados juntos) são juntados no primeiro deles; os outros são apagados. Volume 0/vazio vira 1.
-- Empresa Destino de todos os do Siga passa a ser 2010 (padrão; no site dá para digitar outra para o envio inteiro).
-- Rode uma vez no Supabase (SQL Editor), DEPOIS da 068. Pode rodar de novo sem problema.
BEGIN;

ALTER TABLE public.romaneio_notas ADD COLUMN IF NOT EXISTS volumes_siga_lista integer[];

-- volumes_siga passa a ser o total do Depósito (soma dos romaneios).
ALTER TABLE public.romaneio_notas DROP CONSTRAINT IF EXISTS romaneio_notas_volumes_siga_chk;

-- 1) Volume 0 ou vazio vira 1 (nos já lançados).
UPDATE public.romaneio_notas
   SET volumes_siga = 1, atualizado_em = now()
 WHERE origem = 'siga' AND volumes_siga_lista IS NULL AND COALESCE(volumes_siga, 0) < 1;
UPDATE public.romaneio_notas n
   SET volumes_siga_lista = (SELECT array_agg(GREATEST(COALESCE(v, 0), 1) ORDER BY o) FROM unnest(n.volumes_siga_lista) WITH ORDINALITY AS u(v, o)),
       atualizado_em = now()
 WHERE origem = 'siga' AND volumes_siga_lista IS NOT NULL AND EXISTS (SELECT 1 FROM unnest(n.volumes_siga_lista) v WHERE COALESCE(v, 0) < 1);

-- 1b) Empresa Destino dos romaneios do Siga: 2010.
UPDATE public.romaneio_notas
   SET destino = '2010', atualizado_em = now()
 WHERE origem = 'siga' AND destino IS DISTINCT FROM '2010';

-- 2) Juntar os do Siga enviados juntos (mesma loja, pessoa e horário), ainda na Retirada.
-- Tabela de trabalho comum (o SQL Editor do Supabase não mantém tabela TEMP entre os comandos); apagada no fim.
DROP TABLE IF EXISTS public.siga_juntar_v147;
CREATE TABLE public.siga_juntar_v147 AS
SELECT id, loja_id, criado_por, criado_em, romaneios, volumes_siga, volumes_siga_lista,
       first_value(id) OVER w AS manter,
       row_number()    OVER w AS ordem,
       count(*)        OVER (PARTITION BY loja_id, criado_por, criado_em) AS qtd
  FROM public.romaneio_notas
 WHERE origem = 'siga' AND situacao IN ('lancada','concluida')
WINDOW w AS (PARTITION BY loja_id, criado_por, criado_em ORDER BY ctid);
DELETE FROM public.siga_juntar_v147 WHERE qtd < 2;

-- Romaneios e volumes de cada grupo, na ordem em que foram digitados.
UPDATE public.romaneio_notas n
   SET romaneios = g.romaneios, volumes_siga_lista = g.volumes, volumes_siga = g.total,
       mensagem = 'Romaneios do Siga inseridos em ' || to_char(n.criado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY') || ' (juntados num Depósito).',
       atualizado_em = now()
  FROM (SELECT j.manter,
               array_agg(r.rom ORDER BY j.ordem, r.pos) AS romaneios,
               array_agg(r.vol ORDER BY j.ordem, r.pos) AS volumes,
               sum(r.vol)                               AS total
          FROM public.siga_juntar_v147 j
          CROSS JOIN LATERAL (
            SELECT u.rom, u.pos,
                   GREATEST(COALESCE(j.volumes_siga_lista[u.pos], CASE WHEN cardinality(j.romaneios) = 1 THEN j.volumes_siga END, 1), 1) AS vol
              FROM unnest(j.romaneios) WITH ORDINALITY AS u(rom, pos)) r
         GROUP BY j.manter) g
 WHERE n.id = g.manter;

-- Pedidos de documentos que citavam os apagados passam a citar o Depósito que ficou (sem repetir).
UPDATE public.romaneio_impressoes i
   SET notas = (SELECT array_agg(x ORDER BY p) FROM (
                  SELECT DISTINCT ON (x) x, p FROM (
                    SELECT COALESCE(j.manter, u.nid) AS x, u.p
                      FROM unnest(i.notas) WITH ORDINALITY AS u(nid, p)
                      LEFT JOIN public.siga_juntar_v147 j ON j.id = u.nid) a
                  ORDER BY x, p) b)
 WHERE i.notas && ARRAY(SELECT id FROM public.siga_juntar_v147 WHERE id <> manter);

UPDATE public.romaneio_conferencias c SET nota_id = j.manter
  FROM public.siga_juntar_v147 j WHERE c.nota_id = j.id AND j.id <> j.manter;

DELETE FROM public.romaneio_notas n USING public.siga_juntar_v147 j WHERE n.id = j.id AND j.id <> j.manter;

DROP TABLE IF EXISTS public.siga_juntar_v147;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Conferir: Depósitos do Siga com os romaneios e volumes de cada um.
SELECT id, criado_em, destino, romaneios, volumes_siga_lista, volumes_siga
  FROM public.romaneio_notas WHERE origem = 'siga' ORDER BY criado_em DESC LIMIT 30;
