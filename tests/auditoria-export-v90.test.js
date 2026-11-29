import test from 'node:test';import assert from 'node:assert/strict';
import {campoCSV,csvAuditoria} from '../public/assets/auditoria-export.js';
test('CSV da auditoria inclui BOM, data, usuário, operação, detalhes e escapa aspas',()=>{
 const csv=csvAuditoria([{criado_em:'2026-11-29T15:00:00Z',usuarios:{nome:'Ana "Teste"'},acao:'lancamento',dados:{quantidade:2}}]);
 assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/Ana ""Teste""/);assert.match(csv,/lancamento/);assert.match(csv,/quantidade/);
});
test('CSV não permite fórmulas em dados de usuários',()=>{
 for(const value of ['=HYPERLINK("bad")','+SUM(1,2)','-2+5','@FUNC','\t=1']){
  assert.ok(campoCSV(value).startsWith('"\''),value);
 }
});
