import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import handler from '../api/index.js';

const token = 'cd'.repeat(32), tokenHash = createHash('sha256').update(token).digest('hex');
const FUNC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', OUTRO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

function banco(usuario, extra = () => null) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), t = u.pathname.replace('/rest/v1/', ''), m = opt.method || 'GET';
    const body = opt.body ? JSON.parse(opt.body) : null; calls.push({ t, m, q: Object.fromEntries(u.searchParams), body });
    const r = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: usuario.id, expira_em: new Date(Date.now() + 3600000).toISOString(),
      ultima_atividade: new Date().toISOString(), manter_conectado: true, usuario }]);
    const x = extra(t, m, u.searchParams, body); if (x !== null) return r(x);
    return r([]);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}
function chamar(method, path, body) {
  const res = { statusCode: 200, headers: {}, setHeader() {}, end(v) { this.data = JSON.parse(v); } };
  return handler({ method, url: '/api' + path, body, headers: { host: 't', authorization: 'Bearer ' + token, 'content-type': 'application/json' } }, res).then(() => res);
}
const bruno = { id: FUNC, nome: 'Bruno Souza', nome_normalizado: 'bruno souza', loja_id: '151', perfil: 'funcionario', ativo: true };
const reg = (id, mapa_nome, funcionario_id) => ({ id, loja_id: '151', tipo_mapa: 'funcionario', mapa_nome, funcionario_id, ean: '7891000000001',
  lote: 'L1', validade: '2027-01-10', quantidade: 1, mes_lancamento: '2026-12-01', produtos: { descricao: 'X', secao: 'MEDICAMENTOS', grupo: 'G' } });

test('V132: Visualização do funcionário traz também o que o administrador lançou no mapa dele (id do admin / nome com outra grafia)', async () => {
  const b = banco(bruno, (t, m, q) => {
    if (t === 'usuarios' && q.get('perfil') === 'eq.funcionario') return [{ id: FUNC }, { id: OUTRO }];
    if (t === 'mapa_lancamentos') return [
      reg('m1', 'Bruno Souza', FUNC),            // lançado pelo próprio funcionário
      reg('m2', 'bruno  souza ', ADMIN),         // lançado pelo administrador, nome digitado diferente
      reg('m3', 'Bruno Souza', null),            // legado sem id
      reg('m4', 'Bruno Souza', OUTRO),           // de OUTRO funcionário: não entra
      reg('m5', 'Carla', ADMIN)];                // mapa de outra pessoa: não entra
    return null;
  });
  try {
    const r = await chamar('GET', '/visualizacao/mapas');
    assert.equal(r.statusCode, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.registros.map(x => x.id), ['m1', 'm2', 'm3']);
    const q = b.calls.find(c => c.t === 'mapa_lancamentos').q;
    assert.equal(q.tipo_mapa, 'eq.funcionario'); assert.match(q.or, new RegExp(`funcionario_id\\.eq\\.${FUNC}`)); assert.match(q.or, /mapa_nome\.ilike\."Bruno\*Souza"/);
    assert.equal(q.mapa_nome, undefined, 'não busca mais só pelo nome exato');
  } finally { b.restore(); }
});

test('V132: administrador lançando no mapa do funcionário grava o nome do cadastro e o id do funcionário', async () => {
  const admin = { id: ADMIN, nome: 'Ana Admin', nome_normalizado: 'ana admin', loja_id: '151', perfil: 'admin', ativo: true };
  const b = banco(admin, (t, m, q) => {
    if (t === 'usuarios' && q.get('nome_normalizado') === 'eq.bruno souza') return [{ id: FUNC, nome: 'Bruno Souza', perfil: 'funcionario', ativo: true }];
    if (t === 'produtos') return [{ id: 'p1', ean: '7891000000001', secao: 'MEDICAMENTOS', grupo: 'G' }];
    if (t === 'rpc/gravar_lancamento') return { status: 'saved', id: 'd5555555-5555-4555-8555-555555555555' };
    return null;
  });
  try {
    const r = await chamar('POST', '/mapas', { mapa: 'bruno souza', ean: '7891000000001', lote: 'l1', validade: '2030-01-10', quantidade: 2, requestId: 'req-v132' });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data));
    assert.equal(b.calls.find(c => c.t === 'rpc/gravar_lancamento').body.p_mapa_nome, 'Bruno Souza');
    const patch = b.calls.find(c => c.t === 'mapa_lancamentos' && c.m === 'PATCH');
    assert.deepEqual(patch?.body, { funcionario_id: FUNC }); assert.equal(patch.q.id, 'eq.d5555555-5555-4555-8555-555555555555');
  } finally { b.restore(); }
});

test('V132: tela — Queima/mês não voltam sozinhos; busca livre em todos os meses, sem acento e por outro EAN do código', () => {
  const v = read('public/assets/visualizacao.js'), f = read('public/assets/filtros-persistentes.js');
  assert.match(v, /id="view-month" type="month" data-nao-restaurar/); assert.match(v, /id="view-all-months" type="checkbox" data-nao-restaurar/);
  assert.match(f, /hasAttribute\('data-nao-restaurar'\)/);
  assert.match(v, /normalize\('NFD'\)/); assert.match(v, /\(livre\|\|prefs\.mode==='validade'\|\|prefs\.allMonths/);
  assert.match(v, /request\('\/produtos\?q='/);
  const s = read('supabase/060_mapa_funcionario_dono_v132.sql');
  assert.match(s, /atual\.perfil IS DISTINCT FROM 'funcionario'/, 'não tira lançamento de outro funcionário');
});
