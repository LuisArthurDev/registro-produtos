import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import handler, { LIMITE_LOTE_CONFERENCIA } from '../api/index.js';
import { fonteApp } from './_fonte.js';

const token = 'f1'.repeat(32), tokenHash = createHash('sha256').update(token).digest('hex');
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const id = n => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const app = fonteApp();

function chamar(body, perfil = 'admin') {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.data = JSON.parse(v); } };
  return handler({ method: 'POST', url: '/api/queima/conferir-mapas/lote', headers: { host: 't', authorization: 'Bearer ' + token }, body }, res).then(() => res);
}
function banco({ perfil = 'admin', falhaEm = null } = {}) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  globalThis.fetch = async (url, opt = {}) => {
    const t = new URL(url).pathname.replace('/rest/v1/', ''), body = opt.body ? JSON.parse(opt.body) : null; calls.push({ t, body });
    const r = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: ADMIN, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true, usuario: { id: ADMIN, nome: 'C', loja_id: '151', perfil, ativo: true } }]);
    if (t === 'rpc/vincular_queima_mapa_v76') {
      if (body.p_queima_id === falhaEm) return r({ code: '23514', message: 'Registros alterados ou não compatíveis' }, 400);
      return r({ vinculado: true, outros_mapas_arquivados: body.p_excluir_outros ? 2 : 0 });
    }
    return r(null);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}

test('V96: aplica várias escolhas de uma vez com a mesma função do banco (mantém um, arquiva os outros)', async () => {
  const b = banco(); try {
    const r = await chamar({ confirmacao: true, itens: [{ queima_id: id(1), mapa_id: id(11), excluir_outros: true }, { queima_id: id(2), mapa_id: id(12), excluir_outros: false }] });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.resultado, { vinculados: 2, arquivados: 2, falhas: [] });
    const rpcs = b.calls.filter(c => c.t === 'rpc/vincular_queima_mapa_v76');
    assert.equal(rpcs.length, 2); assert.equal(rpcs[0].body.p_mapa_id, id(11)); assert.equal(rpcs[0].body.p_excluir_outros, true); assert.equal(rpcs[1].body.p_excluir_outros, false);
    assert.equal(b.calls.find(c => c.t === 'auditoria').body.acao, 'vincular_queima_mapa_lote_v96');
  } finally { b.restore(); }
});

test('V96: um item com falha não interrompe os demais', async () => {
  const b = banco({ falhaEm: id(2) }); try {
    const r = await chamar({ confirmacao: true, itens: [1, 2, 3].map(n => ({ queima_id: id(n), mapa_id: id(10 + n), excluir_outros: true })) });
    assert.equal(r.data.resultado.vinculados, 2); assert.equal(r.data.resultado.falhas.length, 1); assert.equal(r.data.resultado.falhas[0].queima_id, id(2));
  } finally { b.restore(); }
});

test('V96: lote exige confirmação, admin, ids válidos, sem repetição e no máximo 40 itens', async () => {
  const it = n => ({ queima_id: id(n), mapa_id: id(100 + n) });
  let b = banco(); try {
    assert.equal((await chamar({ itens: [it(1)] })).statusCode, 422);
    assert.equal((await chamar({ confirmacao: true, itens: [{ queima_id: 'x', mapa_id: id(1) }] })).statusCode, 422);
    assert.equal((await chamar({ confirmacao: true, itens: [it(1), it(1)] })).statusCode, 422);
    assert.equal((await chamar({ confirmacao: true, itens: Array.from({ length: LIMITE_LOTE_CONFERENCIA + 1 }, (_, i) => it(i + 1)) })).statusCode, 422);
    assert.equal(b.calls.filter(c => c.t === 'rpc/vincular_queima_mapa_v76').length, 0);
  } finally { b.restore(); }
  b = banco({ perfil: 'funcionario' }); try { assert.equal((await chamar({ confirmacao: true, itens: [it(1)] })).statusCode, 403); } finally { b.restore(); }
});

test('V96: modal com cartões, seleção entre páginas, aplicar em lote e lista fora da paginação automática', () => {
  assert.doesNotMatch(app, /id="queima-mapa-lista" class="table-wrap"/, 'a lista não é .table-wrap (evita a 2ª paginação automática)');
  assert.match(app, /const escolhas=new Map\(\); \/\/ queima_id -> mapa_id que FICA/);
  assert.match(app, /request\('\/queima\/conferir-mapas\/lote',\{method:'POST',body:\{itens:parte,confirmacao:true\}/);
  assert.match(app, /excluir_outros:porId\.get\(queima_id\)\.length>1/);
  assert.match(app, /Será arquivado/); assert.match(app, /Não mexer agora/);
  assert.match(app, /id="queima-mapa-sel-unicos"/); assert.match(app, /id="queima-mapa-filtro"/);
});

test('V96: a consulta da conferência traz a data de cada lançamento de mapa (para manter o mais recente)', async () => {
  const original = globalThis.fetch, calls = [];
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), t = u.pathname.replace('/rest/v1/', ''); calls.push({ t, q: Object.fromEntries(u.searchParams) });
    const r = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: ADMIN, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true, usuario: { id: ADMIN, nome: 'C', loja_id: '151', perfil: 'admin', ativo: true } }]);
    if (t === 'rpc/conferir_queima_mapa_v76') return r({ total: 2, itens: [{ queima_id: id(1), mapa_id: id(11) }, { queima_id: id(1), mapa_id: id(12) }] });
    if (t === 'mapa_lancamentos') return r([{ id: id(11), criado_em: '2026-11-02T10:00:00Z' }, { id: id(12), criado_em: '2026-11-20T10:00:00Z' }]);
    return r(null);
  };
  try {
    const res = { statusCode: 200, headers: {}, setHeader() {}, end(v) { this.data = JSON.parse(v); } };
    await handler({ method: 'GET', url: '/api/queima/conferir-mapas', headers: { host: 't', authorization: 'Bearer ' + token } }, res);
    assert.equal(res.statusCode, 200, JSON.stringify(res.data));
    assert.deepEqual(res.data.resultado.itens.map(i => i.mapa_criado_em), ['2026-11-02T10:00:00Z', '2026-11-20T10:00:00Z']);
    const q = calls.find(c => c.t === 'mapa_lancamentos').q;
    assert.equal(q.loja_id, 'eq.151'); assert.match(q.id, /^in\.\(/); assert.equal(q.select, 'id,criado_em');
  } finally { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; }
});

test('V96: "Conferir automaticamente" mantém o lançamento mais recente, mesmo funcionário ou não', () => {
  assert.match(app, /id="queima-mapa-auto"[^>]*>Conferir automaticamente</);
  assert.match(app, /const maisRecente=g=>\{const op=g\.filter\(selecionavel\)/);
  assert.match(app, /sort\(\(a,b\)=>String\(b\.mapa_criado_em\|\|''\)\.localeCompare\(String\(a\.mapa_criado_em\|\|''\)\)/);
  assert.match(app, /await aplicarEscolhas\(\{confirmar:false\}\)/);
  assert.match(app, /Se cancelar, a seleção fica marcada para você revisar/);
});