// V190 — Produtos EAN: paginação no servidor (parâmetro "pagina" + indicador "temMais").
import test from 'node:test';
import assert from 'node:assert/strict';
import { banco } from './_banco.js';

function montarProdutos(n){
 return Array.from({length:n},(_,i)=>({
  id:`11111111-1111-4111-8111-${String(i).padStart(12,'0')}`,
  ean:String(78900000000 + i),
  codigo_interno:String(1000 + i),
  descricao:`PRODUTO ${String(i).padStart(3,'0')}`,
  secao:'OTC',grupo:'GERAL',formula_especial:false
 }));
}

test('produtos: página devolve só o tamanho pedido e sinaliza se há mais', async () => {
 const b = banco({ tabelas:{ produtos: montarProdutos(12) } });
 try{
  const p0 = await b.call('produtos&limite=5&pagina=0');
  assert.equal(p0.statusCode, 200);
  assert.equal(p0.data.produtos.length, 5);
  assert.equal(p0.data.pagina, 0);
  assert.equal(p0.data.temMais, true);

  const p1 = await b.call('produtos&limite=5&pagina=1');
  assert.equal(p1.data.produtos.length, 5);
  assert.equal(p1.data.temMais, true);

  const p2 = await b.call('produtos&limite=5&pagina=2');
  assert.equal(p2.data.produtos.length, 2);   // 12 = 5 + 5 + 2
  assert.equal(p2.data.temMais, false);

  // Páginas não se sobrepõem: os EANs são todos diferentes.
  const eans = new Set([...p0.data.produtos, ...p1.data.produtos, ...p2.data.produtos].map(x=>x.ean));
  assert.equal(eans.size, 12);
 } finally { b.close(); }
});

test('produtos: sem parâmetro "pagina" comporta-se como a primeira página', async () => {
 const b = banco({ tabelas:{ produtos: montarProdutos(3) } });
 try{
  const r = await b.call('produtos&limite=50');
  assert.equal(r.data.pagina, 0);
  assert.equal(r.data.produtos.length, 3);
  assert.equal(r.data.temMais, false);
 } finally { b.close(); }
});
