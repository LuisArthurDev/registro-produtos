// V178 — Contagem GLP-1: estoque de cada dia guardado na importação e contagem salva atualizada com ele.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
import { hojeSaoPaulo } from '../api/_lib/regras.js';
const P1 = '11111111-1111-4111-8111-111111111111', P2 = '22222222-2222-4222-8222-222222222222';
const tabelas = () => ({
 produtos:[{ id:P1, ean:'7891000000017', codigo_interno:'71039', descricao:'OZEMPIC', secao:'S' }, { id:P2, ean:'7891000000024', codigo_interno:'71040', descricao:'WEGOVY', secao:'S' }],
 glp1_itens:[{ id:'33333333-3333-4333-8333-333333333333', loja_id:'151', produto_id:P1, ativo:true }], glp1_contagens:[], glp1_saldos_dia:[],
 estoque_saldos:[{ loja_id:'151', produto_id:P1, quantidade:5, atualizado_em:'2026-12-01T10:00:00Z' }] });

test('contar, importar o estoque depois e atualizar a contagem salva: só o saldo do sistema muda', async () => {
 const b = banco({ tabelas:tabelas() }); try {
  const hoje = hojeSaoPaulo();
  assert.equal((await b.call('romaneios/glp1/atualizar-estoque', 'POST', {})).statusCode, 404, 'sem contagem salva');
  assert.equal((await b.call('romaneios/glp1/contagem', 'POST', { itens:[{ produto_id:P1, fisico:'8' }] })).statusCode, 200);
  let r = await b.call('romaneios/glp1/atualizar-estoque', 'POST', { data:hoje });
  assert.deepEqual([r.statusCode, r.data.atualizados, r.data.estoque_em, r.data.sem_estoque], [200, 0, null, 1], 'saldo de outro dia não serve');
  const salvo = b.dados.glp1_contagens[0].salvo_em;
  r = await b.call('estoque', 'POST', { itens:[{ ean:'7891000000017', codigo_interno:'71039', quantidade:8 }, { ean:'7891000000024', codigo_interno:'71040', quantidade:3 }] });
  assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.deepEqual(b.dados.glp1_saldos_dia.map(s => [s.data, s.produto_id, s.quantidade]), [[hoje, P1, 8]], 'só os produtos da contagem');
  r = (await b.call('romaneios/glp1')).data; assert.equal(r.estoque.pendentes, 1); assert.equal(r.contagens[0].diferenca, 3);
  r = await b.call('romaneios/glp1/atualizar-estoque', 'POST', { data:hoje }); assert.equal(r.data.atualizados, 1);
  const c = b.dados.glp1_contagens; assert.equal(c.length, 1);
  assert.deepEqual([c[0].fisico, c[0].sistemico, c[0].diferenca, c[0].salvo_em], [8, 8, 0, salvo]);
  r = (await b.call('romaneios/glp1')).data; assert.equal(r.estoque.pendentes, 0);
  assert.equal((await b.call('romaneios/glp1/atualizar-estoque', 'POST', { data:hoje })).data.atualizados, 0, 'repetir não muda nada');
 } finally { b.close(); }
});
test('dia anterior usa o estoque daquele dia, não o de hoje, e só da própria loja', async () => {
 const t = tabelas(), d = '2026-12-10';
 t.glp1_contagens = [{ id:'a', loja_id:'151', data:d, produto_id:P1, sistemico:5, sistemico_em:'2026-12-10T10:00:00Z', fisico:7, diferenca:2, salvo_em:'2026-12-10T12:00:00Z' },
  { id:'b', loja_id:'200', data:d, produto_id:P1, sistemico:1, sistemico_em:null, fisico:7, diferenca:6, salvo_em:'2026-12-10T12:00:00Z' }];
 t.glp1_saldos_dia = [{ loja_id:'151', data:d, produto_id:P1, quantidade:7, atualizado_em:'2026-12-10T20:00:00+00:00' }, { loja_id:'151', data:'2026-12-11', produto_id:P1, quantidade:1, atualizado_em:'2026-12-11T20:00:00Z' }];
 const b = banco({ perfil:'gerente', tabelas:t }); try {
  assert.equal((await b.call('romaneios/glp1/atualizar-estoque', 'POST', { data:d })).data.atualizados, 1);
  assert.deepEqual(b.dados.glp1_contagens.map(c => [c.loja_id, c.sistemico, c.diferenca]), [['151', 7, 0], ['200', 1, 6]]);
  assert.equal((await b.call('romaneios/glp1/atualizar-estoque', 'POST', { data:'2099-01-01' })).statusCode, 422);
 } finally { b.close(); }
});
test('SQL 079 é aditiva e a tela guarda a digitação no aparelho', () => {
 const ler = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
 const sql = ler('supabase/079_glp1_estoque_do_dia_v178.sql');
 assert.match(sql, /ENABLE ROW LEVEL SECURITY/); assert.doesNotMatch(sql, /UPDATE public|DELETE FROM|DROP/);
 assert.match(ler('public/assets/telas/glp1.js'), /localStorage\.setItem\(CHAVE/);
});
