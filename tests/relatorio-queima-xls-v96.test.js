import test from 'node:test';
import assert from 'node:assert/strict';
import { lerLinhasXls, lerSST, ehXls } from '../public/assets/xls-linhas.js';
import { interpretarRelatorioQueimaLinhas, lerRelatorioQueimaXlsx } from '../public/assets/queima-relatorio-xlsx.js';
import { gerarXls } from './_xls-fixture.js';
import { fonteApp } from './_fonte.js';

// Relatório SINTÉTICO no layout do Procfit (A Data, B Produto, D Loja, H Validade, I Aprovado, J Unidade, L Preço).
const CAB = ['Data', 'Produto', 'Regional', 'Loja', 'Usuário', 'Curva', 'Data da Aprovação', 'Data de Validade', 'Aproado', 'Unidade', 'Valor Total', 'Preço'];
const linha = (data, produto, loja, validade, aprovado, unidade, preco) => [data, produto, 'Regional X', loja, 'Fulano', 'B', '', validade, aprovado, unidade, unidade * (preco || 1), preco ?? ''];
const relatorio = gerarXls([CAB,
  linha(46345, '95534 - GEL TESTE 120G', 'V151 - LOJA TESTE', 46372, 'S', 10, 10.99),
  linha(46343, '1140 - PRODUTO TESTE AÇÚCAR', 'V151 - LOJA TESTE', 46477, 'S', 3, ''),
  linha(46343, '1168 - OUTRA LOJA', 'V152 - OUTRA', 46507, 'S', 1, 5),
  linha(46343, '2000 - NAO APROVADO', 'V151 - LOJA TESTE', 46507, 'N', 1, 5)]);

test('V96: reconhece XLS (Excel 97–2003) pela assinatura', () => {
  assert.equal(ehXls(relatorio), true);
  assert.equal(ehXls(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0])), false, 'XLSX (ZIP) não é XLS');
});

test('V96: lê linhas e colunas do .xls (textos e números)', () => {
  const l = lerLinhasXls(relatorio);
  assert.equal(l.length, 5); assert.equal(l[0].linha, 1);
  assert.equal(l[0].colunas[7], 'Data de Validade');
  assert.equal(l[1].colunas[1], '95534 - GEL TESTE 120G'); assert.equal(l[1].colunas[7], 46372); assert.equal(l[1].colunas[11], 10.99);
  assert.equal(l[2].colunas[1], '1140 - PRODUTO TESTE AÇÚCAR', 'acentos preservados');
});

test('V96: o .xls passa pela MESMA interpretação do XLSX (loja, S/N, preço, datas)', () => {
  const r = interpretarRelatorioQueimaLinhas(lerLinhasXls(relatorio), { loja: '151' });
  assert.deepEqual({ total: r.resumo.total, aprovados: r.resumo.aprovados, nao: r.resumo.nao_aprovados, outras: r.resumo.outras_lojas, semPreco: r.resumo.sem_preco },
    { total: 4, aprovados: 3, nao: 1, outras: 1, semPreco: 1 });
  assert.deepEqual(r.itens.map(i => [i.codigo_interno, i.validade, i.data_lancamento, i.quantidade, i.preco_gondola]),
    [['95534', '2026-12-16', '2026-11-19', 10, 10.99], ['1140', '2027-03-31', '2026-11-17', 3, null]]);
});

test('V96: texto da SST dividido entre registros CONTINUE (com byte de opções) é remontado', () => {
  // SST com 2 textos: "ABCDEF" quebrado após "ABC" (continua em 16 bits) e "XY" inteiro no 2º segmento.
  const seg1 = Uint8Array.from([2, 0, 0, 0, 2, 0, 0, 0, 6, 0, 0, 65, 66, 67]);
  const seg2 = Uint8Array.from([1, 68, 0, 69, 0, 70, 0, 2, 0, 0, 88, 89]);
  assert.deepEqual(lerSST([seg1, seg2]), ['ABCDEF', 'XY']);
});

test('V96: botão aceita .xls e .xlsx; arquivo .xls vai para o leitor novo', async () => {
  const arquivo = { name: 'relatorio.xls', size: relatorio.length, arrayBuffer: async () => relatorio.buffer.slice(relatorio.byteOffset, relatorio.byteOffset + relatorio.length) };
  const r = await lerRelatorioQueimaXlsx(arquivo, { loja: '151' });
  assert.equal(r.itens.length, 2);
  // Numeração alinhada ao .xlsx (cabeçalho na linha 3): 1º dado = linha 4, exigido pela API/banco (linha >= 4).
  assert.deepEqual(r.itens.map(i => i.linha), [4, 5]);
  assert.ok(r.itens.every(i => i.linha >= 4));
  await assert.rejects(lerRelatorioQueimaXlsx({ name: 'relatorio.pdf', size: 10, arrayBuffer: async () => new ArrayBuffer(10) }), /\.xls ou \.xlsx/);
  const app = fonteApp();
  assert.match(app, /id="queima-relatorio-file" accept="\.xls,\.xlsx,/);
  assert.match(app, />Conferir relatório \(XLS\/XLSX\)</);
});
