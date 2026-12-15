import { fonteApp } from './_fonte.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = fonteApp();
const ler = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('V167: ETag ignora só o batimento do Conector e confere If-None-Match', async () => {
 process.env.SUPABASE_URL ||= 'https://exemplo.supabase.co';
 process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'teste';
 const { etagDe, etagConfere } = await import('../api/index.js');
 const a = { agente:{ online:true, ultimo_contato:'2026-12-14T10:00:00Z' }, itens:[1, 2] };
 const b = { agente:{ online:true, ultimo_contato:'2026-12-14T10:00:05Z' }, itens:[1, 2] };
 assert.equal(etagDe(a), etagDe(b));                                           // só o batimento mudou
 assert.notEqual(etagDe(a), etagDe({ ...b, agente:{ ...b.agente, online:false } }));
 assert.notEqual(etagDe(a), etagDe({ ...a, itens:[1, 2, 3] }));
 assert.ok(etagConfere(`W/"x", ${etagDe(a)}`, etagDe(a)));
 assert.ok(!etagConfere('', etagDe(a)));
});

test('V167: request usa a cópia guardada no 304 e marca __semMudanca', async () => {
 const code = app.slice(app.indexOf('// V167: cache das consultas GET'), app.indexOf('let verificacaoDeSessao401=null;'));
 const enviados = [];
 let proxima;
 const ctx = { state:{ token:'t', user:{ id:'u1', loja:'151' }, loja:'151' }, AbortController, clearTimeout, setTimeout, Error, JSON, Promise, Map, Set, Date, Object,
  fetch:async (url, op) => { enviados.push(op.headers['If-None-Match'] || null); return proxima; } };
 vm.createContext(ctx); vm.runInContext(code, ctx);
 const resp = (status, corpo, etag) => ({ ok:status < 400, status, headers:{ get:k => k === 'ETag' ? etag : null }, text:async () => corpo });
 proxima = resp(200, '{"n":1}', 'W/"a"');
 const r1 = await ctx.request('/x');
 assert.equal(r1.n, 1); assert.equal(r1.__semMudanca, false);
 proxima = resp(304, '', null);
 const r2 = await ctx.request('/x');
 assert.equal(r2.n, 1); assert.equal(r2.__semMudanca, true);
 assert.deepEqual(enviados, [null, 'W/"a"']);
 proxima = resp(200, '{"n":2}', 'W/"b"');
 const r3 = await ctx.request('/x');
 assert.equal(r3.n, 2); assert.equal(r3.__semMudanca, false);
 ctx.state.user = { id:'u2', loja:'151' };                                    // outro usuário: sem cópia
 proxima = resp(200, '{"n":3}', 'W/"c"');
 await ctx.request('/x');
 assert.equal(enviados.at(-1), null);
});

test('V167: memória das telas não guarda Retiradas/Conferência; atualização automática pula redesenho sem mudança', () => {
 assert.match(app, /TELAS_SEM_MEMORIA=new Set\(\['romaneios','conf-transferencia','lancamentos','visualizacao'(,'contagem-glp1','configuracoes')?\]\)/);   // V170: + GLP-1 e Configurações
 assert.match(app, /void fecharScanner\(\);limparCacheDoSite\(\);/);           // sair da conta apaga a memória
 assert.match(ler('public/assets/telas/romaneios.js'), /automatico && desenhadoUmaVez && novo\?\.__semMudanca === true/);
 assert.match(ler('public/assets/telas/transferencia.js'), /semMudanca = automatico && desenhadoUmaVez && novo\?\.__semMudanca === true/);
 assert.match(ler('public/sw.js'), /url\.searchParams\.has\('v'\)&&STATIC\.includes/);
});
