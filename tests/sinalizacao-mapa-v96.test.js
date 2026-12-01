import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import handler from '../api/index.js';

const token = 'e'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex');
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', FUNC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function chamar(path, method, body) {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.data = JSON.parse(v); } };
  return handler({ method, url: '/api' + path, headers: { host: 'test.local', authorization: 'Bearer ' + token }, body }, res).then(() => res);
}
function banco({ perfil = 'funcionario', pedido = null, finalizado = false, semTabela = false } = {}) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  const ator = { id: perfil === 'funcionario' ? FUNC : ADMIN, nome: 'Ator', nome_normalizado: 'ator', loja_id: '151', perfil, ativo: true };
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), t = u.pathname.replace('/rest/v1/', ''), m = opt.method || 'GET';
    const body = opt.body ? JSON.parse(opt.body) : null; calls.push({ t, m, body, q: Object.fromEntries(u.searchParams), prefer: opt.headers?.Prefer });
    const r = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: ator.id, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true, usuario: ator }]);
    if (t === 'mapa_finalizacao_pedidos' && semTabela) return r({ code: '42P01', message: 'relation does not exist' }, 404);
    if (t === 'usuarios') return r(u.searchParams.get('id') === `eq.${FUNC}` ? [{ id: FUNC, nome: 'Bruno' }] : []);
    if (t === 'rpc/resumo_ciclo_mapa_v91') return r([{ usuario_id: FUNC, nome: 'Bruno', lancamentos: 9, finalizado_em: finalizado ? '2026-12-01T14:00:00Z' : null }]);
    if (t === 'mapa_finalizacao_pedidos' && m === 'GET') return r(pedido ? [{ funcionario_id: FUNC, situacao: pedido, solicitado_em: '2026-12-01T12:00:00Z', respondido_em: null }] : []);
    if (t === 'mapa_finalizacao_pedidos' && m === 'POST') return r([{ ...body }]);
    if (t === 'mapa_fechamentos' && m === 'GET') return r(finalizado ? [{ finalizado_em: '2026-12-01T14:00:00Z' }] : []);
    if (t === 'mapa_fechamentos' && m === 'POST') return r([{ ...body, finalizado_em: '2026-12-01T15:00:00Z' }]);
    if (t === 'mapa_fechamentos' && m === 'DELETE') return r([{ funcionario_id: FUNC }]);
    return r(m === 'GET' ? [] : null);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}

test('V96: funcionário sinaliza o PRÓPRIO mapa (pedido pendente, upsert permite sinalizar de novo)', async () => {
  const b = banco(); try {
    const r = await chamar('/mapa-ciclo/sinalizar', 'POST', { confirmar: true });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data)); assert.equal(r.data.pedido_situacao, 'pendente');
    const p = b.calls.find(c => c.t === 'mapa_finalizacao_pedidos' && c.m === 'POST');
    assert.equal(p.body.funcionario_id, FUNC); assert.equal(p.body.situacao, 'pendente'); assert.equal(p.body.respondido_por, null);
    assert.match(p.prefer, /merge-duplicates/); assert.equal(p.q.on_conflict, 'loja_id,funcionario_id,ciclo_inicio');
    assert.equal(b.calls.filter(c => c.t === 'mapa_fechamentos' && c.m === 'POST').length, 0, 'sinalizar NÃO finaliza');
    assert.equal(b.calls.find(c => c.t === 'auditoria').body.acao, 'sinalizar_finalizacao_mapa');
  } finally { b.restore(); }
});

test('V96: sinalizar exige confirmação, é só do funcionário e não duplica um mapa já finalizado', async () => {
  let b = banco(); try { assert.equal((await chamar('/mapa-ciclo/sinalizar', 'POST', {})).statusCode, 422); } finally { b.restore(); }
  b = banco({ perfil: 'admin' }); try { assert.equal((await chamar('/mapa-ciclo/sinalizar', 'POST', { confirmar: true })).statusCode, 403); } finally { b.restore(); }
  b = banco({ perfil: 'gerente' }); try { assert.equal((await chamar('/mapa-ciclo/sinalizar', 'POST', { confirmar: true })).statusCode, 403); } finally { b.restore(); }
  b = banco({ finalizado: true }); try {
    const r = await chamar('/mapa-ciclo/sinalizar', 'POST', { confirmar: true });
    assert.equal(r.data.jaFinalizado, true); assert.equal(b.calls.filter(c => c.t === 'mapa_finalizacao_pedidos' && c.m === 'POST').length, 0);
  } finally { b.restore(); }
});

test('V96: funcionário não finaliza, não recusa e não retoma', async () => {
  const b = banco(); try {
    assert.equal((await chamar('/mapa-ciclo', 'POST', { funcionario_id: FUNC, confirmar: true })).statusCode, 403);
    assert.equal((await chamar('/mapa-ciclo/recusar', 'POST', { funcionario_id: FUNC })).statusCode, 403);
    assert.equal((await chamar('/mapa-ciclo', 'DELETE', { funcionario_id: FUNC })).statusCode, 403);
  } finally { b.restore(); }
});

test('V96: conferente ACEITA (finaliza + pedido aceito, auditado como aceite)', async () => {
  const b = banco({ perfil: 'admin', pedido: 'pendente' }); try {
    const r = await chamar('/mapa-ciclo', 'POST', { funcionario_id: FUNC, confirmar: true });
    assert.equal(r.statusCode, 200); assert.equal(r.data.aceitouPedido, true);
    assert.equal(b.calls.find(c => c.t === 'mapa_fechamentos' && c.m === 'POST').body.funcionario_id, FUNC);
    const patch = b.calls.find(c => c.t === 'mapa_finalizacao_pedidos' && c.m === 'PATCH');
    assert.equal(patch.body.situacao, 'aceito'); assert.equal(patch.body.respondido_por, ADMIN);
    assert.equal(b.calls.find(c => c.t === 'auditoria').body.dados.aceitou_pedido, true);
  } finally { b.restore(); }
});

test('V96: conferente RECUSA só pedido pendente; retomar limpa o pedido', async () => {
  let b = banco({ perfil: 'admin', pedido: 'pendente' }); try {
    const r = await chamar('/mapa-ciclo/recusar', 'POST', { funcionario_id: FUNC });
    assert.equal(r.data.recusado, true);
    assert.equal(b.calls.find(c => c.t === 'mapa_finalizacao_pedidos' && c.m === 'PATCH').body.situacao, 'recusado');
    assert.equal(b.calls.filter(c => c.t === 'mapa_fechamentos' && c.m === 'POST').length, 0);
    assert.equal(b.calls.find(c => c.t === 'auditoria').body.acao, 'recusar_finalizacao_mapa');
  } finally { b.restore(); }
  b = banco({ perfil: 'admin', pedido: null }); try {
    assert.equal((await chamar('/mapa-ciclo/recusar', 'POST', { funcionario_id: FUNC })).data.semPedidoPendente, true);
  } finally { b.restore(); }
  b = banco({ perfil: 'admin', pedido: 'aceito', finalizado: true }); try {
    await chamar('/mapa-ciclo', 'DELETE', { funcionario_id: FUNC });
    assert.ok(b.calls.some(c => c.t === 'mapa_finalizacao_pedidos' && c.m === 'DELETE' && c.q.funcionario_id === `eq.${FUNC}`));
  } finally { b.restore(); }
});

test('V96: consulta devolve a situação do pedido; sem a SQL 043 o ciclo continua funcionando', async () => {
  let b = banco({ perfil: 'admin', pedido: 'pendente' }); try {
    const r = await chamar('/mapa-ciclo', 'GET');
    assert.equal(r.data.funcionarios[0].pedido_situacao, 'pendente'); assert.equal(r.data.funcionarios[0].pedido_em, '2026-12-01T12:00:00Z');
  } finally { b.restore(); }
  b = banco({ perfil: 'admin', semTabela: true }); try {
    const r = await chamar('/mapa-ciclo', 'GET'); assert.equal(r.statusCode, 200); assert.equal(r.data.funcionarios[0].pedido_situacao, null);
    assert.equal((await chamar('/mapa-ciclo', 'POST', { funcionario_id: FUNC, confirmar: true })).statusCode, 200);
  } finally { b.restore(); }
});

test('V96: telas — quadro do funcionário em Lançamentos; Aceitar/Recusar no conferente; SQL 043 só servidor', () => {
  const lanc = readFileSync(new URL('../public/assets/telas/lancamentos.js', import.meta.url), 'utf8');
  const usu = readFileSync(new URL('../public/assets/telas/usuarios.js', import.meta.url), 'utf8');
  const sql = readFileSync(new URL('../supabase/043_pedido_finalizacao_mapa_v96.sql', import.meta.url), 'utf8');
  assert.match(lanc, /id="ciclo-sinalizar"/); assert.match(lanc, /Aguardando o conferente aceitar/); assert.match(lanc, /pediu revisão/);
  assert.match(usu, /botaoCiclo\('concluir',u\.id,'Aceitar'/); assert.match(usu, /botaoCiclo\('negar',u\.id,'Recusar'/);
  assert.match(usu, /mapa\(s\) aguardando seu aceite/);
  assert.match(sql, /CHECK \(situacao IN \('pendente','aceito','recusado'\)\)/);
  assert.match(sql, /REVOKE ALL ON public\.mapa_finalizacao_pedidos FROM PUBLIC, anon, authenticated/);
});
