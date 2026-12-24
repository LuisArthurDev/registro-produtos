/* Tela "saldo" — separada de app.js na V93, com o código da tela INALTERADO.
 * As dependências chegam do app.js por parâmetro (mesmo padrão de organizacao-secoes.js e visualizacao.js).
 * Lista gerada por análise de escopo: só constantes e funções do app.js, nunca variáveis mutáveis. */
export function telaSaldo(ctx, ...args) {
  const { $, H, compararMapaSaldo, confirmDialog, dtBR, exportCsv, getMaps, header, lerODS, nowBrISO, parseCSV, prepararImportacaoEstoque, request, state, table, toast, urlWithLoja } = ctx;
async function saldo(){
 const r=await request(urlWithLoja('/estoque'));const registros=r.registros||[];
 $('#content').innerHTML=header('Atualizar Estoque','Saldo do Procfit por produto na loja. Independente das quantidades dos mapas de validade.')+
 `<section class="card card-pad"><div class="filter-row"><input id="saldo-search" class="wide" placeholder="Pesquisar EAN, código ou descrição"><button type="button" class="btn-outline" id="saldo-divergencias">Conferir Mapa × Saldo (CSV)</button></div><p id="saldo-divergencias-status" class="footer-hint">Compara somente os mapas ativos dos funcionários com o saldo importado, sem alterar registros.</p><div id="saldo-table"></div></section>
 <section class="card card-pad" style="margin-top:18px"><h2>Importar saldo por CSV ou ODS</h2><p>Compatível com o relatório Procfit (Empresa, C.Estoque, Produto, EAN, Secao e Saldo). Linhas incorretas são ignoradas e relatadas, sem interromper toda a importação.</p>
 <input type="file" accept=".ods,.csv,text/csv,application/vnd.oasis.opendocument.spreadsheet" id="import-csv">
 <div class="form-actions"><button class="primary" id="start-import" type="button">Importar ODS / CSV</button></div>
 <pre id="import-progress" class="import-report" role="status" aria-live="polite"></pre></section>`;
 const render=q=>$('#saldo-table').innerHTML=table(['EAN','Código interno','Descrição','Seção','Saldo Procfit','Atualização'],registros.filter(x=>[x.ean,x.codigo_interno,x.descricao,x.secao].join(' ').toLowerCase().includes(q)).slice(0,500).map(x=>`<tr><td>${H(x.ean)}</td><td>${H(x.codigo_interno)}</td><td>${H(x.descricao)}</td><td>${H(x.secao)}</td><td>${H(x.quantidade)}</td><td>${dtBR(x.atualizado_em)}</td></tr>`));
 render('');$('#saldo-search').oninput=e=>render(e.target.value.toLowerCase());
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

 $('#start-import').onclick=async()=>{
  const file=$('#import-csv').files[0];if(!file)return toast('Selecione um arquivo ODS ou CSV.',true);
  const btn=$('#start-import'),progress=$('#import-progress');btn.disabled=true;
  try{
   progress.textContent='Lendo arquivo de estoque…';
   const linhas=file.name.toLowerCase().endsWith('.ods')?await lerODS(file):parseCSV(await file.text());
   const {itens,resumo,amostras}=prepararImportacaoEstoque(linhas,{loja:state.user.perfil==='geral'?state.loja:state.user.loja});
   if(!itens.length)throw new Error('Nenhuma linha válida. Revise o relatório de importação.');
   if(!await confirmDialog('Importar estoque',`Foram encontradas ${itens.length} linhas aproveitáveis. ${resumo.semIdentificador+resumo.saldoInvalido} linha(s) foram descartadas. Continuar?`)){
    progress.textContent='Importação cancelada. '+JSON.stringify(resumo,null,2);return;
   }
   const total={importados:0,recuperados:0,duplicados:0,ignoradosTotal:0};const ignorados=[...amostras];
   for(let i=0;i<itens.length;i+=250){
    progress.textContent=`Importando ${Math.min(i+250,itens.length)} de ${itens.length}…`;
    const resultado=await request('/estoque',{method:'POST',body:{itens:itens.slice(i,i+250),...(state.user.perfil==='geral'?{loja:state.loja}:{})},timeout:60000});
    for(const k of Object.keys(total))total[k]+=Number(resultado[k])||0;
    ignorados.push(...(resultado.ignorados||[]).slice(0,Math.max(0,30-ignorados.length)));
   }
   progress.textContent=`Importação concluída.\nSaldos importados: ${total.importados}\nEANs recuperados por Código Interno: ${total.recuperados}\nEANs repetidos no lote: ${total.duplicados}\nLinhas sem identificação ou saldo válido: ${resumo.semIdentificador+resumo.saldoInvalido+total.ignoradosTotal}\nSeções ignoradas: ${resumo.secaoIgnorada}\nOutras lojas: ${resumo.outraLoja}\nAmostras: ${JSON.stringify(ignorados.slice(0,12),null,2)}`;
   toast(`${total.importados} saldos importados. ${total.recuperados} EANs recuperados.`,false);
  }catch(e){progress.textContent+='\nErro: '+e.message;toast('Falha na importação: '+e.message,true);}finally{btn.disabled=false;}
 };
}
  return saldo(...args);
}
