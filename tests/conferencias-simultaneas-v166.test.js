import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escolherAtiva, vezDoPc, proximaTransf, diferencaAba } from '../api/_lib/transferencia.js';

const ler = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const U1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', U2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('V166: cada login abre a sua conferência; as outras ficam minimizadas', () => {
 const l = [{ id:A, criado_por:U1, criado_em:'1' }, { id:B, criado_por:U2, criado_em:'2' }];
 assert.equal(escolherAtiva(l, null, U1).id, A);
 assert.equal(escolherAtiva(l, null, U2).id, B);
 assert.equal(escolherAtiva(l, null, 'outro'), null);            // não começou nenhuma: vê Nova conferência
 assert.equal(escolherAtiva(l, B, U1).id, B);                     // abriu a de outra pessoa
 assert.equal(escolherAtiva(l, 'nenhuma', U1), null);             // minimizou
 assert.equal(escolherAtiva(l, 'lixo', U1).id, A);
});

test('V166: o PC termina a conferência aberta no Procfit antes de abrir a próxima (fila)', () => {
 const loc = { id:A, situacao:'localizar', criado_em:'1' }, ab = { id:B, situacao:'aberta', criado_em:'2' };
 assert.equal(vezDoPc([loc, ab]).id, B);
 assert.equal(vezDoPc([{ ...loc }, { id:B, situacao:'localizar', criado_em:'2' }]).id, A);
 assert.equal(vezDoPc([{ id:A, situacao:'escolher', criado_em:'1' }, { id:B, situacao:'localizar', criado_em:'2' }]).id, B);
 assert.equal(vezDoPc([{ id:A, situacao:'erro', procfit_conferencia:'9', criado_em:'2' }, { id:B, situacao:'localizar', criado_em:'1' }]).id, A);
 assert.equal(vezDoPc([]), null);
});

test('V166: SQL 073, Minimizar nas duas telas e versão', () => {
 const sql = ler('supabase/073_conferencias_simultaneas_v166.sql');
 assert.match(sql, /DROP INDEX IF EXISTS public\.uq_transf_conferencia_ativa/);
 assert.match(sql, /uq_transf_romaneio_ativo ON public\.transf_conferencias\(loja_id, romaneio\)/);
 const tr = ler('public/assets/telas/transferencia.js'), rom = ler('public/assets/telas/romaneios.js');
 assert.match(tr, /id="tr-minimizar"/); assert.match(tr, /data-tr-abrir-id=/); assert.match(tr, /conferencia_id=\$\{encodeURIComponent\(sel\)\}/);
 assert.match(rom, /id="rom-minimizar"/); assert.match(rom, /selId = 'nenhuma'/);
 assert.match(ler('api/_lib/romaneios.js'), /criado_por_nome:nomes\.get\(c\.criado_por\)/);
 assert.ok(Number(/registro-validades-v(\d+)-/.exec(ler('public/sw.js'))?.[1]) >= 166);   // V167: versão 166 ou mais nova
});

test('V166: gerente vê no Painel só Conferência e Retiradas (e o servidor libera /romaneios)', () => {
 const app = ler('public/assets/app.js');
 assert.match(app, /const gerenteMenuIds=new Set\(\['conf-transferencia','romaneios'(,'contagem-glp1')?\]\);/);
 assert.match(app, /isGerente\(\)\?'conf-transferencia':'dashboard'/);
 assert.match(app, /if\(!isAdmin\(\)&&!isGerente\(\)&&!isGeral\(\)&&!IS_VIEW_PAGE&&!IS_LAUNCH_PAGE\)/);
 assert.match(ler('api/index.js'), /const conferencia=pathname==='\/romaneios'\|\|pathname\.startsWith\('\/romaneios\/'\);/);
 assert.match(ler('api/_lib/romaneios.js'), /\['admin','gerente'\]\.includes\(actor\.perfil\)/);
});

test('V166: editar conferência com ocorrência — PC abre pelo Registro + lápis; na aba só entra o que faltou', () => {
 const base = { id:A, romaneio:'1', situacao:'localizar', procfit_conferencia:'99', loja_id:151 };
 assert.equal(proximaTransf({ ...base, editar_em:'2026-12-12T18:00:00Z' }, []).acao, 'transf_editar');
 assert.equal(proximaTransf(base, []).acao, 'transf_abrir');
 const g = (ean, q) => ({ ean, lote:'L1', validade:'2027-12-31', quantidade:q });
 assert.deepEqual(diferencaAba([g('7891', 3), g('7892', 1)], [g('7891', 2)]), [g('7891', 1), g('7892', 1)]);
 assert.deepEqual(diferencaAba([g('7891', 2)], [g('7891', 2)]), []);
 const api = ler('api/_lib/transferencia.js'), tela = ler('public/assets/telas/transferencia.js');
 assert.match(api, /pathname === '\/romaneios\/transf\/editar'/);
 assert.match(api, /situacao:'in\.\(cancelada,ocorrencia\)', fechar_procfit:'eq\.true'/);
 assert.match(tela, /data-tr-editar=/);
 assert.match(ler('supabase/073_conferencias_simultaneas_v166.sql'), /ADD COLUMN IF NOT EXISTS editar_em timestamptz/);
});

test('V166: Retiradas finalizam em segundo plano (a tela fica livre para o próximo romaneio)', () => {
 const rom = ler('public/assets/telas/romaneios.js');
 assert.match(rom, /id="rom-segundo-plano"/);
 assert.match(rom, /const segundoPlano = c => c\.situacao === 'finalizando' \|\| !!c\.finalizar_pedido_em;/);
 assert.match(rom, /if \(botao\.id === 'rom-finalizar'\)\{ selId = null;/);
 assert.match(rom, /desenharSegundoPlano\(\); desenharAtiva\(\);/);
});

test('V166: Retirada com campo Qtd (padrão 1; cada bipe soma a Qtd e ela volta para 1)', () => {
 const rom = ler('public/assets/telas/romaneios.js');
 assert.match(rom, /<input name="qtd" type="number" inputmode="numeric" min="1" max="9999" step="1" value="1"/);
 assert.match(rom, /const q = qtdBipe\(\); qtdVolta\(\);/);
 assert.match(rom, /montagem\.n \+= q;/);
 assert.match(rom, /g\.n \+= q; salvarGuardados/);
});
