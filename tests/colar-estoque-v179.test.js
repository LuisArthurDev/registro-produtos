// V179 — Atualizar Estoque: texto copiado do Procfit, estoque negativo e cadastro inativo zerado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { banco } from './_banco.js';
import { linhasDoTextoCopiado, numeroSaldoProcfit, prepararImportacaoEstoque, produtosConhecidos } from '../public/assets/estoque-importacao.js';
const CAB = 'Empresa\tC.Estoque\tProduto\tDescricao\tEAN\tMarca\tSecao\tGrupo\tGrupo Compra\tDescricao\tSubgrupo\tComprador\tNome\tSaldo\tPreco Fabrica\tCusto Medio\tPreco Venda\tEstoque P.F.\tEstoque C.M.\tEstoque P.V.\tPicking\tReserva\tSituacao Produto\tDescricao\tStatus Compra\tVenda (60 Dias)\tSituacao E-commerce\tTermolábil';
const linha = (cod, desc, ean, saldo, sit = 'ATIVO', secao = 'OTC') => `151\t151\t${cod}\t${desc}\t${ean}\tEMS\t${secao}\tDOR E FEBRE\t\t\tCOLICA\t10\tCOMPRADOR\t${saldo}\t18,61\t14,87\t21,34\t37,22\t29,74\t42,68\t\t\t${sit === 'ATIVO' ? 1 : 2}\t${sit}\t${sit}\t2\tATIVO (EXIBE E VENDE)\tN`;
const corpo = [linha(8, 'A SAUDE DA MULHER 150ML', '3014260430825', '2,00'), linha(20, 'CURATIVO 1" ROLO', '7891000000017', '-3,00'), linha(21, 'SORO', '7891000000024', '1.234,00'),
 linha(1, 'A A S AD', '7897595900579', '0,00', 'INATIVO'), linha(3, 'A A S INF', '7897595901927', '0,00', 'INATIVO'), linha(30, 'SEM EAN', '', '0,00'),
 linha(99, 'REUTILIZAR', '7891000000024', '0,00', 'INATIVO')];

test('com cabeçalho e linha vazia, ou só as linhas: o resultado é o mesmo', () => {
 const opcoes = { loja:'151', conhecidos:produtosConhecidos([{ ean:'7897595901927', codigo_interno:'0003' }], [{ ean:'7891000000024', codigoInterno:'21' }]) };
 const com = prepararImportacaoEstoque(linhasDoTextoCopiado([CAB, '', ...corpo].join('\r\n')), opcoes), sem = prepararImportacaoEstoque(linhasDoTextoCopiado(corpo.join('\n')), opcoes);
 assert.deepEqual(com.itens, sem.itens);
 assert.deepEqual(com.itens.map(x => [x.codigo_interno, x.quantidade]), [['8', 2], ['20', -3], ['21', 1234], ['30', 0], ['3', 0]], 'inativo desconhecido e EAN reutilizado ficam de fora');
 assert.equal(com.itens[1].descricao, 'CURATIVO 1" ROLO', 'aspas não juntam linhas');
 assert.deepEqual([com.resumo.lidas, com.resumo.aptas, com.resumo.negativos, com.resumo.zerados, com.resumo.inativosZerados], [7, 5, 1, 2, 2]);
 assert.equal(prepararImportacaoEstoque(linhasDoTextoCopiado(corpo.join('\n')), { loja:'200' }).itens.length, 0, 'outra loja');
});
test('texto que não é do estoque é recusado e o saldo negativo é lido nas três formas', () => {
 assert.throws(() => linhasDoTextoCopiado('  \n'), /Nada foi colado/); assert.throws(() => linhasDoTextoCopiado('oi\ttudo\tbem'), /Não reconheci/);
 assert.deepEqual(['-3,00', '3,00-', '(1.003,50)', 'x', ''].map(numeroSaldoProcfit), [-3, -3, -1003.5, null, null]);
});
test('a API grava o saldo negativo e comSaldo=1 deixa os zerados de fora', async () => {
 const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
 const b = banco({ tabelas:{ produtos:ids.map((id, n) => ({ id, ean:'789100000002' + n, codigo_interno:String(50 + n), descricao:'P' + n, secao:'OTC' })), estoque_saldos:[], glp1_itens:[], glp1_saldos_dia:[] } });
 try {
  const r = await b.call('estoque', 'POST', { itens:[{ ean:'7891000000020', codigo_interno:'50', descricao:'P0', secao:'OTC', quantidade:-3 }, { ean:'7891000000021', codigo_interno:'51', descricao:'P1', secao:'OTC', quantidade:0 }] });
  assert.equal(r.data.importados, 2, r.data?.mensagem); assert.deepEqual(b.dados.estoque_saldos.map(x => x.quantidade), [-3, 0]);
  assert.deepEqual((await b.call('estoque&comSaldo=1&offset=0&limit=800')).data.registros.map(x => x.quantidade), [-3]);
 } finally { b.close(); }
});
