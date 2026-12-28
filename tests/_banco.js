/* PostgREST mínimo em memória, para testar a API de ponta a ponta sem rede (filtros eq/neq/in/not.in/is, ordem e limite). */
import { createHash, randomUUID } from 'node:crypto';
import handler from '../api/index.js';
export const TOKEN = '7'.repeat(64), ADM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const lista = s => s.slice(s.indexOf('(') + 1, -1).split(',').map(x => x.replace(/^"|"$/g, ''));
function passa(v, f){
 const t = v === null || v === undefined ? null : String(v);
 if (f === 'is.null') return t === null;
 if (f === 'not.is.null') return t !== null;
 if (f === 'is.true') return t === 'true';
 if (f.startsWith('not.in.(')) return t !== null && !lista(f).includes(t);
 if (f.startsWith('in.(')) return t !== null && lista(f).includes(t);
 if (f.startsWith('neq.')) return t !== null && t !== f.slice(4);
 if (f.startsWith('eq.')) return t === f.slice(3);
 throw new Error('Filtro não suportado no teste: ' + f);
}
export function banco({ perfil = 'admin', tabelas = {}, rpc = {} } = {}){
 const antes = globalThis.fetch, U = process.env.SUPABASE_URL, K = process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL = 'https://mock.supabase.co'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_mock';
 const agora = () => new Date().toISOString(), dados = { produtos:[], romaneio_conferencias:[], romaneio_itens:[], auditoria:[], ...tabelas };
 dados.usuarios = [{ id:ADM, nome:'Conferente', loja_id:'151', perfil, ativo:true }];
 dados.sessoes = [{ token_hash:createHash('sha256').update(TOKEN).digest('hex'), usuario_id:ADM, expira_em:'2099-01-01T00:00:00Z', ultima_atividade:agora(), manter_conectado:true, usuario:dados.usuarios[0] }];
 globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  if (u.hostname !== 'mock.supabase.co') return antes(url, opts);
  if (u.pathname.includes('/storage/v1/')){                 // Storage (upload/URL assinada/exclusão): resposta mínima.
   const d = u.pathname.includes('/object/sign/') ? { signedURL:'/object/sign' + u.pathname.split('/object/sign')[1] + '?token=mock' } : { Key:'ok' };
   return new Response(JSON.stringify(d), { status:200, headers:{ 'content-type':'application/json' } });
  }
  const nome = u.pathname.split('/rest/v1/')[1], metodo = opts.method || 'GET', body = opts.body ? JSON.parse(opts.body) : null;
  const resp = (d, status = 200) => new Response(d === null ? '' : JSON.stringify(d), { status, headers:{ 'content-type':'application/json' } });
  if (nome.startsWith('rpc/')) { const [d, s] = [].concat(await rpc[nome.slice(4)]?.(body) ?? [[null]]); return resp(d, s); }
  const t = dados[nome] ||= [], livres = ['select','order','limit','offset','on_conflict'];
  let achadas = t.filter(l => [...u.searchParams].every(([k, f]) => livres.includes(k) || passa(l[k], f)));
  if (metodo === 'POST'){
   const novas = [].concat(body).map(l => ({ id:randomUUID(), criado_em:agora(), limpo_em:null, ...l }));
   if (nome === 'romaneio_itens' && novas.some(n => t.some(l => l.conferencia_id === n.conferencia_id && l.seq === n.seq))) return resp({ code:'23505', message:'duplicado' }, 409);
   const chaves = u.searchParams.get('on_conflict')?.split(','), junta = /merge-duplicates/.test(new Headers(opts.headers).get('prefer') || '');
   for (const n of novas) { const ja = chaves && junta && t.find(l => chaves.every(k => l[k] === n[k])); if (ja) Object.assign(ja, n, { id:ja.id }); else t.push(n); }
   return resp(novas, 201);
  }
  if (metodo === 'PATCH'){ achadas.forEach(l => Object.assign(l, body)); return resp(achadas); }
  if (metodo === 'DELETE'){ for (const l of achadas){ const i = t.indexOf(l); if (i >= 0) t.splice(i, 1); } return resp(achadas); }
  const [campo, sentido] = (u.searchParams.get('order') || '').split(',')[0].split('.');
  if (campo) achadas = achadas.slice().sort((a, b) => (a[campo] < b[campo] ? -1 : a[campo] > b[campo] ? 1 : 0) * (sentido === 'desc' ? -1 : 1));
  const [de, ate] = /^(\d+)-(\d+)$/.exec(new Headers(opts.headers).get('range') || '')?.slice(1).map(Number) || [Number(u.searchParams.get('offset') || 0), Infinity];
  return resp(achadas.slice(de, Math.min(ate + 1, de + Number(u.searchParams.get('limit') || Infinity))));
 };
 return { dados,
  async call(rota, method = 'GET', body = {}){
   const res = { statusCode:0, setHeader(){}, end(s){ this.data = s ? JSON.parse(s) : null; } };
   await handler({ url:(rota.includes('glp1') ? '/api/' : '/api/index.js?route=') + rota, method, headers:{ host:'mock.test', authorization:'Bearer ' + TOKEN }, body }, res);
   return res;
  },
  close(){ globalThis.fetch = antes;
   if (U === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = U;
   if (K === undefined) delete process.env.SUPABASE_SECRET_KEY; else process.env.SUPABASE_SECRET_KEY = K; } };
}
