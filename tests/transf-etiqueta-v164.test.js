import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transfAgente, gravarTransfItem } from '../api/_lib/transferencia.js';
import { contagemTransf } from '../public/assets/telas/transferencia.js';

const CONF = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ITEM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function banco(resp){
 const before = globalThis.fetch, u = process.env.SUPABASE_URL, k = process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock';
 const chamadas = [];
 globalThis.fetch = async (url, opts = {}) => {
  const p = new URL(url), table = p.pathname.split('/rest/v1/')[1], method = opts.method || 'GET';
  const body = opts.body ? JSON.parse(opts.body) : null;
  const ch = { table, method, body, q:p.searchParams }; chamadas.push(ch);
  const data = resp(ch) ?? [];
  return new Response(JSON.stringify(data), { status:200, headers:{ 'content-type':'application/json' } });
 };
 return { chamadas, close(){ globalThis.fetch = before;
  if (u === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = u;
  if (k === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = k; } };
}

test('V164: etiqueta L lançada com o produto lido pelo PC passa a contar no produto (todas as bipagens dela)', async () => {
 const b = banco(({ table, method, q }) => {
  if (table === 'transf_conferencias') return [{ id:CONF, loja_id:'151', situacao:'aberta' }];
  if (table === 'transf_itens' && method === 'PATCH' && q.get('id')) return [{ id:ITEM, codigo:'L0001678586', situacao:'lancado' }];
  if (table === 'produtos') return [{ codigo_interno:'0101686', descricao:'EXTENSOR' }];
  return [];
 });
 try {
  const r = await transfAgente('151', '/agente/romaneios/transf', { etapa:'item', id:CONF, item_id:ITEM, sucesso:true, codigo_interno:'101686' });
  assert.equal(r.codigo_interno, '101686');
  const todas = b.chamadas.find(c => c.table === 'transf_itens' && c.method === 'PATCH' && c.q.get('codigo'));
  assert.equal(todas.q.get('codigo'), 'eq.L0001678586');
  assert.equal(todas.q.get('codigo_interno'), 'is.null');
  assert.deepEqual({ ...todas.body }, { codigo_interno:'101686', descricao:'EXTENSOR' });
 } finally { b.close(); }
});

test('V164: EAN comum não muda o código interno pelo PC', async () => {
 const b = banco(({ table, method, q }) => {
  if (table === 'transf_conferencias') return [{ id:CONF, loja_id:'151', situacao:'aberta' }];
  if (table === 'transf_itens' && method === 'PATCH' && q.get('id')) return [{ id:ITEM, codigo:'7896382703300', situacao:'lancado' }];
  return [];
 });
 try {
  const r = await transfAgente('151', '/agente/romaneios/transf', { etapa:'item', id:CONF, item_id:ITEM, sucesso:true, codigo_interno:'999' });
  assert.equal(r.codigo_interno, undefined);
  assert.equal(b.chamadas.filter(c => c.table === 'transf_itens' && c.method === 'PATCH').length, 1);
 } finally { b.close(); }
});

test('V164: a mesma etiqueta bipada de novo já entra com o produto', async () => {
 const b = banco(({ table, method, q }) => {
  if (table === 'transf_itens' && method === 'GET' && q.get('codigo')) return [{ codigo_interno:'101686', descricao:'EXTENSOR' }];
  if (table === 'transf_itens' && method === 'GET') return [{ seq:3 }];
  if (table === 'transf_itens' && method === 'POST') return [{ id:ITEM, seq:4 }];
  return [];
 });
 try {
  const r = await gravarTransfItem('151', { id:CONF, situacao:'aberta', esperado:[{ produto:'101686', qtde:2 }] }, 'l0001678586', null);
  assert.equal(r.etiqueta, true); assert.equal(r.na_lista, true);
  const post = b.chamadas.find(c => c.table === 'transf_itens' && c.method === 'POST');
  assert.equal(post.body.codigo, 'L0001678586'); assert.equal(post.body.codigo_interno, '101686');
 } finally { b.close(); }
});

test('V164: etiqueta com produto conta no X/Y da tela', () => {
 const lista = contagemTransf([{ produto:'101686', qtde:1 }], [{ codigo:'L0001678586', codigo_interno:'101686', situacao:'lancado' }]);
 assert.equal(lista[0].bipado, 1);
});

test('V164: leitor no campo — o código sai do campo no ENTER e vai numa fila (sem desligar o botão)', () => {
 const tela = readFileSync(new URL('../public/assets/telas/transferencia.js', import.meta.url), 'utf8');
 assert.match(tela, /campo\.value = '';\s*if \(!codigo\) return;/); assert.match(tela, /filaBipes\.push\(\{ confId:c\.id, codigo \}\); void enviarFilaBipes\(\);/);
 assert.match(tela, /async function enviarFilaBipes\(\)/);
 const ligar = tela.slice(tela.indexOf('function ligarItem'), tela.indexOf('function desenharHistorico'));
 assert.doesNotMatch(ligar, /b\.disabled = true/);
});
