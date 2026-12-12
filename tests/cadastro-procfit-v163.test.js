import test from 'node:test';
import assert from 'node:assert/strict';
import { pedirCadastroProcfit, proximoCadastro, respostaCadastro } from '../api/_lib/cadastroProcfit.js';
import { conheceCadastro } from '../api/_lib/romaneios.js';

const ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
function banco({ fila = { id:ID, ean:'3401399373237', situacao:'pendente', tentativas:0 }, status = 200 } = {}){
 const before = globalThis.fetch, u = process.env.SUPABASE_URL, k = process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock';
 const chamadas = [];
 globalThis.fetch = async (url, opts = {}) => {
  const p = new URL(url), table = p.pathname.split('/rest/v1/')[1], method = opts.method || 'GET';
  const body = opts.body ? JSON.parse(opts.body) : null;
  chamadas.push({ table, method, body, q:p.searchParams, prefer:opts.headers?.Prefer || opts.headers?.prefer || '' });
  if (status !== 200) return new Response(JSON.stringify({ message:'relation "produto_cadastro_procfit" does not exist' }), { status, headers:{ 'content-type':'application/json' } });
  let data = [];
  if (table === 'produto_cadastro_procfit' && method === 'GET') data = fila ? [fila] : [];
  if (table === 'romaneio_itens' && method === 'PATCH') data = [{ id:'a' }, { id:'b' }];
  if (table === 'transf_itens' && method === 'PATCH') data = [{ id:'c' }];
  return new Response(JSON.stringify(data), { status:200, headers:{ 'content-type':'application/json' } });
 };
 return { chamadas, close(){ globalThis.fetch = before;
  if (u === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = u;
  if (k === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = k; } };
}

test('V163: só o Conector 9.3 ou mais novo recebe cadastrar_produto', () => {
 assert.equal(conheceCadastro('conector-romaneio-9.3'), true);
 assert.equal(conheceCadastro('conector-romaneio-10.0'), true);
 assert.equal(conheceCadastro('conector-romaneio-9.2'), false);
 assert.equal(conheceCadastro('conector-romaneio-8.59'), false);
 assert.equal(conheceCadastro(undefined), false);
});

test('V163: EAN sem cadastro entra na fila uma vez por loja; EAN inválido não entra', async () => {
 const b = banco();
 try {
  assert.equal(await pedirCadastroProcfit('151', '3401399373237', 'romaneio'), true);
  const post = b.chamadas.at(-1);
  assert.equal(post.table, 'produto_cadastro_procfit'); assert.equal(post.method, 'POST');
  assert.equal(post.q.get('on_conflict'), 'loja_id,ean');
  assert.deepEqual({ ...post.body }, { loja_id:'151', ean:'3401399373237', situacao:'pendente', origem:'romaneio' });
  assert.equal(await pedirCadastroProcfit('151', '1234567', 'romaneio'), false, 'código interno (7 dígitos) não é EAN');
  assert.equal(await pedirCadastroProcfit('151', 'L0001661386', 'romaneio'), false, 'etiqueta F1');
 } finally { b.close(); }
});

test('V163: sem a SQL 071 a fila fica quieta (não quebra a bipagem nem o PC)', async () => {
 const b = banco({ status:404 });
 try {
  assert.equal(await pedirCadastroProcfit('151', '3401399373237', 'romaneio'), false);
  assert.equal(await proximoCadastro('151'), null);
 } finally { b.close(); }
});

test('V163: próximo pendente (ou erro com menos de 3 tentativas, depois de 10 min)', async () => {
 const b = banco();
 try {
  const r = await proximoCadastro('151');
  assert.equal(r.ean, '3401399373237');
  const q = b.chamadas.at(-1).q;
  assert.equal(q.get('loja_id'), 'eq.151');
  assert.match(q.get('or'), /^\(situacao\.eq\.pendente,and\(situacao\.eq\.erro,tentativas\.lt\.3,atualizado_em\.lt\./);
 } finally { b.close(); }
});

test('V163: produto achado no Procfit vai ao cadastro e completa os itens já bipados', async () => {
 const b = banco();
 try {
  const r = await respostaCadastro('151', { id:ID, ean:'3401399373237',
   produto:{ codigo_interno:'090581', descricao:' ATODERM GEL BANHO 205G ', secao:'BELEZA', grupo:'DERMOCOSMETICOS' } });
  assert.equal(r.situacao, 'cadastrado'); assert.equal(r.codigo_interno, '90581'); assert.equal(r.itens, 3);
  const prod = b.chamadas.find(c => c.table === 'produtos');
  assert.equal(prod.method, 'POST'); assert.equal(prod.q.get('on_conflict'), 'ean');
  assert.equal(prod.body.codigo_interno, '90581'); assert.equal(prod.body.descricao, 'ATODERM GEL BANHO 205G');
  assert.equal(prod.body.secao, 'BELEZA'); assert.equal(prod.body.grupo, 'DERMOCOSMETICOS');
  assert.equal(prod.body.formula_especial, undefined, 'não mexe na Fórmula especial');
  const it = b.chamadas.find(c => c.table === 'romaneio_itens');
  assert.equal(it.q.get('codigo'), 'eq.3401399373237'); assert.equal(it.q.get('codigo_interno'), 'is.null');
  const fim = b.chamadas.filter(c => c.table === 'produto_cadastro_procfit' && c.method === 'PATCH').at(-1);
  assert.equal(fim.body.situacao, 'cadastrado');
 } finally { b.close(); }
});

test('V163: EAN que o Procfit não tem e erro de leitura', async () => {
 let b = banco();
 try {
  const r = await respostaCadastro('151', { id:ID, ean:'3401399373237', nao_encontrado:true });
  assert.equal(r.situacao, 'nao_encontrado');
  assert.ok(!b.chamadas.some(c => c.table === 'produtos'), 'nada cadastrado');
 } finally { b.close(); }
 b = banco();
 try {
  await respostaCadastro('151', { id:ID, ean:'3401399373237', erro:'Procfit travado' });
  const fim = b.chamadas.filter(c => c.table === 'produto_cadastro_procfit' && c.method === 'PATCH').at(-1);
  assert.equal(fim.body.situacao, 'erro'); assert.equal(fim.body.tentativas, 1);
 } finally { b.close(); }
 b = banco();
 try {
  await assert.rejects(respostaCadastro('151', { id:ID, ean:'7891234567895', nao_encontrado:true }), /não encontrada/);
  await assert.rejects(respostaCadastro('151', { id:ID, ean:'3401399373237', produto:{ codigo_interno:'', descricao:'X' } }), /código interno/);
 } finally { b.close(); }
});
