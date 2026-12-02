import test from 'node:test';
import assert from 'node:assert/strict';

test('V116: EAN da lista importada é achado mesmo com o código interno gravado com zeros à esquerda', async () => {
 const envU = process.env.SUPABASE_URL, envS = process.env.SUPABASE_SECRET_KEY, fetchAntes = globalThis.fetch;
 process.env.SUPABASE_URL = 'https://exemplo.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'teste';
 const catalogo = [{ ean:'7891000000017', codigo_interno:'078724' }, { ean:'7891000000024', codigo_interno:'90581' }];
 globalThis.fetch = async url => {
  const filtro = decodeURIComponent(new URL(String(url)).searchParams.get('codigo_interno') || '');
  const lista = (/^in\.\((.*)\)$/.exec(filtro)?.[1] || '').split(',');
  const r = catalogo.filter(p => lista.includes(p.codigo_interno));
  return new Response(JSON.stringify(r), { status:200, headers:{ 'content-type':'application/json' } });
 };
 try {
  const { comEans } = await import('../api/_lib/romaneios.js');
  const r = await comEans([{ codigo_interno:'78724', quantidade:1 }, { codigo_interno:'90581', quantidade:2 }, { codigo_interno:'11111', quantidade:1 }]);
  assert.deepEqual(r.map(x => x.eans), [['7891000000017'], ['7891000000024'], []]);
 } finally {
  globalThis.fetch = fetchAntes;
  if (envU === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = envU;
  if (envS === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = envS;
 }
});
