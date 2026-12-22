import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fonteApp } from './_fonte.js';

const app = fonteApp();
const visual = readFileSync(new URL('../public/assets/visualizacao.js', import.meta.url), 'utf8');
// Executa a função statusVal REAL do app.js com "hoje" fixo em 01/12/2026.
const fonte = app.match(/function statusVal\(d,secao='',emQueima=false\)\{[\s\S]*?return \['Vendável','green'\];\}/)[0];
const statusVal = new Function('nowBrISO', `${fonte}; return statusVal;`)(() => '2026-12-01');
const daqui = dias => new Date(Date.UTC(2026, 11, 1 + dias)).toISOString().slice(0, 10);

test('V96: só NUTRIÇÃO na Queima vira "Retirar" com 3 dias ou menos', () => {
  for (const secao of ['NUTRIÇÃO', 'NUTRICAO', 'nutrição infantil']) {
    assert.equal(statusVal(daqui(3), secao, true)[0], 'Vencido', `${secao}: 3 dias na Queima → retirar`);
    assert.equal(statusVal(daqui(4), secao, true)[0], 'A vencer', `${secao}: 4 dias na Queima → ainda não`);
    assert.equal(statusVal(daqui(15), secao, true)[0], 'A vencer', `${secao}: 15 dias na Queima → não retira`);
    assert.equal(statusVal(daqui(15), secao, false)[0], 'Vencido', `${secao}: fora da Queima continua 15 dias`);
  }
});

test('V96: nas outras seções, estar na Queima NÃO muda o prazo', () => {
  assert.equal(statusVal(daqui(15), 'ALIMENTOS', true)[0], 'Vencido', 'alimentos na Queima: continua 15 dias');
  assert.equal(statusVal(daqui(15), 'CONVENIENCIA', true)[0], 'Vencido', 'conveniência na Queima: continua 15 dias');
  assert.equal(statusVal(daqui(60), 'HIGIENE', true)[0], 'Vencido', 'higiene na Queima: continua 60 dias');
  assert.equal(statusVal(daqui(30), 'MEDICAMENTOS', true)[0], 'Vencido', 'medicamentos na Queima: continua 60 dias');
});

test('fora da Queima a regra continua: 15 dias (alimentos/conveniência/nutrição) e 60 dias (demais)', () => {
  assert.equal(statusVal(daqui(15), 'ALIMENTOS')[0], 'Vencido');
  assert.equal(statusVal(daqui(16), 'ALIMENTOS')[0], 'A vencer');
  assert.equal(statusVal(daqui(60), 'HIGIENE')[0], 'Vencido');
  assert.equal(statusVal(daqui(61), 'HIGIENE')[0], 'A vencer');
  assert.equal(statusVal(daqui(200), 'HIGIENE')[0], 'Vendável');
});

test('V96: etiqueta, filtro "Situação" e CSV do Mapa e a Visualização recebem "está na Queima"', () => {
  assert.match(app, /badgeValidade\(r\.validade,r\.secao,!!state\.mapaEmQueima\?\.has\(String\(r\.id\)\)\)/);
  assert.match(app, /passaSituacao\(st,statusVal\(r\.validade,r\.secao,!!state\.mapaEmQueima\?\.has\(String\(r\.id\)\)\)\[0\],r\.validade,hoje\)/);
  assert.match(app, /slice\(0,7\),statusVal\(r\.validade,r\.secao,!!state\.mapaEmQueima\?\.has\(String\(r\.id\)\)\)\[0\]\]/);
  assert.match(visual, /badgeValidade\(r\.validade,r\.secao,mapaQueimaIds\.has\(r\.id\)\)/);
});
