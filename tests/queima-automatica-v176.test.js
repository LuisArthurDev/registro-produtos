// V176 — limpeza automática da Queima, recuperação, busca por nome, "meu Queima" e preço com vírgula automática.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { banco, ADM } from './_banco.js';
import { mascararPreco, precoParaCampo, lerPreco } from '../public/assets/gondola.js';
const ler = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ID = n => `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${n}`;
const q = (n, extra = {}) => ({ id:ID(n), loja_id:'151', lancamento_id:null, responsavel_importacao_id:null, ean:'7891000000017', codigo_interno:null, lote:'L' + n, validade:'2027-05-01', quantidade:2, estado:'aprovado', excluido_em:null, motivo_exclusao:null, validade_gondola:null, preco_gondola:null, origem_mapa:'Outro', criado_em:`2026-0${n}-01T00:00:00Z`, ...extra });
const FORA = { excluido_em:'2026-12-01T00:00:00Z' }, G = { validade_gondola:'2027-01-20', preco_gondola:5 };

test('preço: a vírgula entra sozinha', () => {
 for (const [t, v] of [['1', '0,01'], ['129', '1,29'], ['1290', '12,90'], ['12,901', '129,01'], ['123456', '1.234,56'], ['0', ''], ['abc', '']]) assert.equal(mascararPreco(t), v, t);
 assert.equal(precoParaCampo(12.9), '12,90'); assert.equal(precoParaCampo(null), ''); assert.equal(lerPreco(mascararPreco('123456')), 1234.56);
});
test('excluído por 2 meses aparece na busca e volta ao salvar a gôndola; excluído à mão ou duplicado, não', async () => {
 const b = banco({ perfil:'funcionario', tabelas:{ produtos:[], queima:[q(1, { ...FORA, motivo_exclusao:'sem_gondola_2_meses' }), q(2, FORA), q(3, { ...FORA, motivo_exclusao:'importado_duplicado' }), q(4), q(5)] } });
 const salvar = (n, d) => b.call('visualizacao/queima-gondola', 'POST', { id:ID(n), ...d });
 try {
  const r = await b.call('visualizacao/queima-cestao&codigo=7891000000017');
  assert.deepEqual(r.data.itens.map(i => i.lote), ['L5', 'L4', 'L1'], 'mais recente primeiro; excluído por último');
  assert.equal((await salvar(1, { limpar:true })).statusCode, 404);
  const s = await salvar(1, G); assert.equal(s.statusCode, 200, s.data?.mensagem); assert.equal(s.data.recuperado, true);
  assert.deepEqual([b.dados.queima[0].excluido_em, b.dados.queima[0].motivo_exclusao, b.dados.queima[0].preco_gondola], [null, null, 5]);
  for (const n of [2, 3]) assert.equal((await salvar(n, G)).statusCode, 404);
 } finally { b.close(); }
});
test('busca por nome usa a função do banco, na loja de quem está logado', async () => {
 let pedido; const b = banco({ rpc:{ buscar_queima_nome_v176:x => { pedido = x; return [{ total:1, itens:[{ id:ID(1), descricao:'GEL BANHO' }] }]; } } });
 try { const r = await b.call('queima/cestao&codigo=gel%20banho'); assert.equal(r.statusCode, 200, r.data?.mensagem);
  assert.deepEqual(pedido, { p_loja_id:'151', p_texto:'gel banho' }); assert.equal(r.data.porNome, true); assert.equal(r.data.itens.length, 1); } finally { b.close(); }
});
test('funcionário: a consulta marca o que é do próprio Queima; falha na limpeza não impede a lista', async () => {
 let limpezas = 0; const b = banco({ perfil:'funcionario', tabelas:{ mapa_lancamentos:[], queima:[q(1, { origem_mapa:'Conferente' }), q(2), q(3, { responsavel_importacao_id:ADM }), q(4, { origem_mapa:'Conferente', responsavel_importacao_id:ID(9) })] },
  rpc:{ limpar_queima_v176:() => { limpezas++; return [{ message:'indisponível' }, 500]; } } });
 try { const r = await b.call('visualizacao/queima-consulta'); assert.equal(r.statusCode, 200, r.data?.mensagem); assert.ok(limpezas > 0);
  assert.deepEqual(Object.fromEntries(r.data.registros.map(x => [x.lote, x.meu])), { L1:true, L2:false, L3:true, L4:false }); } finally { b.close(); }
});
test('alterar um item não busca a lista inteira de novo', () => {
 const g = ler('public/assets/telas/generic.js'), clique = g.slice(g.indexOf("$('#gen-list').onclick="), g.indexOf("const form=$('#generic-form')"));
 assert.equal((clique.match(/renderRoute/g) || []).length, 1, 'só quando o relançamento não devolve o novo id');
 const v = ler('public/assets/visualizacao.js'); assert.doesNotMatch(v.slice(v.indexOf("$('#view-table').onclick")), /await loadQueima\(\);\}/);
});
