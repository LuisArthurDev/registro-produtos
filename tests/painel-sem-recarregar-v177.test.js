// V177 — salvar um item atualiza só ele na tela; a API devolve o registro salvo para isso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { banco } from './_banco.js';
import { interpretarRelatorioQueimaLinhas } from '../public/assets/queima-relatorio-xlsx.js';
import { verificarCestao } from '../public/assets/gondola.js';
const dir = new URL('../public/assets/telas/', import.meta.url), ler = f => readFileSync(new URL(f, dir), 'utf8');
const ID = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const produtos = () => [{ id:'p1', ean:'7891000000017', codigo_interno:'10', descricao:'SABONETE', secao:'HIGIENE', grupo:'G' }, { id:'p2', ean:'7891000000024', codigo_interno:'20', descricao:'GEL', secao:'HIGIENE', grupo:'G', formula_especial:true }];

test('recarregar a tela inteira só em Atualizar, importação e casos sem resposta do servidor', () => {
 const n = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.js')).map(f => [f, (ler(f).match(/renderRoute\(/g) || []).length]).filter(([, v]) => v));
 // painelGeral re-renderiza a tela após mudanças estruturais na lista de lojas: cadastrar (1) e excluir (1).
 assert.deepEqual(n, { 'controleValidade.js':1, 'generic.js':5, 'mapas.js':2, 'notificacoes.js':2, 'painelGeral.js':2, 'transferenciasPainel.js':2 });
});
test('editar o mapa devolve só o que mudou e, com outro EAN, os dados do produto novo', async () => {
 const b = banco({ tabelas:{ produtos:produtos(), mapa_lancamentos:[{ id:ID, loja_id:'151', mapa_nome:'Ana', tipo_mapa:'funcionario', ean:'7891000000017', lote:'A', validade:'2027-05-01', quantidade:2, excluido_em:null }] } });
 try {
  let r = await b.call('mapas', 'PATCH', { id:ID, lote:'b1', quantidade:4 }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.deepEqual(r.data.registro, { id:ID, quantidade:4, lote:'B1' });
  r = await b.call('mapas', 'PATCH', { id:ID, ean:'7891000000024' }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.deepEqual([r.data.registro.ean, r.data.registro.descricao, r.data.registro.codigoInterno, r.data.registro.formula_especial], ['7891000000024', 'GEL', '20', true]);
 } finally { b.close(); }
});
test('Perdas: cadastrar e editar devolvem o registro com a descrição do catálogo', async () => {
 const b = banco({ tabelas:{ produtos:produtos(), vencidos:[] } });
 try {
  let r = await b.call('vencidos', 'POST', { ean:'7891000000017', lote:'A', validade:'2027-05-01', quantidade:2, motivo:'danificado' }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.equal(r.data.registro.descricao, 'SABONETE'); b.dados.vencidos[0].excluido_em = null;
  r = await b.call('vencidos', 'PATCH', { id:r.data.registro.id, ean:'7891000000024', quantidade:5 }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.deepEqual([r.data.registro.descricao, r.data.registro.quantidade, r.data.registro.lote], ['GEL', 5, 'A']);
 } finally { b.close(); }
});

test('relatório da Queima: a Data mais atual é para aprovar; as antigas, para verificar o cestão', () => {
 const cab = { linha:3, colunas:['Data','Produto','R','Loja','U','C','DA','Data de Validade','Aproado','Unidade','V','Preço'] };
 const l = (linha, data, produto, qtd, ap = 'S') => ({ linha, colunas:[data, produto, 'R', 'V151', 'F', 'B', '', '01/07/2027', ap, qtd, 0, ''] });
 const r = interpretarRelatorioQueimaLinhas([cab, l(4, '05/11/2026 08:30', '100 - A', 2), l(5, '10/12/2026', '100 - A', 3), l(6, '04/11/2026', '0100 - A', 1), l(7, '', '100 - A', 1), l(8, '11/12/2026', '200 - B', 1, 'N')], { loja:'151' });
 assert.equal(r.resumo.data_recente, '2026-12-10', 'linha N não conta como data mais atual');
 assert.deepEqual([r.resumo.datas_antigas, r.resumo.sem_data], [2, 1]);
 assert.deepEqual(r.itens.map(i => [i.data_lancamento, i.ordem_data, i.quantidades_recentes]), [['2026-11-05', 1, [3]], ['2026-12-10', 1, [3]], ['2026-11-04', 2, [3]], [null, 1, [3]]]);
});
test('SQL 078: data antiga nunca aprova e a tela não confirma sem ela instalada', () => {
 const sql = readFileSync(new URL('../supabase/078_queima_conferencia_por_data_v177.sql', import.meta.url), 'utf8');
 assert.equal((sql.match(/SET estado='aprovado'/g) || []).length, 1);
 assert.match(sql, /ELSIF v_lanc=v_recente THEN/); assert.match(sql, /'versao','v177'/);
 assert.match(ler('generic.js'), /versao!=='v177'\)throw Error/);
});
test('Verificar Cestão: o conferente tira a marca; o funcionário nunca a recebe', async () => {
 const tabelas = () => ({ produtos:produtos(), queima:[{ id:ID, loja_id:'151', ean:'7891000000017', lote:'A', validade:'2027-05-01', estado:'aprovado', excluido_em:null, verificar_cestao_em:'2026-12-22T00:00:00Z', cestao_verificado_em:null }] });
 let b = banco({ tabelas:tabelas() });
 try {
  let r = await b.call('queima', 'PATCH', { id:ID, acao:'cestao_verificado' }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.equal(r.data.registro.verificar_cestao_em, null); assert.ok(r.data.registro.cestao_verificado_em); assert.equal(r.data.registro.estado, 'aprovado');
  r = await b.call('queima', 'PATCH', { id:ID, acao:'cestao_verificado' }); assert.equal(r.statusCode, 409);
 } finally { b.close(); }
 b = banco({ perfil:'funcionario', tabelas:tabelas() });
 try {
  const r = await b.call('visualizacao/queima-gondola', 'POST', { id:ID, validade_gondola:'2027-04-01', preco_gondola:5 }); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.equal('verificar_cestao_em' in r.data.registro, false);
  assert.equal((await b.call('queima', 'PATCH', { id:ID, acao:'cestao_verificado' })).statusCode, 403);
 } finally { b.close(); }
 assert.equal(verificarCestao({ verificar_cestao_em:'x' }), true);
 assert.equal(verificarCestao({ verificar_cestao_em:'x', validade_gondola:'2027-01-01', preco_gondola:1 }), false, 'entrou no cestão: a marca some');
});
