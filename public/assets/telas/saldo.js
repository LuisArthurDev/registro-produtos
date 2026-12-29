/* Tela "saldo" (menu Atualizar Estoque) — separada de app.js na V93.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * V180: importação (colar/arquivo) movida para um modal; barra de progresso 0–100% e envio em paralelo. */
export function telaSaldo(ctx, ...args) {
  const { $, H, carregarTodasPaginas, compararMapaSaldo, confirmDialog, dtBR, exportCsv, getMaps, header, lerODS, linhasDoTextoCopiado, nowBrISO, parseCSV, prepararImportacaoEstoque, produtosConhecidos, request, state, table, toast, urlWithLoja } = ctx;
async function saldo(){
 const rotaAlvo=state.route;
// V179: lê em páginas; o cadastro inteiro do Procfit não cabe em uma resposta só.
 let registros=await carregarTodasPaginas(request,urlWithLoja('/estoque'));
 if(state.route!==rotaAlvo)return;   // trocou de aba enquanto carregava
 $('#content').innerHTML=header('Atualizar Estoque','Saldo do Procfit por produto na loja. Independente das quantidades dos mapas de validade.',
 `<button class="primary" id="abrir-importar" type="button" data-icon-keep-label="true">Importar do Procfit</button>`)+
 `<div id="saldo-negativos"></div>
 <section class="card card-pad"><div class="filter-row"><input id="saldo-search" class="wide" placeholder="Pesquisar EAN, código ou descrição"><select id="saldo-filtro" aria-label="Filtrar por saldo"><option value="">Todos os saldos</option><option value="negativo">Estoque negativo</option><option value="zerado">Estoque zerado</option><option value="positivo">Com estoque</option></select><button type="button" class="btn-outline" id="saldo-divergencias">Conferir Mapa × Saldo (CSV)</button></div><p id="saldo-divergencias-status" class="footer-hint">Compara somente os mapas ativos dos funcionários com o saldo importado, sem alterar registros.</p><p id="saldo-contagem" class="footer-hint"></p><div id="saldo-table"></div></section>
 <dialog id="importar-dialog" class="dialog dialog-wide" aria-labelledby="importar-titulo">
  <div class="modal-head"><h2 id="importar-titulo">Importar estoque do Procfit</h2><div class="modal-actions"><button type="button" class="icon-button" id="importar-fechar" aria-label="Fechar">&times;</button></div></div>
  <div class="dialog-inner">
   <h3>Colar do Procfit (CTRL + V)</h3><p>Na consulta de estoque do Procfit, selecione tudo, use CTRL + C e cole no campo abaixo. Nada é gravado antes de você confirmar.</p>
   <textarea id="saldo-colar" class="saldo-colar" rows="3" spellcheck="false" autocomplete="off" aria-label="Colar o estoque copiado do Procfit" placeholder="Clique aqui e use CTRL + V"></textarea>
   <div id="saldo-previa" role="status" aria-live="polite"></div>
   <div class="form-actions"><button class="primary" id="colar-importar" type="button" data-icon-keep-label="true" disabled>Importar texto colado</button><button class="btn-outline" id="colar-limpar" type="button" data-icon-keep-label="true" hidden>Limpar</button></div>
   <details class="saldo-arquivo"><summary>Importar por arquivo ODS ou CSV</summary><p>Relatório do Procfit com as colunas Empresa, C.Estoque, Produto, EAN, Secao e Saldo.</p>
   <input type="file" accept=".ods,.csv,text/csv,application/vnd.oasis.opendocument.spreadsheet" id="import-csv">
   <div class="form-actions"><button class="btn-outline" id="start-import" type="button">Importar ODS / CSV</button></div></details>
   <pre id="import-progress" class="import-report" role="status" aria-live="polite"></pre>
  </div>
 </dialog>
 <dialog id="import-progresso" class="progresso-dialog" aria-label="Importando estoque"><div class="progresso-inner">
  <div class="progresso-anel" id="progresso-anel"><strong id="progresso-pct">0%</strong></div>
  <p id="progresso-texto">Preparando…</p><p class="progresso-aviso">Não feche esta tela.</p></div></dialog>`;
 const num=n=>Number(n).toLocaleString('pt-BR');
 const negativos=()=>registros.filter(x=>Number(x.quantidade)<0).sort((a,b)=>Number(a.quantidade)-Number(b.quantidade));
 const doFiltro={negativo:q=>q<0,zerado:q=>q===0,positivo:q=>q>0};
 const render=()=>{
  const q=$('#saldo-search').value.trim().toLowerCase(),f=$('#saldo-filtro').value;
  const lista=(f==='negativo'?negativos():registros).filter(x=>(!f||doFiltro[f](Number(x.quantidade)))&&[x.ean,x.codigo_interno,x.descricao,x.secao].join(' ').toLowerCase().includes(q));
  $('#saldo-contagem').textContent=`${num(lista.length)} produto(s)${lista.length>500?' · mostrando os 500 primeiros, use a pesquisa para achar os outros':''}`;
  $('#saldo-table').innerHTML=table(['EAN','Código interno','Descrição','Seção','Saldo Procfit','Atualização'],lista.slice(0,500).map(x=>`<tr><td>${H(x.ean)}</td><td>${H(x.codigo_interno)}</td><td>${H(x.descricao)}</td><td>${H(x.secao)}</td><td>${Number(x.quantidade)<0?`<strong class="saldo-negativo">${H(num(x.quantidade))}</strong> <span class="pill red">Negativo</span>`:H(x.quantidade)}</td><td>${dtBR(x.atualizado_em)}</td></tr>`));
 };
 const avisar=()=>{
  const n=negativos().length;
  $('#saldo-negativos').innerHTML=n?`<div class="notice warn aviso-negativos"><span><strong>${num(n)} ${n===1?'produto':'produtos'} com estoque negativo</strong> no Procfit. Confira a contagem e corrija o saldo lá.</span><button type="button" class="btn-outline" id="neg-ver" data-icon-keep-label="true">Ver produtos</button><button type="button" class="btn-outline" id="neg-csv" data-icon-keep-label="true">Exportar CSV</button></div>`:'';
  if(!n)return;
  $('#neg-ver').onclick=()=>{$('#saldo-filtro').value='negativo';$('#saldo-search').value='';render();$('#saldo-contagem').scrollIntoView({behavior:'smooth',block:'center'});};
  $('#neg-csv').onclick=()=>exportCsv('estoque-negativo-'+nowBrISO()+'.csv',['EAN','Código interno','Descrição','Seção','Saldo Procfit','Atualização'],negativos().map(x=>[x.ean,x.codigo_interno,x.descricao,x.secao,x.quantidade,dtBR(x.atualizado_em)]));
 };
 // O aviso do Dashboard abre a tela já filtrada nos negativos.
 $('#saldo-filtro').value=sessionStorage.getItem('rv-saldo-filtro')||'';sessionStorage.removeItem('rv-saldo-filtro');
 render();avisar();$('#saldo-search').oninput=render;$('#saldo-filtro').onchange=render;
 $('#saldo-divergencias').onclick=async()=>{
   const botao=$('#saldo-divergencias'),status=$('#saldo-divergencias-status');botao.disabled=true;
   status.textContent='Carregando mapas ativos para conferência...';
   try{
     const mapasAtivos=await getMaps();
     const analise=compararMapaSaldo(mapasAtivos,registros);
     const diferentes=analise.filter(x=>x.situacao!=='Conferido');
     status.textContent=`${analise.length} EAN(s) comparados · ${diferentes.length} divergência(s). O relatório mostra diferenças de quantidade, não comprova erro de estoque.`;
     exportCsv('divergencias-mapa-procfit-'+nowBrISO()+'.csv',
       ['EAN','Código interno','Descrição','Qtd. mapas de funcionários','Saldo Procfit importado','Diferença saldo-mapa','Situação'],
       analise.map(x=>[x.ean,x.codigo_interno,x.descricao,x.quantidade_mapa,x.saldo_procfit??'Sem informação',x.diferenca??'',x.situacao]));
     toast('Relatório de divergências gerado.');
   }catch(err){status.textContent='Não foi possível comparar: '+err.message;toast(err.message,true);}
   finally{botao.disabled=false;}
 };

 const importDlg=$('#importar-dialog'),progress=$('#import-progress');
 $('#abrir-importar').onclick=()=>{importDlg.showModal();$('#saldo-colar').focus();};
 $('#importar-fechar').onclick=()=>{if(!rodandoImport)importDlg.close();};
 importDlg.addEventListener('cancel',e=>{if(rodandoImport)e.preventDefault();});
 const linhasDoResumo=r=>[
  [r.negativos,'com estoque negativo (entram e ficam no aviso)'],[r.zerados,'com estoque zero'],
  [r.inativosZerados,'inativos com estoque zero, fora da importação'],[r.secaoIgnorada,'de seções ocultas (brinde, serviço, default)'],
  [r.outraLoja,'de outra loja'],[r.saldoInvalido,'com saldo ilegível'],[r.semIdentificador,'sem EAN e sem código']
 ].filter(([n])=>n).map(([n,t])=>`${num(n)} ${t}`);
 const preparar=async linhas=>{
  const mapas=await getMaps();
  const p=prepararImportacaoEstoque(linhas,{loja:state.user.perfil==='geral'?state.loja:state.user.loja,conhecidos:produtosConhecidos(registros,mapas)});
  if(!p.itens.length)throw new Error(p.resumo.outraLoja?'As linhas são de outra loja. Nada foi importado.':'Nenhuma linha válida para importar.');
  return p;
 };
 // V180: envio em paralelo (4 lotes ao mesmo tempo, 300 por lote) com a tela escurecida e o anel de 0 a 100%.
 let rodandoImport=false;
 const progressoDlg=$('#import-progresso');
 progressoDlg.addEventListener('cancel',e=>{if(rodandoImport)e.preventDefault();});
 const enviarLotes=async(itens,amostras)=>{
  const LOTE=300,loja=state.user.perfil==='geral'?{loja:state.loja}:{};
  const lotes=[];for(let i=0;i<itens.length;i+=LOTE)lotes.push(itens.slice(i,i+LOTE));
  const total={importados:0,recuperados:0,duplicados:0,ignoradosTotal:0,tiradosDoMapa:0},ignorados=[...amostras];
  let feitos=0,prox=0,erro=null;
  const anel=$('#progresso-anel'),pct=$('#progresso-pct'),txt=$('#progresso-texto');
  const pinta=()=>{const p=itens.length?Math.min(100,Math.round(feitos/itens.length*100)):100;anel.style.setProperty('--p',p);pct.textContent=p+'%';txt.textContent=`${num(feitos)} de ${num(itens.length)} produtos`;};
  rodandoImport=true;progressoDlg.showModal();pinta();
  // Repetir um lote é seguro: o servidor grava por loja e produto; cada EAN está em um lote só.
  const worker=async()=>{while(prox<lotes.length&&!erro){const lote=lotes[prox++];
   try{const r=await request('/estoque',{method:'POST',body:{itens:lote,...loja},timeout:60000,retries:2});
    for(const k of Object.keys(total))total[k]+=Number(r[k])||0;
    if(ignorados.length<30)ignorados.push(...(r.ignorados||[]).slice(0,30-ignorados.length));
    feitos+=lote.length;pinta();
   }catch(e){erro=e;}}};
  try{await Promise.all(Array.from({length:Math.min(4,lotes.length)},worker));}
  finally{rodandoImport=false;progressoDlg.close();}
  if(erro)throw new Error(`${erro.message} Foram gravados ${num(total.importados)} de ${num(itens.length)}. Importe de novo para completar.`);
  return {total,ignorados};
 };
 // Caminho único do arquivo e do texto colado. Devolve true quando gravou.
 const importar=async({itens,resumo,amostras})=>{
  if(!await confirmDialog('Atualizar estoque',`Gravar o saldo de ${num(itens.length)} produtos?${resumo.negativos?` ${num(resumo.negativos)} deles estão com estoque negativo.`:''}`)){progress.textContent='Importação cancelada. Nada foi gravado.';return false;}
  const {total,ignorados}=await enviarLotes(itens,amostras);
  progress.textContent=['Importação concluída.',`Saldos gravados: ${num(total.importados)}`,...linhasDoResumo(resumo),
   total.recuperados?`EANs recuperados pelo código interno: ${num(total.recuperados)}`:'',total.duplicados?`EANs repetidos: ${num(total.duplicados)}`:'',
   total.ignoradosTotal?`Recusados pelo servidor ou repetidos: ${num(total.ignoradosTotal)}`:'',
   total.tiradosDoMapa?`Itens tirados do mapa por estoque zerado: ${num(total.tiradosDoMapa)} (confira em "Itens tirados do mapa")`:'',
   ...(ignorados.length?['','Exemplos do que ficou de fora:',...ignorados.slice(0,12).map(x=>`· ${x.codigo_interno||'sem código'} / ${x.ean||'sem EAN'}: ${x.motivo}`)]:[])].filter((x,i,v)=>x||v[i+1]?.startsWith('Exemplos')).join('\n');
  toast(`${num(total.importados)} saldos gravados.${resumo.negativos?` ${num(resumo.negativos)} com estoque negativo.`:''}${total.tiradosDoMapa?` ${num(total.tiradosDoMapa)} tirado(s) do mapa por estoque zerado.`:''}`,false);
  try{registros=await carregarTodasPaginas(request,urlWithLoja('/estoque'));if(document.contains(progress)){render();avisar();}}
  catch(e){toast('Saldos gravados, mas a lista não atualizou: '+e.message,true);}
  return true;
 };
 const falhou=e=>{progress.textContent='Erro: '+e.message;toast('Falha na importação: '+e.message,true);};

 $('#start-import').onclick=async()=>{
  const file=$('#import-csv').files[0];if(!file)return toast('Selecione um arquivo ODS ou CSV.',true);
  const btn=$('#start-import');btn.disabled=true;
  try{
   progress.textContent='Lendo arquivo de estoque…';
   await importar(await preparar(file.name.toLowerCase().endsWith('.ods')?await lerODS(file):parseCSV(await file.text())));
  }catch(e){falhou(e);}finally{btn.disabled=false;}
 };

 // V179: o texto colado (dezenas de milhares de linhas) não é escrito no campo, para o navegador não travar.
 const campo=$('#saldo-colar'),previa=$('#saldo-previa'),botao=$('#colar-importar');let colado=null,vez=0;
 const limparColado=()=>{vez++;colado=null;campo.value='';previa.innerHTML='';botao.disabled=true;$('#colar-limpar').hidden=true;};
 const lerColado=async texto=>{
  limparColado();const minha=vez;progress.textContent='';previa.textContent='Lendo o que foi colado…';$('#colar-limpar').hidden=false;
  await new Promise(r=>setTimeout(r,30));
  try{
   const p=await preparar(linhasDoTextoCopiado(texto));if(minha!==vez)return;
   colado=p;botao.disabled=false;
   previa.innerHTML=`<div class="notice"><strong>${num(p.itens.length)} produtos prontos para importar</strong> de ${num(p.resumo.lidas)} linhas coladas.<ul>${linhasDoResumo(p.resumo).map(x=>`<li>${H(x)}</li>`).join('')}</ul></div>`;
  }catch(e){if(minha===vez)previa.innerHTML=`<div class="notice warn">${H(e.message)}</div>`;}
 };
 campo.addEventListener('paste',e=>{const texto=e.clipboardData?.getData('text/plain');if(!texto)return;e.preventDefault();lerColado(texto);});
 campo.oninput=()=>{if(campo.value.includes('\t'))lerColado(campo.value);}; // teclados que colam sem o evento
 $('#colar-limpar').onclick=limparColado;
 botao.onclick=async()=>{
  if(!colado)return;botao.disabled=true;campo.disabled=true;
  try{if(await importar(colado))limparColado();}catch(e){falhou(e);}finally{campo.disabled=false;botao.disabled=!colado;}
 };
}
  return saldo(...args);
}
