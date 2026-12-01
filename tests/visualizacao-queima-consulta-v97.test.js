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
    assert.equal(b.calls.filter(c => c.m !== 'GET').length, 0, 'somente leitura');
  } finally { b.restore(); }
});

test('V97: aba Queima da Visualização é só consulta, com busca por EAN, código, descrição, lote e validade', () => {
  assert.match(visual, /request\('\/visualizacao\/queima-consulta'\)/);
  assert.match(visual, /data-view-mode="queima">Queima \(consulta\)</);
  assert.match(visual, /\[r\.descricao,r\.ean,r\.codigoInterno,r\.produto_relatorio,r\.lote,formatDate\(r\.validade\),r\.validade\]/);
  const blocoQueima = visual.slice(visual.indexOf("if(prefs.mode==='queima'){"), visual.indexOf('}else{', visual.indexOf("if(prefs.mode==='queima'){")));
  assert.doesNotMatch(blocoQueima, /data-view-delete-queima|Excluir/, 'sem ação de excluir na consulta');
  assert.match(visual, /const situacao=r=>\(\{aprovado:'Aprovado',pendente:'Pendente',relancado:'Relançado'\}/);
});
