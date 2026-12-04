-- V132 — Lançamentos feitos pelo ADMINISTRADOR no mapa de um funcionário ficavam com o id do administrador em
-- funcionario_id (a função gravar_lancamento grava quem lançou) e/ou com o nome como foi digitado
-- ("luis ribeiro" em vez de "LUIS RIBEIRO"). Resultado: não apareciam na Visualização do funcionário.
-- Esta correção devolve esses lançamentos ao funcionário dono do mapa (mesmo nome, sem diferenciar
-- maiúsculas, acentos e espaços). NUNCA mexe em lançamento que já pertence a OUTRO funcionário.
-- Não altera quantidade, lote, validade, mês ou exclusões. Idempotente: pode rodar de novo.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.nome_norm(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(lower(translate(btrim(coalesce(t,'')),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '\s+', ' ', 'g')
$$;

-- Prévia (rode só este SELECT antes, se quiser ver o que vai mudar):
-- SELECT m.id, m.mapa_nome, m.funcionario_id, u.nome AS dono, u.id AS dono_id FROM ... (mesmo FROM/WHERE abaixo)

WITH alvo AS (
  SELECT m.id, u.id AS dono_id, u.nome AS dono_nome
  FROM public.mapa_lancamentos m
  JOIN public.usuarios u
    ON u.loja_id = m.loja_id AND u.perfil = 'funcionario' AND u.excluido_em IS NULL
   AND pg_temp.nome_norm(u.nome) = pg_temp.nome_norm(m.mapa_nome)
  LEFT JOIN public.usuarios atual ON atual.id = m.funcionario_id
  WHERE m.tipo_mapa = 'funcionario'
    AND (m.funcionario_id IS NULL OR m.funcionario_id = u.id OR atual.perfil IS DISTINCT FROM 'funcionario')
    AND (m.funcionario_id IS DISTINCT FROM u.id OR m.mapa_nome IS DISTINCT FROM u.nome)
)
UPDATE public.mapa_lancamentos m
   SET funcionario_id = alvo.dono_id, mapa_nome = alvo.dono_nome, atualizado_em = now()
  FROM alvo
 WHERE m.id = alvo.id;

COMMIT;
