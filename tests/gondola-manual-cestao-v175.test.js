// V175 — preço e validade da gôndola só manuais; com os dois, o item é do cestão.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
import { lerPreco, noCestao } from '../public/assets/gondola.js';
const ler = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ID = n => `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${n}`;
const q = (n, extra = {}) => ({ id:ID(n), loja_id:'151', ean:'7891000000017', codigo_interno:null, lote:'L' + n, validade:'2027-0' + n + '-01', quantidade:2, estado:'aprovado', excluido_em:null, validade_gondola:null, preco_gondola:null, criado_em:new Date().toISOString(), ...extra });
const tabelas = () => ({
 produtos:[{ ean:'7891000000017', codigo_interno:'078724', descricao:'SABONETE' }, { ean:'7891000000099', codigo_interno:'078724', descricao:'SABONETE' }, { ean:'7891000000024', codigo_interno:'90581', descricao:'GEL' }],
 queima:[q(1), q(2, { estado:'pendente' }), q(3, { estado:'relancado' }), q(4, { excluido_em:'2026-12-01' }), q(5, { loja_id:'200' }), q(6, { ean:null, codigo_interno:'78724', descricao_original:'SABONETE REL' })],
});

test('Item do Cestão acha o produto pelo EAN, por outro EAN do mesmo código e pelo código interno, só na própria loja', async () => {
 const b = banco({ tabelas:tabelas() });
 try {
  for (const codigo of ['7891000000017', '07891000000017', '7891000000099', '78724', '078724']){
   const r = await b.call('queima/cestao&codigo=' + codigo);
   assert.equal(r.statusCode, 200, r.data?.mensagem); assert.equal(r.data.descricao, 'SABONETE');
   assert.deepEqual(r.data.itens.map(i => i.lote), ['L1', 'L2', 'L6'], codigo);
  }
  const fora = await b.call('queima/cestao&codigo=7891000000024'); assert.deepEqual([fora.data.descricao, fora.data.itens.length], ['GEL', 0]);
  assert.equal((await b.call('queima/cestao&codigo=ABC')).statusCode, 422);
 } finally { b.close(); }
});
test('Painel grava, corrige e limpa os dados da gôndola sem mudar a situação; recusa dado incompleto e item relançado', async () => {
 const b = banco({ tabelas:tabelas() });
 const env = d => b.call('queima', 'PATCH', { acao:'gondola', ...d });
 try {
  assert.equal((await env({ id:ID(2), validade_gondola:'2027-01-20', preco_gondola:12.9 })).statusCode, 200);
  const l = b.dados.queima[1]; assert.deepEqual([l.estado, l.validade, l.validade_gondola, l.preco_gondola], ['pendente', '2027-02-01', '2027-01-20', 12.9]);
  assert.ok(noCestao(l)); assert.equal(b.dados.auditoria.at(-1).acao, 'gondola_queima');
  assert.equal((await env({ id:ID(2), limpar:true })).statusCode, 200); assert.equal(noCestao(l), false);
  assert.equal((await env({ id:ID(1), validade_gondola:'2027-01-20' })).statusCode, 422);
  assert.equal((await env({ id:ID(1), preco_gondola:3 })).statusCode, 422);
  for (const n of [3, 4, 5]) assert.equal((await env({ id:ID(n), validade_gondola:'2027-01-20', preco_gondola:1 })).statusCode, 404);
 } finally { b.close(); }
});
test('Funcionário grava pela Visualização, e não pelas rotas do Painel', async () => {
 const b = banco({ perfil:'funcionario', tabelas:tabelas() }), dados = { id:ID(1), validade_gondola:'2027-01-20', preco_gondola:'7,50' };
 try {
  const r = await b.call('visualizacao/queima-gondola', 'POST', dados); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.equal(b.dados.queima[0].preco_gondola, 7.5);
  assert.equal((await b.call('queima', 'PATCH', { acao:'gondola', ...dados })).statusCode, 403);
  assert.equal((await b.call('queima/cestao&codigo=78724')).statusCode, 403);
 } finally { b.close(); }
});
test('Aprovado manual pode ser corrigido sem dados da gôndola', async () => {
 const b = banco({ tabelas:tabelas() });
 try { assert.equal((await b.call('queima', 'PATCH', { id:ID(1), acao:'editar_aprovado', quantidade:5, validade:'2027-03-01', validade_gondola:'', preco_gondola:null })).statusCode, 200);
  assert.deepEqual([b.dados.queima[0].quantidade, b.dados.queima[0].validade_gondola], [5, null]); } finally { b.close(); }
});
test('Relatório: preço enviado por navegador com versão antiga é descartado', async () => {
 let enviado; const b = banco({ rpc:{ conferir_aprovacoes_queima_v97:x => { enviado = x.p_itens; return [{ contagem:{} }]; } } });
 try { await b.call('queima/conciliar-relatorio', 'POST', { simular:false, itens:[{ linha:4, codigo_interno:'1', validade:'2027-01-01', data_lancamento:null, quantidade:1, ocorrencia:1, aprovado:true, preco_gondola:9.9 }] });
  assert.equal('preco_gondola' in enviado[0], false); assert.equal(enviado[0].validade, '2027-01-01'); } finally { b.close(); }
});
test('preço digitado em formato brasileiro', () => {
 for (const [t, v] of [['12,90', 12.9], ['12.90', 12.9], ['R$ 1.234,56', 1234.56], ['7', 7], ['', null], ['12,999', null], ['-1', null], ['abc', null]]) assert.equal(lerPreco(t), v, t);
});
test('SQL 076: relatório não grava gôndola, cestao é calculado e a limpeza tem cópia e só acontece uma vez', () => {
 const sql = ler('supabase/076_gondola_manual_cestao_v175.sql');
 const funcoes = sql.slice(sql.indexOf('FUNCTION public.conciliar_queima_relatorio_v43'), sql.indexOf('-- Todo item com preço E validade'));
 assert.match(funcoes, /conferir_aprovacoes_queima_v97/); assert.doesNotMatch(funcoes, /gondola\s*=/);
 assert.match(sql, /GENERATED ALWAYS AS \(validade_gondola IS NOT NULL AND preco_gondola IS NOT NULL\) STORED/);
 assert.match(sql, /IF to_regclass\('manutencao\.queima_gondola_antes_v175'\) IS NULL THEN[\s\S]*CREATE TABLE[\s\S]*UPDATE public\.queima SET validade_gondola=NULL,preco_gondola=NULL[\s\S]*END IF;/);
});
