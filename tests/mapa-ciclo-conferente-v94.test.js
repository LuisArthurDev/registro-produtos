import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import handler from '../api/index.js';
import { fonteApp } from './_fonte.js';

const token = 'd'.repeat(64), tokenHash = createHash('sha256').update(token).digest('hex');
const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', FUNC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', OUTRA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const app = fonteApp();
const usuariosTela = readFileSync(new URL('../public/assets/telas/usuarios.js', import.meta.url), 'utf8');
const lancamentosTela = readFileSync(new URL('../public/assets/telas/lancamentos.js', import.meta.url), 'utf8');

function chamar(method, body) {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(v) { this.data = JSON.parse(v); } };
  return handler({ method, url: '/api/mapa-ciclo', headers: { host: 'test.local', authorization: 'Bearer ' + token }, body }, res).then(() => res);
}
function banco({ perfil = 'admin', jaFinalizado = false, removidos = 1 } = {}) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  const ator = { id: ADMIN, nome: 'Conferente', nome_normalizado: 'conferente', loja_id: '151', perfil, ativo: true };
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), tabela = u.pathname.replace('/rest/v1/', ''), metodo = opt.method || 'GET';
    const body = opt.body ? JSON.parse(opt.body) : null; calls.push({ tabela, metodo, body, q: Object.fromEntries(u.searchParams) });
    const r = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (tabela === 'sessoes' && metodo === 'GET') return r([{ token_hash: tokenHash, usuario_id: ADMIN, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true, usuario: ator }]);
    if (tabela === 'usuarios' && metodo === 'GET') {
      // Só existe o funcionário FUNC na loja 151; OUTRA é de outra loja.
      const ok = u.searchParams.get('id') === `eq.${FUNC}` && u.searchParams.get('loja_id') === 'eq.151' && u.searchParams.get('perfil') === 'eq.funcionario';
      return r(ok ? [{ id: FUNC, nome: 'Bruno' }] : []);
    }
    if (tabela === 'mapa_fechamentos' && metodo === 'GET') return r(jaFinalizado ? [{ finalizado_em: '2026-12-01T13:00:00Z' }] : []);
    if (tabela === 'mapa_fechamentos' && metodo === 'POST') return r([{ ...body, finalizado_em: '2026-12-01T14:00:00Z' }]);
    if (tabela === 'mapa_fechamentos' && metodo === 'DELETE') return r(removidos ? [{ funcionario_id: FUNC }] : []);
    return r(metodo === 'GET' ? [] : null);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}

test('V94: conferente conclui o mapa de um funcionário da própria loja (grava o funcionário, não o conferente)', async () => {
  const b = banco(); try {
    const r = await chamar('POST', { funcionario_id: FUNC, confirmar: true });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data)); assert.equal(r.data.finalizado_em, '2026-12-01T14:00:00Z');
    const grava = b.calls.find(c => c.tabela === 'mapa_fechamentos' && c.metodo === 'POST');
    assert.equal(grava.body.funcionario_id, FUNC); assert.equal(grava.body.loja_id, '151'); assert.match(grava.body.ciclo_inicio, /^\d{4}-\d{2}-20$/);
    const aud = b.calls.find(c => c.tabela === 'auditoria').body;
    assert.equal(aud.acao, 'finalizar_mapa_mensal'); assert.equal(aud.usuario_id, ADMIN); assert.equal(aud.dados.funcionario_id, FUNC); assert.equal(aud.dados.funcionario_nome, 'Bruno');
  } finally { b.restore(); }
});

test('V94: funcionário e gerente não finalizam mais; outra loja e id inválido são recusados', async () => {
  for (const perfil of ['funcionario', 'gerente']) {
    const b = banco({ perfil }); try {
      assert.equal((await chamar('POST', { funcionario_id: FUNC, confirmar: true })).statusCode, 403, perfil);
      assert.equal(b.calls.filter(c => c.tabela === 'mapa_fechamentos').length, 0);
    } finally { b.restore(); }
  }
  const b = banco(); try {
    assert.equal((await chamar('POST', { funcionario_id: OUTRA, confirmar: true })).statusCode, 404);
    assert.equal((await chamar('POST', { funcionario_id: 'x', confirmar: true })).statusCode, 422);
    assert.equal((await chamar('POST', { funcionario_id: FUNC })).statusCode, 422);
    assert.equal(b.calls.filter(c => c.tabela === 'mapa_fechamentos' && c.metodo === 'POST').length, 0);
  } finally { b.restore(); }
});

test('V94: concluir de novo no mesmo ciclo não duplica', async () => {
  const b = banco({ jaFinalizado: true }); try {
    const r = await chamar('POST', { funcionario_id: FUNC, confirmar: true });
    assert.equal(r.data.jaFinalizado, true);
    assert.equal(b.calls.filter(c => c.tabela === 'mapa_fechamentos' && c.metodo === 'POST').length, 0);
  } finally { b.restore(); }
});

test('V94: desfazer remove só o ciclo atual daquele funcionário e registra no histórico', async () => {
  const b = banco(); try {
    const r = await chamar('DELETE', { funcionario_id: FUNC });
    assert.equal(r.statusCode, 200); assert.equal(r.data.desfeito, true);
    const del = b.calls.find(c => c.tabela === 'mapa_fechamentos' && c.metodo === 'DELETE');
    assert.equal(del.q.funcionario_id, `eq.${FUNC}`); assert.equal(del.q.loja_id, 'eq.151'); assert.match(del.q.ciclo_inicio, /^eq\.\d{4}-\d{2}-20$/);
    assert.equal(b.calls.find(c => c.tabela === 'auditoria').body.acao, 'desfazer_finalizacao_mapa_mensal');
  } finally { b.restore(); }
  const b2 = banco({ removidos: 0 }); try {
    const r = await chamar('DELETE', { funcionario_id: FUNC });
    assert.equal(r.data.jaEmAndamento, true); assert.equal(b2.calls.filter(c => c.tabela === 'auditoria').length, 0);
  } finally { b2.restore(); }
});

test('V94: botão nas ações da aba Funcionários; saiu da página de Lançamentos', () => {
  assert.match(usuariosTela, /data-icon-keep-label data-staff-ciclo-\$\{acao\}="\$\{H\(id\)\}" aria-label="\$\{rotulo\}"/);
  assert.match(usuariosTela, /botaoCiclo\('concluir',u\.id,'Concluir mapa'/);
  assert.match(usuariosTela, /botaoCiclo\('desfazer',u\.id,'Retomar mapa'/);
  assert.match(usuariosTela, /'Mapa do ciclo'/);
  assert.match(usuariosTela, /request\(acao==='negar'\?'\/mapa-ciclo\/recusar':'\/mapa-ciclo',\{method:acao==='desfazer'\?'DELETE':'POST',body:\{funcionario_id:u\.id,confirmar:true\}\}\)/);
  assert.match(usuariosTela, /request\('\/mapa-ciclo'\)\.catch\(/, 'a tela abre mesmo se o ciclo falhar');
  // V96: Lançamentos só SINALIZA (pedido); não conclui nem retoma.
  assert.match(lancamentosTela, /request\('\/mapa-ciclo\/sinalizar',\{method:'POST',body:\{confirmar:true\}\}\)/);
  assert.doesNotMatch(lancamentosTela, /launch-monthly|method:'DELETE'[^)]*mapa-ciclo|request\('\/mapa-ciclo',\{method:'POST'/);
  assert.match(app, /function usuarios\(\.\.\.args\)\{return telaUsuarios\(\{[^}]*\bdtBR\b/);
  const sql = readFileSync(new URL('../supabase/042_desfazer_finalizacao_mapa_v94.sql', import.meta.url), 'utf8');
  assert.match(sql, /GRANT DELETE ON public\.mapa_fechamentos TO service_role/);
});
