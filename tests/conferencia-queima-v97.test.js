import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interpretarRelatorioQueimaLinhas } from '../public/assets/queima-relatorio-xlsx.js';
import { somarContagensQueima } from '../public/assets/queima-conciliacao-lotes.js';

const sql = readFileSync(new URL('../supabase/046_conferencia_queima_desempate_v97.sql', import.meta.url), 'utf8');
const api = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8');

const CAB = { linha: 3, colunas: ['Data', 'Produto', 'Regional', 'Loja', 'Usuário', 'Curva', 'Data da Aprovação', 'Data de Validade', 'Aproado', 'Unidade', 'Valor Total', 'Preço'] };
const L = (linha, data, produto, validade, ap, un, preco = '') => ({ linha, colunas: [data, produto, 'R', 'V151 - LOJA', 'F', 'B', '', validade, ap, un, 0, preco] });

test('V97: ocorrência por produto + validade no relatório inteiro (qualquer data)', () => {
  const r = interpretarRelatorioQueimaLinhas([CAB,
    L(4, '01/11/2026', '100 - A', '10/01/2027', 'S', 1), L(5, '02/11/2026', '100 - A', '10/01/2027', 'S', 2),
    L(6, '02/11/2026', '100 - A', '11/01/2027', 'S', 1), L(7, '02/11/2026', '200 - B', '10/01/2027', 'N', 1)], { loja: '151' });
  assert.deepEqual(r.itens.map(i => [i.codigo_interno, i.validade, i.ocorrencia, i.ocorrencia_validade]),
    [['100', '2027-01-10', 1, 1], ['100', '2027-01-10', 1, 2], ['100', '2027-01-11', 1, 1]]);
});

test('V97: SQL 046 — só S + mesmo item (código e validade); preço não bloqueia; relançado não concorre', () => {
  assert.match(sql, /^BEGIN;/m); assert.match(sql, /^COMMIT;/m);
  assert.match(sql, /q\.estado IN \('pendente','aprovado'\)/, 'relançado/excluído fora dos candidatos');
  assert.match(sql, /q\.validade=v_data/);
  assert.doesNotMatch(sql, /v_acao:='sem_preco'/, 'sem preço não impede aprovação');
  assert.doesNotMatch(sql, /v_acao:='ambiguo'/, 'iguais são desempatados');
  assert.match(sql, /ELSIF v_aprov>=v_ord THEN v_acao:='ja_aprovado'/, 'rodar de novo não aprova a mais');
  assert.match(sql, /ORDER BY \(\(c\.criado_em AT TIME ZONE 'America\/Sao_Paulo'\)::date IS NOT DISTINCT FROM v_lanc\) DESC,\s*\(c\.quantidade IS NOT DISTINCT FROM v_qtd\) DESC, c\.criado_em, c\.id/);
  assert.match(sql, /preco_gondola=coalesce\(q\.preco_gondola,v_preco\)/, 'preço do relatório só preenche vazio');
  assert.match(sql, /AND q\.estado='pendente' AND q\.excluido_em IS NULL;/, 'só altera pendente');
  assert.doesNotMatch(sql, /INSERT INTO|mapa_lancamentos/, 'não cadastra nem mexe em mapa');
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.conferir_aprovacoes_queima_v97\(text,uuid,jsonb,boolean\) TO service_role/);
});

test('V97: API usa a v97 e cai para a v80 se o SQL 046 não estiver instalado', () => {
  assert.match(api, /let funcao='conferir_aprovacoes_queima_v97'/);
  assert.match(api, /funcao='conferir_aprovacoes_queima_v80'/);
  assert.match(api, /ocorrencia_validade:x\.ocorrencia_validade\?\?null/);
});

test('V97: soma de lotes acumula aprovados sem preço e desempatados', () => {
  const r = somarContagensQueima([{ contagem: { aprovar_existente: 2 }, aprovados_sem_preco: 1, desempatados: 1 }, { contagem: { aprovar_existente: 1, ja_aprovado: 1 }, aprovados_sem_preco: 1 }]);
  assert.deepEqual([r.contagem.aprovar_existente, r.contagem.ja_aprovado, r.aprovados_sem_preco, r.desempatados], [3, 1, 2, 1]);
  assert.equal(r.conferencia_antiga, undefined);
  assert.equal(somarContagensQueima([{ contagem: {} }, { contagem: { ambiguo: 1 }, conferencia_antiga: true }]).conferencia_antiga, true);
});

test('V97: sem o SQL 046 a prévia avisa que a conferência antiga está em uso', () => {
  assert.match(api, /funcao==='conferir_aprovacoes_queima_v80'\?\{conferencia_antiga:true\}/);
  const tela = readFileSync(new URL('../public/assets/telas/generic.js', import.meta.url), 'utf8');
  assert.match(tela, /apenasConferir&&dados\.conferencia_antiga\?'<div class="notice warn" role="alert"><strong>Conferência antiga em uso\.<\/strong>/);
});
