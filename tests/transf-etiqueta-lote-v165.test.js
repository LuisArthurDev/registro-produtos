import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loteValidade, proximaTransf, transfAgente, gravarTransfItem } from '../api/_lib/transferencia.js';

const CONF = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ITEM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function banco(resp){
 const before = globalThis.fetch, u = process.env.SUPABASE_URL, k = process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock';
 const chamadas = [];
 globalThis.fetch = async (url, opts = {}) => {
  const p = new URL(url), table = p.pathname.split('/rest/v1/')[1], method = opts.method || 'GET';
  const ch = { table, method, body:opts.body ? JSON.parse(opts.body) : null, q:p.searchParams }; chamadas.push(ch);
  return new Response(JSON.stringify(resp(ch) ?? []), { status:200, headers:{ 'content-type':'application/json' } });
 };
 return { chamadas, close(){ globalThis.fetch = before;
  if (u === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = u;
  if (k === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = k; } };
}
const hoje = new Date(2026, 11, 12);

test('V165: lote e validade (MM/AAAA) — válidos, vencidos e inválidos', () => {
 assert.equal(loteValidade('', ''), null);
 assert.deepEqual(loteValidade('ab12-3', '12/2027', hoje), { lote:'AB12-3', validade:'12/2027' });
 assert.deepEqual(loteValidade('X1', '12/2026', hoje), { lote:'X1', validade:'12/2026' }, 'o mês atual ainda vale');
 assert.throws(() => loteValidade('X1', '11/2026', hoje), /vencida/);
 assert.throws(() => loteValidade('X1', '13/2027', hoje), /MM\/AAAA/);
 assert.throws(() => loteValidade('X1', '2027-12', hoje), /MM\/AAAA/);
 assert.throws(() => loteValidade('', '12/2027', hoje), /Lote/);
 assert.throws(() => loteValidade('X1', '', hoje), /Validade/);
});

test('V165: o PC recebe lote, validade e a loja; o item comum continua igual', () => {
 const c = { id:CONF, loja_id:'151', romaneio:'1', situacao:'aberta', recebimentos:[] };
 const r = proximaTransf(c, [{ id:ITEM, seq:1, situacao:'pendente', codigo:'7896382703300', lote:'AB1', validade:'12/2027', etiqueta_num:null, impressao:null }]);
 assert.equal(r.acao, 'transf_item'); assert.equal(r.transf.loja, '151');
 assert.deepEqual({ ...r.item }, { id:ITEM, seq:1, codigo:'7896382703300', codigo_interno:null, lote:'AB1', validade:'12/2027', etiqueta_num:null, impressao:null });
 const r2 = proximaTransf(c, [{ id:ITEM, seq:1, situacao:'pendente', codigo:'7896382703300' }]);
 assert.equal(r2.item.lote, undefined);
});

test('V165: etiqueta só para EAN (não para etiqueta L nem código interno)', async () => {
 const c = { id:CONF, situacao:'aberta' };
 await assert.rejects(gravarTransfItem('151', c, 'L0001678586', null, { lote:'A', validade:'12/2027' }), /só valem para EAN/);
 await assert.rejects(gravarTransfItem('151', c, '101686', null, { lote:'A', validade:'12/2027' }), /só valem para EAN/);
});

test('V165: EAN com lote e validade é gravado com eles', async () => {
 const b = banco(({ table, method }) => table === 'transf_itens' && method === 'POST' ? [{ id:ITEM }] : []);
 try {
  const r = await gravarTransfItem('151', { id:CONF, situacao:'aberta' }, '7896382703300', null, { lote:'AB1', validade:'12/2027' });
  assert.equal(r.com_etiqueta, true);
  const post = b.chamadas.find(x => x.table === 'transf_itens' && x.method === 'POST');
  assert.equal(post.body.lote, 'AB1'); assert.equal(post.body.validade, '12/2027');
 } finally { b.close(); }
});

test('V165: etapas da etiqueta — gravada, esperando confirmação, estado e impressa', async () => {
 const b = banco(({ table, method }) => {
  if (table === 'transf_conferencias') return [{ id:CONF, loja_id:'151', situacao:'aberta' }];
  if (table === 'transf_itens' && method === 'GET') return [{ situacao:'pendente', impressao:'confirmada' }];
  return [];
 });
 try {
  const ag = body => transfAgente('151', '/agente/romaneios/transf', { id:CONF, item_id:ITEM, ...body });
  await ag({ etapa:'etiqueta_gravada', etiqueta_num:'871951' });
  await ag({ etapa:'imprimir', etiqueta_num:'871951', impressora:'BALCAO (EPSON L6490 Series)' });
  const est = await ag({ etapa:'impressao_estado' });
  assert.equal(est.impressao, 'confirmada');
  await ag({ etapa:'impresso' });
  const patches = b.chamadas.filter(x => x.table === 'transf_itens' && x.method === 'PATCH');
  assert.equal(patches[0].body.etiqueta_num, '871951');
  assert.equal(patches[1].body.impressao, 'aguardando'); assert.equal(patches[1].body.impressora, 'BALCAO (EPSON L6490 Series)');
  assert.equal(patches[2].body.impressao, 'impressa');
  assert.ok(patches.every(p => p.q.get('situacao') === 'eq.pendente'));
 } finally { b.close(); }
});

test('V165: tela — modal de lote/validade, botão Imprimir Etiqueta LV e confirmação da impressão', () => {
 const tela = readFileSync(new URL('../public/assets/telas/transferencia.js', import.meta.url), 'utf8');
 assert.match(tela, /if \(EAN_RE\.test\(codigo\) && temEtiquetaL\(dados\?\.ativa\)\)/);
 assert.match(tela, /id="tr-etq-btn"[^>]*>Imprimir Etiqueta LV</);
 assert.match(tela, /request\('\/romaneios\/transf\/impressao'/);
 assert.match(tela, /envio cancelado \(sem etiqueta\)/);
 const sql = readFileSync(new URL('../supabase/072_transf_etiqueta_lote_v165.sql', import.meta.url), 'utf8');
 assert.match(sql, /ADD COLUMN IF NOT EXISTS etiqueta_num/);
});
