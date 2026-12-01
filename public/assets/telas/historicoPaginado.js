/* Tela "historicoPaginado" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaHistoricoPaginado(ctx, ...args) {
  const { $, H, csvAuditoria, header, isGeral, request, state, table, toast } = ctx;
async function historicoPaginado(){
 let pagina=1;const limite=25;const content=$('#content');
 content.innerHTML=header('Histórico de operações','Consulta por períodos, em páginas, sem carregar todo o histórico.')+`<section class="card card-pad"><div class="filter-row"><label>Início<input id="hist-inicio" type="date"></label><label>Fim<input id="hist-fim" type="date"></label><label>Operações<select id="hist-tipo"><option value="">Todas</option><option value="importacoes">Importações e conferências</option></select></label><button id="hist-filtrar" class="primary" type="button">Consultar período</button><button id="hist-exportar" class="btn-outline" type="button">Exportar CSV (período)</button></div><p id="hist-total" class="footer-hint"></p><div id="hist-tabela"></div><div class="pager"><button class="btn-outline" id="hist-prev">Anterior</button><span id="hist-page"></span><button class="btn-outline" id="hist-next">Próxima</button></div></section>`;
 async function carregar(){const params=new URLSearchParams({pagina:String(pagina),limite:String(limite)});if($('#hist-inicio').value)params.set('inicio',$('#hist-inicio').value);if($('#hist-fim').value)params.set('fim',$('#hist-fim').value);if($('#hist-tipo').value)params.set('tipo',$('#hist-tipo').value);if(isGeral()&&state.loja)params.set('loja',state.loja);const r=await request('/auditoria?'+params);if(state.route!=='auditoria')return;$('#hist-tabela').innerHTML=table(['Data','Usuário','Operação','Detalhes'],(r.registros||[]).map(x=>`<tr><td>${H(new Date(x.criado_em).toLocaleString('pt-BR'))}</td><td>${H(x.usuarios?.nome||x.usuario_id||'—')}</td><td>${H(x.acao)}</td><td><details><summary>Ver</summary><pre>${H(JSON.stringify(x.dados||{},null,2))}</pre></details></td></tr>`));$('#hist-page').textContent='Página '+pagina;$('#hist-prev').disabled=pagina<=1;$('#hist-next').disabled=!r.temProxima;$('#hist-total').textContent=`${(r.registros||[]).length} registro(s) nesta página.`;}
 $('#hist-exportar').onclick=async()=>{
   const btn=$('#hist-exportar');btn.disabled=true;
   try{
     const inicio=$('#hist-inicio').value,fim=$('#hist-fim').value;
     if(inicio&&fim&&inicio>fim)throw new Error('Período inválido: a data inicial é posterior à final.');
     const todos=[];let mais=true;
     for(let p=1;p<=40&&mais;p++){
       const args=new URLSearchParams({pagina:String(p),limite:'50'});
       if(inicio)args.set('inicio',inicio);if(fim)args.set('fim',fim);if($('#hist-tipo').value)args.set('tipo',$('#hist-tipo').value);
       if(isGeral()&&state.loja)args.set('loja',state.loja);
       const r=await request('/auditoria?'+args,{timeout:30000});
       todos.push(...(r.registros||[]));mais=!!r.temProxima;
     }
     if(mais)throw new Error('O período contém mais de 2.000 registros. Reduza o intervalo das datas antes de exportar para não gerar um relatório incompleto.');
     if(!todos.length)return toast('Nenhum registro encontrado para exportar.');
     const arquivo=new Blob([csvAuditoria(todos)],{type:'text/csv;charset=utf-8'});
     const url=URL.createObjectURL(arquivo),a=document.createElement('a');
     a.href=url;a.download=`historico-${inicio||'inicio'}-${fim||'fim'}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
     toast(`${todos.length} registro(s) de auditoria exportado(s).`);
   }catch(e){toast(e.message,true);}finally{btn.disabled=false;}
 };
 $('#hist-tipo').onchange=()=>{pagina=1;void carregar().catch(e=>toast(e.message,true));};
 $('#hist-filtrar').onclick=()=>{pagina=1;void carregar().catch(e=>toast(e.message,true));};$('#hist-prev').onclick=()=>{if(pagina>1){pagina--;void carregar().catch(e=>toast(e.message,true));}};$('#hist-next').onclick=()=>{pagina++;void carregar().catch(e=>toast(e.message,true));};await carregar();
}
  return historicoPaginado(...args);
}
