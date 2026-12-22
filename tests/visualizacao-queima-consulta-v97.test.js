import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import handler from '../api/index.js';

const token = 'ab'.repeat(32), tokenHash = createHash('sha256').update(token).digest('hex');
const FUNC = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const visual = readFileSync(new URL('../public/assets/visualizacao.js', import.meta.url), 'utf8');

function chamar(path) {
  const res = { statusCode: 200, headers: {}, setHeader() {}, end(v) { this.data = JSON.parse(v); } };
  return handler({ method: 'GET', url: '/api' + path, headers: { host: 't', authorization: 'Bearer ' + token } }, res).then(() => res);
}
function banco() {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), t = u.pathname.replace('/rest/v1/', ''), m = opt.method || 'GET'; calls.push({ t, m, q: Object.fromEntries(u.searchParams) });
    const r = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: FUNC, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true,
      usuario: { id: FUNC, nome: 'Bruno', nome_normalizado: 'bruno', loja_id: '151', perfil: 'funcionario', ativo: true } }]);
    if (t === 'queima') return r([
      { id: 'q1', ean: '7891000000001', codigo_interno: '111', descricao_original: 'PRODUTO A', lote: 'L1', validade: '2027-01-10', estado: 'pendente', origem_mapa: 'Carla', registro_queima: '177959' },
      { id: 'q2', ean: '7891000000002', codigo_interno: null, descricao_original: null, lote: 'L2', validade: '2027-02-10', estado: 'aprovado', origem_mapa: 'Termolabil' }]);
    if (t === 'produtos') return r([{ ean: '7891000000002', descricao: 'PRODUTO B DO CATÁLOGO', codigo_interno: '222' }]);
    return r([]);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}

test('V97: consulta da Queima traz TODOS os itens da loja para o funcionário, sem filtro de seção/mapa', async () => {
  const b = banco(); try {
    const r = await chamar('/visualizacao/queima-consulta');
    assert.equal(r.statusCode, 200, JSON.stringify(r.data)); assert.equal(r.data.somenteConsulta, true);
    assert.deepEqual(r.data.registros.map(x => [x.id, x.descricao, x.codigoInterno, x.origem_mapa]),
      [['q1', 'PRODUTO A', '111', 'Carla'], ['q2', 'PRODUTO B DO CATÁLOGO', '222', 'Termolabil']]);
    const q = b.calls.find(c => c.t === 'queima').q;
    assert.equal(q.loja_id, 'eq.151'); assert.equal(q.excluido_em, 'is.null');
    assert.equal(q.responsavel_importacao_id, undefined); assert.equal(q.origem_mapa, undefined); assert.equal(q.lancamento_id, undefined);
    assert.equal(b.calls.filter(c => c.t === 'organizacao_secoes' || c.t === 'organizacao_grupos').length, 0, 'não aplica exclusão de seções/grupos');
    assert.equal(b.calls.filter(c => c.m !== 'GET' && c.t !== 'rpc/limpar_queima_v176').length, 0, 'só a limpeza automática (V176) grava');
  } finally { b.restore(); }
});

test('V97: aba Queima da Visualização é só consulta, com busca por EAN, código, descrição, lote e validade', () => {
  assert.match(visual, /request\('\/visualizacao\/queima-consulta'\)/);
  // V132: o modo Queima (loja inteira) nunca volta sozinho ao abrir a tela.
  assert.match(visual, /data-view-mode="queima" data-nao-restaurar[^>]*>Queima da loja \(consulta\)</);
  assert.match(visual, /\[r\.descricao,r\.ean,r\.codigoInterno,r\.produto_relatorio,r\.lote,formatDate\(r\.validade\),r\.validade\]/);
  const blocoQueima = visual.slice(visual.indexOf("if(prefs.mode==='queima'){"), visual.indexOf('}else{', visual.indexOf("if(prefs.mode==='queima'){")));
  assert.doesNotMatch(blocoQueima, /data-view-delete-queima|Excluir/, 'sem ação de excluir na consulta');
  assert.match(visual, /const situacao=r=>\(\{aprovado:'Aprovado',pendente:'Pendente',relancado:'Relançado'\}/);
});

function chamarPost(path, body) {
  const res = { statusCode: 200, headers: {}, setHeader() {}, end(v) { this.data = JSON.parse(v); } };
  return handler({ method: 'POST', url: '/api' + path, body, headers: { host: 't', authorization: 'Bearer ' + token, 'content-type': 'application/json' } }, res).then(() => res);
}
function bancoAcoes(registro) {
  const calls = [], original = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  globalThis.fetch = async (url, opt = {}) => {
    const u = new URL(url), t = u.pathname.replace('/rest/v1/', ''), m = opt.method || 'GET';
    calls.push({ t, m, q: Object.fromEntries(u.searchParams), body: opt.body ? JSON.parse(opt.body) : null });
    const r = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (t === 'sessoes') return r([{ token_hash: tokenHash, usuario_id: FUNC, expira_em: new Date(Date.now() + 3600000).toISOString(), ultima_atividade: new Date().toISOString(), manter_conectado: true,
      usuario: { id: FUNC, nome: 'Bruno', nome_normalizado: 'bruno', loja_id: '151', perfil: 'funcionario', ativo: true } }]);
    if (t === 'queima' && m === 'GET') return r(registro ? [registro] : []);
    if (t === 'queima' && m === 'PATCH') return r([{ ...registro, ...JSON.parse(opt.body) }]);
    return r([]);
  };
  return { calls, restore() { globalThis.fetch = original; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; } };
}
const QID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const mesAtual = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

test('V97: funcionário apaga da Queima E do mapa de origem pela função transacional (SQL 045)', async () => {
  const b = bancoAcoes(null);
  try {
    const r = await chamarPost('/visualizacao/queima-apagar', { id: QID });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data));
    const rpc = b.calls.find(c => c.t === 'rpc/excluir_queima_e_mapa_v97');
    assert.deepEqual(rpc.body, { p_loja_id: '151', p_usuario_id: FUNC, p_queima_id: QID });
    assert.equal(b.calls.filter(c => (c.t === 'queima' || c.t === 'mapa_lancamentos') && c.m === 'PATCH').length, 0, 'nada apagado fora da transação');
  } finally { b.restore(); }
});

test('V97: SQL 045 apaga Queima + mapa na mesma transação, para qualquer funcionário da loja, com as travas', () => {
  const sql = readFileSync(new URL('../supabase/045_apagar_queima_e_mapa_v97.sql', import.meta.url), 'utf8');
  assert.match(sql, /^BEGIN;/m); assert.match(sql, /^COMMIT;/m);
  assert.match(sql, /u\.perfil IN \('admin','funcionario'\)/);
  assert.doesNotMatch(sql, /pertence a outro funcionário/, 'sem restrição de dono');
  assert.match(sql, /UPDATE public\.mapa_lancamentos SET excluido_em=now\(\)/);
  assert.match(sql, /UPDATE public\.queima SET excluido_em=now\(\)/);
  assert.match(sql, /Produto\/lote\/validade diferentes do mapa de origem/);
  assert.match(sql, /tipo_mapa IN \('Termolabil','Psicotropicos','Antibioticos'\)/);
  assert.match(sql, /ligado a outra Queima/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.excluir_queima_e_mapa_v97\(text,uuid,uuid\) TO service_role/);
});

test('V97: funcionário marca pendente como aprovado com validade e preço da gôndola', async () => {
  const b = bancoAcoes({ id: QID, loja_id: '151', estado: 'pendente', criado_em: mesAtual + '-02T10:00:00Z' });
  try {
    const r = await chamarPost('/visualizacao/queima-aprovar', { id: QID, validade_gondola: '2027-01-05', preco_gondola: '12.90' });
    assert.equal(r.statusCode, 200, JSON.stringify(r.data));
    const patch = b.calls.find(c => c.t === 'queima' && c.m === 'PATCH');
    assert.equal(patch.q.estado, 'eq.pendente', 'só aprova se ainda estiver pendente');
    assert.deepEqual({ e: patch.body.estado, v: patch.body.validade_gondola, p: patch.body.preco_gondola }, { e: 'aprovado', v: '2027-01-05', p: 12.9 });
  } finally { b.restore(); }
});

test('V97: aprovação pela consulta recusa sem dados da gôndola, item já aprovado e mês anterior', async () => {
  let b = bancoAcoes({ id: QID, loja_id: '151', estado: 'pendente', criado_em: mesAtual + '-02T10:00:00Z' });
  try { assert.equal((await chamarPost('/visualizacao/queima-aprovar', { id: QID })).statusCode, 422); } finally { b.restore(); }
  b = bancoAcoes({ id: QID, loja_id: '151', estado: 'aprovado', criado_em: mesAtual + '-02T10:00:00Z' });
  try { assert.equal((await chamarPost('/visualizacao/queima-aprovar', { id: QID, validade_gondola: '2027-01-05', preco_gondola: 1 })).statusCode, 409); } finally { b.restore(); }
  b = bancoAcoes({ id: QID, loja_id: '151', estado: 'pendente', criado_em: '2020-01-02T10:00:00Z' });
  try {
    const r = await chamarPost('/visualizacao/queima-aprovar', { id: QID, validade_gondola: '2027-01-05', preco_gondola: 1 });
    assert.equal(r.statusCode, 409); assert.match(r.data.erro || r.data.error || JSON.stringify(r.data), /mês anterior/);
    assert.equal(b.calls.filter(c => c.m === 'PATCH').length, 0);
  } finally { b.restore(); }
});

test('V97: tela tem Marcar aprovado (só pendentes) e Apagar; sem coluna Mapa/origem', () => {
  assert.match(visual, /r\.estado==='pendente'\?`<button type="button" class="action-link" data-view-aprovar-queima=/);
  assert.match(visual, /data-view-apagar-queima=/);
  assert.match(visual, /request\('\/visualizacao\/queima-apagar'/); assert.match(visual, /request\('\/visualizacao\/queima-aprovar'/);
  assert.doesNotMatch(visual, /Mapa \/ origem|r\.origem_mapa/);
});

test('V97: filtro Situação no Queima (Todas / Aprovados / Pendentes), só no modo consulta', () => {
  assert.match(visual, /<select id="view-estado"><option value="todos">Todas<\/option><option value="aprovado">Aprovados<\/option><option value="pendente">Pendentes<\/option><\/select>/);
  assert.match(visual, /\$\('#view-estado-field'\)\.hidden=prefs\.mode!=='queima'/);
  assert.match(visual, /prefs\.estado==='aprovado'\?r\.estado==='aprovado':prefs\.estado==='pendente'\?r\.estado!=='aprovado':true/);
  assert.match(visual, /bind\('view-estado','estado'\)/);
  assert.match(visual, /estado:'todos',dono:'todos',month:mesAtual/, 'Limpar filtros volta para Todas');
});
