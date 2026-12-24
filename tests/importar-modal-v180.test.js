// V180 — Atualizar Estoque: importação em modal com anel de progresso, envio em paralelo
// e produtos que antes caíam no "EAN não coincide com Código Interno".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco } from './_banco.js';
const tela = readFileSync(new URL('../public/assets/telas/saldo.js', import.meta.url), 'utf8');
const api = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8');

test('a tela tem o botão, o modal de importação e o anel de progresso', () => {
 assert.match(tela, /id="abrir-importar"/);
 assert.match(tela, /<dialog id="importar-dialog"/);
 assert.match(tela, /id="saldo-colar"/); assert.match(tela, /id="import-csv"/); // colar e arquivo dentro do modal
 assert.match(tela, /<dialog id="import-progresso"/); assert.match(tela, /id="progresso-anel"/);
 assert.match(tela, /showModal\(\)/);
 assert.ok(/Array\.from\(\{length:Math\.min\(4,lotes\.length\)\}/.test(tela), 'envia lotes em paralelo');
 assert.doesNotMatch(api, /EAN não coincide com Código Interno/); // descarte removido
});

test('EAN diferente do Código Interno: cadastra o EAN novo e grava o saldo', async () => {
 const antigo = '11111111-1111-4111-8111-111111111111';
 const b = banco({ tabelas:{
  produtos:[{ id:antigo, ean:'7891000000017', codigo_interno:'194', descricao:'ANTIGO', secao:'OTC' }],
  estoque_saldos:[], glp1_itens:[], glp1_saldos_dia:[] } });
 try {
  // 194 existe com outro EAN (reembalagem); 9999 não existe (produto novo).
  const r = await b.call('estoque', 'POST', { itens:[
   { ean:'0208006003478', codigo_interno:'194', descricao:'NOVA EMBALAGEM', secao:'OTC', quantidade:3 },
   { ean:'7891000460214', codigo_interno:'9999', descricao:'PRODUTO NOVO', secao:'OTC', quantidade:5 } ] });
  assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.equal(r.data.importados, 2); assert.equal(r.data.ignoradosTotal, 0, 'nada é descartado');
  const porEan = new Map(b.dados.produtos.map(p => [p.ean, p]));
  assert.equal(porEan.get('0208006003478').codigo_interno, '194', 'EAN novo cadastrado sob o Código Interno');
  assert.ok(porEan.has('7891000000017'), 'o produto antigo continua existindo');
  assert.ok(porEan.has('7891000460214'), 'o produto novo foi cadastrado');
  assert.deepEqual(b.dados.estoque_saldos.map(s => s.quantidade).sort((a,c)=>a-c), [3, 5]);
 } finally { b.close(); }
});

test('EAN já existe com outro Código Interno: o Código Interno é atualizado', async () => {
 const id = '22222222-2222-4222-8222-222222222222';
 const b = banco({ tabelas:{
  produtos:[{ id, ean:'7891000000024', codigo_interno:'10', descricao:'P', secao:'OTC' }],
  estoque_saldos:[], glp1_itens:[], glp1_saldos_dia:[] } });
 try {
  const r = await b.call('estoque', 'POST', { itens:[{ ean:'7891000000024', codigo_interno:'77', descricao:'P', secao:'OTC', quantidade:2 }] });
  assert.equal(r.statusCode, 200, r.data?.mensagem); assert.equal(r.data.importados, 1);
  assert.equal(b.dados.produtos.find(p => p.ean === '7891000000024').codigo_interno, '77');
 } finally { b.close(); }
});
