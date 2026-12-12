// Service worker conservador: recursos estáticos ficam disponíveis offline; API nunca é cacheada.
const NAME='registro-validades-v161-invalidar-romaneio-bipagem-acessivel';
const STATIC=['/','/index.html','/lancamentos.html','/visualizacao.html','/icon-192.png','/manifest.webmanifest','/assets/app.css?v=161','/assets/app.js?v=161','/assets/auditoria-export.js','/assets/conciliacao-estoque.js','/assets/design.css?v=158','/assets/divergencias-saldo.js','/assets/download.js','/assets/estoque-importacao.js','/assets/filtro-conferencia-procfit.js','/assets/filtros-persistentes.js?v=132','/assets/foto-mapa.js?v=90','/assets/icones-acoes.js?v=80','/assets/launch-v85.css?v=86','/assets/ods.js','/assets/organizacao-secoes.js?v=97','/assets/organizar-acoes.js','/assets/paginacao-completa.js','/assets/procfit-txt.js','/assets/procfit.js','/assets/produtividade.js','/assets/push.js','/assets/queima-conciliacao-lotes.js','/assets/queima-grafico.js','/assets/queima-ods.js','/assets/queima-relatorio-xlsx.js','/assets/queima-xls.js','/assets/romaneio-importacao.js','/assets/scanner.js?v=150','/assets/som.js','/assets/tabelas-responsivas.js','/assets/telas/administradoresGeral.js','/assets/telas/controleValidade.js','/assets/telas/generic.js','/assets/telas/historicoPaginado.js','/assets/telas/lancamentos.js','/assets/telas/mapas.js','/assets/telas/notificacoes.js','/assets/telas/painelGeral.js','/assets/telas/pendencias.js','/assets/telas/perdas.js','/assets/telas/produtos.js','/assets/telas/romaneios.js?v=157','/assets/telas/saldo.js','/assets/telas/transferencia.js?v=152','/assets/telas/transferenciasPainel.js','/assets/telas/usuarios.js?v=144','/assets/tentativa.js','/assets/validade.js','/assets/visualizacao.js?v=132','/assets/xls-linhas.js','/assets/zip.js'];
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
