// V172 — "Conferir relatório" → "Aprovar existentes": um item sem preço derrubava o lote inteiro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
const ERRO = [{ code:'23514', message:'Informe validade e preço da gôndola ao aprovar ou corrigir' }, 400];
const item = (linha, preco) => ({ linha, codigo_interno:String(linha), validade:'2099-01-31', data_lancamento:'2026-12-01', quantidade:1, preco_gondola:preco, ocorrencia:1, ocorrencia_validade:1, aprovado:true });
const ok = b => [{ contagem:{ aprovar_existente:b.p_itens.length }, amostras:[], desempatados:0 }];

test('sem a SQL 075: aprova os que têm preço e deixa só os sem preço pendentes', async () => {
 const lotes = [], b = banco({ rpc:{ conferir_aprovacoes_queima_v97:x => { lotes.push(x.p_itens.length); return x.p_itens.some(i => i.preco_gondola === null) ? ERRO : ok(x); } } });
 try {
  const r = await b.call('queima/conciliar-relatorio', 'POST', { itens:[item(4, 9.9), item(5, null), item(6, 3)], corrigir_aprovados:true, simular:false });
  assert.equal(r.statusCode, 200, r.data?.mensagem); assert.deepEqual(r.data.resultado.contagem, { aprovar_existente:2, sem_preco:1 });
  assert.deepEqual(lotes, [3, 1, 1, 1]);
 } finally { b.close(); }
});
test('com a SQL 075 o lote vai de uma vez; outro erro do banco continua aparecendo', async () => {
 let n = 0; const b = banco({ rpc:{ conferir_aprovacoes_queima_v97:x => { n++; return ok(x); } } });
 try { assert.equal((await b.call('queima/conciliar-relatorio', 'POST', { itens:[item(4, null)], simular:false })).data.resultado.contagem.aprovar_existente, 1); assert.equal(n, 1); } finally { b.close(); }
 const c = banco({ rpc:{ conferir_aprovacoes_queima_v97:() => [{ code:'42501', message:'Acesso negado' }, 403] } });
 try { assert.equal((await c.call('queima/conciliar-relatorio', 'POST', { itens:[item(4, 1)], simular:false })).statusCode, 403); } finally { c.close(); }
});
test('SQL 075: exceção só para a conferência do relatório; aprovação manual segue exigindo preço', () => {
 const sql = readFileSync(new URL('../supabase/075_queima_aprovar_sem_preco_v172.sql', import.meta.url), 'utf8');
 assert.match(sql, /OLD\.estado='pendente' AND pg_catalog\.current_setting\('rv\.queima_conferencia',true\)='on'/);
 assert.match(sql, /set_config\('rv\.queima_conferencia','on',true\);\s*UPDATE public\.queima[\s\S]*?set_config\('rv\.queima_conferencia','off',true\)/);
 assert.match(sql, /Informe validade e preço da gôndola ao aprovar ou corrigir/);
 assert.doesNotMatch(sql, /DELETE FROM|DROP TABLE|INSERT INTO/);
});
