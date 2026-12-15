// V170 — Contagem GLP-1, categorias do menu, Configurações/Conector (até 5 chaves) e instalador que baixa do site.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ler = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('V170: SQL 074 cria as tabelas e a coluna codigos do pedido', () => {
 const sql = ler('supabase/074_contagem_glp1_chaves_v170.sql');
 for (const t of ['agente_chaves', 'glp1_itens', 'glp1_contagens', 'estoque_pedidos'])
  assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}`), t);
 assert.match(sql, /ADD COLUMN IF NOT EXISTS codigos jsonb/);
 assert.match(sql, /UNIQUE \(loja_id, data, produto_id\)/);   // uma contagem por produto por dia
});

test('V170: menu em categorias Rotina / Operação / Cadastros / Configurações', () => {
 const app = ler('public/assets/app.js');
 assert.match(app, /romaneios:'Rotina','conf-transferencia':'Rotina','contagem-glp1':'Rotina'/);
 assert.match(app, /configuracoes:'Configurações',auditoria:'Configurações',notificacoes:'Configurações'/);
 assert.match(app, /\['contagem-glp1','syringe','Contagem GLP-1'\]/);
 assert.match(app, /\['configuracoes','gear','Conector'\]/);
 // gerente também usa a Contagem GLP-1; Configurações é só do admin.
 assert.match(app, /gerenteMenuIds=new Set\(\['conf-transferencia','romaneios','contagem-glp1'\]\)/);
 assert.match(app, /case 'configuracoes':if\(!isAdmin\(\)\)/);
});

test('V170: Contagem GLP-1 lê só os produtos da contagem (manda os códigos no pedido)', () => {
 const glp1 = ler('api/_lib/glp1.js');
 assert.match(glp1, /codigos:codigos\.length \? codigos : null/);
 assert.match(glp1, /select:'produtos\(codigo_interno\)'/);
 // o Conector recebe os códigos; nulo = estoque todo.
 assert.match(glp1, /codigos:\(p\?\.pedido_em && !p\.atendido_em && Array\.isArray\(p\.codigos\)\) \? p\.codigos : null/);
});

test('V170: Conector — até 5 chaves por loja; download gera chave sem derrubar as outras', () => {
 const rom = ler('api/_lib/romaneios.js');
 assert.match(rom, /MAX_CHAVES_CONECTOR = 5/);
 assert.match(rom, /export async function novaChaveAgente/);
 // apaga a chave há mais tempo sem uso quando passa do limite
 assert.match(rom, /todas\.length - MAX_CHAVES_CONECTOR/);
});

test('V170: instalador baixa o Conector do site (opção A, sem pacote embutido)', () => {
 const cs = ler('conector/instalador.cs');
 assert.match(cs, /conector\/pacote\.zip/);
 assert.match(cs, /ZipFile\.OpenRead/);
 assert.doesNotMatch(cs, /GetManifestResourceStream\("payload\.zip"\)/);
 const ps = ler('conector/gerar-instalador.ps1');
 assert.doesNotMatch(ps, /\/resource:/);
 assert.match(ps, /pacote\.zip/);
});

test('V170: instaladorComConfig cola a configuração e dá para lê-la de volta', async () => {
 const { instaladorComConfig } = await import('../public/assets/telas/configuracoes.js');
 const exe = new Uint8Array([1, 2, 3, 4, 5]);
 const blob = instaladorComConfig(exe.buffer, { url:'https://x.test', chave:'f'.repeat(64), loja:'151' });
 const b = new Uint8Array(await blob.arrayBuffer());
 const td = new TextDecoder();
 assert.equal(td.decode(b.slice(b.length - 6)), 'CFGFIM');
 const tam = parseInt(td.decode(b.slice(b.length - 16, b.length - 6)), 10);
 const ini = b.length - 16 - tam - 12;
 assert.equal(td.decode(b.slice(ini, ini + 12)), 'CFGCONECTOR1');
 const cfg = JSON.parse(td.decode(b.slice(ini + 12, ini + 12 + tam)));
 assert.equal(cfg.loja, '151');
 assert.equal(cfg.chave, 'f'.repeat(64));
 assert.deepEqual([...b.slice(0, ini)], [1, 2, 3, 4, 5]);   // o .exe original fica intacto no começo
});
