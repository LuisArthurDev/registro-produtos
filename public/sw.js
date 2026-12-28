// Service worker conservador: recursos estáticos ficam disponíveis offline; API nunca é cacheada.
const NAME='registro-validades-v186-estacao-de-impressao-imprimir-a-retirada';
const STATIC=['/','/index.html','/lancamentos.html','/visualizacao.html','/icon-192.png','/manifest.webmanifest','/assets/forms-glp1-console.js','/assets/app.css?v=186','/assets/app.js?v=186','/assets/auditoria-export.js','/assets/conciliacao-estoque.js','/assets/design.css?v=158','/assets/divergencias-saldo.js','/assets/download.js','/assets/estoque-importacao.js','/assets/filtro-conferencia-procfit.js','/assets/filtros-persistentes.js?v=132','/assets/foto-mapa.js?v=90','/assets/gondola.js','/assets/icones-acoes.js?v=80','/assets/launch-v85.css?v=86','/assets/ods.js','/assets/organizacao-secoes.js?v=97','/assets/organizar-acoes.js','/assets/paginacao-completa.js','/assets/procfit-txt.js','/assets/procfit.js','/assets/produtividade.js','/assets/push.js','/assets/queima-conciliacao-lotes.js','/assets/queima-grafico.js','/assets/queima-ods.js','/assets/queima-relatorio-xlsx.js','/assets/queima-xls.js','/assets/romaneio-importacao.js','/assets/romaneio-txt.js','/assets/scanner.js?v=168','/assets/som.js','/assets/tabelas-responsivas.js','/assets/telas/administradoresGeral.js','/assets/telas/controleValidade.js','/assets/telas/estacao-impressao.js','/assets/telas/generic.js','/assets/telas/glp1.js?v=172','/assets/telas/historicoPaginado.js','/assets/telas/lancamentos.js','/assets/telas/mapa-retirados.js','/assets/telas/mapas.js','/assets/telas/notificacoes.js','/assets/telas/painelGeral.js','/assets/telas/pendencias.js','/assets/telas/perdas.js','/assets/telas/produtos.js','/assets/telas/retirada.js','/assets/telas/retirada.js?v=172','/assets/telas/romaneios.js?v=172','/assets/telas/saldo.js','/assets/telas/transferenciasPainel.js','/assets/telas/usuarios.js?v=144','/assets/tentativa.js','/assets/validade.js','/assets/visualizacao.js?v=132','/assets/xls-linhas.js','/assets/zip.js'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(NAME).then(c=>c.addAll(STATIC)));self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith('registro-validades-')&&name!==NAME)await caches.delete(name);await self.clients.claim();})());});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||req.url.includes('/api/'))return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin)return;
 // V167: arquivo com versão (?v=) que já está guardado abre na hora, da cópia guardada, e o SW atualiza a cópia por
 // trás (se alguém esquecer de trocar o ?v=, a próxima abertura já vem certa). Sem versão: rede primeiro, como antes.
 if(url.searchParams.has('v')&&STATIC.includes(url.pathname+url.search)){
   event.respondWith((async()=>{
     const c=await caches.open(NAME),cached=await c.match(req);
     const daRede=fetch(req).then(res=>{if(res.ok)c.put(req,res.clone());return res;});
     if(cached){event.waitUntil(daRede.catch(()=>{}));return cached;}
     return daRede;
   })());
   return;
 }
 event.respondWith((async()=>{
   try{const res=await fetch(req);if(res.ok&&STATIC.includes(url.pathname+url.search)){const c=await caches.open(NAME);c.put(req,res.clone());}return res;}
   catch{const cached=await caches.match(req);if(cached)return cached;if(req.mode==='navigate')return (await caches.match('/index.html'))||Response.error();return Response.error();}
 })());
});
