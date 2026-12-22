#!/usr/bin/env bash
# Aplica no Supabase, em ordem, as SQL de supabase/ que ainda não rodaram (workflow "Supabase - aplicar SQL nova").
# O que já rodou fica em manutencao.sql_aplicadas (schema que a API do Supabase não expõe).
# Na primeira execução, 001 a 074 entram como já aplicadas, sem rodar: foram aplicadas à mão antes deste workflow.
# Uso: SUPABASE_DB_URL=... scripts/aplicar_sql_supabase.sh [--listar]
set -euo pipefail
export LC_ALL=C
BASE=074
PASTA="${PASTA_SQL:-supabase}"
LISTAR=0; [[ "${1:-}" == '--listar' ]] && LISTAR=1
: "${SUPABASE_DB_URL:?Defina SUPABASE_DB_URL em Settings > Secrets and variables > Actions}"
sql(){ psql "$SUPABASE_DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

shopt -s nullglob
arquivos=()
declare -A numeros=()
for f in "$PASTA"/*.sql; do
  n="$(basename "$f")"
  [[ "$n" =~ ^([0-9]{3})_[A-Za-z0-9_-]+\.sql$ ]] || { echo "::error::Nome inválido: $n (use 076_descricao.sql, sem espaços nem acentos)"; exit 1; }
  num="${BASH_REMATCH[1]}"
  [[ -z "${numeros[$num]:-}" ]] || { echo "::error::Número repetido: ${numeros[$num]} e $n"; exit 1; }
  numeros[$num]="$n"; arquivos+=("$f")
done
((${#arquivos[@]})) || { echo "::error::Nenhuma SQL em $PASTA"; exit 1; }

registro="$(sql -At -c "SELECT to_regclass('manutencao.sql_aplicadas') IS NOT NULL")"
if [[ "$registro" != t ]]; then
  # Só assume o histórico como feito se o banco tiver o que a 046 e a 074 criam.
  ok="$(sql -At -c "SELECT to_regclass('public.glp1_contagens') IS NOT NULL AND to_regprocedure('public.conferir_aprovacoes_queima_v97(text,uuid,jsonb,boolean)') IS NOT NULL")"
  [[ "$ok" == t ]] || { echo "::error::O banco não tem as SQL até a $BASE. Aplique as que faltam no SQL Editor antes. Nada foi alterado."; exit 1; }
fi

declare -A feitas=()
if [[ "$registro" == t ]]; then
  while IFS='|' read -r n h; do [[ -z "$n" ]] || feitas[$n]="$h"; done < <(sql -At -F'|' -c 'SELECT arquivo, sha256 FROM manutencao.sql_aplicadas')
  ((${#feitas[@]})) || { echo '::error::O registro de SQL aplicadas está vazio. Nada foi alterado.'; exit 1; }
fi
hash(){ sha256sum "$1" | cut -d' ' -f1; }
pendentes=(); historico=''
for f in "${arquivos[@]}"; do
  n="$(basename "$f")"; h="$(hash "$f")"
  if [[ "$registro" != t && ! "${n:0:3}" > "$BASE" ]]; then
    historico+="${historico:+,}('$n','$h','historico')"
  elif [[ -z "${feitas[$n]:-}" ]]; then pendentes+=("$f")
  elif [[ "${feitas[$n]}" != "$h" ]]; then
    echo "::warning::$n mudou depois de aplicada e não roda de novo. Crie uma SQL nova com a correção."
  fi
done

echo "SQL a aplicar: ${#pendentes[@]}"
((${#pendentes[@]} == 0)) || printf '  %s\n' "${pendentes[@]##*/}"
if ((LISTAR)); then echo 'Somente consulta: nada foi alterado.'; exit 0; fi

if [[ "$registro" != t ]]; then
  sql -1 <<SQL
CREATE SCHEMA IF NOT EXISTS manutencao;
REVOKE ALL ON SCHEMA manutencao FROM PUBLIC;
CREATE TABLE manutencao.sql_aplicadas (
 arquivo text PRIMARY KEY, sha256 text NOT NULL, origem text NOT NULL, aplicada_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO manutencao.sql_aplicadas (arquivo, sha256, origem) VALUES $historico;
SQL
  echo "Registro criado: até a $BASE marcadas como já aplicadas, sem rodar."
fi

for f in ${pendentes[@]+"${pendentes[@]}"}; do
  n="$(basename "$f")"
  registrar="INSERT INTO manutencao.sql_aplicadas (arquivo, sha256, origem) VALUES ('$n','$(hash "$f")','workflow')"
  echo "Aplicando $n"
  # Arquivo com BEGIN/COMMIT próprio cuida da transação dele; os demais rodam junto com o registro, tudo ou nada.
  if grep -qiE '^[[:space:]]*BEGIN[[:space:]]*;|CONCURRENTLY' "$f"; then
    sql -c "SET lock_timeout='15s'" -f "$f" && sql -c "$registrar"
  else
    sql -1 -c "SET LOCAL lock_timeout='15s'" -f "$f" -c "$registrar"
  fi || { echo "::error file=supabase/$n::$n falhou. Ela e as seguintes não foram registradas como aplicadas."; exit 1; }
done
((${#pendentes[@]} == 0)) || sql -c "NOTIFY pgrst, 'reload schema'"
echo 'Banco em dia.'
