// Service worker conservador: recursos estáticos ficam disponíveis offline; API nunca é cacheada.
const NAME='registro-validades-v90-ocr-space-qa';
const STATIC=['/','/index.html','/lancamentos.html','/visualizacao.html','/assets/visualizacao.js?v=80','/assets/auditoria-export.js','/assets/produtividade.js','/assets/queima-grafico.js','/assets/app.css?v=90','/assets/launch-v85.css?v=86','/assets/app.js?v=90','/assets/filtros-persistentes.js','/assets/tabelas-responsivas.js','/assets/conciliacao-estoque.js','/assets/filtro-conferencia-procfit.js','/assets/paginacao-completa.js','/assets/procfit.js','/assets/conferencia-xls.js','/assets/mapa-procfit-xls.js','/assets/mapa-procfit-lotes.js','/assets/queima-ods.js','/assets/queima-relatorio-xlsx.js','/assets/queima-conciliacao-lotes.js','/assets/procfit-preparacao-tdb.js','/assets/mapa-sqlite.js','/assets/procfit-gerador-tdb.js?v=64','/assets/procfit-modelo-teste.tdb','/assets/icones-acoes.js?v=80','/assets/organizacao-secoes.js?v=83','/assets/push.js','/assets/scanner.js?v=67','/assets/foto-mapa.js?v=90','/assets/ods.js','/assets/estoque-importacao.js','/assets/validade.js','/icon-192.png','/manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(NAME).then(c=>c.addAll(STATIC)));self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('registro-validades-')&&name!==NAME)await caches.delete(name);await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||req.url.includes('/api/'))return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 event.respondWith((async()=>{
   try{const res=await fetch(req);if(res.ok&&STATIC.includes(url.pathname+url.search)){const c=await caches.open(NAME);c.put(req,res.clone());}return res;}
   catch{const cached=await caches.match(req);if(cached)return cached;if(req.mode==='navigate')return (await caches.match('/index.html'))||Response.error();return Response.error();}
 })());
});
