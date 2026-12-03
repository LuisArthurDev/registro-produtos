import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { montarListaProcfit, chaveDuplicidadeProcfit } from '../public/assets/procfit.js';
import { prepararItensProcfitTxt } from '../public/assets/procfit-txt.js';
import { formulasBloqueadas } from '../public/assets/telas/mapas.js';

const reg = (o = {}) => ({ codigoInterno:'97362', ean:'07898962711477', descricao:'DIPIRONA 500MG', lote:'ABC123', validade:'2026-12-20', quantidade:2, mapa_nome:'Ana', tipo_mapa:'funcionario', ...o });

test('V127: mesmo código, descrição, lote e validade entra UMA vez no TXT/cópia', () => {
  const r = montarListaProcfit([reg(), reg({ quantidade:5 }), reg({ mapa_nome:'Bia' })]);
  assert.equal(r.total, 1);
  assert.equal(r.ignorados.duplicados, 2);
  assert.equal(r.duplicados.length, 2);
});

test('V127: lote OU validade diferentes são lançados', () => {
  const r = montarListaProcfit([reg(), reg({ lote:'XYZ999' }), reg({ validade:'2026-12-21' })]);
  assert.equal(r.total, 3);
  assert.equal(r.ignorados.duplicados, 0);
});

test('V127: EANs diferentes do mesmo Código Interno são o mesmo produto (zeros à esquerda ignorados)', () => {
  const r = montarListaProcfit([reg(), reg({ ean:'7891111111111', codigoInterno:'0097362' })]);
  assert.equal(r.total, 1);
  assert.equal(r.ignorados.duplicados, 1);
});

test('V127: lote compara sem diferenciar maiúsculas; sem código usa EAN + descrição', () => {
  assert.equal(chaveDuplicidadeProcfit({ codigo:'1', lote:'abc', validade:'01/01/2027' }), chaveDuplicidadeProcfit({ codigo:'001', lote:' ABC ', validade:'01/01/2027' }));
  const semCodigo = montarListaProcfit([reg({ codigoInterno:'' }), reg({ codigoInterno:'' }), reg({ codigoInterno:'', descricao:'OUTRO' })]);
  assert.equal(semCodigo.total, 2);
});

test('V127: o TXT da Queima repassa a contagem de duplicados', () => {
  const p = prepararItensProcfitTxt([reg(), reg()], { hoje:new Date(2026, 11, 3) });
  assert.equal(p.itens.length, 1);
  assert.equal(p.ignorados.duplicados, 1);
});

test('V127: Fórmula Especial bloqueia qualquer EAN do mesmo Código Interno', () => {
  const b = formulasBloqueadas({ eans:['07898962711477'], codigos:['97362'] });
  assert.equal(b({ ean:'7890000000000', codigoInterno:'097362' }), true);
  assert.equal(b({ ean:'07898962711477', codigoInterno:'' }), true);
  assert.equal(b({ ean:'7890000000000', codigoInterno:'111' }), false);
});

test('V127: duplicados já lançados no Queima — EANs do mesmo código e EAN com/sem zeros são o mesmo item', async () => {
  const { agruparDuplicadosQueima } = await import('../api/index.js');
  const R = (id, extra) => ({ id, estado:'pendente', criado_em:id, lote:'L1', validade:'2027-01-10', ...extra });
  const porCodigo = agruparDuplicadosQueima([R('1', { codigo_interno:'97362', ean:'7891111111111' }), R('2', { codigo_interno:'097362', ean:'7892222222222' })]);
  assert.equal(porCodigo.length, 1);
  const porEan = agruparDuplicadosQueima([R('1', { codigo_interno:null, ean:'07891111111111' }), R('2', { codigo_interno:null, ean:'7891111111111' })]);
  assert.equal(porEan.length, 1);
  assert.equal(agruparDuplicadosQueima([R('1', { codigo_interno:'97362' }), R('2', { codigo_interno:'97362', lote:'L2' })]).length, 0);
});

test('V127: conferência com estoque acha o saldo importado em OUTRO EAN do mesmo código', async () => {
  const { conciliarMapaComEstoque } = await import('../public/assets/conciliacao-estoque.js');
  const mapa = [{ id:'m1', ean:'7892222222222', codigoInterno:'97362', lote:'L1', validade:'2027-01-10', quantidade:4 }];
  const estoque = [{ ean:'7891111111111', codigo_interno:'097362', quantidade:3 }];
  const r = conciliarMapaComEstoque(mapa, estoque);
  assert.equal(r.itens[0].situacao, 'reduzido');
  assert.equal(r.itens[0].quantidadeCorrigida, 3);
  // Dois saldos para o mesmo código: não adivinha.
  const amb = conciliarMapaComEstoque(mapa, [...estoque, { ean:'7893333333333', codigo_interno:'97362', quantidade:9 }]);
  assert.equal(amb.itens[0].situacao, 'nao_localizado');
});

test('V127: divergências de saldo agrupam EANs do mesmo Código Interno', async () => {
  const { compararMapaSaldo } = await import('../public/assets/divergencias-saldo.js');
  const r = compararMapaSaldo(
    [{ tipo_mapa:'funcionario', ean:'7892222222222', codigoInterno:'97362', quantidade:2 }, { tipo_mapa:'funcionario', ean:'7891111111111', codigoInterno:'97362', quantidade:3 }],
    [{ ean:'7891111111111', codigo_interno:'097362', quantidade:5 }]);
  assert.equal(r.length, 1);
  assert.equal(r[0].situacao, 'Conferido');
  assert.equal(r[0].ean, '7891111111111, 7892222222222');
});

test('V127: SQL 056 lista códigos com mais de um EAN, só para o service_role', () => {
  const sql = readFileSync(new URL('../supabase/056_codigos_varios_eans_v127.sql', import.meta.url), 'utf8');
  assert.match(sql, /HAVING count\(\*\) > 1/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.codigos_varios_eans_v127\(integer\) FROM PUBLIC, anon, authenticated/);
});

test('V127: impressão da Retirada de Loja mantém o espaço do carimbo, sem texto', () => {
  const fonte = readFileSync(new URL('../public/assets/telas/romaneios.js', import.meta.url), 'utf8');
  assert.doesNotMatch(fonte, />Carimbo Loja</);
  assert.match(fonte, /<div class="ret-carimbo"[^>]*><\/div>/);
  assert.match(fonte, /class="ret-acoes"/);
});
