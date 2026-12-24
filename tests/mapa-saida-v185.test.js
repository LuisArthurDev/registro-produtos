// V185 — Saídas do mapa: romaneio finalizado abate por EAN+lote+validade; estoque zerado tira do mapa (recuperável).
import test from 'node:test';
import assert from 'node:assert/strict';
import { banco } from './_banco.js';
import { eanDoItemRetirada, planejarBaixaMapa, distribuirBaixaMapa } from '../api/_lib/romaneios.js';

const PRODUTOS = [{ id:'p1', ean:'7891000000017', codigo_interno:'078724', descricao:'SABONETE' }];
const LISTA = [{ codigo_interno:'78724', descricao:'SABONETE', validade:'2027-03-31', quantidade:2 }];

test('planejarBaixaMapa agrupa por EAN+lote+validade e ignora itens sem lote/validade', () => {
  const epi = new Map([['999', new Set(['7891000000031'])], ['888', new Set(['111', '222'])]]);
  const itens = [
    { codigo:'7891000000017', lote:'ab1', validade:'2027-03-31', quantidade:2 },
    { codigo:'7891000000017', lote:'AB1', validade:'2027-03-31', quantidade:3 },          // soma com o anterior (mesmo lote, caixa diferente)
    { modo:'F1', codigo:'L1', codigo_interno:'999', lote:'C2', validade:'2028-01-31', quantidade:1 }, // resolve EAN único
    { modo:'F1', codigo:'L2', codigo_interno:'888', lote:'D', validade:'2028-01-31', quantidade:1 },  // ambíguo → semEan
    { codigo:'7891000000017', lote:'', validade:'2027-03-31', quantidade:9 }              // sem lote → fora
  ];
  const { pedido, semEan } = planejarBaixaMapa(itens, epi);
  assert.deepEqual(pedido.map(p => [p.ean, p.lote, p.validade, p.quantidade]), [
    ['7891000000017', 'ab1', '2027-03-31', 5],
    ['7891000000031', 'C2', '2028-01-31', 1]
  ]);
  assert.equal(semEan.length, 1);
});

test('distribuirBaixaMapa tira dos menores saldos primeiro e marca os que zeram', () => {
  const { updates, unidades, resta } = distribuirBaixaMapa([{ id:'a', quantidade:5 }, { id:'b', quantidade:3 }], 6);
  assert.equal(unidades, 6); assert.equal(resta, 0);
  assert.deepEqual(updates, [{ id:'b', quantidade:0, remover:true }, { id:'a', quantidade:2, remover:false }]);
  const sobra = distribuirBaixaMapa([{ id:'a', quantidade:1 }], 4);
  assert.equal(sobra.resta, 3); assert.deepEqual(sobra.updates, [{ id:'a', quantidade:0, remover:true }]);
});

test('eanDoItemRetirada prioriza EAN bipado e recusa código interno ambíguo', () => {
  const epi = new Map([['999', new Set(['7891000000031'])], ['888', new Set(['111', '222'])]]);
  assert.equal(eanDoItemRetirada({ codigo:'7891000000017' }, epi), '7891000000017');
  assert.equal(eanDoItemRetirada({ codigo:'L1', codigo_interno:'999' }, epi), '7891000000031');
  assert.equal(eanDoItemRetirada({ codigo:'L2', codigo_interno:'888' }, epi), null);
});

test('romaneio finalizado abate o mapa por EAN+lote+validade e não repete ao reabrir', async () => {
  const mapa = [
    { id:'m1', loja_id:'151', produto_id:'p1', ean:'7891000000017', lote:'AB1', validade:'2027-03-31', quantidade:5, tipo_mapa:'funcionario', mapa_nome:'Alice', excluido_em:null },
    { id:'m2', loja_id:'151', produto_id:'p1', ean:'7891000000017', lote:'AB1', validade:'2027-03-31', quantidade:3, tipo_mapa:'funcionario', mapa_nome:'Bruno', excluido_em:null },
    { id:'m3', loja_id:'151', produto_id:'p1', ean:'7891000000017', lote:'ZZ9', validade:'2027-03-31', quantidade:9, tipo_mapa:'funcionario', mapa_nome:'Bruno', excluido_em:null }
  ];
  const b = banco({ tabelas:{ produtos:structuredClone(PRODUTOS), mapa_lancamentos:structuredClone(mapa) } });
  try {
    await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'11', itens:LISTA }] });
    const id = b.dados.romaneio_conferencias[0].id;
    await b.call('romaneios/abrir', 'POST', { conferencia_id:id });
    await b.call('romaneios/itens', 'POST', { conferencia_id:id, codigo:'7891000000017', lote:'ab1', validade:'2027-03-31', quantidade:6 });
    const f = await b.call('romaneios/finalizar', 'POST', { conferencia_id:id });
    assert.equal(f.statusCode, 200);
    assert.deepEqual([f.data.mapa.unidades, f.data.mapa.retirados, f.data.mapa.abatidos], [6, 1, 2]);
    const byId = Object.fromEntries(b.dados.mapa_lancamentos.map(l => [l.id, l]));
    assert.equal(byId.m2.quantidade, 0); assert.ok(byId.m2.excluido_em); assert.equal(byId.m2.motivo_exclusao, 'retirada_romaneio');
    assert.equal(byId.m1.quantidade, 2); assert.equal(byId.m1.excluido_em, null);
    assert.equal(byId.m3.quantidade, 9, 'outro lote do mesmo produto não é tocado');
    await b.call('romaneios/reabrir', 'POST', { conferencia_id:id });
    const f2 = await b.call('romaneios/finalizar', 'POST', { conferencia_id:id });
    assert.equal(f2.data.mapa.jaFeito, true);
    assert.equal(byId.m1.quantidade, 2, 'refinalizar depois de reabrir não abate de novo');
  } finally { b.close(); }
});

test('tela "Itens tirados do mapa" monta a lista e chama devolver/apagar', async () => {
  const { telaMapaRetirados } = await import('../public/assets/telas/mapa-retirados.js');
  const nodes = {};
  const $ = sel => (nodes[sel] ||= { innerHTML:'', textContent:'', onclick:null });
  const chamadas = [];
  const ctx = {
    $, H:s => String(s ?? ''), confirmDialog:async () => true,
    dataBR:s => String(s || ''), dtBR:s => String(s || ''),
    header:(t, s) => `<h1>${t}</h1><p>${s}</p>`, table:(cols, linhas) => `TABLE(${cols.length}x${linhas.length})`,
    toast:() => {}, urlWithLoja:p => p,
    request:async (path, opts) => { chamadas.push([path, opts?.method || 'GET']); return path.endsWith('/retirados-estoque')
      ? { registros:[{ id:'z1', ean:'7891000000024', lote:'L1', validade:'2027-05-31', quantidade:4, mapa_nome:'Alice', tipo_mapa:'funcionario', excluido_em:'2026-12-24T00:00:00Z', codigoInterno:'90581', descricao:'ATODERM' }] }
      : { sucesso:true }; }
  };
  await telaMapaRetirados(ctx);
  assert.equal(chamadas[0][0], '/mapas/retirados-estoque');
  assert.match($('#mr-contagem').textContent, /1 item/);
  assert.match($('#mr-tabela').innerHTML, /TABLE\(8x1\)/);
  assert.equal(typeof $('#mr-tabela').onclick, 'function');
  // simula um clique em "Devolver ao mapa"
  await $('#mr-tabela').onclick({ target:{ closest:s => s === '[data-voltar]' ? { dataset:{ voltar:'z1' } } : null } });
  assert.ok(chamadas.some(c => c[0] === '/mapas/retirados-estoque/voltar' && c[1] === 'POST'));
});

test('Atualizar Estoque: saldo zerado tira do mapa, com devolver e apagar', async () => {
  const produtos = [{ id:'p1', ean:'7891000000024', codigo_interno:'90581', descricao:'ATODERM', secao:'Perfumaria' }];
  const mapa = [
    { id:'z1', loja_id:'151', produto_id:'p1', ean:'7891000000024', lote:'L1', validade:'2027-05-31', quantidade:4, tipo_mapa:'funcionario', mapa_nome:'Alice', excluido_em:null },
    { id:'z2', loja_id:'151', produto_id:'p1', ean:'7891000000024', lote:'L2', validade:'2027-06-30', quantidade:2, tipo_mapa:'Estoque', mapa_nome:'Estoque', excluido_em:null }
  ];
  const b = banco({ tabelas:{ produtos:structuredClone(produtos), mapa_lancamentos:structuredClone(mapa) } });
  try {
    const imp = await b.call('estoque', 'POST', { itens:[{ ean:'7891000000024', codigo_interno:'90581', descricao:'ATODERM', secao:'Perfumaria', quantidade:0 }] });
    assert.equal(imp.statusCode, 200);
    assert.equal(imp.data.tiradosDoMapa, 2, 'as duas linhas saíram do mapa');
    for (const l of b.dados.mapa_lancamentos) { assert.ok(l.excluido_em); assert.equal(l.motivo_exclusao, 'estoque_zerado'); }
    assert.equal((await b.call('mapas/retirados-estoque')).data.registros.length, 2);
    assert.equal((await b.call('mapas/retirados-estoque/voltar', 'POST', { id:'z1' })).statusCode, 200);
    assert.equal(b.dados.mapa_lancamentos.find(l => l.id === 'z1').excluido_em, null);
    assert.equal((await b.call('mapas/retirados-estoque')).data.registros.length, 1);
    assert.equal((await b.call('mapas/retirados-estoque/apagar', 'POST', { id:'z2' })).statusCode, 200);
    assert.ok(!b.dados.mapa_lancamentos.some(l => l.id === 'z2'), 'z2 apagado do sistema');
    assert.equal((await b.call('mapas/retirados-estoque')).data.registros.length, 0);
  } finally { b.close(); }
});
