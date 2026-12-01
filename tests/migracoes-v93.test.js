import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const ler = p => readFileSync(new URL(p, raiz), 'utf8');

test('todo SQL citado nos workflows existe no repositório', () => {
  for (const wf of readdirSync(new URL('.github/workflows/', raiz)).filter(f => f.endsWith('.yml'))) {
    for (const [, sql] of ler('.github/workflows/' + wf).matchAll(/(supabase\/[\w.-]+\.sql)/g))
      assert.ok(existsSync(new URL(sql, raiz)), `${wf} referencia ${sql}, que não existe`);
  }
});

test('numeração das migrações: só a 035 é lacuna conhecida (nunca existiu)', () => {
  const nums = readdirSync(new URL('supabase/', raiz)).filter(f => /^\d{3}_.*\.sql$/.test(f)).map(f => Number(f.slice(0, 3)));
  const max = Math.max(...nums), faltando = [];
  for (let n = 1; n <= max; n++) if (!nums.includes(n)) faltando.push(n);
  assert.deepEqual(faltando, [35]);
  assert.equal(new Set(nums).size, nums.length, 'número de migração repetido');
});

test('SQL 024 reconstruída: importação XLS usa v_ean, sem variável "ean" ambígua', () => {
  const sql = ler('supabase/024_corrigir_importacao_queima_ean_ambiguo.sql');
  assert.match(sql, /DECLARE raw jsonb;codigo text;v_ean text;ean_lido text;/);
  assert.match(sql, /WHERE p\.ean=v_ean\)/);
  assert.match(sql, /VALUES\(p_loja_id,v_ean,lote/);
  const corpo = sql.replace(/^--.*$/gm, '').replace(/'[^']*'/g, "''").replace(/INSERT INTO public\.queima\([^)]*\)/, '');
  assert.doesNotMatch(corpo, /(?<![.\w])ean(?!\w)/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.importar_queima_xls_v40\(text,uuid,text,jsonb\) TO service_role/);
});
