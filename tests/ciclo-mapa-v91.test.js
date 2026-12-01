import test from 'node:test';
import assert from 'node:assert/strict';
import { inicioCicloMapa,fimCicloMapa } from '../api/ciclo-mapa.js';
import {readFileSync} from 'node:fs';
import { fonteApi, fonteApp } from './_fonte.js';
const api=fonteApi();
const app=fonteApp();
const sql=readFileSync(new URL('../supabase/040_ciclo_mensal_mapa_v91.sql',import.meta.url),'utf8');
test('ciclo dia 20 até o próximo dia 19 inclusive em janeiro',()=>{
 assert.equal(inicioCicloMapa('2026-11-19'),'2026-10-20');
 assert.equal(inicioCicloMapa('2026-11-20'),'2026-11-20');
 assert.equal(fimCicloMapa('2026-11-20'),'2026-12-19');
 assert.equal(inicioCicloMapa('2027-01-10'),'2026-12-20');
 assert.equal(fimCicloMapa('2026-12-20'),'2027-01-19');
});
test('check preserva histórico mensal em tabela com chave usuário/ciclo',()=>{
 assert.match(sql,/PRIMARY KEY\(loja_id, funcionario_id, ciclo_inicio\)/);
 assert.match(sql,/EXTRACT\(day FROM ciclo_inicio\)=20/);
 assert.match(sql,/m\.criado_em >=/);
 assert.doesNotMatch(sql,/DELETE\s+FROM\s+public\.mapa_fechamentos/i);
});
test('V94: conclusão é feita pelo administrador da loja para um funcionário da própria loja',()=>{
 assert.match(api,/if\(actor\.perfil!=='admin'\)throw bad\('Somente o administrador da loja \(conferente\) finaliza/);
 assert.match(api,/funcionario_id:func\.id/);
 // V96: só o PEDIDO usa o próprio funcionário; a finalização (mapa_fechamentos) usa sempre func.id.
 assert.match(api,/db\('mapa_fechamentos',\{method:'POST',body:\{loja_id:actor\.loja_id,funcionario_id:func\.id/);
 assert.match(api,/body\.confirmar!==true/);
 assert.match(api,/inicioCicloMapa\(hojeSaoPaulo\(\)\)/);
});
test('funcionário consulta seus lançamentos e admin vê acompanhamento e média',()=>{
 assert.match(api,/const filtro=actor\.perfil==='funcionario'\?actor\.id:null/);
 assert.match(app,/Sinalizar mapa finalizado/); // V96: o funcionário volta a sinalizar; o conferente aceita
 assert.match(app,/Concluir mapa/);
 assert.match(app,/Média dos últimos 3 ciclos com lançamentos/);
 assert.match(app,/dash-ciclo-periodo/);
});
test('correção do último lançamento usa PATCH em vez de criar outro',()=>{
 assert.match(app,/data-corrigir-ultimo/);
 assert.match(app,/request\('\/mapas',\{method:'PATCH'/);
});
