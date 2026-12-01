import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agruparDuplicadosQueima } from '../api/index.js';

const R = (id, estado, criado_em, extra = {}) => ({ id, estado, criado_em, ean: '7891000000001', codigo_interno: '0123', lote: 'L1', validade: '2027-01-10', ...extra });

test('V98: sem aprovado, fica o lançamento MAIS ATUAL', () => {
  const g = agruparDuplicadosQueima([R('a', 'pendente', '2026-11-01T10:00:00Z'), R('b', 'pendente', '2026-11-20T10:00:00Z'), R('c', 'pendente', '2026-11-10T10:00:00Z')]);
  assert.equal(g.length, 1); assert.equal(g[0].fica.id, 'b'); assert.deepEqual(g[0].apagar.map(x => x.id), ['c', 'a']);
});

test('V98: com aprovado, fica o APROVADO mesmo que exista pendente mais novo', () => {
  const g = agruparDuplicadosQueima([R('a', 'aprovado', '2026-11-01T10:00:00Z'), R('b', 'pendente', '2026-11-20T10:00:00Z')]);
  assert.equal(g[0].fica.id, 'a'); assert.deepEqual(g[0].apagar.map(x => x.id), ['b']);
  const dois = agruparDuplicadosQueima([R('a', 'aprovado', '2026-11-01T10:00:00Z'), R('b', 'aprovado', '2026-11-05T10:00:00Z'), R('c', 'pendente', '2026-11-30T10:00:00Z')]);
  assert.equal(dois[0].fica.id, 'b', 'vários aprovados: o aprovado mais atual');
});

test('V98: lote sem diferença de maiúsculas/espaços, código com zeros e código pelo EAN contam como o mesmo item', () => {
  const porEan = new Map([['7890000000999', '123']]);
  const g = agruparDuplicadosQueima([R('a', 'pendente', '2026-11-01', { lote: ' l1 ' }), R('b', 'pendente', '2026-11-02', { codigo_interno: '123' }),
    R('c', 'pendente', '2026-11-03', { codigo_interno: null, ean: '7890000000999' })], porEan);
  assert.equal(g.length, 1); assert.equal(g[0].fica.id, 'c'); assert.equal(g[0].apagar.length, 2);
});

test('V98: lote, validade ou produto diferentes, sem lote e relançado NÃO são duplicados', () => {
  assert.equal(agruparDuplicadosQueima([R('a', 'pendente', '1'), R('b', 'pendente', '2', { lote: 'L2' })]).length, 0);
  assert.equal(agruparDuplicadosQueima([R('a', 'pendente', '1'), R('b', 'pendente', '2', { validade: '2027-01-11' })]).length, 0);
  assert.equal(agruparDuplicadosQueima([R('a', 'pendente', '1'), R('b', 'pendente', '2', { codigo_interno: '999' })]).length, 0);
  assert.equal(agruparDuplicadosQueima([R('a', 'pendente', '1', { lote: '' }), R('b', 'pendente', '2', { lote: null })]).length, 0);
  assert.equal(agruparDuplicadosQueima([R('a', 'relancado', '1'), R('b', 'pendente', '2')]).length, 0);
});

test('V98: rota recalcula no servidor e o modal mostra o bloco de duplicados', () => {
  const api = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8');
  const tela = readFileSync(new URL('../public/assets/telas/generic.js', import.meta.url), 'utf8');
  assert.match(api, /pathname==='\/queima\/duplicados'&&\['GET','POST'\]\.includes\(req\.method\)/);
  assert.match(api, /const grupos=await duplicadosQueima\(loja\),ids=grupos\.flatMap\(g=>g\.apagar\.map\(x=>x\.id\)\)/);
  assert.match(api, /Recalcula no servidor: só apaga o que AINDA é duplicado/);
  assert.match(tela, /<div id="queima-dup-bloco" aria-live="polite"><\/div>/);
  assert.match(tela, /void carregarDuplicados\(\);/);
  assert.match(tela, /request\('\/queima\/duplicados',\{method:'POST',body:\{confirmacao:true\}/);
});
