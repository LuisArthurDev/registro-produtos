import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escolherAtiva, vezDoPc } from '../api/_lib/transferencia.js';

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
 assert.match(ler('public/sw.js'), /registro-validades-v166-conferencias-simultaneas/);
});

test('V166: gerente vê no Painel só Conferência e Retiradas (e o servidor libera /romaneios)', () => {
 const app = ler('public/assets/app.js');
 assert.match(app, /const gerenteMenuIds=new Set\(\['conf-transferencia','romaneios'\]\);/);
 assert.match(app, /isGerente\(\)\?'conf-transferencia':'dashboard'/);
 assert.match(app, /if\(!isAdmin\(\)&&!isGerente\(\)&&!isGeral\(\)&&!IS_VIEW_PAGE&&!IS_LAUNCH_PAGE\)/);
 assert.match(ler('api/index.js'), /const conferencia=pathname==='\/romaneios'\|\|pathname\.startsWith\('\/romaneios\/'\);/);
 assert.match(ler('api/_lib/romaneios.js'), /\['admin','gerente'\]\.includes\(actor\.perfil\)/);
});
