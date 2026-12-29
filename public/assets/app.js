import { resumoLancamentosPorFuncionario } from './produtividade.js';
import { csvAuditoria } from './auditoria-export.js';
import { compararMapaSaldo } from './divergencias-saldo.js';
import { lerODS } from './ods.js';
import { abrirImportacaoFoto } from './foto-mapa.js?v=90';
import { baixarArquivoBinario } from './download.js';
import { linhasDoTextoCopiado, prepararImportacaoEstoque, produtosConhecidos } from './estoque-importacao.js';
import { iniciarTabelasResponsivas } from './tabelas-responsivas.js';
import { chaveFiltros, capturarFiltros, restaurarFiltros, iniciarPersistenciaFiltros } from './filtros-persistentes.js?v=132';
import { gerarTxtProcfit, ITENS_POR_PARTE_PADRAO } from './procfit-txt.js';
import { conciliarMapaComEstoque } from './conciliacao-estoque.js';
import { filtrarMapasParaConferencia } from './filtro-conferencia-procfit.js';
import { carregarTodasPaginas } from './paginacao-completa.js';
import { renderVisualizacao } from './visualizacao.js?v=132';
import { renderOrganizacaoSecoes } from './organizacao-secoes.js?v=97';
import { instalarIconesDeAcao } from './icones-acoes.js?v=80';
import { instalarOrganizacaoDeAcoes } from './organizar-acoes.js';
import { resumoQueima } from './queima-grafico.js';
import { prazoInsuficienteParaQueima, limiteMinimoQueima } from './queima-xls.js';
import { lerArquivoQueimaOds } from './queima-ods.js';
import { lerRelatorioQueimaXlsx } from './queima-relatorio-xlsx.js';
import { executarQueimaEmLotes } from './queima-conciliacao-lotes.js';
import { abrirScannerEAN, fecharScanner } from './scanner.js?v=168';
import { iniciarSomBipe } from './som.js';
import { mascararValidade, validadeParaISO } from './validade.js';
import { elegivelTentativaVenda } from './tentativa.js';
import { associarPush, ativarPush, desassociarPush, recusarPush, escolhaPush, transferirEscolhaParaConta, prepararPush, diagnosticarPush } from './push.js';
import { telaLancamentos } from './telas/lancamentos.js';
import { telaMapas } from './telas/mapas.js';
import { telaProdutos } from './telas/produtos.js';
import { telaPendencias } from './telas/pendencias.js';
import { telaSaldo } from './telas/saldo.js';
import { telaMapaRetirados } from './telas/mapa-retirados.js';   // V185
import { telaPainelGeral } from './telas/painelGeral.js';
import { telaAdministradoresGeral } from './telas/administradoresGeral.js';
import { telaUsuarios } from './telas/usuarios.js?v=144';
import { telaControleValidade } from './telas/controleValidade.js';
import { telaNotificacoes } from './telas/notificacoes.js';
import { telaHistoricoPaginado } from './telas/historicoPaginado.js';
import { telaGeneric } from './telas/generic.js';
import { lerPreco, precoParaCampo } from './gondola.js';
import { telaTransferenciasPainel } from './telas/transferenciasPainel.js';
import { telaPerdas } from './telas/perdas.js';
import { telaRomaneios } from './telas/romaneios.js?v=172';
import { telaRetirada } from './telas/retirada.js?v=172';
import { telaGlp1 } from './telas/glp1.js?v=172';
import { lerArquivoRomaneios } from './romaneio-importacao.js';
/* Registro de Validades — frontend unificado. Não armazene chaves administrativas aqui. */
iniciarTabelasResponsivas();
iniciarSomBipe();   // V139: bipe ao ler código (câmera e leitor físico) em todo o site
const $=s=>document.querySelector(s);
const H=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TOKEN_KEY='rv_session', PENDING_KEY='rv_pending_launch', STORE_KEY='rv_loja';
// A escolha é exclusiva de cada administrador/loja; não reutilizar entre logins.
const chaveMapaDestino=(usuario)=>`rv_mapa_destino_v32_${usuario?.id||''}_${usuario?.loja||''}`;
const chaveTipoCodigo=(usuario)=>`rv_codigo_tipo_v86_${usuario?.id||''}_${usuario?.loja||''}`;
const chaveRascunho=(usuario)=>`rv_rascunho_lancamento_v89_${usuario?.id||''}_${usuario?.loja||''}`;
const chaveUltimos=(usuario)=>`rv_ultimos_lancamentos_v89_${usuario?.id||''}_${usuario?.loja||''}`;
// Transferência efêmera de um login já confirmado no servidor para a página móvel.
const AUTH_BRIDGE_KEY='rv_login_validado_para_lancamentos_v1';
const special=['Estoque','Termolabil','Psicotropicos','Antibioticos'];
// V95: menu agrupado por tarefa (só a ordem de exibição muda; rotas e permissões são as mesmas).
// V170: menu por categorias — Rotina, Operação, Cadastros e Configurações.
const menus=[['romaneios','box-out','Retiradas'],['imprimir-retirada','truck','Imprimir Retirada'],['contagem-glp1','syringe','Contagem GLP-1'],['dashboard','dashboard','Dashboard'],['mapas','clipboard','Mapa de Validade'],['controle-validade','calendar','Controle de Validade'],['queima','recycle','Queima'],['perdas','package-x','Perdas'],['estoque-mapa','warehouse','Estoque'],['mapa-retirados','package-x','Itens tirados do mapa'],['transferencias','arrows','Transferências'],['sinalizacoes','flag','Sinalizados'],['pendencias','alert','Pendências'],['saldo','scale','Atualizar Estoque'],['produtos','barcode','Produtos EAN'],['usuarios','users','Funcionários'],['organizacao-secoes','board','Seções'],['auditoria','history','Histórico'],['notificacoes','bell','Notificações']];
const GRUPO_MENU={romaneios:'Rotina','imprimir-retirada':'Rotina','contagem-glp1':'Rotina',dashboard:'Operação',mapas:'Operação','controle-validade':'Operação',queima:'Operação',perdas:'Operação','estoque-mapa':'Operação','mapa-retirados':'Operação',transferencias:'Operação',sinalizacoes:'Operação',pendencias:'Operação',saldo:'Cadastros',produtos:'Cadastros',usuarios:'Cadastros','organizacao-secoes':'Cadastros',auditoria:'Configurações',notificacoes:'Configurações'};
// Indicadores de novidades do menu. Estado de leitura separado por usuário, loja e aba.
const ABAS_NOVIDADES=['sinalizacoes','perdas','queima','transferencias'];
const novidadesEstado={ultimos:{},consultando:false,temporizador:null,geracao:0};
function chaveNovidades(aba){return `rv_novidades_v82_${state.user?.id||''}_${state.user?.loja||state.loja}_${aba}`;}
function atualizarBolinhasNovidades(){
 for(const aba of ABAS_NOVIDADES){
  const btn=$('#menu [data-route="'+aba+'"]');if(!btn)continue;
  const ultimo=novidadesEstado.ultimos[aba]||'';
  const visto=localStorage.getItem(chaveNovidades(aba))||'';
  const nova=!!ultimo&&(!visto||ultimo>visto);
  btn.classList.toggle('nav-has-new',nova);
  const titulo=btn.querySelector('.nav-label')?.textContent?.trim()||aba;
  btn.setAttribute('aria-label',titulo+(nova?' — há novidades não vistas':''));
  btn.title=titulo+(nova?' · novidades não vistas':'');
 }
}
async function consultarNovidades(){
 if(!state.user||!isAdmin()||novidadesEstado.consultando||document.hidden)return;
 const geracao=novidadesEstado.geracao,usuario=state.user.id;
 novidadesEstado.consultando=true;
 try{
  const resposta=await request('/abas/novidades',{timeout:12000,retries:0});
  if(geracao!==novidadesEstado.geracao||state.user?.id!==usuario)return;
  novidadesEstado.ultimos=resposta.ultimos||{};
  atualizarBolinhasNovidades();
 }catch(erro){console.warn('Indicadores de novidades indisponíveis:',erro.message);}
 finally{novidadesEstado.consultando=false;}
}
function iniciarNovidades(){
 novidadesEstado.geracao++;
 novidadesEstado.ultimos={};
 if(novidadesEstado.temporizador)clearInterval(novidadesEstado.temporizador);
 novidadesEstado.temporizador=null;
 if(!isAdmin()||IS_VIEW_PAGE||IS_LAUNCH_PAGE)return;
 void consultarNovidades();
 novidadesEstado.temporizador=setInterval(()=>{void consultarNovidades();},90000);
}
function marcarNovidadesComoVistas(aba){
 if(!ABAS_NOVIDADES.includes(aba)||!isAdmin())return;
 const ultima=novidadesEstado.ultimos[aba];
 if(ultima){
  const chave=chaveNovidades(aba),anterior=localStorage.getItem(chave)||'';
  if(ultima>anterior)localStorage.setItem(chave,ultima);
 }
 atualizarBolinhasNovidades();
 // Se ainda não houve consulta, buscar o marcador e registrar a abertura,
 // sem considerar como vistas novidades recebidas em consultas posteriores.
 if(!ultima){
  const usuario=state.user?.id,geracao=novidadesEstado.geracao;
  void request('/abas/novidades',{timeout:12000,retries:0}).then(r=>{
   if(geracao!==novidadesEstado.geracao||usuario!==state.user?.id)return;
   novidadesEstado.ultimos=r.ultimos||{};
   const recebida=novidadesEstado.ultimos[aba];
   if(recebida){const chave=chaveNovidades(aba),visto=localStorage.getItem(chave)||'';if(recebida>visto)localStorage.setItem(chave,recebida);}
   atualizarBolinhasNovidades();
  }).catch(()=>{});
 }
}
const menusGeral=[['painel-geral','shield','Painel Geral'],['admins-geral','users','Administradores de loja'],['notificacoes','bell','Notificações']];
// Ícones SVG locais: tamanhos e traços uniformes, sem dependência de CDN.
const menuIconPaths={
 dashboard:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
 clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18m-13 5 2 2 4-4"/>',
 'package-x':'<path d="m12 3-9 5v9l9 5 9-5V8l-9-5Zm0 0v19M3 8l9 5 9-5"/><path d="m15 15 4 4m0-4-4 4"/>',
 warehouse:'<path d="M3 21V9l9-6 9 6v12H3ZM3 10h18M7 21v-8h10v8M10 13v8M14 13v8"/>',
 scale:'<path d="M12 3v18M5 7h14M7 7l-4 8h8L7 7Zm10 0-4 8h8l-4-8ZM8 21h8"/>',
 barcode:'<path d="M3 5v14M6 7v10M9 5v14M13 7v10M16 5v14M20 7v10"/>',
 recycle:'<path d="m7 7 3-5 3 5M10 2 5 11h5m9-1 3 5h-6m6 0-5 6h-5m-4-5-5-2 2-3m-2 3 5 7h6"/>',
 arrows:'<path d="M3 7h18m-5-4 5 4-5 4M21 17H3m5-4-5 4 5 4"/>',
 truck:'<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
 flag:'<path d="M5 21V4m0 1c6-3 8 3 15 0v11c-7 3-9-3-15 0"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5"/>',
 board:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M6 8h1m4 4h2m5-5h1"/>',
 history:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2"/>',
 alert:'<path d="m12 3 10 18H2L12 3Zm0 7v4m0 4h.01"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 10h18c0-2-3-3-3-10ZM10 21h4"/>',
 shield:'<path d="m12 2 9 4v6c0 5-3.4 8-9 10-5.6-2-9-5-9-10V6l9-4Zm-4 10 3 3 5-6"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5m5 5H9"/>',
 launch:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
 // V155: Retiradas (caixa saindo) com ícone próprio.
 'box-out':'<path d="M21 13v5l-9 4-9-4v-5M3 13l9 4 9-4M12 17v5"/><path d="M12 11V2M8 6l4-4 4 4"/>',
 // V170: Contagem GLP-1 (caneta injetora).
 syringe:'<path d="m18 2 4 4M17 7l3-3M19 9 8.7 19.3a2 2 0 0 1-2.8 0l-1.2-1.2a2 2 0 0 1 0-2.8L15 5M9 11l4 4M5 19l-3 3M14 4l6 6"/>'
};
function navIcon(name){return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${menuIconPaths[name]||menuIconPaths.dashboard}</svg>`;}

const SIDEBAR_KEY='rv_sidebar_recolhido_v53';
// O mesmo app atende ao painel e à página dedicada para lançamentos no Vercel.
const IS_LAUNCH_PAGE=location.pathname.replace(/\/+$/, '')==='/lancamentos.html';
const IS_VIEW_PAGE=location.pathname.replace(/\/+$/, '')==='/visualizacao.html';

const state={token:localStorage.getItem(TOKEN_KEY)||sessionStorage.getItem(TOKEN_KEY)||'',user:null,route:'dashboard',loja:localStorage.getItem(STORE_KEY)||'151',mapRows:[],staff:[],pending:null};
let toastTimeout;
/* V147: o aviso entra na "top layer" (popover) para ficar à frente dos <dialog> abertos com showModal(),
 * que ficam acima de qualquer z-index. Reabrir o popover o coloca acima do modal mais recente. */
function toast(msg,error=false){const el=$('#toast');el.textContent=msg;el.classList.toggle('error',!!error);
 if(typeof el.showPopover==='function'){try{if(!el.popover)el.popover='manual';if(el.matches(':popover-open'))el.hidePopover();el.showPopover();}catch{}}
 requestAnimationFrame(()=>el.classList.add('show'));clearTimeout(toastTimeout);
 toastTimeout=setTimeout(()=>{el.classList.remove('show');toastTimeout=setTimeout(()=>{try{if(el.matches(':popover-open'))el.hidePopover();}catch{}},260);},5200);}
// Modal aberto com o aviso já na tela: traz o aviso de volta para a frente.
new MutationObserver(ms=>{const el=document.getElementById('toast');if(!el?.classList.contains('show'))return;
 if(ms.some(m=>m.target.tagName==='DIALOG'&&m.target.open)){try{el.hidePopover();el.showPopover();}catch{}}
}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['open']});
const dataBR=x=>{if(!x)return '—';const y=String(x).slice(0,10);const m=y.match(/^(\d{4})-(\d\d)-(\d\d)/);return m?`${m[3]}/${m[2]}/${m[1]}`:H(y);};
const dtBR=x=>{if(!x)return '—';const d=new Date(x);return Number.isNaN(+d)?String(x):new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(d);};
function nowBrISO(){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
function mesBrasil(timestamp){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date(timestamp)).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}`;}
const newId=()=>globalThis.crypto?.randomUUID?.()||`rv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
function statusVal(d,secao='',emQueima=false){const n=Date.parse(`${String(d).slice(0,10)}T12:00:00Z`),h=Date.parse(`${nowBrISO()}T12:00:00Z`);if(!Number.isFinite(n))return ['Sem validade',''];const dias=Math.round((n-h)/86400000);const sensivel=/ALIMENT|CONVENI|NUTRI/i.test(String(secao).normalize('NFD').replace(/[\u0300-\u036f]/g,''));// V96: produto da seção NUTRIÇÃO que está NA QUEIMA só vira "Retirar" com 3 dias ou menos.
// Demais casos (regra anterior): 15 dias para alimentos/conveniência/nutrição e 60 dias para as outras seções.
const nutricao=/NUTRI/i.test(String(secao).normalize('NFD').replace(/[̀-ͯ]/g,''));
const limite=emQueima&&nutricao?3:(sensivel?15:60);if(dias<=limite)return ['Vencido','red'];if(dias<=160)return ['A vencer','amber'];return ['Vendável','green'];}
const pill=(text,kind='')=>`<span class="pill ${kind}">${H(text)}</span>`;
// Mantém o estado operacional usado pelos filtros, acrescentando o prazo real
// aos badges de A vencer sem classificar um lançamento como vencido mais cedo.
function diasAteVencer(iso){
 const v=Date.parse(String(iso||'').slice(0,10)+'T12:00:00Z');
 const h=Date.parse(nowBrISO()+'T12:00:00Z');
 return Number.isFinite(v)&&Number.isFinite(h)?Math.round((v-h)/86400000):null;
}
function badgeValidade(iso,secao='',emQueima=false){
 const [situacao,classe]=statusVal(iso,secao,emQueima);
 const dias=diasAteVencer(iso);
 // V95: "Vencido" interno = dentro do prazo de RETIRADA da loja. Só é exibido como "Vencido"
 // quando já passou da data; antes disso aparece "Retirar · N dias". A lógica/filtros não mudam.
 const texto=situacao==='A vencer'&&dias!==null?`A vencer · ${dias} ${dias===1?'dia':'dias'}`
  :situacao==='Vencido'&&dias!==null&&dias>=0?`Retirar · ${dias===0?'vence hoje':dias+(dias===1?' dia':' dias')}`:situacao;
 return pill(texto,classe);
}

// V190: esqueleto animado no lugar da tela em branco "Consultando servidor…".
function loading(label='Consultando servidor…'){
 const stat='<div class="sk-stat"><div class="sk-line"></div><div class="sk-box"></div></div>';
 const row='<div class="sk-row"></div>';
 return `<div class="sk-wrap" role="status" aria-busy="true" aria-label="${H(label)}"><div class="sk-stats">${stat.repeat(4)}</div><div class="sk-table"><div class="sk-line"></div>${row.repeat(7)}</div></div>`;
}
// V190: no celular, agrupa cada barra de filtros num acordeão "Filtros (n)".
// Só alterna uma classe CSS; os campos continuam no DOM (não quebra restauração nem eventos).
function aplicarFiltrosRecolhiveis(root){
 try{
  if(!root?.querySelectorAll||!window.matchMedia('(max-width:620px)').matches)return;
  for(const row of root.querySelectorAll('.filter-row')){
   if(row.dataset.recolhivelPronto)continue;
   if(row.querySelectorAll('input,select').length<3)continue;
   row.dataset.recolhivelPronto='1';row.classList.add('recolhiveis');
   const btn=document.createElement('button');btn.type='button';btn.className='filtros-toggle';btn.setAttribute('aria-expanded','false');
   btn.innerHTML='<span>Filtros <span class="filtros-count"></span></span><span class="chev" aria-hidden="true">▾</span>';
   const contar=()=>{let n=0;for(const c of row.querySelectorAll('input,select')){if(c.type==='checkbox'||c.type==='radio'){if(c.checked)n++;}else if(c.tagName==='SELECT'){if(c.selectedIndex>0)n++;}else if((c.value||'').trim())n++;}
    const alvo=btn.querySelector('.filtros-count');alvo.textContent=n?String(n):'';};
   row.addEventListener('input',contar);row.addEventListener('change',contar);
   row.parentNode.insertBefore(btn,row);
   btn.onclick=()=>{const aberto=row.classList.toggle('aberto');btn.setAttribute('aria-expanded',String(aberto));};
   contar();
  }
 }catch(e){console.warn('Filtros recolhíveis:',e.message);}
}
function empty(label='Nenhum registro encontrado.'){return `<div class="empty"><span class="empty-icon">◎</span><strong>${H(label)}</strong><span>Altere os filtros ou consulte novamente.</span></div>`;}
function header(title,subtitle,extra=''){return `<div class="page-head"><div><h1>${H(title)}</h1><p class="page-sub" title="${H(subtitle)}">${H(subtitle)}</p></div><div class="toolbar">${extra}</div></div>`;}
function table(headers,rows){if(!rows.length)return empty();return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th scope="col">${H(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;}
/* Paginação progressiva das tabelas sem paginação própria.
   Mapas/Controle/Queima já paginam antes de montar as linhas: não paginar novamente. */
function paginarTabelasSimples(){
 const content=$('#content');if(!content)return;
 for(const wrap of content.querySelectorAll('.table-wrap')){
   if(wrap.dataset.paginado||wrap.closest('#maps-table,#compare-table,#ctrl-list,#gen-list,#tv-list,#transfer-list,#view-table,#rom-pendentes,#rom-lista,#glp1-tabela'))continue;
   const trs=[...wrap.querySelectorAll('tbody > tr')];if(!trs.length)continue;
   wrap.dataset.paginado='1';let page=0;
   const foot=document.createElement('div');foot.className='pager pager-auto';
   foot.innerHTML='<label>Itens por página <select aria-label="Itens por página"><option>15</option><option>25</option><option>50</option></select></label><button type="button" class="btn-outline" data-prev>Anterior</button><span class="page-info"></span><button type="button" class="btn-outline" data-next>Próxima</button>';
   wrap.after(foot);
   const select=foot.querySelector('select'),prev=foot.querySelector('[data-prev]'),next=foot.querySelector('[data-next]'),info=foot.querySelector('.page-info');
   select.id='auto-page-size-'+[...content.querySelectorAll('.table-wrap')].indexOf(wrap);
   const draw=()=>{
     const n=Number(select.value),total=Math.max(1,Math.ceil(trs.length/n));page=Math.max(0,Math.min(page,total-1));
     trs.forEach((tr,i)=>{tr.hidden=i<page*n||i>=(page+1)*n;});
     info.textContent=`Página ${page+1} de ${total} · ${trs.length} registro(s)`;
     prev.disabled=page===0;next.disabled=page===total-1;
   };
   select.onchange=()=>{page=0;draw();};prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};draw();
 }
}
// Mantém um único acesso a Lançamentos mesmo se uma versão antiga adicionar botões repetidos.
// A página de destino é própria do Vercel; não duplica o formulário nem o estado da SPA.
function garantirAcessoUnicoAoLancamento(){
  const sidebar=$('#sidebar');
  if(!sidebar)return;
  // O link de lançamentos e o Sair vivem no dropdown do perfil (#profile-menu) desde a V195.
  const container=sidebar.querySelector('#profile-menu')||sidebar.querySelector('.side-bottom');
  if(!container)return;
  const found=[...sidebar.querySelectorAll('#side-open-launch, .side-launch')];
  if(!found.length)return;
  const principal=found.find(el=>el.tagName==='A')||found[0];
  for(const el of found)if(el!==principal)el.remove();
  if(principal.tagName==='A'){
    if(principal.getAttribute('href')!=='/lancamentos.html')principal.setAttribute('href','/lancamentos.html');
  }
  const logout=container.querySelector('#btn-logout');
  // Só reordena quando ambos estão no mesmo contêiner (evita insertBefore inválido).
  if(logout&&principal.parentElement===container&&logout.parentElement===container&&principal.nextElementSibling!==logout)container.insertBefore(principal,logout);
}
const observerAcessoLancamentos=new MutationObserver(garantirAcessoUnicoAoLancamento);
observerAcessoLancamentos.observe($('#sidebar'),{childList:true,subtree:true});
garantirAcessoUnicoAoLancamento();

iniciarPersistenciaFiltros($('#content'),()=>({user:state.user?.id,loja:state.user?.loja||state.loja,route:state.route}));
const observerTabelas=new MutationObserver(paginarTabelasSimples);
observerTabelas.observe($('#content'),{subtree:true,childList:true});

// V167: cache das consultas GET. O servidor manda uma "impressão digital" (ETag) de cada resposta; na consulta
// seguinte o navegador manda ela de volta e, se nada mudou, o servidor responde 304 (sem corpo) e usamos a cópia
// guardada. Cada resposta vem marcada com __semMudanca (true = igual à anterior), para as telas não redesenharem à toa.
const cacheGet=new Map();               // "usuário|loja|caminho" → {etag, texto, em}
const CACHE_GET_MAX_BYTES=40*1024*1024;
let cacheGetBytes=0,coletorGets=null,usarFrescoAte=0;
const chaveCacheGet=path=>`${state.user?.id||''}|${state.user?.loja||state.loja}|${path}`;
function marcarMudanca(data,semMudanca){
  if(data&&typeof data==='object')Object.defineProperty(data,'__semMudanca',{value:semMudanca,enumerable:false,configurable:true});
  return data;
}
function guardarCacheGet(chave,etag,texto){
  const antes=cacheGet.get(chave);if(antes)cacheGetBytes-=antes.texto.length;
  cacheGet.delete(chave);cacheGet.set(chave,{etag,texto,em:Date.now()});cacheGetBytes+=texto.length;
  while(cacheGetBytes>CACHE_GET_MAX_BYTES&&cacheGet.size>1){const [k,v]=cacheGet.entries().next().value;cacheGet.delete(k);cacheGetBytes-=v.texto.length;}
}
// V167: memória das telas. Ao sair de uma tela pronta, ela fica guardada (com os botões funcionando). Ao voltar,
// aparece na hora e o site pergunta ao servidor, por trás, se alguma consulta dela mudou: só redesenha se mudou.
// Telas que se atualizam sozinhas (Retiradas, a cada 5 s) ou usam a câmera não entram na memória.
const memoriaTelas=new Map();           // rota → {frag, dono, em, gets, estado, rolagem}
const TELAS_SEM_MEMORIA=new Set(['romaneios','imprimir-retirada','lancamentos','visualizacao','contagem-glp1']);
const MEMORIA_TELAS_MAX=8,MEMORIA_TELAS_MS=15*60*1000;
const donoDaTela=()=>`${state.user?.id||''}|${state.user?.loja||state.loja}`;
function limparCacheDoSite(){cacheGet.clear();cacheGetBytes=0;memoriaTelas.clear();}
async function request(path,{method='GET',body=null,retries=method==='GET'?2:0,timeout=45000}={}){
  const ehGet=method==='GET',chave=ehGet?chaveCacheGet(path):'';
  if(ehGet&&coletorGets)coletorGets.add(path);
  const guardado=ehGet?cacheGet.get(chave):null;
  // Logo depois de uma revalidação, o redesenho usa o que acabou de chegar, sem perguntar de novo ao servidor.
  if(guardado&&Date.now()<usarFrescoAte&&Date.now()-guardado.em<20000)return marcarMudanca(JSON.parse(guardado.texto),true);
  let last;
  for(let n=0;n<=retries;n++){
    const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);
    try{
      const res=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json',...(state.token?{'Authorization':`Bearer ${state.token}`}:{}),...(guardado?.etag?{'If-None-Match':guardado.etag}:{})},body:body===null?undefined:JSON.stringify(body),signal:c.signal,cache:'no-store'});
      if(res.status===304&&guardado){guardado.em=Date.now();return marcarMudanca(JSON.parse(guardado.texto),true);}
      const texto=await res.text().catch(()=>'');
      let data;try{data=JSON.parse(texto);}catch{data={sucesso:false,mensagem:'Resposta inválida do servidor.'};}
      if(!res.ok){const e=new Error((data.mensagem||`Erro ${res.status}`)+(data.referencia?` (referência: ${data.referencia})`:''));e.code=res.status;throw e;}
      if(ehGet&&texto){
        const semMudanca=!!guardado&&guardado.texto===texto;
        guardarCacheGet(chave,res.headers.get('ETag')||'',texto);
        return marcarMudanca(data,semMudanca);
      }
      return data;
    }catch(e){
      last=e;
      // Uma rota específica pode falhar (ou uma resposta atrasada chegar após a
      // navegação). Nunca encerrar o login baseado em um único 401 isolado.
      if(e.code===401&&state.user&&path!=='/sessao'&&path!=='/logout'){
        const aindaValida=await conferirSessaoDepoisDe401(state.token);
        if(aindaValida===false){
          const erro=new Error('Sua sessão realmente expirou. Entre novamente.');erro.code=401;
          throw erro;
        }
        if(aindaValida===null){
          const erro=new Error('Não foi possível confirmar sua sessão agora. Seu login foi preservado; tente novamente.');erro.code=503;
          throw erro;
        }
        // Sessão válida: trata erro da ação, sem alterar a navegação/logon.
        const erro=new Error('A sessão está ativa, mas esta operação foi recusada. Tente novamente ou contate o administrador.');erro.code=403;
        throw erro;
      }
      if(n>=retries||e.code&&e.code<500)break;
      await new Promise(ok=>setTimeout(ok,600*(n+1)));
    }
    finally{clearTimeout(t);}
  }
  const erro=new Error(last?.name==='AbortError'?'Tempo excedido. A operação pode ter sido concluída no servidor. Verifique antes de enviar novamente.':last?.message||'Falha de conexão.');
  // Preservar o HTTP 401/403: não confundir sessão expirada com falha de internet.
  erro.code=last?.code;
  throw erro;
}
let verificacaoDeSessao401=null;
async function conferirSessaoDepoisDe401(tokenConsultado){
 if(!tokenConsultado||state.token!==tokenConsultado)return null;
 if(verificacaoDeSessao401)return verificacaoDeSessao401;
 verificacaoDeSessao401=(async()=>{
   try{
     const resposta=await fetch('/api/sessao',{method:'GET',headers:{Authorization:`Bearer ${tokenConsultado}`},cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(state.token!==tokenConsultado)return null;
     if(resposta.status===401||resposta.status===403){
       // O servidor confirmou a invalidação; somente agora limpar credenciais.
       await logout(false);return false;
     }
     if(!resposta.ok)return null;
     const dados=await resposta.json();
     if(!dados?.usuario?.id)return null;
     state.user=dados.usuario;return true;
   }catch{return null;}
 })().finally(()=>{verificacaoDeSessao401=null;});
 return verificacaoDeSessao401;
}

// Revalidação silenciosa somente enquanto há trabalho recente no dispositivo.
// A sessão nunca é estendida após longos períodos sem interação.
let ultimaInteracaoUsuario=Date.now();
for(const evento of ['keydown','pointerdown','touchstart','input']){
 document.addEventListener(evento,()=>{ultimaInteracaoUsuario=Date.now();},{passive:true});
}
let heartbeatAtivo=false;
async function manterSessaoDuranteTrabalho(){
 if(heartbeatAtivo||!state.token||!state.user||document.hidden||!navigator.onLine)return;
 if(Date.now()-ultimaInteracaoUsuario>12*60*1000)return;
 heartbeatAtivo=true;
 try{
   const resposta=await fetch('/api/sessao',{headers:{Authorization:`Bearer ${state.token}`},cache:'no-store',signal:AbortSignal.timeout(14000)});
   if(resposta.status===401||resposta.status===403)await conferirSessaoDepoisDe401(state.token);
 }catch{/* Oscilações de rede não encerram a sessão. */}
 finally{heartbeatAtivo=false;}
}
setInterval(()=>{void manterSessaoDuranteTrabalho();},4*60*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void manterSessaoDuranteTrabalho();});

function isAdmin(){return state.user?.perfil==='admin';}
function isGerente(){return state.user?.perfil==='gerente';}
// V166: o gerente vê no Painel só a rotina (Retiradas, Imprimir Retirada e Contagem GLP-1).
const gerenteMenuIds=new Set(['romaneios','imprimir-retirada','contagem-glp1']);   // V170: + Contagem GLP-1
function rotaInicial(){return isGeral()?'painel-geral':isGerente()?'romaneios':'dashboard';}
const podeMenu=m=>isAdmin()||(isGerente()?gerenteMenuIds.has(m[0]):m[0]==='notificacoes');
function isGeral(){return state.user?.perfil==='geral';}
function canManage(){return isAdmin()||isGeral();}
function lojaParams(){return state.user?.perfil==='geral'?`loja=${encodeURIComponent(state.loja)}`:'';}
function urlWithLoja(url){return url+(url.includes('?')?'&':'?')+lojaParams();}
function showLogin(error=''){
  document.documentElement.classList.remove('session-restoring');
  $('#login-screen').hidden=false;$('#app-shell').hidden=true;
  const retry=$('#btn-revalidar-sessao');if(retry)retry.hidden=!(error&&state.token);
  const note=$('#login-erro');note.textContent=error;note.hidden=!error;
}
function criarPonteDeLogin(){
  if(!state.user?.id||!state.token)return;
  sessionStorage.setItem(AUTH_BRIDGE_KEY,JSON.stringify({token:state.token,usuario:state.user,emissao:Date.now()}));
}
function consumirPonteDeLogin(){
  if(!(IS_LAUNCH_PAGE||IS_VIEW_PAGE)||!state.token)return null;
  const raw=sessionStorage.getItem(AUTH_BRIDGE_KEY);sessionStorage.removeItem(AUTH_BRIDGE_KEY);
  if(!raw)return null;
  try{
    const v=JSON.parse(raw);
    if(v.token!==state.token||Date.now()-v.emissao>30000||Date.now()<v.emissao||
       !/^[a-f\d-]{36}$/i.test(v.usuario?.id||'')||
       !['admin','funcionario','gerente'].includes(v.usuario?.perfil)||
       typeof v.usuario?.nome!=='string')return null;
    return v.usuario;
  }catch{return null;}
}
function configurarBotaoDuploPerfil(){
 const btn=$('#dual-mode-button');
 if(!btn)return;
 const permitido=state.user?.acessoGeral===true && state.user?.perfilBase==='admin';
 btn.hidden=!permitido;
 if(!permitido)return;
 btn.textContent=isGeral()?'← Painel Conferente':'Acessar Painel Geral';
 btn.title=isGeral()?'Voltar às operações da Loja '+String(state.user?.loja||''):'Confirmar PIN para acessar Painel Geral';
}
async function alternarPerfilParaLoja(){
 const btn=$('#dual-mode-button');btn.disabled=true;
 try{
   const r=await request('/conta/modo',{method:'POST',body:{modo:'admin'},retries:0});
   state.user=r.usuario;
   window.location.assign('/#dashboard');
 }catch(err){toast(err.message,true);}finally{btn.disabled=false;}
}
function configurarAcessoDuplo(){
 const btn=$('#dual-mode-button'),dlg=$('#dual-mode-dialog'),form=$('#dual-mode-form');
 if(!btn||!dlg||!form)return;
 $('#dual-mode-cancel').onclick=()=>dlg.close();
 dlg.addEventListener('close',()=>{form.reset();$('#dual-mode-error').hidden=true;});
 btn.onclick=()=>{
   if(!state.user?.acessoGeral||state.user?.perfilBase!=='admin')return;
   if(isGeral()){void alternarPerfilParaLoja();return;}
   form.reset();$('#dual-mode-error').hidden=true;dlg.showModal();form.elements.pin.focus();
 };
 form.onsubmit=async e=>{
   e.preventDefault();const error=$('#dual-mode-error'),save=form.querySelector('[type="submit"]');
   error.hidden=true;save.disabled=true;
   try{
     const r=await request('/conta/modo',{method:'POST',body:{modo:'geral',pin:form.elements.pin.value},retries:0,timeout:45000});
     form.elements.pin.value='';state.user=r.usuario;dlg.close();
     window.location.assign('/#painel-geral');
   }catch(err){error.textContent=err.message;error.hidden=false;form.elements.pin.value='';form.elements.pin.focus();}
   finally{save.disabled=false;}
 };
}
function showApp(fromLogin=false){
  document.documentElement.classList.remove('session-restoring');
  // Funcionários NUNCA entram no Dashboard/Painel Conferente.
  // No celular, após efetuar login, inclusive com #dashboard antigo na URL,
  // abrir a página dedicada de Lançamentos. Acesso explícito do admin a
  // /#dashboard continua permitido após o login.
  if(!IS_LAUNCH_PAGE && !IS_VIEW_PAGE && !isGeral()){
    const mobile=window.matchMedia('(max-width: 900px)').matches;
    if(state.user?.perfil==='funcionario' || (mobile && (fromLogin || !location.hash))){
      criarPonteDeLogin();
      window.location.replace(mobile?'/lancamentos.html':'/visualizacao.html');
      return;
    }
  }
  transferirEscolhaParaConta(state.user);
  void associarPush(state.user,request);
  queueMicrotask(exibirConsentimento);
  $('#login-screen').hidden=true;$('#app-shell').hidden=false;
  configurarBotaoDuploPerfil();
  $('#user-name').textContent=state.user.nome;
  $('#user-role').textContent=({admin:'Administrador de loja',gerente:'Gerente',geral:'Administrador Geral',funcionario:'Funcionário'})[state.user.perfil]||state.user.perfil;
  $('#avatar').textContent=(state.user.nome||'U').slice(0,1).toUpperCase();
  const perfilBox=document.querySelector('.user-profile'),perfilMenu=$('#profile-menu');
  if(perfilBox&&perfilMenu){
    perfilBox.classList.add('clickable-profile');
    perfilBox.setAttribute('role','button');perfilBox.setAttribute('tabindex','0');
    perfilBox.setAttribute('aria-haspopup','menu');perfilBox.setAttribute('aria-expanded','false');
    perfilBox.setAttribute('title','Abrir menu do perfil');
    perfilBox.setAttribute('aria-label','Abrir menu do perfil');
    const fecharMenu=()=>{if(perfilMenu.hidden)return;perfilMenu.hidden=true;perfilBox.setAttribute('aria-expanded','false');};
    const abrirMenu=()=>{
      // Posiciona o dropdown logo acima do perfil (position:fixed evita cortes do menu recolhido).
      const r=perfilBox.getBoundingClientRect();
      perfilMenu.style.left=Math.max(8,r.left)+'px';
      perfilMenu.style.bottom=(window.innerHeight-r.top+8)+'px';
      perfilMenu.hidden=false;perfilBox.setAttribute('aria-expanded','true');
    };
    const alternarMenu=()=>{perfilMenu.hidden?abrirMenu():fecharMenu();};
    perfilBox.onclick=alternarMenu;
    perfilBox.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();alternarMenu();}else if(e.key==='Escape')fecharMenu();};
    // Fecha ao clicar fora, ao rolar e no Escape.
    document.addEventListener('click',e=>{if(!perfilMenu.hidden&&!perfilMenu.contains(e.target)&&!perfilBox.contains(e.target))fecharMenu();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')fecharMenu();});
    window.addEventListener('scroll',fecharMenu,true);
    $('#profile-menu-perfil').onclick=()=>{fecharMenu();abrirMeuPerfil();};
    $('#side-open-launch')?.addEventListener('click',fecharMenu);
    $('#btn-logout')?.addEventListener('click',fecharMenu);
  }
  $('#launch-to-panel').hidden=!(isAdmin()||isGerente());$('#side-open-launch').hidden=isGeral();
  const items=isGeral()?menusGeral:menus.filter(podeMenu);
  $('#menu').innerHTML=items.map(([id,icon,title],i)=>`${GRUPO_MENU[id]&&GRUPO_MENU[id]!==GRUPO_MENU[items[i-1]?.[0]]?'<div class="nav-group">'+GRUPO_MENU[id]+'</div>':''}<button class="nav-item" data-route="${id}" type="button" title="${H(title)}" aria-label="${H(title)}"><span class="nav-icon" aria-hidden="true">${navIcon(icon)}</span><span class="nav-label">${H(title)}</span></button>`).join('');
  $('#menu').onclick=e=>{const btn=e.target.closest('[data-route]');if(btn)navigate(btn.dataset.route);};
  iniciarNovidades();
  const p=localStorage.getItem(PENDING_KEY);if(p){try{const saved=JSON.parse(p);state.pending=(!saved.ownerId||saved.ownerId===state.user.id)?saved:null;}catch{localStorage.removeItem(PENDING_KEY);}}
  const collapsed=localStorage.getItem(SIDEBAR_KEY)!=='0'; // padrão fechado; preferência de abertura continua salva
  $('#app-shell').classList.toggle('sidebar-collapsed',collapsed);
  $('#sidebar-collapse').setAttribute('aria-expanded',String(!collapsed));
  $('#sidebar-collapse').textContent='◈';
  $('#sidebar-collapse').title=collapsed?'Expandir menu':'Recolher menu';
  $('#sidebar-collapse').setAttribute('aria-label',collapsed?'Expandir menu':'Recolher menu');
  if(IS_LAUNCH_PAGE){
    if(isGeral()){window.location.replace('/#painel-geral');return;}
    navigate('lancamentos');return;
  }
  if(IS_VIEW_PAGE){
    if(isGeral()){window.location.replace('/#painel-geral');return;}
    navigate('visualizacao');return;
  }
  const allowed=items.map(x=>x[0]),requested=(location.hash||'').replace('#','');
  navigate(allowed.includes(requested)?requested:rotaInicial());
  if(requested==='lancamentos'&&!isGeral())queueMicrotask(abrirNovoLancamento);
}
async function logout(call=true){
 void fecharScanner();limparCacheDoSite();
 if(call&&state.token){
   // Primeiro revoga a assinatura da sessão atual; depois encerra a sessão no banco.
   await Promise.race([desassociarPush(request),new Promise(resolve=>setTimeout(resolve,2300))]);
   await request('/logout',{method:'POST',timeout:7000}).catch(()=>{});
 }
 localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(AUTH_BRIDGE_KEY);
 if(novidadesEstado.temporizador)clearInterval(novidadesEstado.temporizador);novidadesEstado.temporizador=null;novidadesEstado.geracao++;novidadesEstado.ultimos={};
 state.token='';state.user=null;showLogin();
}
function mobileClose(){$('#sidebar').classList.remove('open');$('#menu-backdrop').hidden=true;}
function navigate(route){
 void fecharScanner();
 if(!isAdmin()&&!isGerente()&&!isGeral()&&!IS_VIEW_PAGE&&!IS_LAUNCH_PAGE){
   // URL/hash digitado manualmente não concede acesso ao Dashboard.
   window.location.replace(window.matchMedia('(max-width: 900px)').matches?'/lancamentos.html':'/visualizacao.html');return;
 }
 // A Visualização é uma página independente também para o Administrador de Loja.
 // Ela não é rota do menu lateral do Painel Conferente.
 if(IS_VIEW_PAGE){
   if(route!=='visualizacao'){
     if(route==='lancamentos'){window.location.assign('/lancamentos.html');return;}
     if(isAdmin()||isGerente()){window.location.assign('/#'+encodeURIComponent(isGerente()&&!gerenteMenuIds.has(route)?rotaInicial():route));return;}
     route='visualizacao'; // funcionário não possui acesso ao painel
   }
   state.route='visualizacao';
   if(location.hash!=='#visualizacao')history.replaceState(null,'',location.pathname+location.search+'#visualizacao');
   mobileClose();$('#breadcrumb-current').textContent='Visualização dos Lançamentos';
   renderRoute('visualizacao');return;
 }
 if(IS_LAUNCH_PAGE&&route!=='lancamentos'){window.location.assign((isAdmin()||isGerente())?'/#'+encodeURIComponent(route):'/visualizacao.html');return;}
 if(route==='lancamentos'&&IS_LAUNCH_PAGE&&!isGeral()){
   state.route='lancamentos';if(location.hash!=='#lancamentos')location.hash='lancamentos';mobileClose();
   $('#breadcrumb-current').textContent='Lançamentos';
   renderRoute('lancamentos');return;
 }
 const allowed=isGeral()?menusGeral.map(x=>x[0]):menus.filter(podeMenu).map(x=>x[0]);
 if(route==='lancamentos'){if(!isGeral())return abrirNovoLancamento();route='mapas';}
 if(!allowed.includes(route))route=rotaInicial();
 state.route=route;marcarNovidadesComoVistas(route);location.hash=route;mobileClose();
 document.querySelectorAll('[data-route]').forEach(b=>b.classList.toggle('active',b.dataset.route===route));
 $('#breadcrumb-current').textContent=[...menus,...menusGeral].find(m=>m[0]===route)?.[2]||'Painel';
 renderRoute(route);
}
let routeRenderEpoch=0;
// V167: guarda a tela que está saindo (só se terminou de desenhar e não é uma das telas sem memória).
function guardarTelaQueSai(content){
 const rota=content.dataset.telaPronta;
 if(!rota||TELAS_SEM_MEMORIA.has(rota)||!content.firstChild)return;
 const frag=document.createDocumentFragment();
 while(content.firstChild)frag.appendChild(content.firstChild);
 memoriaTelas.delete(rota);
 memoriaTelas.set(rota,{frag,dono:donoDaTela(),em:Date.now(),gets:content.__getsDaTela||[],rolagem:window.scrollY,
  estado:{mapRows:state.mapRows,staff:state.staff,pending:state.pending,mapaEmQueima:state.mapaEmQueima,mapaEmQueimaDisponivel:state.mapaEmQueimaDisponivel}});
 while(memoriaTelas.size>MEMORIA_TELAS_MAX)memoriaTelas.delete(memoriaTelas.keys().next().value);
}
const editandoNaTela=content=>!!document.querySelector('dialog[open]')||(content.contains(document.activeElement)&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||''));
// V167: depois de mostrar uma tela da memória, pergunta ao servidor (com a impressão digital) se as consultas dela
// mudaram. Nada mudou: não faz nada. Mudou: redesenha a tela sem o "carregando", mantendo rolagem e filtros.
async function revalidarTela(route,epoch,gets){
 if(!gets.length)return;
 const resultados=await Promise.all(gets.map(p=>request(p,{retries:0,timeout:30000}).then(d=>d?.__semMudanca===true).catch(()=>true)));
 if(epoch!==routeRenderEpoch||state.route!==route||resultados.every(Boolean))return;
 const content=$('#content');
 for(let i=0;i<30&&editandoNaTela(content);i++){                    // alguém digitando: espera até 60 s
  await new Promise(ok=>setTimeout(ok,2000));
  if(epoch!==routeRenderEpoch||state.route!==route)return;
 }
 const y=window.scrollY;usarFrescoAte=Date.now()+20000;
 try{await renderRoute(route,{redesenho:true});}
 finally{usarFrescoAte=0;}
 if(state.route===route)window.scrollTo(0,y);
}
async function renderRoute(route,{redesenho=false}={}){
 const renderEpoch=++routeRenderEpoch;
 const content=$('#content'),id=state.user?.id,loja=state.user?.loja||state.loja;
 // Antes de qualquer atualização, capturar os filtros da rota ANTERIOR;
 // a aba nova tem estado separado, mesmo ao trocar de loja/usuário.
 if(id&&content.dataset.filtrosRota&&content.dataset.restaurandoFiltros!=='1')
   capturarFiltros(content,{storage:localStorage,key:chaveFiltros(id,loja,content.dataset.filtrosRota)});
 if(!redesenho){
  if(content.dataset.telaPronta&&content.dataset.telaPronta!==route)guardarTelaQueSai(content);
  const m=memoriaTelas.get(route);memoriaTelas.delete(route);
  if(m&&m.dono===donoDaTela()&&Date.now()-m.em<MEMORIA_TELAS_MS&&!TELAS_SEM_MEMORIA.has(route)){
   content.innerHTML='';content.appendChild(m.frag);Object.assign(state,m.estado);
   content.__getsDaTela=m.gets;content.dataset.filtrosRota=route;content.dataset.telaPronta=route;
   delete content.dataset.restaurandoFiltros;
   requestAnimationFrame(()=>window.scrollTo(0,m.rolagem));
   void revalidarTela(route,renderEpoch,m.gets).catch(e=>console.warn('Revalidação da tela:',e.message));
   return;
  }
 }
 const coletor=new Set();coletorGets=coletor;
 content.dataset.telaPronta='';
 content.dataset.filtrosRota='';content.dataset.restaurandoFiltros='1';if(!redesenho)content.innerHTML=loading();try{
  if(state.user?.perfil==='funcionario'&&!['lancamentos','visualizacao'].includes(route)){
    // Guarda adicional contra chamadas diretas ou hash alterado por funcionário.
    window.location.replace(window.matchMedia('(max-width:900px)').matches?'/lancamentos.html':'/visualizacao.html');return;
  }
  if(isGeral()&&!['painel-geral','admins-geral','notificacoes'].includes(route))throw new Error('Use o Painel Geral para administrar as lojas.');
  switch(route){case 'painel-geral':await painelGeral();break;case 'admins-geral':await administradoresGeral();break;
   case 'dashboard':await dashboard();break;case 'lancamentos':await lancamentos(false);break;case 'visualizacao':await renderVisualizacao({request,abrirScannerEAN,content,user:state.user,isAdmin,statusVal,badgeValidade,nowBrISO,toast,confirmDialog});break;case 'mapas':await mapas();break;case 'controle-validade':await controleValidade();break;
   case 'perdas':await perdas();break;case 'romaneios':if(!(isAdmin()||isGerente()))throw new Error('Romaneios: acesso do conferente da loja.');await romaneios();break;case 'imprimir-retirada':if(!(isAdmin()||isGerente()))throw new Error('Imprimir Retirada: acesso do conferente da loja.');telaRetirada({$,H,confirmDialog,header,state,table,toast});break;case 'contagem-glp1':if(!(isAdmin()||isGerente()))throw new Error('Contagem GLP-1: acesso do administrador e do gerente da loja.');await telaGlp1({$,H,confirmDialog,dataBR,dtBR,header,pill,request,state,toast});break;case 'transferencias':await transferenciasPainel();break;case 'estoque-mapa':await mapas('Estoque');break;case 'saldo':await saldo();break;case 'mapa-retirados':if(!isAdmin())throw new Error('Itens tirados do mapa: acesso do Administrador de Loja.');await mapaRetirados();break;
   case 'produtos':await produtos();break;case 'usuarios':await usuarios();break;case 'organizacao-secoes':if(!(isAdmin()||isGerente()))throw new Error('Seções: acesso reservado ao administrador da loja.');await renderOrganizacaoSecoes({request,content,header,toast});break;case 'auditoria':await historicoPaginado();break;
   case 'pendencias':await pendencias();break;case 'notificacoes':await notificacoes();break;default:await generic(route,menus.find(m=>m[0]===route)?.[2]||route);}
  if(renderEpoch!==routeRenderEpoch||state.route!==route)return;
  if(route==='mapas'&&isAdmin()&&!content.querySelector('#importar-mapa-foto')){
    const area=content.querySelector('.page-head .form-actions, .page-head .header-actions, .page-head');
    if(area){const b=document.createElement('button');b.type='button';b.id='importar-mapa-foto';b.className='btn-outline';b.textContent='📷 Importar mapa por foto';b.addEventListener('click',importarMapaFoto);area.appendChild(b);}
  }
  content.dataset.filtrosRota=route;
  if(coletorGets===coletor)coletorGets=null;
  content.__getsDaTela=[...coletor];content.dataset.telaPronta=route;   // V167: pronta para entrar na memória
  aplicarFiltrosRecolhiveis(content);   // V190: no celular, filtros em acordeão com contador
  if(id){
    try{await restaurarFiltros(content,{storage:localStorage,key:chaveFiltros(id,loja,route)});}
    catch(err){console.warn('Não foi possível restaurar todos os filtros:',err.message);}
    finally{delete content.dataset.restaurandoFiltros;}
  }else delete content.dataset.restaurandoFiltros;
 }catch(e){if(coletorGets===coletor)coletorGets=null;if(renderEpoch!==routeRenderEpoch||state.route!==route)return;delete content.dataset.restaurandoFiltros;
  if(redesenho){console.warn('Atualização da tela falhou; ficou o que já estava:',e.message);return;}
  content.innerHTML=header('Não foi possível carregar','Verifique a conexão e tente novamente.')+`<div class="card card-pad"><div class="notice danger">${H(e.message)}</div><div class="form-actions"><button class="primary" id="btn-reload">Tentar novamente</button></div></div>`;$('#btn-reload').onclick=()=>renderRoute(route);}}
async function getMaps(mapa=''){
 const p=new URLSearchParams();if(lojaParams())p.set('loja',state.loja);if(mapa)p.set('mapa',mapa);
 // Não limitar a 15/25/50 linhas nem aos 16.000 registros da consulta legada.
 // Só atualiza o estado quando TODOS os lotes tiverem sido carregados.
 const registros=await carregarTodasPaginas(request,'/mapas?'+p.toString());
 state.mapRows=registros;return state.mapRows;
}
function counts(rows){const d={total:0,vencido:0,proximo:0,ok:0};for(const r of rows){d.total+=Number(r.quantidade)||0;const s=statusVal(r.validade,r.secao)[0];if(s==='Vencido')d.vencido++;else if(s==='A vencer')d.proximo++;else d.ok++;}return d;}
async function dashboard(){
 const renderEpoch=routeRenderEpoch;
 // V89: carregar consultas independentes em paralelo para reduzir a espera do Dashboard.
 const cicloPromise=request('/mapa-ciclo',{timeout:18000,retries:0}).catch(e=>({_erro:e.message,funcionarios:[]}));
 const hojeCiclo=nowBrISO();const [anoCiclo,mesCiclo,diaCiclo]=hojeCiclo.split('-').map(Number);
 const inicioCiclo=new Date(Date.UTC(anoCiclo,mesCiclo-1-(diaCiclo<20?1:0),20)).toISOString().slice(0,10);
 const fimCiclo=new Date(Date.UTC(Number(inicioCiclo.slice(0,4)),Number(inicioCiclo.slice(5,7)),19)).toISOString().slice(0,10);
 const cicloResumo={inicio:inicioCiclo,fim:fimCiclo,funcionarios:null};
 const podeExtras=isAdmin()||isGerente();
 // V193 — Carregamento progressivo: o estoque completo (comSaldo) é a consulta mais pesada e
 // sai do caminho crítico. O painel aparece assim que os mapas chegam; os números que dependem
 // do estoque (saldo sem mapa, negativos, "Sem informação no mapa") entram logo depois.
 const estoquePromise=podeExtras
   ? carregarTodasPaginas(request,'/estoque?comSaldo=1').then(registros=>({registros})).catch(()=>({registros:[]}))
   : Promise.resolve({registros:[]});
 const [base,queima,vencidos]=await Promise.all([
  getMaps(),
  ...(podeExtras?[
   request('/queima').catch(e=>({_erro:e.message,registros:[]})),
   request('/vencidos').catch(()=>({registros:[]}))
  ]:[Promise.resolve({registros:[]}),Promise.resolve({registros:[]})])
 ]);
 const ativos=base.filter(x=>Number(x.quantidade)>0);
 const now=nowBrISO().slice(0,7),status=counts(ativos);
 const queue=queima.registros||[],removed=vencidos.registros||[];
 const mes=base.filter(x=>String(x.mes_lancamento||'').startsWith(now));
 // Dependem do estoque: começam vazios e são recalculados quando o estoque chega (progressivo).
 let stock=[],semMapa=[],negativos=0,estoquePronto=false;
 const calcularEstoque=()=>{semMapa=stock.filter(x=>Number(x.quantidade)>0&&!ativos.some(m=>m.ean===x.ean));negativos=stock.filter(x=>Number(x.quantidade)<0).length;};
 const proximos=ativos.filter(x=>statusVal(x.validade,x.secao)[0]==='A vencer');
 const primeiroPrazo=proximos.length?Math.min(...proximos.map(x=>diasAteVencer(x.validade)).filter(n=>n!=null)):null;
 // Relançamento de mês anterior gera novo registro: não somar o histórico relançado duas vezes.
 const queueAtiva=queue.filter(x=>x.estado!=='relancado');
 const queimados=queueAtiva.length;
 const queimaMes=queueAtiva.filter(x=>mesBrasil(x.criado_em)===now).length;
 const grafico=resumoQueima(ativos,queue);
 const pctAprovado=grafico.total?100*grafico.aprovados/grafico.total:0;
 const pctPendente=grafico.total?100*grafico.pendentes/grafico.total:0;
 const fimAprovado=pctAprovado;
 const fimPendente=pctAprovado+pctPendente;
 const atencao=ativos.filter(x=>statusVal(x.validade,x.secao)[0]!=='Vendável').sort((a,b)=>String(a.validade).localeCompare(String(b.validade)));
 // Faixas cronológicas reais, independentes das regras de retirada antecipada.
 const prazos=[7,15,30].map(dias=>ativos.filter(x=>{const d=diasAteVencer(x.validade);return d!==null&&d>=0&&d<=dias;}).length);
 const vencidosReais=ativos.filter(x=>{const d=diasAteVencer(x.validade);return d!==null&&d<0;}).length;
 const semResponsavel=ativos.filter(x=>!x.funcionario_id&&(x.mapa_nome==='Sem responsável'||!x.mapa_nome)).length;
 const duplicadosGrupo=new Map();
 for(const item of ativos){const chave=[item.ean,String(item.lote||'').toUpperCase().trim(),String(item.validade||'').slice(0,10)].join('|');duplicadosGrupo.set(chave,(duplicadosGrupo.get(chave)||0)+1);}
 const repetidos=[...duplicadosGrupo.values()].filter(n=>n>1).length;
 const produtividade=resumoLancamentosPorFuncionario(ativos);
 const dentro=ativos.filter(x=>statusVal(x.validade,x.secao)[0]==='Vendável').length;
 const negBannerHTML=()=>negativos?`<div class="notice warn aviso-negativos" role="status"><span><strong>${negativos} ${negativos===1?'produto':'produtos'} com estoque negativo</strong> na última importação do Procfit.</span><button type="button" id="dash-negativos" class="btn-outline" data-icon-keep-label="true">Ver produtos</button></div>`:'';
 const resumoKpisHTML=()=>{const cs={dentro,proximos:proximos.length,vencidos:status.vencido,sem:semMapa.length},tot=Object.values(cs).reduce((a,b)=>a+b,0)||1;return [['Dentro da validade',cs.dentro],['A vencer',cs.proximos],['Vencidos',cs.vencidos],['Sem informação no mapa',cs.sem]].map(([label,n])=>`<div><span>${H(label)}${label==='A vencer'&&primeiroPrazo!==null?`<small class="validade-minima">Próximo: ${primeiroPrazo} ${primeiroPrazo===1?'dia':'dias'}</small>`:''}</span><strong>${n} (${Math.round(n/tot*100)}%)</strong></div>`).join('');};
 // A resposta atrasada do Dashboard nunca pode substituir uma rota mais recente.
 if(renderEpoch!==routeRenderEpoch||state.route!=='dashboard')return;
 $('#content').innerHTML=header('Painel Conferente','Indicadores calculados sobre os registros da loja. Mês de lançamento separado do vencimento.',
 `${isAdmin()?'<button id="dash-new" class="primary" type="button">Ir para Lançamentos</button>':''}<button id="dash-print" class="btn-outline" type="button">Imprimir resumo</button><button id="dash-refresh" class="btn-outline" type="button">Atualizar</button>`)+
 `<div id="dash-neg-slot">${negBannerHTML()}</div>`+
 `<div class="stat-grid"><button type="button" data-no-action-icon class="card stat clickable" data-dash-rota="mapas"><small>Total de lançamentos</small><strong>${base.length}</strong><p class="stat-subtitle">Lançamentos do mês: <b>${mes.length}</b></p></button>
 <button type="button" data-no-action-icon class="card stat clickable" data-dash-rota="queima"><small>Total lançado na Queima</small><strong>${queima._erro?'—':queimados}</strong><p class="stat-subtitle">${queima._erro?'Consulta indisponível':`Lançamentos do mês: <b>${queimaMes}</b>`}</p></button>
 <button type="button" data-no-action-icon class="card stat warn clickable" data-dash-rota="controle-validade"><small>A vencer (até 160 dias)</small><strong>${proximos.length}</strong><p class="stat-subtitle">${primeiroPrazo===null?'Sem registros a vencer':`Próxima validade em ${primeiroPrazo} ${primeiroPrazo===1?'dia':'dias'}`}</p></button>
 <button type="button" data-no-action-icon class="card stat danger clickable" data-dash-rota="controle-validade"><small>A retirar (regras da loja)</small><strong>${status.vencido}</strong><p>Inclui limite de retirada antecipada</p></button></div>
 <p class="footer-hint dash-atualizado">Atualizado às ${new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date())}. Toque num indicador para abrir a lista.</p>
 <section class="card card-pad dashboard-fast-checks"><div class="page-head"><div><h2>Prazos reais e pendências</h2><p>Contagem de registros ativos pela data de vencimento, sem aplicar antecipações de retirada.</p></div><button type="button" id="dash-go-maps" class="btn-outline">Abrir Mapa de Validade</button></div>
 <div class="stat-grid"><div class="card stat"><small>Vencidos de fato</small><strong>${vencidosReais}</strong></div><div class="card stat"><small>Até 7 dias</small><strong>${prazos[0]}</strong></div><div class="card stat"><small>Até 15 dias</small><strong>${prazos[1]}</strong></div><div class="card stat"><small>Até 30 dias</small><strong>${prazos[2]}</strong></div></div>
 <p class="footer-hint">Registros em mais de um mapa com o mesmo EAN, lote e validade: <strong>${repetidos}</strong> combinação(ões). Produtos sem responsável: <strong>${semResponsavel}</strong>.</p></section>
 ${queima._erro?`<section class="card card-pad queima-progress"><h2>Queima — situação dos produtos</h2><div class="notice warn">Não foi possível carregar a Queima. Atualize o Dashboard para recalcular o gráfico; valores indisponíveis não são considerados como zero.</div></section>`:`<section class="card card-pad queima-progress"><div class="page-head"><div><h2>Queima — situação dos produtos dos mapas</h2><p>Distribuição dos registros ativos dos mapas e dos lançamentos na Queima da loja, sem duplicar relançamentos anteriores.</p></div></div>
 <div class="queima-progress-layout"><div class="queima-donut" role="img" aria-label="${grafico.naoLancados} não lançados na Queima, ${grafico.pendentes} lançados e não aprovados, ${grafico.aprovados} aprovados. Total ${grafico.total} registros." style="--percentual-aprovado:${fimAprovado}%;--percentual-pendente:${fimPendente}%">
 <div class="queima-donut-center"><strong>${grafico.total}</strong><small>Registros</small></div></div>
 <div class="queima-donut-legend"><div><span class="queima-key nao-lancado"></span><span>Não lançados na Queima</span><strong>${grafico.naoLancados} <small>(${grafico.percentuais.naoLancados}%)</small></strong></div><div><span class="queima-key pendente"></span><span>Lançados, não aprovados</span><strong>${grafico.pendentes} <small>(${grafico.percentuais.pendentes}%)</small></strong></div><div><span class="queima-key aprovado"></span><span>Aprovados</span><strong>${grafico.aprovados} <small>(${grafico.percentuais.aprovados}%)</small></strong></div><div class="queima-legend-total"><span>Total de registros acompanhados</span><strong>${grafico.total}</strong></div><small>Base: lançamentos ativos dos mapas + lançamentos sem mapa vinculado na Queima. Cada lançamento é contado uma vez; os estados históricos “Relançado” não são somados.</small></div></div></section>`}
 <div class="split"><section class="card card-pad"><h2>Resumo de validade</h2><div class="kpi-list" id="dash-resumo-kpis">${resumoKpisHTML()}</div>
 <div class="footer-hint">Regras de corte operacional preservadas: padrão 60 dias, alimentos/nutrição/conveniência 15 dias, Queima sensível 3 dias; faixa de atenção até 160 dias.</div></section>
 <section class="card card-pad"><h2>Totais operacionais</h2><div class="kpi-list"><div><span>Produtos registrados em mapas</span><strong>${ativos.length}</strong></div><div><span>Unidades em mapas</span><strong>${status.total}</strong></div><div><span>Vencidos e retiradas</span><strong>${removed.length}</strong></div><div><span>Saldo Procfit sem mapa</span><strong id="dash-semmapa">${estoquePronto?semMapa.length:'…'}</strong></div></div></section></div>
 <section class="card card-pad"><div class="page-head"><div><h2>Registros ativos por funcionário</h2><p>Distribuição dos lançamentos ainda presentes nos mapas, não um indicador de desempenho individual. Abas especiais não entram neste resumo.</p></div></div>
 <div class="table-wrap"><table><thead><tr><th>Funcionário / mapa</th><th>Registros ativos</th><th>Unidades</th></tr></thead><tbody>${produtividade.slice(0,15).map(p=>`<tr><td>${H(p.funcionario)}</td><td>${H(p.registros)}</td><td>${H(p.unidades)}</td></tr>`).join('')||'<tr><td colspan="3">Sem lançamentos de funcionários ativos.</td></tr>'}</tbody></table></div>
 <p class="footer-hint">Até 15 mapas com mais registros ativos. Para consultas históricas utilize o Histórico de operações.</p></section>
 <section class="card card-pad" id="dash-central-novidades"><div class="page-head"><div><h2>Central de novidades</h2><p>Acesse os módulos com registros recentes. Abrir a aba marca os avisos atuais como vistos neste navegador.</p></div></div>
 <div class="filter-row">${[['sinalizacoes','Sinalizados'],['perdas','Vencidos / Perdas'],['queima','Queima'],['transferencias','Transferências']].map(([rota,nome])=>{const ultimo=novidadesEstado.ultimos[rota],visto=localStorage.getItem(chaveNovidades(rota))||'';return `<button type="button" class="btn-outline" data-central-rota="${rota}">${H(nome)} ${ultimo&&(!visto||ultimo>visto)?'● Novo':'✓ Visto / sem novidade'}</button>`;}).join('')}</div></section>
 <section class="card card-pad" id="dash-ciclo-mensal"><div class="page-head"><div><h2>Acompanhamento mensal dos mapas</h2><p>Ciclo de ${cicloResumo._erro?'20 a 19':`${dataBR(cicloResumo.inicio)} a ${dataBR(cicloResumo.fim)}`} · O check é renovado no dia 20 sem apagar o histórico anterior.</p></div><label>Consultar ciclo <select id="dash-ciclo-periodo">${Array.from({length:12},(_,i)=>{const [ano,mes]=String(cicloResumo.inicio||nowBrISO().slice(0,7)+'-20').split('-').map(Number);const data=new Date(Date.UTC(ano,mes-1-i,20)).toISOString().slice(0,10);return `<option value="${data}">${dataBR(data)}</option>`;}).join('')}</select></label><button class="btn-outline" type="button" id="dash-ciclo-csv">Exportar ciclo CSV</button><button class="btn-outline" type="button" id="dash-ciclo-reload">Atualizar acompanhamento</button></div>
 <p id="dash-ciclo-contagem" class="footer-hint" aria-live="polite">Carregando indicadores do ciclo…</p>
 ${cicloResumo._erro?`<p class="notice warn">Acompanhamento indisponível. Execute a migração 040 no Supabase. ${H(cicloResumo._erro)}</p>`:`<div class="table-wrap"><table><thead><tr><th>Funcionário</th><th>Produtos no mapa</th><th>Bipados pela pessoa*</th><th>Média dos últimos 3 ciclos com lançamentos</th><th>Finalização sinalizada</th></tr></thead><tbody id="dash-ciclo-linhas">${(cicloResumo.funcionarios||[]).map(u=>`<tr><td>${H(u.nome)}${u.ativo===false?' · Inativo':''}</td><td>${H(u.lancamentos)}</td><td>${H(u.bipados)}</td><td>${Number(u.ciclos_com_historico)>0?H(u.media_historica)+' registro(s) · '+Math.round(100*Number(u.lancamentos||0)/Number(u.media_historica))+'% da média':'Sem referência'}</td><td>${u.finalizado_em?pill('Concluído em '+dtBR(u.finalizado_em),'green'):u.pedido_situacao==='pendente'?pill('Aguardando aceite','amber'):u.pedido_situacao==='recusado'?pill('Revisão pedida','red'):pill('Não sinalizado')}</td></tr>`).join('')||'<tr><td colspan="5">Carregando acompanhamento mensal…</td></tr>'}</tbody></table></div>
 <p class="footer-hint">Contagem por data de criação do lançamento (inclui registros posteriormente transferidos ou retirados). A média é referência histórica, não uma meta obrigatória. *Bipados pela pessoa são contados pela auditoria dos lançamentos, não pelos produtos atribuídos. A finalização é registrada pelo próprio funcionário.</p>`}</section>
 <section class="card card-pad secondary-card"><div class="page-head"><h2>Produtos que precisam de atenção</h2><button class="btn-outline" id="dash-control" type="button">Abrir Controle de Validade</button></div>
 <div class="filter-row"><input id="dash-search" class="wide" placeholder="Buscar produto ou lote"><select id="dash-status"><option value="">Todos</option><option value="Vencido">Retirar / vencido</option><option>A vencer</option></select></div><p class="footer-hint" id="dash-count"></p><div id="dash-table"></div></section>`;
 const draw=()=>{const q=$('#dash-search').value.toLowerCase(),state=$('#dash-status').value,items=atencao.filter(x=>(!state||statusVal(x.validade,x.secao)[0]===state)&&[x.descricao,x.ean,x.lote,x.codigoInterno].join(' ').toLowerCase().includes(q));
 $('#dash-count').textContent=`${items.length} registro(s) de atenção`;
 $('#dash-table').innerHTML=table(['Produto / EAN','Mapa','Lote','Validade','Quantidade','Situação'],items.slice(0,200).map(r=>`<tr><td><strong>${H(r.descricao||r.ean)}</strong><span class="second">${H(r.ean)}</span></td><td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${badgeValidade(r.validade,r.secao)}</td></tr>`));};
 $('#dash-search').oninput=draw;$('#dash-status').onchange=draw;draw();
 $('#dash-central-novidades')?.addEventListener('click',e=>{const rota=e.target.closest('[data-central-rota]')?.dataset.centralRota;if(rota)navigate(rota);});
 // V190: cards do Dashboard clicáveis abrem a tela correspondente.
 for(const b of $('#content').querySelectorAll('[data-dash-rota]'))b.onclick=()=>navigate(b.dataset.dashRota);
 let cicloDadosExportacao=null;
 const mostrarCiclo=d=>{
   const linhas=$('#dash-ciclo-linhas');if(state.route!=='dashboard'||!linhas?.isConnected)return;
   if(d._erro){cicloDadosExportacao=null;linhas.innerHTML=`<tr><td colspan="5">Acompanhamento indisponível: ${H(d._erro)}. Confira a migração 040.</td></tr>`;return;}
   cicloDadosExportacao=d;
   const finalizados=d.funcionarios?.filter(u=>!!u.finalizado_em).length||0;
   const info=$('#dash-ciclo-contagem');if(info)info.textContent=`${finalizados} de ${d.funcionarios?.length||0} funcionários sinalizaram a finalização. ${d.funcionarios?.filter(u=>Number(u.lancamentos)>0).length||0} mapas receberam lançamentos neste ciclo.`;
   linhas.innerHTML=(d.funcionarios||[]).map(u=>`<tr><td>${H(u.nome)}${u.ativo===false?' · Inativo':''}</td><td>${H(u.lancamentos)}</td><td>${H(u.bipados)}</td><td>${Number(u.ciclos_com_historico)>0?H(u.media_historica)+' registro(s) · '+Math.round(100*Number(u.lancamentos||0)/Number(u.media_historica))+'% da média':'Sem referência'}</td><td>${u.finalizado_em?pill('Concluído em '+dtBR(u.finalizado_em),'green'):u.pedido_situacao==='pendente'?pill('Aguardando aceite','amber'):u.pedido_situacao==='recusado'?pill('Revisão pedida','red'):pill('Não sinalizado')}</td></tr>`).join('')||'<tr><td colspan="5">Nenhum funcionário encontrado.</td></tr>';
   const descricao=$('#dash-ciclo-mensal .page-head p');if(descricao)descricao.textContent=`Ciclo de ${dataBR(d.inicio)} a ${dataBR(d.fim)} · Histórico preservado. O check reinicia automaticamente no dia 20.`;
 };
 void cicloPromise.then(d=>{if($('#dash-ciclo-periodo')?.value===inicioCiclo)mostrarCiclo(d);});
 const consultarCiclo=async()=>{
   const campo=$('#dash-ciclo-periodo'),linhas=$('#dash-ciclo-linhas');if(!campo||!linhas)return;
   linhas.innerHTML='<tr><td colspan="5">Consultando histórico mensal…</td></tr>';
   try{
     const d=await request('/mapa-ciclo?ciclo='+encodeURIComponent(campo.value));
     mostrarCiclo(d);
   }catch(err){linhas.innerHTML=`<tr><td colspan="5">${H(err.message)}</td></tr>`;}
 };
 $('#dash-ciclo-periodo').onchange=()=>void consultarCiclo();
 $('#dash-ciclo-reload').onclick=()=>void consultarCiclo();
 $('#dash-ciclo-csv').onclick=()=>{
   const d=cicloDadosExportacao;
   if(!d)return toast('Consulte um ciclo antes de exportar.',true);
   exportCsv(`acompanhamento-mapas-${d.inicio}.csv`,['Ciclo início','Ciclo fim','Funcionário','Ativo','Produtos no mapa','Bipados pela pessoa (auditoria)','Média histórica','Ciclos com histórico','Finalização sinalizada em'],
     (d.funcionarios||[]).map(u=>[d.inicio,d.fim,u.nome,u.ativo?'Sim':'Não',u.lancamentos,u.bipados,u.ciclos_com_historico?u.media_historica:'Sem referência',u.ciclos_com_historico,u.finalizado_em||'']));
 };
 $('#dash-negativos')?.addEventListener('click',()=>{sessionStorage.setItem('rv-saldo-filtro','negativo');navigate('saldo');});
 $('#dash-refresh').onclick=()=>renderRoute(state.route);
 $('#dash-print').onclick=()=>window.print();$('#dash-control').onclick=()=>navigate('controle-validade');$('#dash-new')?.addEventListener('click',abrirNovoLancamento);$('#dash-go-maps').onclick=()=>navigate('mapas');
 // V193 — Carregamento progressivo: o estoque chega depois e preenche seus números sem travar o painel.
 estoquePromise.then(e=>{
   if(renderEpoch!==routeRenderEpoch||state.route!=='dashboard')return;
   stock=e.registros||[];estoquePronto=true;calcularEstoque();
   const neg=$('#dash-neg-slot');if(neg){neg.innerHTML=negBannerHTML();$('#dash-negativos')?.addEventListener('click',()=>{sessionStorage.setItem('rv-saldo-filtro','negativo');navigate('saldo');});}
   const resumo=$('#dash-resumo-kpis');if(resumo)resumo.innerHTML=resumoKpisHTML();
   const sm=$('#dash-semmapa');if(sm)sm.textContent=semMapa.length;
 }).catch(err=>console.warn('Estoque do Dashboard (progressivo):',err.message));
}

async function staffList(){
 if(!isAdmin())return [];
 // Sempre consulta novamente o cadastro: reativações não podem ficar presas em listas antigas.
 const d=await request(urlWithLoja('/usuarios'));
 state.staff=d.usuarios||[];
 return state.staff;
}
async function nomesMapasComFuncionariosAtivos(registros=[]){
 // Filtros devem listar contas ativas mesmo sem lançamentos no período filtrado.
 // Preserva nomes de mapas que já têm registros (inclusive históricos e abas especiais).
 let ativos=[];
 if(isAdmin()){
  try{ativos=(await staffList()).filter(u=>u.perfil==='funcionario'&&u.ativo===true).map(u=>u.nome);}
  catch(error){console.warn('Falha ao atualizar os funcionários ativos nos filtros:',error.message);}
 }
 return [...new Set([...ativos,...registros.map(r=>r.mapa_nome)].filter(Boolean))]
   .sort((a,b)=>a.localeCompare(b,'pt-BR'));
}
function lancamentos(...args){return telaLancamentos({$,abrirScannerEAN,chaveMapaDestino,chaveRascunho,chaveTipoCodigo,chaveUltimos,confirmDialog,dataBR,dtBR,H,header,IS_LAUNCH_PAGE,isAdmin,isGerente,logout,mascararValidade,newId,nowBrISO,PENDING_KEY,prepararAudio,request,special,staffList,state,submitLaunch,toast,validadeParaISO},...args);} // tela em ./telas/lancamentos.js (V93)

async function importarMapaFoto(){
 if(!isAdmin())return toast('A leitura por foto é exclusiva do conferente.',true);
 try{
  const funcionarios=await staffList();
  abrirImportacaoFoto({request,toast,usuario:state.user,funcionarios,mapasEspeciais:special});
 }catch(e){toast('Não foi possível abrir a importação por foto: '+e.message,true);}
}

async function abrirNovoLancamento(){
 if(isGeral())return;
 const dialog=$('#launch-dialog');if(dialog.open)return;
 $('#launch-body').innerHTML=loading('Preparando formulário…');
 try{await lancamentos(true);}catch(e){toast(e.message,true);$('#launch-body').innerHTML=`<p class="notice danger">${H(e.message)}</p>`;dialog.showModal();}
}

let audioConfirmacao=null;
function prepararAudio(){
  // A ativação acontece na interação com o botão de registrar (não depois do fetch).
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
    audioConfirmacao=audioConfirmacao||new Audio();
    if(audioConfirmacao.state==='suspended')void audioConfirmacao.resume();
  }catch{/* Som opcional. */}
}
function tocarConfirmacao(){
 try{if(!audioConfirmacao||audioConfirmacao.state!=='running')return;
   const ctx=audioConfirmacao,osc=ctx.createOscillator(),gain=ctx.createGain();
   osc.type='sine';osc.frequency.setValueAtTime(770,ctx.currentTime);
   osc.frequency.setValueAtTime(980,ctx.currentTime+.085);
   gain.gain.setValueAtTime(.0001,ctx.currentTime);
   gain.gain.exponentialRampToValueAtTime(.07,ctx.currentTime+.012);
   gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.19);
   osc.connect(gain).connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.20);
 }catch{/* Em navegadores sem áudio permitido, a gravação continua funcionando. */}
}
let envioLancamentoEmAndamento=false;
async function submitLaunch(data, form) {
 if(!data?.validade||data.validade<=nowBrISO()){toast('Validade de hoje ou anterior não pode ser lançada. Corrija a data antes de continuar.',true);if(form?.elements?.validade_digitada)form.elements.validade_digitada.focus();return;}
 if(envioLancamentoEmAndamento)return;envioLancamentoEmAndamento=true;
 const btn = $('#save-launch');
 if (btn) btn.disabled = true;
 $('#launch-result').innerHTML = '<div class="notice">Enviando ao servidor… Aguarde a confirmação.</div>';
 try {
   const r = await request(urlWithLoja(data.tipoRegistro === 'transferencia' ? '/transferencias' : '/mapas'), {
     method: 'POST',
     body: {...data, ...(state.user.perfil === 'geral' ? {loja: state.loja} : {})},
     timeout: 60000
   });
   if (r.status === 'duplicate') {
     const accepted = await confirmDialog('Produto já cadastrado', `O mapa já tem ${r.quantidadeExistente} unidade(s) deste EAN, lote e validade. Deseja acrescentar outra ocorrência?`);
     if (accepted) {
       data.confirmarDuplicado = true;
       localStorage.setItem(PENDING_KEY, JSON.stringify(data));
       envioLancamentoEmAndamento=false;return await submitLaunch(data, form);
     }
     state.pending=null;localStorage.removeItem(PENDING_KEY);
     $('#launch-result').innerHTML = '<div class="notice warn">Lançamento repetido cancelado. Nenhuma linha foi gravada.</div>';
     return;
   }
   if (r.status === 'saved' || (data.tipoRegistro === 'transferencia' && r.sucesso === true)) {
     state.pending = null;
     localStorage.removeItem(PENDING_KEY);
     const identificacao=`EAN: ${H(data.ean)}${data.codigoInternoConfirmacao?' · Código Interno: '+H(data.codigoInternoConfirmacao):''}`;
     $('#launch-result').innerHTML = `<div class="result-tip">✔ ${data.tipoRegistro === 'transferencia' ? 'Transferência registrada' : 'Produto registrado'} com sucesso. <strong>${identificacao}</strong> ${r.idempotente ? '(Resposta recuperada após reenvio)' : ''}${r.pendenciaEan?' · EAN não cadastrado: pendência aberta para revisão.':''}</div>`;
     toast(`${data.tipoRegistro === 'transferencia' ? 'Transferência registrada' : 'Produto registrado'} com sucesso. EAN: ${data.ean}${data.codigoInternoConfirmacao?' · Código Interno: '+data.codigoInternoConfirmacao:''}`);
     tocarConfirmacao();
     try{const chave=chaveUltimos(state.user);const lista=JSON.parse(sessionStorage.getItem(chave)||'[]');
       lista.unshift({id:data.tipoRegistro==='mapa'?r.id:null,ean:data.ean,lote:data.lote,validade:data.validade,quantidade:data.quantidade});
       sessionStorage.setItem(chave,JSON.stringify(lista.slice(0,5)));
       sessionStorage.removeItem(chaveRascunho(state.user));
       const alvo=$('#launch-recent');if(alvo)alvo.innerHTML=`<h3>Últimos lançamentos confirmados nesta sessão</h3><ol>${lista.slice(0,5).map((r,i)=>`<li><strong>${H(r.ean)}</strong> · lote ${H(r.lote)} · ${H(r.validade)} · ${H(r.quantidade)} un. ${r.id&&i===0&&!isGerente()?'<button class="btn-outline" type="button" data-corrigir-ultimo="1">Corrigir último</button>':''}</li>`).join('')}</ol>`;
       $('#launch-draft-recovered')?.remove();
     }catch{}
     // Limpa apenas o produto; mantém o mapa escolhido (inclusive depois de salvar
     // transferências) e o tipo de lançamento. O select deixa de voltar a Estoque.
     const destinoAnterior=form.elements.mapa?.value||'';
     const tipoAnterior=form.elements.tipoRegistro?.value||'mapa';
     const codigoTipoAnterior=form.elements.codigo_tipo?.value||'ean';
     form.reset();
     if(form.elements.codigo_tipo){form.elements.codigo_tipo.value=IS_LAUNCH_PAGE?'ean':codigoTipoAnterior;if(!IS_LAUNCH_PAGE)localStorage.setItem(chaveTipoCodigo(state.user),codigoTipoAnterior);form.elements.codigo_tipo.dispatchEvent(new Event('change'));}
     if(form.elements.mapa&&[...form.elements.mapa.options].some(o=>o.value===destinoAnterior)){
       form.elements.mapa.value=destinoAnterior;
       if(isAdmin())localStorage.setItem(chaveMapaDestino(state.user),destinoAnterior);
     }
     if(form.elements.tipoRegistro)form.elements.tipoRegistro.value=tipoAnterior;
     form.elements.quantidade.value = '';
     form.querySelector('#launch-kind')?.dispatchEvent(new Event('change'));
     // Dispara atualização sem executar uma consulta até que o próximo código seja informado.
     form.elements.ean.dispatchEvent(new Event('input',{bubbles:true}));
     form.querySelector('#product-identity').innerHTML='<strong>Produto não consultado</strong><span>Informe o próximo código.</span>';
     form.elements.ean.focus();
     return;
   }
   throw new Error(r.mensagem || 'Sem confirmação definitiva de gravação.');
 } catch (e) {
   toast(e.message, true);
   $('#launch-result').innerHTML = `<div class="notice warn">${H(e.message)} A solicitação permanece salva neste aparelho. <button class="btn-outline" id="retry-pending-inline" type="button">Reenviar a mesma tentativa</button></div>`;
   $('#retry-pending-inline').onclick = () => {prepararAudio();submitLaunch(data, form);};
 } finally {
   if (btn) btn.disabled = false;envioLancamentoEmAndamento=false;
 }
}

// V177: aoSalvar(lotes, nomePorId) atualiza a tela aberta sem buscar tudo de novo.
async function abrirAtribuicaoPorSecao(origem,aoSalvar){
  if($('#atribuicao-secoes-dialog'))return;
  document.body.insertAdjacentHTML('beforeend',`<dialog id="atribuicao-secoes-dialog" class="dialog dialog-wide">
   <form class="dialog-inner">
    <h2>Sugestões sem responsável por seção</h2>
    <p>Revise os responsáveis sugeridos e escolha um funcionário para cada seção sem indicação.</p>
    <div id="atribuicao-secoes-lista" class="staff-move-items" aria-live="polite">Consultando seções…</div>
    <p id="atribuicao-secoes-erro" class="error-note" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="btn-outline">Cancelar</button>
    <button type="submit" class="primary" disabled>Confirmar atribuições</button></div>
   </form></dialog>`);
  const dialog=$('#atribuicao-secoes-dialog'),lista=$('#atribuicao-secoes-lista'),erro=$('#atribuicao-secoes-erro');
  const salvar=dialog.querySelector('[type="submit"]'),cancelar=dialog.querySelector('[type="button"]');
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.addEventListener('cancel',e=>{if(cancelar.disabled)e.preventDefault();});
  cancelar.onclick=()=>dialog.close();
  dialog.showModal();
  try{
    const {secoes,funcionarios}=await request('/atribuicao-secoes?origem='+origem,{timeout:50000});
    if(!dialog.open)return;
    if(!secoes.length){lista.textContent='Nenhum item sem responsável nesta tela.';return;}
    if(!funcionarios.length){lista.textContent='Cadastre ou ative um funcionário da loja para atribuir os itens.';return;}
    lista.innerHTML=secoes.map((secao,i)=>{
     const ranking=Array.isArray(secao.ranking_responsaveis)?secao.ranking_responsaveis:[];
     const lider=ranking[0];
     const status=secao.historico_indisponivel?'Histórico indisponível; confira se a migração v56 foi aplicada':
       secao.empate_historico?'Empate no número de lançamentos; escolha manualmente':
       secao.criterio_sugestao==='historico'&&lider?`Sugestão: ${lider.nome} · ${lider.lancamentos} lançamento(s) nesta seção`:
       secao.criterio_sugestao==='organizacao'?'Sugestão baseada na organização cadastrada':'Sem histórico suficiente; escolha manualmente';
     const opcoes=ranking.length?`<div class="atribuicao-ranking" title="Histórico de lançamentos nesta seção">${ranking.map((r,j)=>`<span>${j===0&&!secao.empate_historico?'★ ':''}${H(r.nome)}: <strong>${r.lancamentos}</strong> lançamento(s)</span>`).join('')}</div>`:'';
     return `<div class="staff-move-item atribuicao-secao-item">
      <span class="atribuicao-secao-resumo"><strong>${H(secao.nome)}</strong><small>${secao.ids.length} lançamento(s) sem responsável · ${secao.unidades} unidade(s)</small><small class="atribuicao-sugestao">${H(status)}</small>${opcoes}</span>
      <label>Responsável<select required data-secao="${i}" aria-label="Responsável por ${H(secao.nome)}">
       <option value="">Escolha um funcionário</option>
       ${funcionarios.map(u=>`<option value="${H(u.id)}" ${u.id===secao.responsavel_id?'selected':''}>${H(u.nome)}</option>`).join('')}
      </select></label></div>`;
    }).join('');
    const campos=[...lista.querySelectorAll('select')];
    const total=secoes.reduce((s,x)=>s+x.ids.length,0);
    const atualizar=()=>{salvar.disabled=campos.some(c=>!c.value);};
    lista.onchange=atualizar;
    atualizar();
    salvar.textContent=`Atribuir ${total} lançamento(s)`;
    dialog.querySelector('form').onsubmit=async(e)=>{
      e.preventDefault();
      if(salvar.disabled)return;
      const lotes=campos.map((c,i)=>({ids:secoes[i].ids,responsavel_id:c.value}));
      salvar.disabled=true;cancelar.disabled=true;campos.forEach(c=>c.disabled=true);erro.hidden=true;
      try{
        const r=await request('/atribuicao-secoes',{method:'POST',body:{origem,lotes},retries:0,timeout:58000});
        dialog.close();toast(`${r.quantidade} lançamento(s) atribuídos.`);aoSalvar(lotes,id=>funcionarios.find(u=>u.id===id)?.nome||'');
      }catch(e){
        erro.textContent='Não foi possível confirmar a atribuição. '+e.message;erro.hidden=false;
        cancelar.disabled=false;campos.forEach(c=>c.disabled=false);atualizar();
      }
    };
  }catch(e){if(dialog.open)lista.textContent='Não foi possível consultar as seções. '+e.message;}
}

async function confirmDialog(title,message){const d=$('#confirm-dialog');$('#dialog-title').textContent=title;$('#dialog-message').textContent=message;return new Promise(resolve=>{d.addEventListener('close',()=>resolve(d.returnValue==='confirm'),{once:true});d.showModal();});}
function exportCsv(nome, cabecalho, linhas){
 const safe=v=>{
   const value=String(v??'');
   // CSV protegido contra fórmulas em Excel/LibreOffice; EAN em formato textual.
   const clean=/^[=+@\-\t\r]/.test(value)?"'"+value:value;
   return '"'+clean.replace(/"/g,'""')+'"';
 };
 const csv='\uFEFF'+[cabecalho,...linhas].map(row=>row.map(safe).join(';')).join('\r\n');
 const a=document.createElement('a'),blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob);
 a.href=url;a.download=nome;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function printableTable(target,makeAll){
 const host=$(target),before=host.innerHTML;host.innerHTML=makeAll();host.querySelectorAll('tbody tr[hidden]').forEach(x=>x.hidden=false);host.querySelectorAll('.pager-auto').forEach(x=>x.hidden=true);
 const done=()=>{host.innerHTML=before;for(const wrap of host.querySelectorAll('.table-wrap[data-paginado]')){wrap.removeAttribute('data-paginado');wrap.nextElementSibling?.matches('.pager-auto')&&wrap.nextElementSibling.remove();}host.querySelectorAll('tbody tr[hidden]').forEach(x=>x.hidden=false);paginarTabelasSimples();window.removeEventListener('afterprint',done);};
 window.addEventListener('afterprint',done,{once:true});
 window.print();setTimeout(done,12000);
}
async function solicitarRegistroQueima(registros){
 const dlg=$('#queima-gondola-dialog'),form=$('#queima-gondola-form'),lista=$('#queima-gondola-items');
 if(!dlg||!form||!lista){toast('Formulário de Registro indisponível. Atualize a página.',true);return null;}
 form.reset();lista.innerHTML=registros.slice(0,5).map(r=>`<p>${H(r.descricao||r.ean)} · Lote ${H(r.lote)}</p>`).join('');
 $('#queima-gondola-count').textContent=`${registros.length} produto(s). Informe o Registro (número da solicitação Procfit).`;
 return new Promise(resolve=>{
  let encerrado=false;const finalizar=valor=>{if(encerrado)return;encerrado=true;dlg.close();resolve(valor);};
  form.onsubmit=e=>{e.preventDefault();const registro_queima=form.elements.registro_queima.value.trim();
   if(!/^\d{1,20}$/.test(registro_queima))return toast('Informe o número do Registro da Queima.',true);
   finalizar({registro_queima});};
  dlg.oncancel=e=>{e.preventDefault();finalizar(null);};
  $('#queima-gondola-cancel').onclick=()=>finalizar(null);
  dlg.showModal();form.elements.registro_queima.focus();
 });
}
// O mapa de um mês é preparado no mês anterior (ex.: mapa de 11/2026 lançado em 10/2026).
// Mantemos mes_lancamento original inalterado; somente a referência exibida no filtro é calculada.
function mesReferenciaMapa(mesLancamento){
 const m=String(mesLancamento||'').slice(0,7).match(/^(\d{4})-(0[1-9]|1[0-2])$/);
 if(!m)return '';
 const ano=Number(m[1]),mes=Number(m[2]);
 return `${ano+(mes===12?1:0)}-${String(mes===12?1:mes+1).padStart(2,'0')}`;
}
function opcoesMesesMapa(lista,campo){
 return [...new Set(lista.map(campo).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse()
 .map(m=>`<option value="${H(m)}">${H(m.slice(5,7)+'/'+m.slice(0,4))}</option>`).join('');
}
// V174: por que o lançamento não pode ir para a Queima ('' = pode). O motivo vira a dica do botão desabilitado.
function motivoBloqueioQueima(r){
 if(prazoInsuficienteParaQueima(r.validade,nowBrISO()))return 'Não pode ir para a Queima: menos de 7 dias de validade';
 if(r.formula_especial)return 'Não pode ir para a Queima: Fórmula Especial';
 const abas=['Termolabil','Psicotropicos','Antibioticos'];
 return abas.includes(r.tipo_mapa)||abas.includes(r.mapa_nome)?'Não pode ir para a Queima: aba bloqueada':'';
}
function botaoLancarQueima(r){
 const motivo=motivoBloqueioQueima(r);
 return `<button type="button" class="action-link" data-send-map="${H(r.id)}" data-send-to="queima" ${motivo?`disabled data-motivo="${H(motivo)}" title="${H(motivo)}" aria-label="Lançar na Queima"`:''}>Lançar na Queima</button>`;
}
function mapsTable(rows,{actions=false,selectable=false}={}){
 return table([...(selectable?['Selecionar']:[]),'Produto / EAN','Mapa','Lote','Validade','Qtd.','Mês lançado','Situação',...(actions?['Ação']:[])],
 rows.map(r=>`<tr>${selectable?`<td><input class="row-select" type="checkbox" data-check-map="${H(r.id)}" aria-label="Selecionar ${H(r.descricao||r.ean)}"></td>`:''}
 <td><span class="product-name">${H(r.descricao||'Sem descrição')}</span>${r.formula_especial?'<span class="pill amber mapa-formula" title="Não pode ser lançado na Queima nem entra no TXT do Procfit">Fórmula Especial</span>':''}<span class="second">${H(r.codigoInterno||'—')} · ${H(r.ean)}</span></td>
 <td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${H(String(r.mes_lancamento||'').slice(0,7))}</td><td>${badgeValidade(r.validade,r.secao,!!state.mapaEmQueima?.has(String(r.id)))}${state.mapaEmQueima?.has(String(r.id))?'<div class="queima-mapa-badge"><span class="pill amber">Queima</span></div>':''}</td>
 ${actions?`<td class="row-actions"><button type="button" class="action-link" data-edit="${H(r.id)}">Editar</button>${r.tipo_mapa==='funcionario'?`<button type="button" class="action-link" data-transfer-map="${H(r.id)}" title="Transferir item para outro funcionário" aria-label="Transferir item para outro funcionário">Transferir item</button>`:''}<button type="button" class="action-link danger-text" data-remove-map="${H(r.id)}">Excluir registro</button>${Number(r.quantidade)>0?`${r.validade<nowBrISO()?`<button type="button" class="action-link" data-send-map="${H(r.id)}" data-send-to="vencidos">Lançar como Vencido</button>`:botaoLancarQueima(r)}${r.tipo_mapa==='Estoque'?`<button type="button" class="action-link" data-descer-map="${H(r.id)}">Descer para mapa</button>`:''}`:''}<button type="button" class="action-link" data-formula-map="${H(r.ean)}" data-formula-value="${r.formula_especial?'false':'true'}">${r.formula_especial?'Retirar Fórmula Especial':'Marcar Fórmula Especial'}</button></td>`:''}</tr>`));
}
function mapas(...args){return telaMapas({$,H,ITENS_POR_PARTE_PADRAO,abrirNovoLancamento,baixarArquivoBinario,carregarTodasPaginas,conciliarMapaComEstoque,confirmDialog,dataBR,dtBR,exportCsv,filtrarMapasParaConferencia,gerarTxtProcfit,getMaps,header,isAdmin,mapsTable,mesReferenciaMapa,newId,nomesMapasComFuncionariosAtivos,nowBrISO,opcoesMesesMapa,openMapEdit,prazoInsuficienteParaQueima,printableTable,renderRoute,request,solicitarRegistroQueima,special,staffList,state,statusVal,table,toast,urlWithLoja},...args);} // tela em ./telas/mapas.js (V93)
function produtos(...args){return telaProdutos({$,H,confirmDialog,header,isAdmin,request,table,toast},...args);} // tela em ./telas/produtos.js (V93)

function openMapEdit(registro,aoSalvar){
 const dialog=$('#edit-map-dialog'),form=$('#edit-map-form'),error=$('#edit-map-error');
 form.elements.id.value=registro.id;
 for(const key of ['ean','lote','quantidade'])form.elements[key].value=registro[key]??'';
 form.elements.validade.value=String(registro.validade||'').slice(0,10);
 $('#edit-map-context').textContent=`Mapa: ${registro.mapa_nome} · Mês original: ${String(registro.mes_lancamento||'').slice(0,7)}`;
 error.hidden=true;
 $('#edit-map-cancel').onclick=()=>dialog.close();
 form.onsubmit=async e=>{
   e.preventDefault();const btn=form.querySelector('[type="submit"]');btn.disabled=true;error.hidden=true;
   const data=Object.fromEntries(new FormData(form));data.quantidade=Number(data.quantidade);
   if(!/^\d{8,14}$/.test(data.ean)||!data.lote.trim()||data.lote.trim().length>100||!/^\d{4}-\d{2}-\d{2}$/.test(data.validade)||!Number.isInteger(data.quantidade)||data.quantidade<0||data.quantidade>999999){
     error.textContent='Verifique o EAN, lote, validade e quantidade.';error.hidden=false;btn.disabled=false;return;
   }
   try{
     const r=await request(urlWithLoja('/mapas'),{method:'PATCH',body:{...data,...(state.user.perfil==='geral'?{loja:state.loja}:{})}});
     dialog.close();toast('Produto atualizado no mapa.');aoSalvar(r.registro);
   }catch(err){error.textContent=err.message;error.hidden=false;}finally{btn.disabled=false;}
 };
 dialog.showModal();
}

function pendencias(...args){return telaPendencias({$,H,header,openPendingActions,pill,request,state,table},...args);} // tela em ./telas/pendencias.js (V93)
function openPendingActions(registro,aoResolver){
 const dlg=$('#pending-actions-dialog'),info=$('#pending-action-info'),title=$('#pending-action-title'),details=$('#pending-action-details');
 const isCatalog=registro._tipo==='catalogo',d=registro.dados||{};
 title.textContent=isCatalog?'Ações — Produto EAN':'Ações — Pendência de '+(registro.tabela_origem||'mapa');
 info.textContent=isCatalog?'Revise o código EAN e o cadastro antes de aplicar a correção.':'Confirme lote, validade e quantidade antes de regularizar o registro histórico.';
 details.hidden=true;details.textContent='';
 $('#pending-action-edit').textContent=registro._tipo==='lancamento'?'Corrigir / cadastrar EAN':isCatalog?'Corrigir EAN e cadastro':'Corrigir registro do mapa';
 $('#pending-action-edit').onclick=()=>{dlg.close();openPendingEdit(registro,aoResolver);};
 $('#pending-action-original').onclick=()=>{details.hidden=!details.hidden;details.textContent=JSON.stringify(isCatalog?{
   codigo_original:registro.codigo_original,codigo_interno:registro.codigo_interno,descricao:registro.descricao,secao:registro.secao,motivo:registro.motivo
 }:{origem:registro.tabela_origem,motivo:registro.motivo,dados:d},null,2);};
 $('#pending-action-ignore').onclick=async()=>{
   if(!await confirmDialog('Ignorar pendência',`Ignorar ${registro._tipo==='lancamento'?'o EAN '+registro.ean:'esta pendência'}? O registro original será preservado.`))return;
   const botao=$('#pending-action-ignore');botao.disabled=true;
   try{await request('/pendencias',{method:'POST',body:{acao:'ignorar',tipo:registro._tipo,id:registro._id}});
     dlg.close();toast('Pendência ignorada. O registro original foi mantido.');aoResolver();
   }catch(err){toast(err.message,true);}finally{botao.disabled=false;}
 };
 $('#pending-action-cancel').onclick=()=>dlg.close();
 dlg.showModal();
}
function openPendingEdit(r,aoResolver){
 const dialog=$('#pending-dialog'),form=$('#pending-form'),fields=$('#pending-fields'),error=$('#pending-error');
 const catalog=r._tipo==='catalogo',d=r.dados||{};
 $('#pending-title').textContent=catalog?'Corrigir cadastro Produtos EAN':'Corrigir '+(r.tabela_origem||'registro');
 $('#pending-description').textContent=catalog?`Código original: ${r.codigo_original}. ${r.motivo||''}`:`${r.motivo}. Mapa: ${d.mapa_nome||d.mapa_origem||'—'} · Mês: ${d.mes_lancamento||'—'}`;
 const make=(name,label,value,opts={})=>`<label>${H(label)}<input name="${name}" ${opts.type?'type="'+opts.type+'"':''} ${opts.inputmode?'inputmode="'+opts.inputmode+'"':''} ${opts.pattern?'pattern="'+opts.pattern+'"':''} ${opts.max?'maxlength="'+opts.max+'"':''} ${opts.min?'min="'+opts.min+'"':''} ${opts.step?'step="'+opts.step+'"':''} ${opts.required?'required':''}></label>`;
 if(r._tipo==='lancamento'){
  fields.innerHTML=make('ean','EAN correto',d.ean||'',{inputmode:'numeric',pattern:'[0-9]{8,14}',max:14,required:true})+
   make('descricao','Descrição (se ainda não cadastrado)','')+make('secao','Seção (se ainda não cadastrado)','');
  form.elements.ean.value=d.ean||'';
 }else if(catalog){
  fields.innerHTML=make('ean','EAN correto','',{inputmode:'numeric',pattern:'[0-9]{8,14}',max:14,required:true})+make('codigo_interno','Código interno',r.codigo_interno||'')+make('descricao','Descrição',r.descricao||'',{required:true})+make('secao','Seção',r.secao||'');
  for(const k of ['codigo_interno','descricao','secao'])form.elements[k].value=r[k]||'';
 }else{
  fields.innerHTML=(state.user.perfil==='geral'?make('loja_id','Loja',d.loja_id||'',{inputmode:'numeric',pattern:'[0-9]{1,12}',required:true}):'')+
   make('ean','EAN',d.ean||'',{inputmode:'numeric',max:14})+make('lote','Lote',d.lote||'',{max:100})+
   make('validade','Validade',d.validade||'',{type:'date'})+make('quantidade','Quantidade',d.quantidade||'',{type:'number',min:0,step:1,required:true});
  for(const k of ['loja_id','ean','lote','validade','quantidade'])if(form.elements[k])form.elements[k].value=(d[k]??'').toString().slice(0,k==='validade'?10:undefined);
 }
 error.hidden=true;$('#pending-cancel').onclick=()=>dialog.close();
 form.onsubmit=async e=>{
  e.preventDefault();const btn=form.querySelector('[type="submit"]');btn.disabled=true;error.hidden=true;
  const correcao=Object.fromEntries(new FormData(form));if(!catalog&&r._tipo!=='lancamento')correcao.quantidade=Number(correcao.quantidade);
  try{await request('/pendencias',{method:'PATCH',body:{tipo:r._tipo,id:r._id,correcao},timeout:55000});dialog.close();toast('Pendência corrigida e registrada na auditoria.');aoResolver();}
  catch(x){error.textContent=x.message;error.hidden=false;}finally{btn.disabled=false;}
 };
 dialog.showModal();
}

function saldo(...args){return telaSaldo({$,H,carregarTodasPaginas,compararMapaSaldo,confirmDialog,dtBR,exportCsv,getMaps,header,lerODS,linhasDoTextoCopiado,nowBrISO,parseCSV,prepararImportacaoEstoque,produtosConhecidos,request,state,table,toast,urlWithLoja},...args);} // tela em ./telas/saldo.js (V93)
function mapaRetirados(...args){return telaMapaRetirados({$,H,confirmDialog,dataBR,dtBR,header,request,table,toast,urlWithLoja},...args);} // tela em ./telas/mapa-retirados.js (V185)

function parseCSV(txt){const first=(txt.split(/\r?\n/)[0]||''),sep=first.includes('\t')?'\t':first.includes(';')?';':',';const out=[];let row=[],cell='',inQuotes=false;for(let i=0;i<txt.length;i++){const c=txt[i];if(c==='"'){if(inQuotes&&txt[i+1]==='"'){cell+='"';i++;}else inQuotes=!inQuotes;}else if(!inQuotes&&c===sep){row.push(cell);cell='';}else if(!inQuotes&&(c==='\n'||c==='\r')){if(c==='\r'&&txt[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.length))out.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(x=>x.length))out.push(row);if(out[0]?.[0])out[0][0]=out[0][0].replace(/^\uFEFF/,'');return out;}
function painelGeral(...args){return telaPainelGeral({$,H,abrirMeuPin,header,isGeral,navigate,renderRoute,request,state,table,toast},...args);} // tela em ./telas/painelGeral.js (V93)
function abrirMeuPin(){
 if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
 const dialog=$('#meu-pin-dialog'),form=$('#meu-pin-form'),error=$('#meu-pin-error');
 form.reset();error.hidden=true;dialog.showModal();
 form.elements.pinAtual.focus();
}
function configurarMinhaSenha(){
 const dialog=$('#meu-pin-dialog'),form=$('#meu-pin-form'),error=$('#meu-pin-error');
 if(!dialog || !form)return; // A página dedicada de Lançamentos não contém o modal do Painel Geral.
 $('#meu-pin-cancel').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{form.reset();error.hidden=true;});
 form.onsubmit=async e=>{
  e.preventDefault();error.hidden=true;
  if(!isGeral()){error.textContent='Acesso restrito ao Administrador Geral.';error.hidden=false;return;}
  const pinAtual=form.elements.pinAtual.value,pinNovo=form.elements.pinNovo.value,confirmacao=form.elements.confirmacao.value;
  if(pinNovo!==confirmacao){error.textContent='Os PINs novos não coincidem.';error.hidden=false;return;}
  if(!/^\d{6,12}$/.test(pinNovo)){error.textContent='O novo PIN deve conter de 6 a 12 dígitos.';error.hidden=false;return;}
  if(pinAtual===pinNovo){error.textContent='Informe um PIN diferente do atual.';error.hidden=false;return;}
  const submit=form.querySelector('[type="submit"]');submit.disabled=true;
  try{const res=await request('/conta/pin',{method:'POST',body:{pinAtual,pinNovo,confirmacao},retries:0,timeout:50000});
   dialog.close();toast(res.mensagem||'PIN atualizado.');
  }catch(err){error.textContent=err.message;error.hidden=false;}
  finally{submit.disabled=false;}
 };
}
function abrirMeuPerfil(){
 let dlg=$('#perfil-dialog');
 if(!dlg){dlg=document.createElement('dialog');dlg.id='perfil-dialog';dlg.className='dialog';document.body.appendChild(dlg);}
 const papel=({admin:'Administrador de loja',gerente:'Gerente',geral:'Administrador Geral',funcionario:'Funcionário'})[state.user.perfil]||state.user.perfil;
 const inicial=H((state.user.nome||'U').slice(0,1).toUpperCase());
 dlg.innerHTML=`<div class="dialog-inner">
  <div class="perfil-head">
   <span class="perfil-avatar">${inicial}</span>
   <div class="perfil-head-info"><h3>Meu perfil</h3><p class="perfil-sub">${H(state.user.nome||'')} · ${H(papel)}</p></div>
   <button type="button" class="icon-button perfil-x" id="perfil-cancel" data-no-action-icon aria-label="Fechar">×</button>
  </div>
  <form id="perfil-form" autocomplete="off">
   <p class="form-section-title">Dados da conta</p>
   <div class="form-grid">
    <label class="full">Nome<input id="perfil-nome" maxlength="120" value="${H(state.user.nome||'')}"></label>
    <label class="full">Matrícula <span class="subtle">(opcional, só números)</span><input id="perfil-matricula" inputmode="numeric" maxlength="20" value="${H(state.user.matricula||'')}"></label>
   </div>
   <p id="perfil-erro" class="error-note" hidden></p>
   <div class="form-actions"><button type="submit" class="primary">Salvar dados</button></div>
  </form>
  <hr class="perfil-sep">
  <form id="perfil-pin-form" autocomplete="off">
   <p class="form-section-title">Trocar PIN</p>
   <div class="form-grid">
    <label class="full">PIN atual<input id="perfil-pin-atual" class="pin-mascarado" inputmode="numeric" autocomplete="off"></label>
    <label>Novo PIN<input id="perfil-pin-novo" class="pin-mascarado" inputmode="numeric" autocomplete="off"></label>
    <label>Confirmar<input id="perfil-pin-conf" class="pin-mascarado" inputmode="numeric" autocomplete="off"></label>
   </div>
   <p class="footer-hint">De 6 a 12 dígitos. As demais sessões serão encerradas.</p>
   <p id="perfil-pin-erro" class="error-note" hidden></p>
   <div class="form-actions"><button type="submit" class="btn-outline">Alterar PIN</button></div>
  </form>
 </div>`;
 $('#perfil-cancel').onclick=()=>dlg.close();
 $('#perfil-form').onsubmit=async e=>{
  e.preventDefault();const err=$('#perfil-erro');err.hidden=true;
  const nome=$('#perfil-nome').value.trim(),matricula=$('#perfil-matricula').value.trim();
  const body={};
  if(nome!==(state.user.nome||''))body.nome=nome;
  if(matricula!==(state.user.matricula||''))body.matricula=matricula;
  if(!Object.keys(body).length){err.textContent='Nenhuma alteração para salvar.';err.hidden=false;return;}
  const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
  try{const r=await request('/conta/perfil',{method:'PATCH',body,retries:0,timeout:40000});
   if(r.usuario){state.user=r.usuario;$('#user-name').textContent=state.user.nome;$('#avatar').textContent=(state.user.nome||'U').slice(0,1).toUpperCase();}
   toast('Perfil atualizado.');dlg.close();
  }catch(x){err.textContent=x.message;err.hidden=false;}finally{btn.disabled=false;}
 };
 $('#perfil-pin-form').onsubmit=async e=>{
  e.preventDefault();const err=$('#perfil-pin-erro');err.hidden=true;
  const pinAtual=$('#perfil-pin-atual').value,pinNovo=$('#perfil-pin-novo').value,confirmacao=$('#perfil-pin-conf').value;
  if(!/^\d{6,12}$/.test(pinNovo)){err.textContent='O novo PIN deve conter de 6 a 12 dígitos.';err.hidden=false;return;}
  if(pinNovo!==confirmacao){err.textContent='A confirmação não corresponde ao novo PIN.';err.hidden=false;return;}
  const btn=e.target.querySelector('[type=submit]');btn.disabled=true;
  try{const r=await request('/conta/senha',{method:'POST',body:{pinAtual,pinNovo,confirmacao},retries:0,timeout:40000});
   toast(r.mensagem||'PIN atualizado.');e.target.reset();
  }catch(x){err.textContent=x.message;err.hidden=false;}finally{btn.disabled=false;}
 };
 if(!dlg.open)dlg.showModal();
}
function administradoresGeral(...args){return telaAdministradoresGeral({$,H,confirmDialog,header,isGeral,openPinReset,pill,renderRoute,request,state,table,toast},...args);} // tela em ./telas/administradoresGeral.js (V93)
function openPinReset(person){
 if(!canManage())return;
 const dlg=$('#pin-dialog'),form=$('#pin-form');form.reset();form.elements.id.value=person.id;$('#pin-target').textContent=`Funcionário: ${person.nome} · Loja ${person.loja_id}`;$('#pin-error').hidden=true;
 $('#pin-cancel').onclick=()=>dlg.close();
 form.onsubmit=async e=>{e.preventDefault();const pin=form.elements.pin.value,confirmar=form.elements.confirmar.value;if(pin!==confirmar){$('#pin-error').textContent='Os PINs digitados são diferentes.';$('#pin-error').hidden=false;return;}
  if(!await confirmDialog('Redefinir PIN',`Redefinir o PIN de ${person.nome}? Todas as sessões existentes serão encerradas.`))return;
  const btn=form.querySelector('[type="submit"]');btn.disabled=true;
  try{await request('/usuarios',{method:'PATCH',body:{id:person.id,pin}});dlg.close();toast('PIN redefinido. Informe o novo código ao funcionário por canal privado.');}catch(err){$('#pin-error').textContent=err.message;$('#pin-error').hidden=false;}finally{btn.disabled=false;}
 };dlg.showModal();
}
function usuarios(...args){return telaUsuarios({$,abrirAtribuicaoPorSecao,confirmDialog,dataBR,dtBR,empty,getMaps,H,header,isAdmin,openPinReset,pill,printableTable,renderRoute,request,state,table,toast},...args);} // tela em ./telas/usuarios.js (V93)
function diasVencimento(iso){const v=Date.parse(String(iso||'').slice(0,10)+'T12:00:00Z'),h=Date.parse(nowBrISO()+'T12:00:00Z');return Number.isFinite(v)?Math.round((v-h)/86400000):null;}
function controleValidade(...args){return telaControleValidade({$,H,badgeValidade,carregarTodasPaginas,confirmDialog,dataBR,diasVencimento,elegivelTentativaVenda,exportCsv,getMaps,header,isAdmin,nomesMapasComFuncionariosAtivos,nowBrISO,printableTable,renderRoute,request,state,statusVal,table,toast},...args);} // tela em ./telas/controleValidade.js (V93)
function notificacoes(...args){return telaNotificacoes({$,H,ativarPush,canManage,diagnosticarPush,escolhaPush,header,isGeral,pill,recusarPush,renderRoute,request,state,toast,urlWithLoja},...args);} // tela em ./telas/notificacoes.js (V93)

async function solicitarAprovacaoQueima(registro){
 const dlg=$('#queima-aprovar-dialog'),form=$('#queima-aprovar-form');if(!dlg||!form)return null;
 form.reset();$('#queima-aprovar-item').textContent=`Registro ${registro.registro_queima||'—'} · ${registro.descricao||registro.ean} · Lote ${registro.lote}`;
 if(registro.validade_gondola)form.elements.validade_gondola.value=String(registro.validade_gondola).slice(0,10);
 if(registro.preco_gondola!=null)form.elements.preco_gondola.value=precoParaCampo(registro.preco_gondola);
 return new Promise(resolve=>{let done=false;const finish=x=>{if(done)return;done=true;dlg.close();resolve(x);};
  form.onsubmit=e=>{e.preventDefault();const validade_gondola=form.elements.validade_gondola.value;
   const preco_gondola=lerPreco(form.elements.preco_gondola.value);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(validade_gondola)||preco_gondola===null)return toast('Confira validade e preço da gôndola.',true);
   finish({validade_gondola,preco_gondola});};
  dlg.oncancel=e=>{e.preventDefault();finish(null);};$('#queima-aprovar-cancel').onclick=()=>finish(null);
  dlg.showModal();form.elements.validade_gondola.focus();});
}
function historicoPaginado(...args){return telaHistoricoPaginado({$,H,csvAuditoria,header,isGeral,request,state,table,toast},...args);} // tela em ./telas/historicoPaginado.js (V93)
function generic(...args){return telaGeneric({$,H,abrirAtribuicaoPorSecao,abrirScannerEAN,confirmDialog,dataBR,dtBR,executarQueimaEmLotes,exportCsv,header,lerArquivoQueimaOds,lerRelatorioQueimaXlsx,limiteMinimoQueima,mesBrasil,newId,nowBrISO,pill,prazoInsuficienteParaQueima,printableTable,renderRoute,request,solicitarAprovacaoQueima,staffList,state,table,toast,urlWithLoja},...args);} // tela em ./telas/generic.js (V93)
function transferenciasPainel(...args){return telaTransferenciasPainel({$,H,confirmDialog,dataBR,dtBR,exportCsv,header,isAdmin,newId,nowBrISO,printableTable,renderRoute,request,state,table,toast},...args);} // tela em ./telas/transferenciasPainel.js (V93)

function romaneios(...args){return telaRomaneios({$,H,abrirScannerEAN,baixarArquivoBinario,confirmDialog,dataBR,dtBR,header,lerArquivoRomaneios,mascararValidade,pill,request,state,table,toast,validadeParaISO},...args);} // tela em ./telas/romaneios.js (V100)
function perdas(...args){return telaPerdas({$,H,confirmDialog,dataBR,dtBR,getMaps,header,pill,printableTable,renderRoute,request,state,statusVal,table,toast},...args);} // tela em ./telas/perdas.js (V93)

async function restoreSession(){
 if(!state.token)return showLogin();
 // Ponte válida SOMENTE no redirecionamento imediato após um /login confirmado.
 // Não reutiliza a credencial após F5; APIs de mapas e lançamentos validam
 // a sessão no servidor a cada requisição.
 const autenticado=consumirPonteDeLogin();
 if(autenticado){state.user=autenticado;showApp();return;}
 const retry=$('#btn-revalidar-sessao');if(retry){retry.disabled=true;retry.textContent='Confirmando sessão…';}
 try{
   const d=await request('/sessao',{retries:3,timeout:18000});
   if(!d?.usuario?.id)throw new Error('O servidor não retornou os dados da sessão.');
   state.user=d.usuario;showApp();
 }catch(e){
   if(e.code===401||e.code===403){await logout(false);showLogin('Sessão expirada. Entre novamente.');}
   else showLogin((navigator.onLine===false?'Sem conexão com a internet. ': 'Não foi possível confirmar a sessão. ')+(e.message||'Verifique a conexão.')+' Sua sessão foi preservada: use Tentar confirmar sessão novamente, sem redigitar a senha.');
 }finally{if(retry){retry.disabled=false;retry.textContent='Tentar confirmar sessão novamente';}}
}
let aguardandoRetornoRede=false;
window.addEventListener('online',()=>{
 if(aguardandoRetornoRede||!state.token||state.user||!$('#login-screen')||$('#login-screen').hidden)return;
 aguardandoRetornoRede=true;
 void restoreSession().finally(()=>{aguardandoRetornoRede=false;});
});
// Salva a loja na primeira digitação (sem armazenar usuário/PIN) e permite limpá-la com ×.
function setupRememberedStore(){
 const input=$('#login-loja'),clear=$('#login-loja-clear'),saved=localStorage.getItem(STORE_KEY)||'';
 const valid=/^\d{1,12}$/.test(saved);
 // Loja informada = campo desativado (não aceita digitação nem foco); só o X libera para trocar.
 const travar=on=>{input.readOnly=on;input.disabled=on;clear.hidden=!on;input.title=on?'Toque no X para trocar de loja':'';};
 input.value=valid?saved:'';input.readOnly=valid;travar(valid);
 const save=()=>{const clean=input.value.replace(/\D/g,'').slice(0,12);input.value=clean;
   if(!input.readOnly&&clean)localStorage.setItem(STORE_KEY,clean);
   if(!input.readOnly&&!clean)localStorage.removeItem(STORE_KEY);
 };
 input.addEventListener('input',save);
 input.addEventListener('blur',()=>{save();if(input.value)travar(true);});
 // Enter na loja trava e segue para o PIN, sem enviar o formulário incompleto.
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();save();if(input.value){travar(true);$('#login-pin')?.focus();}}});
 clear.onclick=()=>{travar(false);input.value='';localStorage.removeItem(STORE_KEY);input.focus();};
}
setupRememberedStore();
// Nomes sugeridos no login: SOMENTE os que já entraram neste aparelho (nada vem do servidor,
// para não expor a lista de funcionários). Guardados por loja; nunca guarda PIN.
const NOMES_LOGIN_KEY='rv_login_nomes_v1';
function nomesLogin(){try{const v=JSON.parse(localStorage.getItem(NOMES_LOGIN_KEY)||'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x.nome==='string'):[];}catch{return [];}}
function lembrarNomeLogin(nome,loja){
 nome=String(nome||'').trim().replace(/\s+/g,' ');if(!nome||nome.length>120)return;
 const lista=nomesLogin().filter(x=>!(x.nome.toLowerCase()===nome.toLowerCase()&&String(x.loja||'')===String(loja||'')));
 lista.unshift({nome,loja:String(loja||''),em:Date.now()});
 try{localStorage.setItem(NOMES_LOGIN_KEY,JSON.stringify(lista.slice(0,20)));}catch{}
 atualizarSugestoesLogin();
}
function atualizarSugestoesLogin(){
 const lista=$('#login-nomes'),loja=$('#login-loja')?.value||'';if(!lista)return;
 const vistos=new Set();lista.replaceChildren();
 for(const x of nomesLogin().sort((a,b)=>(String(b.loja)===loja)-(String(a.loja)===loja))){
  if(loja&&x.loja&&x.loja!==loja)continue;
  const k=x.nome.toLowerCase();if(vistos.has(k))continue;vistos.add(k);
  const o=document.createElement('option');o.value=x.nome;lista.append(o);
 }
}
// PIN sem "Salvar senha" do navegador: campo de texto mascarado (sem type=password o
// gerenciador de senhas não oferece salvar). Navegador sem suporte à máscara mantém password.
function protegerCamposPin(){
 if(!(window.CSS?.supports?.('-webkit-text-security','disc')))return;
 for(const el of document.querySelectorAll('#form-login input[type="password"],#meu-pin-form input[type="password"],#pin-form input[type="password"],#dual-mode-form input[type="password"]')){
  el.type='text';el.classList.add('pin-mascarado');el.autocomplete='off';
  el.setAttribute('autocorrect','off');el.setAttribute('autocapitalize','off');el.spellcheck=false;el.dataset.lpignore='true';el.setAttribute('data-1p-ignore','');
 }
}
(()=>{
 const nome=$('#login-nome');
 if(nome){
  nome.autocomplete='off';nome.setAttribute('autocorrect','off');nome.setAttribute('autocapitalize','words');nome.spellcheck=false;
  let dl=$('#login-nomes');if(!dl){dl=document.createElement('datalist');dl.id='login-nomes';nome.after(dl);}
  nome.setAttribute('list','login-nomes');
  $('#login-loja')?.addEventListener('blur',atualizarSugestoesLogin);
  $('#login-loja-clear')?.addEventListener('click',atualizarSugestoesLogin);
  atualizarSugestoesLogin();
 }
 protegerCamposPin();
})();
configurarMinhaSenha();
configurarAcessoDuplo();
prepararPush();
// Primeiro acesso em qualquer página: pergunta clara antes de pedir permissão nativa.
// Não exige aceitar para usar o sistema e não insiste após uma escolha no dispositivo.
const consentDialog=$('#push-consent-dialog');
// V190: pergunta de notificações como banner discreto (não bloqueia a tela) e só depois da primeira olhada.
function exibirConsentimento(){
 if(escolhaPush(state.user)||consentDialog.open)return;
 consentDialog.classList.add('as-banner');
 setTimeout(()=>{if(state.user&&!escolhaPush(state.user)&&!consentDialog.open)consentDialog.show();},2500);
}
$('#push-consent-yes').onclick=async()=>{
 const b=$('#push-consent-yes'),msg=$('#push-consent-feedback');b.disabled=true;msg.textContent='Solicitando permissão ao navegador…';
 try{const r=await ativarPush(state.user, state.user?request:null);msg.textContent=r.detalhe||'Permissão registrada.';consentDialog.close();toast(r.detalhe||'Notificações ativadas.');}
 catch(err){msg.textContent=err.message;b.disabled=false;}
};
$('#push-consent-no').onclick=async()=>{
 consentDialog.close();
 // Não bloqueia login e não chama a API caso não tenha uma sessão.
 void recusarPush(state.user,state.user?request:null);
 toast('Você pode ativar notificações depois no menu Notificações.');
};
// Oferecer após login: a autorização é vinculada à conta, nunca a uma conta desconhecida.

$('#btn-revalidar-sessao').onclick=()=>restoreSession();
$('#form-login').onsubmit=async e=>{e.preventDefault();const f=e.target,btn=$('#btn-login');btn.disabled=true;const txt=btn.innerHTML;btn.textContent='Verificando acesso…';$('#login-erro').hidden=true;try{const d=await request('/login',{method:'POST',body:{nome:f.elements.nome.value,loja:f.elements.loja.value,pin:f.elements.pin.value,manterConectado:$('#login-manter').checked},retries:1,timeout:50000});state.token=d.token;state.user=d.usuario;lembrarNomeLogin(f.elements.nome.value,f.elements.loja.value);const store=$('#login-manter').checked?localStorage:sessionStorage;store.setItem(TOKEN_KEY,d.token);if(!$('#login-manter').checked)localStorage.removeItem(TOKEN_KEY);else sessionStorage.removeItem(TOKEN_KEY);if(d.usuario.loja)state.loja=String(d.usuario.loja);if(f.elements.loja.value) localStorage.setItem(STORE_KEY,f.elements.loja.value);f.elements.pin.value='';showApp(true);}catch(x){$('#login-erro').textContent=x.message;$('#login-erro').hidden=false;}finally{btn.disabled=false;btn.innerHTML=txt;}};
$('#btn-logout').onclick=()=>logout();$('#sidebar-collapse').onclick=()=>{if(window.matchMedia('(max-width:900px)').matches){mobileClose();return;}const el=$('#app-shell');const collapsed=el.classList.toggle('sidebar-collapsed');localStorage.setItem(SIDEBAR_KEY,collapsed?'1':'0');$('#sidebar-collapse').textContent='◈';$('#sidebar-collapse').setAttribute('aria-expanded',String(!collapsed));$('#sidebar-collapse').setAttribute('aria-label',collapsed?'Expandir menu':'Recolher menu');$('#sidebar-collapse').title=collapsed?'Expandir menu':'Recolher menu';};
$('#stock-descent-cancel').onclick=()=>$('#stock-descent-dialog').close();$('#ean-scanner-close').onclick=()=>{void fecharScanner();};$('#ean-scanner-cancel').onclick=()=>{void fecharScanner();};document.addEventListener('visibilitychange',()=>{if(document.hidden)void fecharScanner();});window.addEventListener('pagehide',()=>{void fecharScanner();});$('#launch-close').onclick=()=>$('#launch-dialog').close();$('#launch-to-panel').onclick=()=>{$('#launch-dialog').close();if(isAdmin()||isGerente())navigate(rotaInicial());};$('#launch-dialog').addEventListener('close',()=>{void fecharScanner();if(state.user&&!isGeral()&&state.route==='mapas')renderRoute('mapas');});$('#menu-toggle').onclick=()=>{$('#sidebar').classList.toggle('open');$('#menu-backdrop').hidden=!$('#sidebar').classList.contains('open');};$('#menu-backdrop').onclick=mobileClose;document.addEventListener('keydown',e=>{if(e.key==='Escape')mobileClose();});window.addEventListener('hashchange',()=>{if(state.user){const h=location.hash.slice(1);if(h!==state.route)navigate(h);}});const network=()=>{$('#net-pill').textContent=navigator.onLine?'● Conectado':'● Sem rede';$('#net-pill').classList.toggle('offline',!navigator.onLine);};window.addEventListener('online',network);window.addEventListener('offline',network);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void consultarNovidades();});network();instalarIconesDeAcao();instalarOrganizacaoDeAcoes();$('#today-label').textContent=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'full'}).format(new Date());restoreSession();
