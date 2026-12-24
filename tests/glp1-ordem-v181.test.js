// V181 — Contagem GLP-1: ordem manual dos itens (arrastar/setas), persistida e sem paginação.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
const tela = readFileSync(new URL('../public/assets/telas/glp1.js', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../supabase/080_glp1_ordem_v181.sql', import.meta.url), 'utf8');
const P = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const base = () => ({
 produtos:P.map((id, n) => ({ id, ean:'789100000001' + n, codigo_interno:String(30 - n), descricao:'P' + n, secao:'S' })),
 glp1_itens:P.map((id, n) => ({ id:'aaaa0000-0000-4000-8000-00000000000' + n, loja_id:'151', produto_id:id, ativo:true })),
 glp1_contagens:[], estoque_saldos:[], glp1_saldos_dia:[] });

test('a tela tem o botão e o modal de organizar ordem, e nenhuma paginação', () => {
 assert.match(tela, /id="glp1-abrir-ordem"/);
 assert.match(tela, /<dialog id="glp1-ordem-dialog"/);
 assert.match(tela, /itens\/ordem/);
 assert.match(tela, /draggable="true"/); assert.match(tela, /ordem-subir/); assert.match(tela, /ordem-descer/);
 assert.doesNotMatch(tela, /em ordem de código/);
 assert.doesNotMatch(tela, /pagin['aá]|\.slice\(0,\s*\d+\).*itens/i); // a contagem não pagina os itens
 assert.match(sql, /ADD COLUMN IF NOT EXISTS ordem/); assert.match(sql, /NOTIFY pgrst/);
});

test('salvar a ordem persiste e a contagem passa a respeitá-la', async () => {
 const b = banco({ tabelas:base() });
 try {
  const nova = [P[2], P[0], P[1]]; // ordem escolhida pelo usuário
  const o = await b.call('romaneios/glp1/itens/ordem', 'POST', { produto_ids:nova });
  assert.equal(o.statusCode, 200, o.data?.mensagem); assert.equal(o.data.ordenados, 3);
  assert.deepEqual(b.dados.glp1_itens.slice().sort((a, c) => a.ordem - c.ordem).map(i => i.produto_id), nova, 'ordem gravada em glp1_itens');
  const r = (await b.call('romaneios/glp1')).data;
  assert.deepEqual(r.itens.map(i => i.produto_id), nova, 'a contagem segue a ordem salva');
 } finally { b.close(); }
});

test('reordenar exige administrador e ignora ids fora da lista', async () => {
 const g = banco({ perfil:'gerente', tabelas:base() });
 try { assert.equal((await g.call('romaneios/glp1/itens/ordem', 'POST', { produto_ids:P })).statusCode, 403); } finally { g.close(); }
 const b = banco({ tabelas:base() });
 try {
  const r = await b.call('romaneios/glp1/itens/ordem', 'POST', { produto_ids:[P[1], 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', P[0]] });
  assert.equal(r.data.ordenados, 2, 'só os itens reais entram');
  assert.deepEqual((await b.call('romaneios/glp1')).data.itens.map(i => i.produto_id), [P[1], P[0], P[2]]);
 } finally { b.close(); }
});
