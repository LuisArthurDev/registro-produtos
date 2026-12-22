// V172 — Retiradas sem Conector: importar com produtos, conferir, finalizar, TXT; e a aba Imprimir Retirada (malotes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { banco } from './_banco.js';
import { diferencas, itemDaLista, lerCodigo } from '../api/_lib/romaneios.js';
import { montarRomaneios, validadeImportada } from '../public/assets/romaneio-importacao.js';
import { gerarTxtRomaneio } from '../public/assets/romaneio-txt.js';
import { compararLista } from '../public/assets/telas/romaneios.js';
import { folhaRetirada, lerMalote, lerRomaneio } from '../public/assets/telas/retirada.js';
const raiz = new URL('../', import.meta.url), ler = p => readFileSync(new URL(p, raiz), 'utf8');
const H = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PRODUTOS = [{ id:'p1', ean:'7891000000017', codigo_interno:'078724', descricao:'SABONETE' }, { id:'p2', ean:'7891000000024', codigo_interno:'90581', descricao:'ATODERM' },
 { id:'p3', ean:'7891000000031', codigo_interno:'555', descricao:'OUTRO' }];
const LISTA = [{ codigo_interno:'78724', descricao:'SABONETE', validade:'2027-03-31', quantidade:2 }, { codigo_interno:'90581', descricao:'ATODERM', quantidade:1 }];

test('planilhas de romaneio: ODS com romaneio mesclado e XLS com filial e data do Excel', () => {
 const o = montarRomaneios([['Produto','Produto','Quantidade','Romaneio'],['96199','RIMEL','1','22728627'],['97045','BICO','2',''],['97045','BICO','1',''],['8144','FELDENE','2','22728612'],['x','sem codigo','1','']]);
 assert.equal(o.temValidade, false); assert.equal(o.avisos.length, 1);
 assert.deepEqual(o.romaneios.map(r => [r.romaneio, r.itens.map(i => [i.codigo_interno, i.quantidade])]), [['22728627', [['96199', 1], ['97045', 3]]], ['22728612', [['8144', 2]]]]);
 const x = montarRomaneios([['Filial','Código','Descriçao','Validade','Qntd','Curva','Destino ','Romaneio'],[151,74747,'CETAPHIL',46477,2,'D',21,22966802]]);
 assert.equal(x.romaneios[0].filial, '151'); assert.equal(x.romaneios[0].itens[0].validade, '2027-03-31');
 assert.equal(validadeImportada('03/2027'), '2027-03-31'); assert.equal(validadeImportada('31/02/2027'), null);
});
test('planilha só com os números dos romaneios é recusada na tela e no servidor', async () => {
 assert.throws(() => montarRomaneios([['Registro','Romaneio','Destino'],['','22627611','805']]), /só tem os números dos romaneios/);
 const b = banco(); try {
  const r = await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'10', itens:[] }, { romaneio:'11', itens:LISTA }, { romaneio:'12', filial:'152', itens:LISTA }] });
  assert.equal(r.data.criados, 1); assert.deepEqual(r.data.ignorados.map(x => x.romaneio), ['10','12']);
  assert.deepEqual(b.dados.romaneio_conferencias.map(c => c.romaneio), ['11']);
 } finally { b.close(); }
});

test('fluxo completo: importar → conferir → finalizar com diferença → reabrir → finalizar certo', async () => {
 const b = banco({ tabelas:{ produtos:structuredClone(PRODUTOS) } }); try {
  await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'11', itens:LISTA }, { romaneio:'12', itens:LISTA }] });
  // Mesma importação: a ordem depende do milissegundo de gravação; aqui interessa só o conteúdo.
  const pend = (await b.call('romaneios')).data.pendentes.sort((x, y) => x.romaneio.localeCompare(y.romaneio));
  assert.deepEqual(pend.map(p => [p.romaneio, p.importado_itens, p.importado_unidades]), [['11', 2, 3], ['12', 2, 3]]);
  const id = pend[0].id;
  for (const p of pend) assert.equal((await b.call('romaneios/abrir', 'POST', { conferencia_id:p.id })).statusCode, 200, 'dois em conferência ao mesmo tempo');
  assert.deepEqual([...new Set(b.dados.romaneio_conferencias.map(c => c.situacao))], ['fila']);
  assert.equal((await b.call('romaneios/finalizar', 'POST', { conferencia_id:id })).statusCode, 422, 'sem itens não finaliza');
  const item = (codigo, extra = {}) => b.call('romaneios/itens', 'POST', { conferencia_id:id, codigo, quantidade:1, ...extra });
  const i1 = await item('7891000000017', { lote:'AB1' });
  assert.equal(i1.data.item.validade, '2027-03-31', 'sem validade digitada vale a da planilha'); assert.equal(i1.data.item.codigo_interno, '78724');
  await item('90581', { lote:'C2', validade:'2028-01-31' });
  assert.equal((await item('555')).statusCode, 422, 'código interno digitado fora da lista');
  assert.equal((await item('7891000000017', { validade:'2027-02-31' })).statusCode, 422);
  assert.equal((await item('L0001661386')).statusCode, 422, 'etiqueta L não é aceita');
  const f1 = await b.call('romaneios/finalizar', 'POST', { conferencia_id:id });
  assert.equal(f1.data.conferencia.situacao, 'divergencia'); assert.deepEqual(f1.data.diferencas.map(d => [d.produto, d.qtde, d.conf]), [['78724', 2, 1]]);
  assert.equal((await item('7891000000017')).statusCode, 409, 'finalizado não recebe item');
  await b.call('romaneios/reabrir', 'POST', { conferencia_id:id });
  const extra = await item('7891000000031'), certo = await item('7891000000017', { lote:'ab1' });
  assert.equal(extra.statusCode, 200, 'EAN fora da lista entra (aparece como fora da lista)'); assert.equal(certo.statusCode, 200);
  assert.equal((await b.call('romaneios/itens', 'DELETE', { id:extra.data.item.id })).statusCode, 200);
  const f2 = await b.call('romaneios/finalizar', 'POST', { conferencia_id:id });
  assert.equal(f2.data.conferencia.situacao, 'finalizada'); assert.equal(f2.data.itens.length, 3);
  const g = (await b.call('romaneios')).data;
  assert.deepEqual([g.pendentes.length, g.andamento.length, g.feitos.length, g.feitos[0].unidades], [0, 1, 1, 3]);
  assert.equal(g.andamento[0].importado[0].eans[0], '7891000000017', 'EAN achado mesmo com zeros à esquerda no código');
 } finally { b.close(); }
});
test('cancelar conferência devolve aos pendentes com a lista; excluir pendente e limpar finalizados', async () => {
 const b = banco(); try {
  await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'11', itens:LISTA }] });
  let p = (await b.call('romaneios')).data.pendentes[0];
  await b.call('romaneios/abrir', 'POST', { conferencia_id:p.id });
  assert.match((await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'11', itens:LISTA }] })).data.ignorados[0].motivo, /em conferência/);
  await b.call('romaneios/cancelar', 'POST', { conferencia_id:p.id });
  p = (await b.call('romaneios')).data.pendentes[0]; assert.equal(p.importado_itens, 2);
  await b.call('romaneios/cancelar', 'POST', { conferencia_id:p.id });
  assert.equal((await b.call('romaneios')).data.pendentes.length, 0);
 } finally { b.close(); }
 const v = banco({ tabelas:{ romaneio_conferencias:[{ id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc', loja_id:'151', romaneio:'9', situacao:'pendente', importado:null, limpo_em:null, criado_em:'2026-01-01' }] } });
 try { assert.match((await v.call('romaneios/abrir', 'POST', { conferencia_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc' })).data.mensagem, /sem produtos/); } finally { v.close(); }
});
test('vários bipes ao mesmo tempo no mesmo romaneio: todos gravados, sem número repetido', async () => {
 const b = banco({ tabelas:{ produtos:structuredClone(PRODUTOS) } }); try {
  await b.call('romaneios/importar', 'POST', { romaneios:[{ romaneio:'11', itens:LISTA }] });
  const id = b.dados.romaneio_conferencias[0].id; await b.call('romaneios/abrir', 'POST', { conferencia_id:id });
  const r = await Promise.all(Array.from({ length:5 }, () => b.call('romaneios/itens', 'POST', { conferencia_id:id, codigo:'7891000000017', quantidade:1 })));
  assert.ok(r.every(x => x.statusCode === 200)); assert.deepEqual(b.dados.romaneio_itens.map(i => i.seq).sort(), [1, 2, 3, 4, 5]);
 } finally { b.close(); }
});
test('acesso: gerente usa; funcionário não; rotas do Conector não existem mais', async () => {
 for (const [perfil, status] of [['admin', 200], ['gerente', 200], ['funcionario', 403]]){ const b = banco({ perfil }); try { assert.equal((await b.call('romaneios')).statusCode, status, perfil); } finally { b.close(); } }
 const b = banco(); try { for (const r of ['romaneios/notas','romaneios/login','romaneios/transferencia','agente/romaneios/proximo']) assert.ok((await b.call(r)).statusCode >= 400, r); } finally { b.close(); }
});
test('comparação da lista, código e produto pela descrição', () => {
 assert.deepEqual(diferencas(LISTA, [{ codigo:'1', codigo_interno:'78724', quantidade:2 }, { codigo:'7891000000031', quantidade:1 }]).map(d => [d.produto, d.qtde, d.conf]), [['90581', 1, 0], ['7891000000031', 0, 1]]);
 assert.deepEqual(compararLista([...LISTA, LISTA[1]], [{ codigo:'x', codigo_interno:'090581', quantidade:2 }]).map(x => [x.codigo, x.quantidade, x.bipado]), [['78724', 2, 0], ['90581', 2, 2]]);
 assert.equal(itemDaLista([{ codigo_interno:'999', descricao:'atoderm ' }], LISTA).codigo_interno, '90581');
 assert.equal(lerCodigo('90581').interno, true); assert.throws(() => lerCodigo('L0001661386'), /Código inválido/);
});

test('TXT do romaneio: colunas pedidas, TAB, CRLF, Windows-1252 e soma do mesmo produto + lote + validade', () => {
 const t = gerarTxtRomaneio('22966802', [{ codigo:'07891000000017', lote:'ab1', validade:'2027-03-31', quantidade:1 }, { codigo:'90581', lote:'LÇ2', validade:null, quantidade:4 },
  { codigo:'07891000000017', lote:'AB1', validade:'2027-03-31', quantidade:2 }, { modo:'F1', codigo:'L0001661386', codigo_interno:null, quantidade:1 }]);
 assert.equal(new TextDecoder('windows-1252').decode(t.bytes), 'EAN/Produto\tLote\tValidade\tQtd\r\n07891000000017\tab1\t31/03/2027\t3\r\n90581\tLÇ2\t\t4\r\n');
 assert.equal(t.bytes[0], 69, 'sem BOM'); assert.ok(t.bytes.includes(0xC7), 'Ç em 1 byte');
 assert.deepEqual([t.total, t.semLote, t.semValidade, t.fora.length], [2, 0, 1, 1]); assert.equal(t.nome, 'ROMANEIO_22966802_2ITENS.txt');
 assert.equal(gerarTxtRomaneio('1', []).bytes, null);
});

test('malote exige cor, lacre e destino; romaneio exige destino e volumes', () => {
 const m = lerMalote({ cor:' Azul ', lacre:'X10', destino:'Loja 2010' }, []); assert.deepEqual(m, { cor:'Azul', lacre:'X10', destino:'Loja 2010' });
 for (const [campo, erro] of [['cor', /cor/], ['lacre', /lacre/], ['destino', /destino/]]) assert.throws(() => lerMalote({ ...m, [campo]:' ' }, []), erro);
 assert.throws(() => lerMalote({ ...m, lacre:'x10' }, [m]), /Já existe/);
 const r = lerRomaneio({ romaneio:'22966802', destino:'805', volumes:'3' }, []); assert.equal(r.volumes, 3);
 assert.throws(() => lerRomaneio({ ...r, romaneio:'12a' }, []), /só números/); assert.throws(() => lerRomaneio({ ...r, volumes:'0' }, []), /Volumes/);
 assert.throws(() => lerRomaneio({ ...r, destino:'' }, []), /destino/); assert.throws(() => lerRomaneio(r, [r]), /já está/);
});
test('romaneios e malotes saem em folhas separadas, 2 vias e texto escapado', () => {
 const ctx = { loja:'151', data:'22/12/2026', H }, n = (h, t) => h.split(t).length - 1;
 const mal = folhaRetirada('malotes', [{ cor:'Azul', lacre:'<9001>', destino:'Loja 2010' }, { cor:'Rosa', lacre:'7', destino:'805' }], ctx);
 for (const t of ['>Azul<','>&lt;9001><','>Loja 2010<','>COR DO MALOTE<','>LACRE<','>DESTINO<','TOTAL DE MALOTES:</th><th>2<','Assinatura do Motorista']) assert.equal(n(mal, t), 2, t);
 assert.equal(n(mal, '<9001>'), 0); assert.equal(n(mal, '<td>&nbsp;</td>'), 2 * (10 - 2)); assert.equal(n(mal, 'Produto'), 0);
 assert.equal(n(mal, '<div class="ret-meia">'), 1, 'poucos malotes: 2 vias numa folha só');
 const muitos = folhaRetirada('malotes', Array.from({ length:11 }, (_, i) => ({ cor:'Azul', lacre:String(i), destino:'1' })), ctx);
 assert.equal(n(muitos, '<div class="ret-meia">'), 0, 'não cabe em meia folha: uma folha por via');
 const rom = folhaRetirada('romaneios', [{ romaneio:'22966802', destino:'2010', volumes:4 }, { romaneio:'3', destino:'893', volumes:1 }], ctx);
 for (const t of ['>22966802<','>893<','TOTAL DE VOLUMES:</th><th>5<','Responsável pela Liberação']) assert.equal(n(rom, t), 2, t);
 assert.doesNotMatch(rom.replace(/<style>[\s\S]*?<\/style>/, ''), /LACRE|MALOTE/);
});

test('nada do Conector nem da Conferência ficou no site ou na API', () => {
 for (const p of ['conector','public/conector','api/_lib/transferencia.js','public/assets/telas/transferencia.js','public/assets/telas/configuracoes.js']) assert.ok(!existsSync(new URL(p, raiz)), p);
 const app = ler('public/assets/app.js');
 assert.match(app, /\['imprimir-retirada','truck','Imprimir Retirada'\]/); assert.match(app, /isGerente\(\)\?'romaneios'/);
 const arquivos = ['public/index.html','public/lancamentos.html','api/index.js','public/assets/app.js', ...['api/_lib','public/assets','public/assets/telas'].flatMap(d => readdirSync(new URL(d, raiz)).filter(f => /\.(js|css)$/.test(f)).map(f => `${d}/${f}`))];
 for (const p of arquivos) assert.doesNotMatch(ler(p), /conector|conf-transferencia|romaneio_agentes|x-agente-token/i, p);
});
test('V102: nenhum arquivo solto em api/ tem o nome de uma rota chamada pela tela', () => {
 const soltos = readdirSync(new URL('api/', raiz)).filter(f => f.endsWith('.js') && f !== 'index.js').map(f => f.slice(0, -3));
 const telas = readdirSync(new URL('public/assets/telas/', raiz)).map(f => ler('public/assets/telas/' + f)).join('\n') + ler('public/assets/app.js');
 for (const nome of soltos) assert.doesNotMatch(telas, new RegExp(`request\\(['\`]/${nome}['\`?]`), nome);
});
