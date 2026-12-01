import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fonteApi, fonteApp } from './_fonte.js';

const app = fonteApp(), api = fonteApi();
const sql = readFileSync(new URL('../supabase/044_indice_codigo_interno_produtos_v96.sql', import.meta.url), 'utf8');
const sql023 = readFileSync(new URL('../supabase/023_queima_prazo_minimo_7_dias.sql', import.meta.url), 'utf8');

test('V96: importação ODS da Queima é enviada em partes de 150 linhas, com progresso', () => {
  assert.match(app, /const TAMANHO_PARTE=150/);
  assert.match(app, /request\('\/queima\/importar-xls',\{method:'POST',body:\{registro,itens:partes\[n\]\},timeout:65000,retries:0\}\)/);
  assert.doesNotMatch(app, /body:\{registro,itens\},timeout:120000/, 'não envia mais tudo numa chamada só');
  assert.match(app, /Importando parte \$\{n\+1\} de \$\{partes\.length\}/);
  assert.match(app, /repetir a importação é seguro/);
});

test('V96: repetir uma parte não duplica (a função ignora linha já importada do mesmo Registro)', () => {
  assert.match(sql023, /q\.registro_queima=p_registro AND q\.linha_importada=linha\) THEN\s*duplicados:=duplicados\+1;CONTINUE/);
});

test('V96: API dá 55 s à importação (abaixo dos 60 s do Vercel)', () => {
  assert.match(api, /\['rpc\/conciliar_queima_relatorio_v43','rpc\/importar_queima_xls_v40'\]\.includes\(table\)\?55000:26000/);
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.ok(vercel.functions['api/index.js'].maxDuration >= 60);
});

test('V96: SQL 044 indexa exatamente a expressão usada na busca do produto', () => {
  assert.match(sql023, /ltrim\(coalesce\(p\.codigo_interno,''\),'0'\)=ltrim\(codigo,'0'\)/);
  assert.match(sql, /ON public\.produtos \(pg_catalog\.ltrim\(coalesce\(codigo_interno,''\),'0'\)\)/);
  assert.doesNotMatch(sql, /\b(UPDATE|DELETE|DROP|INSERT)\b/i, 'migração só cria índice');
});
