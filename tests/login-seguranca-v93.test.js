import { fonteApp } from './_fonte.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, scryptSync } from 'node:crypto';
import handler, { hashPin, ipDaRequisicao } from '../api/index.js';

const token = 'c'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex');
const uid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const IP = '203.0.113.7';
const app = fonteApp();
// hashPin exige 6–12 dígitos; o PIN legado de 4 dígitos é montado no mesmo formato scrypt.
const hashLegado = pin => { const salt = 'ab'.repeat(24); return `scrypt$${salt}$${scryptSync(pin, salt, 64).toString('hex')}`; };

function chamar(path, { method = 'POST', body = {}, auth = false } = {}) {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.data = JSON.parse(v); } };
  const headers = { host: 'test.local', 'x-forwarded-for': `${IP}, 10.0.0.1` };
  if (auth) headers.authorization = 'Bearer ' + token;
  return handler({ method, url: '/api' + path, headers, body }, res).then(() => res);
}

function banco({ usuario = {}, embed = true, embedRecusado = false, redeBloqueada = false, semTabelaLimite = false } = {}) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  const user = { id: uid, nome: 'Ana', nome_normalizado: 'ana', loja_id: '151', perfil: 'funcionario', ativo: true, tentativas: 0, bloqueado_ate: null, pin_hash: hashPin('123456'), ...usuario };
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), tabela = u.pathname.replace('/rest/v1/', ''), metodo = opt.method || 'GET';
    const body = opt.body ? JSON.parse(opt.body) : null; calls.push({ tabela, metodo, body, url: u.toString() });
    const resp = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });
    if (tabela === 'login_limite_ip' || tabela === 'rpc/registrar_falha_login_ip') {
      if (semTabelaLimite) return resp({ code: '42P01', message: 'relation "login_limite_ip" does not exist' }, 404);
      return tabela === 'login_limite_ip' ? resp(redeBloqueada ? [{ bloqueado_ate: new Date(Date.now() + 600000).toISOString() }] : []) : resp(null);
    }
    if (tabela === 'sessoes' && metodo === 'GET') {
      if (embedRecusado && u.searchParams.get('select').includes('usuarios'))
        return resp({ code: 'PGRST201', message: 'Could not embed because more than one relationship was found' }, 300 + 100);
      const s = { token_hash: tokenHash, usuario_id: uid, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true };
      const pediuEmbed = (u.searchParams.get('select') || '').includes('usuarios');
      return resp([embed && pediuEmbed ? { ...s, usuario: user } : s]);
    }
    if (tabela === 'usuarios' && metodo === 'GET') return resp(u.searchParams.get('nome_normalizado') === 'eq.ninguem' ? [] : [user]);
    return resp(metodo === 'GET' ? [] : null);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}

test('V93 item 5: sessão e usuário em UMA consulta (embed), sem segunda ida a usuarios', async () => {
  const b = banco(); try {
    const r = await chamar('/sessao', { method: 'GET', auth: true });
    assert.equal(r.statusCode, 200); assert.equal(r.data.usuario.nome, 'Ana');
    assert.match(b.calls.find(c => c.tabela === 'sessoes').url, /select=\*%2Cusuario%3Ausuarios%28\*%29/);
    assert.equal(b.calls.filter(c => c.tabela === 'usuarios' && c.metodo === 'GET').length, 0);
  } finally { b.restore(); }
});

test('V93 item 5: sem o embed, a API consulta o usuário como antes (compatível)', async () => {
  const b = banco({ embed: false }); try {
    const r = await chamar('/sessao', { method: 'GET', auth: true });
    assert.equal(r.statusCode, 200);
    assert.equal(b.calls.filter(c => c.tabela === 'usuarios' && c.metodo === 'GET').length, 1);
  } finally { b.restore(); }
});

test('V93 item 5: se o Supabase recusar o embed, a sessão continua válida (duas consultas)', async () => {
  const b = banco({ embedRecusado: true }); try {
    const r = await chamar('/sessao', { method: 'GET', auth: true });
    assert.equal(r.statusCode, 200); assert.equal(r.data.usuario.nome, 'Ana');
    assert.equal(b.calls.filter(c => c.tabela === 'sessoes' && c.metodo === 'GET').length, 2);
    assert.equal(b.calls.filter(c => c.tabela === 'usuarios' && c.metodo === 'GET').length, 1);
  } finally { b.restore(); }
});

test('V93 item 6: IP vem do x-forwarded-for e só o hash chega ao banco', async () => {
  assert.equal(ipDaRequisicao({ headers: { 'x-forwarded-for': `${IP}, 10.0.0.1` } }), IP);
  const b = banco(); try {
    const r = await chamar('/login', { body: { nome: 'Ana', pin: '999999' } });
    assert.equal(r.statusCode, 401); assert.equal(r.data.mensagem, 'Credenciais inválidas.');
    const falha = b.calls.find(c => c.tabela === 'rpc/registrar_falha_login_ip');
    assert.match(falha.body.p_ip_hash, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(b.calls).includes(IP), 'o IP em texto não pode ir ao banco');
  } finally { b.restore(); }
});

test('V93 item 6: rede bloqueada recebe 429 antes de consultar qualquer usuário', async () => {
  const b = banco({ redeBloqueada: true }); try {
    const r = await chamar('/login', { body: { nome: 'Ana', pin: '123456' } });
    assert.equal(r.statusCode, 429); assert.match(r.data.mensagem, /desta rede/);
    assert.equal(b.calls.filter(c => c.tabela === 'usuarios').length, 0);
  } finally { b.restore(); }
});

test('V93 item 6: sem a SQL 041 aplicada, o login continua funcionando', async () => {
  const b = banco({ semTabelaLimite: true }); try {
    assert.equal((await chamar('/login', { body: { nome: 'Ana', pin: '123456' } })).statusCode, 200);
    assert.equal((await chamar('/login', { body: { nome: 'Ana', pin: '000001' } })).statusCode, 401);
  } finally { b.restore(); }
});

test('V93 item 6: usuário inexistente e usuário bloqueado com PIN errado respondem igual (não revelam o nome)', async () => {
  const b1 = banco(); try {
    const r = await chamar('/login', { body: { nome: 'Ninguem', pin: '123456' } });
    assert.equal(r.statusCode, 401); assert.equal(r.data.mensagem, 'Credenciais inválidas.');
    assert.equal(b1.calls.filter(c => c.tabela === 'rpc/registrar_falha_login_ip').length, 1);
  } finally { b1.restore(); }
  const bloqueio = new Date(Date.now() + 600000).toISOString();
  const b2 = banco({ usuario: { bloqueado_ate: bloqueio } }); try {
    const errado = await chamar('/login', { body: { nome: 'Ana', pin: '999999' } });
    assert.equal(errado.statusCode, 401); assert.equal(errado.data.mensagem, 'Credenciais inválidas.');
    assert.equal(b2.calls.filter(c => c.tabela === 'usuarios' && c.metodo === 'PATCH').length, 0, 'bloqueado não acumula tentativas');
    const certo = await chamar('/login', { body: { nome: 'Ana', pin: '123456' } });
    assert.equal(certo.statusCode, 429); assert.match(certo.data.mensagem, /temporariamente bloqueado/);
  } finally { b2.restore(); }
});

test('V96: PIN legado de 4 dígitos entra sem marcar PIN provisório nem troca obrigatória', async () => {
  const b = banco({ usuario: { pin_hash: hashLegado('1234'), pin_inicial_pendente: true } }); try {
    const r = await chamar('/login', { body: { nome: 'Ana', pin: '1234' } });
    assert.equal(r.statusCode, 200);
    assert.equal('pinCurto' in r.data.usuario, false); assert.equal('pinInicialPendente' in r.data.usuario, false);
    const patch = b.calls.find(c => c.tabela === 'usuarios' && c.metodo === 'PATCH');
    assert.equal('pin_inicial_pendente' in patch.body, false);
    assert.equal(b.calls.some(c => c.tabela === 'auditoria' && c.body?.acao === 'login_pin_curto_troca_obrigatoria'), false);
  } finally { b.restore(); }
});

test('V96: PIN de 6+ dígitos não marca troca', async () => {
  const b = banco(); try {
    const r = await chamar('/login', { body: { nome: 'Ana', pin: '123456' } });
    assert.equal(r.statusCode, 200); assert.equal('pinCurto' in r.data.usuario, false);
    assert.equal('pin_inicial_pendente' in b.calls.find(c => c.tabela === 'usuarios' && c.metodo === 'PATCH').body, false);
  } finally { b.restore(); }
});

test('V96: no navegador, não existe mais o aviso de troca de PIN provisório', () => {
  assert.doesNotMatch(app, /first-pin-dialog|oferecerTrocaPinInicial|pin-inicial/);
});

test('V99: rota /conta/pin-inicial e coluna pin_inicial_pendente não são mais usadas pela API', () => {
  const api = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8') + readFileSync(new URL('../api/_lib/acesso.js', import.meta.url), 'utf8');
  assert.doesNotMatch(api, /pin-inicial|pin_inicial_pendente|alterarPinInicial/);
});

test('V93: SQL 041 guarda só hash, é atômica e acessível apenas pelo servidor', () => {
  const sql = readFileSync(new URL('../supabase/041_limite_login_ip_v93.sql', import.meta.url), 'utf8');
  assert.match(sql, /ip_hash text PRIMARY KEY CHECK \(ip_hash ~ '\^\[a-f0-9\]\{64\}\$'\)/);
  assert.match(sql, /ON CONFLICT \(ip_hash\) DO UPDATE/);
  assert.match(sql, /REVOKE ALL ON public\.login_limite_ip FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.registrar_falha_login_ip\(text,integer,integer,integer\) TO service_role/);
});
