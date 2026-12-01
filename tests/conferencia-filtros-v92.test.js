import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/assets/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/assets/app.css', import.meta.url), 'utf8');

test('Conferência usa somente o próprio mês, sem o "mês de lançamento" da aba Mapa', () => {
  assert.match(app, /lancamento=ignorarMesLancamento\?'':\$\('#map-launch-month'\)\.value/);
  assert.match(app, /filtrarMapaLinhas\(false,\{ignorarMesLancamento:true\}\)\.filter\(r=>String\(r\.mes_lancamento\)\.slice\(0,7\)===mes\)/);
});

test('Conferência avisa quais filtros do Mapa estão ativos e oferece limpar', () => {
  assert.match(app, /id="compare-filtros" class="notice warn compare-filtros" role="status" hidden/);
  assert.match(app, /id="compare-limpar-filtros"[^>]*>Limpar filtros do Mapa/);
  for (const id of ['map-search', 'map-lot', 'map-owner', 'map-status', 'map-valid-from', 'map-valid-to'])
    assert.match(app, new RegExp(`\\['${id}','`));
  assert.match(app, /avisarFiltrosConferencia\(mes,candidatos\.length\)/);
  assert.match(app, /\$\('#compare-limpar-filtros'\)\.onclick=\(\)=>\{\$\('#map-clear'\)\?\.click\(\)/);
  assert.match(css, /\.compare-filtros\[hidden\]\{display:none\}/);
});
