import { resumoLancamentosPorFuncionario } from './produtividade.js';
import { csvAuditoria } from './auditoria-export.js';
import { compararMapaSaldo } from './divergencias-saldo.js';
import { lerODS } from './ods.js';
import { abrirImportacaoFoto } from './foto-mapa.js?v=90';
import { baixarArquivoBinario } from './download.js';
import { prepararImportacaoEstoque } from './estoque-importacao.js';
import { iniciarTabelasResponsivas } from './tabelas-responsivas.js';
import { chaveFiltros, capturarFiltros, restaurarFiltros, iniciarPersistenciaFiltros } from './filtros-persistentes.js';
import { montarListaProcfit, copiarListaProcfit } from './procfit.js';
import { gerarTxtProcfit, ITENS_POR_PARTE_PADRAO } from './procfit-txt.js';
import { conciliarMapaComEstoque } from './conciliacao-estoque.js';
import { filtrarMapasParaConferencia } from './filtro-conferencia-procfit.js';
import { carregarTodasPaginas } from './paginacao-completa.js';
import { renderVisualizacao } from './visualizacao.js?v=80';
import { renderOrganizacaoSecoes } from './organizacao-secoes.js?v=83';
import { instalarIconesDeAcao } from './icones-acoes.js?v=80';
import { resumoQueima } from './queima-grafico.js';
import { prazoInsuficienteParaQueima, limiteMinimoQueima } from './queima-xls.js';
import { lerArquivoQueimaOds } from './queima-ods.js';
import { lerRelatorioQueimaXlsx } from './queima-relatorio-xlsx.js';
import { executarQueimaEmLotes } from './queima-conciliacao-lotes.js';
import { abrirScannerEAN, fecharScanner } from './scanner.js?v=67';
import { mascararValidade, validadeParaISO } from './validade.js';
import { elegivelTentativaVenda } from './tentativa.js';
import { associarPush, ativarPush, desassociarPush, recusarPush, escolhaPush, transferirEscolhaParaConta, prepararPush, diagnosticarPush } from './push.js';
/* Registro de Validades — frontend unificado. Não armazene chaves administrativas aqui. */
iniciarTabelasResponsivas();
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
const menus=[['dashboard','dashboard','Dashboard'],['mapas','clipboard','Mapa de Validade'],['controle-validade','calendar','Controle de Validade'],['perdas','package-x','Perdas'],['estoque-mapa','warehouse','Estoque'],['saldo','scale','Saldo Procfit'],['produtos','barcode','Produtos EAN'],['queima','recycle','Queima'],['transferencias','arrows','Transferências'],['sinalizacoes','flag','Sinalizados'],['usuarios','users','Funcionários'],['organizacao-secoes','board','Seções'],['auditoria','history','Histórico'],['pendencias','alert','Pendências'],['notificacoes','bell','Notificações']];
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
 flag:'<path d="M5 21V4m0 1c6-3 8 3 15 0v11c-7 3-9-3-15 0"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M17 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5"/>',
 board:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M6 8h1m4 4h2m5-5h1"/>',
 history:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l3 2"/>',
 alert:'<path d="m12 3 10 18H2L12 3Zm0 7v4m0 4h.01"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 10h18c0-2-3-3-3-10ZM10 21h4"/>',
 shield:'<path d="m12 2 9 4v6c0 5-3.4 8-9 10-5.6-2-9-5-9-10V6l9-4Zm-4 10 3 3 5-6"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5m5 5H9"/>',
 launch:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>'
};
function navIcon(name){return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${menuIconPaths[name]||menuIconPaths.dashboard}</svg>`;}

const SIDEBAR_KEY='rv_sidebar_recolhido_v53';
// O mesmo app atende ao painel e à página dedicada para lançamentos no Vercel.
const IS_LAUNCH_PAGE=location.pathname.replace(/\/+$/, '')==='/lancamentos.html';
const IS_VIEW_PAGE=location.pathname.replace(/\/+$/, '')==='/visualizacao.html';

const state={token:localStorage.getItem(TOKEN_KEY)||sessionStorage.getItem(TOKEN_KEY)||'',user:null,route:'dashboard',loja:localStorage.getItem(STORE_KEY)||'151',mapRows:[],staff:[],pending:null};
let toastTimeout;
function toast(msg,error=false){const el=$('#toast');el.textContent=msg;el.classList.toggle('error',!!error);el.classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>el.classList.remove('show'),5200);}
const dataBR=x=>{if(!x)return '—';const y=String(x).slice(0,10);const m=y.match(/^(\d{4})-(\d\d)-(\d\d)/);return m?`${m[3]}/${m[2]}/${m[1]}`:H(y);};
const dtBR=x=>{if(!x)return '—';const d=new Date(x);return Number.isNaN(+d)?String(x):new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(d);};
function nowBrISO(){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
function mesBrasil(timestamp){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date(timestamp)).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}`;}
const newId=()=>globalThis.crypto?.randomUUID?.()||`rv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
function statusVal(d,secao='',emQueima=false){const n=Date.parse(`${String(d).slice(0,10)}T12:00:00Z`),h=Date.parse(`${nowBrISO()}T12:00:00Z`);if(!Number.isFinite(n))return ['Sem validade',''];const dias=Math.round((n-h)/86400000);const sensivel=/ALIMENT|CONVENI|NUTRI/i.test(String(secao).normalize('NFD').replace(/[\u0300-\u036f]/g,''));const limite=sensivel?(emQueima?3:15):60;if(dias<=limite)return ['Vencido','red'];if(dias<=160)return ['A vencer','amber'];return ['Vendável','green'];}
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
 const texto=situacao==='A vencer'&&dias!==null?`A vencer · ${dias} ${dias===1?'dia':'dias'}`:situacao;
 return pill(texto,classe);
}

function loading(label='Consultando servidor…'){return `<section class="card card-pad"><div class="notice">${H(label)} Se sua conexão estiver lenta, esta operação pode levar alguns segundos.</div></section>`;}
function empty(label='Nenhum registro encontrado.'){return `<div class="empty"><span class="empty-icon">◎</span><strong>${H(label)}</strong><span>Altere os filtros ou consulte novamente.</span></div>`;}
function header(title,subtitle,extra=''){return `<div class="page-head"><div><span class="eyebrow">Registro de validades</span><h1>${H(title)}</h1><p>${H(subtitle)}</p></div><div class="toolbar">${extra}</div></div>`;}
function table(headers,rows){if(!rows.length)return empty();return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th scope="col">${H(x)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;}
/* Paginação progressiva das tabelas sem paginação própria.
   Mapas/Controle/Queima já paginam antes de montar as linhas: não paginar novamente. */
function paginarTabelasSimples(){
 const content=$('#content');if(!content)return;
 for(const wrap of content.querySelectorAll('.table-wrap')){
   if(wrap.dataset.paginado||wrap.closest('#maps-table,#compare-table,#ctrl-list,#gen-list,#tv-list,#transfer-list,#view-table'))continue;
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
  const sidebar=$('#sidebar'),bottom=sidebar?.querySelector('.side-bottom');
  if(!sidebar||!bottom)return;
  const found=[...sidebar.querySelectorAll('#side-open-launch, .side-launch')];
  if(!found.length)return;
  const principal=found.find(el=>el.tagName==='A')||found[0];
  for(const el of found)if(el!==principal)el.remove();
  if(principal.tagName==='A'){
    if(principal.getAttribute('href')!=='/lancamentos.html')principal.setAttribute('href','/lancamentos.html');
  }
  const logout=bottom.querySelector('#btn-logout');
  if(logout&&principal.nextElementSibling!==logout)bottom.insertBefore(principal,logout);
}
const observerAcessoLancamentos=new MutationObserver(garantirAcessoUnicoAoLancamento);
observerAcessoLancamentos.observe($('#sidebar'),{childList:true,subtree:true});
garantirAcessoUnicoAoLancamento();

iniciarPersistenciaFiltros($('#content'),()=>({user:state.user?.id,loja:state.user?.loja||state.loja,route:state.route}));
const observerTabelas=new MutationObserver(paginarTabelasSimples);
observerTabelas.observe($('#content'),{subtree:true,childList:true});

async function request(path,{method='GET',body=null,retries=method==='GET'?2:0,timeout=45000}={}){
  let last;
  for(let n=0;n<=retries;n++){
    const c=new AbortController();const t=setTimeout(()=>c.abort(),timeout);
    try{
      const res=await fetch('/api'+path,{method,headers:{'Content-Type':'application/json',...(state.token?{'Authorization':`Bearer ${state.token}`}:{})},body:body===null?undefined:JSON.stringify(body),signal:c.signal,cache:'no-store'});
      const data=await res.json().catch(()=>({sucesso:false,mensagem:'Resposta inválida do servidor.'}));
      if(!res.ok){const e=new Error((data.mensagem||`Erro ${res.status}`)+(data.referencia?` (referência: ${data.referencia})`:''));e.code=res.status;throw e;}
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
const gerenteMenuIds=new Set(['dashboard','mapas','controle-validade','perdas','estoque-mapa','saldo','produtos','queima','transferencias','sinalizacoes','organizacao-secoes']);
const podeMenu=m=>isAdmin()||(isGerente()?gerenteMenuIds.has(m[0]):m[0]==='notificacoes');
function isGeral(){return state.user?.perfil==='geral';}
function canManage(){return isAdmin()||isGeral();}
function lojaParams(){return state.user?.perfil==='geral'?`loja=${encodeURIComponent(state.loja)}`:'';}
function urlWithLoja(url){return url+(url.includes('?')?'&':'?')+lojaParams();}
function oferecerTrocaPinInicial(){
 if(!state.user?.pinInicialPendente||document.querySelector('#first-pin-dialog'))return;
 const d=document.createElement('dialog');d.id='first-pin-dialog';d.className='dialog';d.innerHTML='<form class="dialog-inner" id="first-pin-form"><h2>Alterar PIN inicial</h2><p>Seu PIN ainda é o provisório. Você pode alterá-lo uma vez por aqui.</p><label>PIN atual<input name="pinAtual" type="password" inputmode="numeric" required></label><label>Novo PIN (6 a 12 dígitos)<input name="pinNovo" type="password" inputmode="numeric" pattern="[0-9]{6,12}" required></label><label>Confirmar novo PIN<input name="confirmacao" type="password" inputmode="numeric" pattern="[0-9]{6,12}" required></label><p id="first-pin-error" class="error-note" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="btn-outline" id="first-pin-later">Agora não</button><button class="primary" type="submit">Alterar PIN</button></div></form>';
 document.body.appendChild(d);d.querySelector('#first-pin-later').onclick=()=>d.close();
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,err=d.querySelector('#first-pin-error');err.hidden=true;try{const r=await request('/conta/pin-inicial',{method:'POST',body:Object.fromEntries(new FormData(f))});state.user.pinInicialPendente=false;d.close();toast(r.mensagem||'PIN atualizado.');}catch(ex){err.textContent=ex.message;err.hidden=false;}};
 d.addEventListener('close',()=>d.remove());d.showModal();
}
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
  $('#login-screen').hidden=true;$('#app-shell').hidden=false;queueMicrotask(oferecerTrocaPinInicial);
  configurarBotaoDuploPerfil();
  $('#user-name').textContent=state.user.nome;
  $('#user-role').textContent=({admin:'Administrador de loja',gerente:'Gerente',geral:'Administrador Geral',funcionario:'Funcionário'})[state.user.perfil]||state.user.perfil;
  $('#workspace-store').textContent=isGeral()?'Administração geral':'Loja '+state.user.loja;
  $('#avatar').textContent=(state.user.nome||'U').slice(0,1).toUpperCase();
  $('#launch-to-panel').hidden=!(isAdmin()||isGerente());$('#side-open-launch').hidden=isGeral();
  const items=isGeral()?menusGeral:menus.filter(podeMenu);
  $('#menu').innerHTML=items.map(([id,icon,title],i)=>`${i===0?'<div class="nav-group">Principal</div>':''}${i===4?'<div class="nav-group">Gestão</div>':''}<button class="nav-item" data-route="${id}" type="button" title="${H(title)}"><span class="nav-icon" aria-hidden="true">${navIcon(icon)}</span><span class="nav-label">${H(title)}</span></button>`).join('');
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
  navigate(allowed.includes(requested)?requested:(isGeral()?'painel-geral':'dashboard'));
  if(requested==='lancamentos'&&!isGeral())queueMicrotask(abrirNovoLancamento);
}
async function logout(call=true){
 void fecharScanner();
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
 if(!isAdmin()&&!isGeral()&&!IS_VIEW_PAGE&&!IS_LAUNCH_PAGE){
   // URL/hash digitado manualmente não concede acesso ao Dashboard.
   window.location.replace(window.matchMedia('(max-width: 900px)').matches?'/lancamentos.html':'/visualizacao.html');return;
 }
 // A Visualização é uma página independente também para o Administrador de Loja.
 // Ela não é rota do menu lateral do Painel Conferente.
 if(IS_VIEW_PAGE){
   if(route!=='visualizacao'){
     if(route==='lancamentos'){window.location.assign('/lancamentos.html');return;}
     if(isAdmin()){window.location.assign('/#'+encodeURIComponent(route));return;}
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
 if(!allowed.includes(route))route=isGeral()?'painel-geral':'dashboard';
 state.route=route;marcarNovidadesComoVistas(route);location.hash=route;mobileClose();
 document.querySelectorAll('[data-route]').forEach(b=>b.classList.toggle('active',b.dataset.route===route));
 $('#breadcrumb-current').textContent=[...menus,...menusGeral].find(m=>m[0]===route)?.[2]||'Painel';
 renderRoute(route);
}
let routeRenderEpoch=0;
async function renderRoute(route){
 const renderEpoch=++routeRenderEpoch;
 const content=$('#content'),id=state.user?.id,loja=state.user?.loja||state.loja;
 // Antes de qualquer atualização, capturar os filtros da rota ANTERIOR;
 // a aba nova tem estado separado, mesmo ao trocar de loja/usuário.
 if(id&&content.dataset.filtrosRota&&content.dataset.restaurandoFiltros!=='1')
   capturarFiltros(content,{storage:localStorage,key:chaveFiltros(id,loja,content.dataset.filtrosRota)});
 content.dataset.filtrosRota='';content.dataset.restaurandoFiltros='1';content.innerHTML=loading();try{
  if(state.user?.perfil==='funcionario'&&!['lancamentos','visualizacao'].includes(route)){
    // Guarda adicional contra chamadas diretas ou hash alterado por funcionário.
    window.location.replace(window.matchMedia('(max-width:900px)').matches?'/lancamentos.html':'/visualizacao.html');return;
  }
  if(isGeral()&&!['painel-geral','admins-geral','notificacoes'].includes(route))throw new Error('Use o Painel Geral para administrar as lojas.');
  switch(route){case 'painel-geral':await painelGeral();break;case 'admins-geral':await administradoresGeral();break;
   case 'dashboard':await dashboard();break;case 'lancamentos':await lancamentos(false);break;case 'visualizacao':await renderVisualizacao({request,content,user:state.user,isAdmin,statusVal,badgeValidade,nowBrISO,toast,confirmDialog});break;case 'mapas':await mapas();break;case 'controle-validade':await controleValidade();break;
   case 'perdas':await perdas();break;case 'transferencias':await transferenciasPainel();break;case 'estoque-mapa':await mapas('Estoque');break;case 'saldo':await saldo();break;
   case 'produtos':await produtos();break;case 'usuarios':await usuarios();break;case 'organizacao-secoes':if(!(isAdmin()||isGerente()))throw new Error('Seções: acesso reservado ao administrador da loja.');await renderOrganizacaoSecoes({request,content,header,toast});break;case 'auditoria':await historicoPaginado();break;
   case 'pendencias':await pendencias();break;case 'notificacoes':await notificacoes();break;default:await generic(route,menus.find(m=>m[0]===route)?.[2]||route);}
  if(renderEpoch!==routeRenderEpoch||state.route!==route)return;
  if(route==='mapas'&&isAdmin()&&!content.querySelector('#importar-mapa-foto')){
    const area=content.querySelector('.page-head .form-actions, .page-head .header-actions, .page-head');
    if(area){const b=document.createElement('button');b.type='button';b.id='importar-mapa-foto';b.className='btn-outline';b.textContent='📷 Importar mapa por foto';b.addEventListener('click',importarMapaFoto);area.appendChild(b);}
  }
  content.dataset.filtrosRota=route;
  if(id){
    try{await restaurarFiltros(content,{storage:localStorage,key:chaveFiltros(id,loja,route)});}
    catch(err){console.warn('Não foi possível restaurar todos os filtros:',err.message);}
    finally{delete content.dataset.restaurandoFiltros;}
  }else delete content.dataset.restaurandoFiltros;
 }catch(e){if(renderEpoch!==routeRenderEpoch||state.route!==route)return;delete content.dataset.restaurandoFiltros;content.innerHTML=header('Não foi possível carregar','Verifique a conexão e tente novamente.')+`<div class="card card-pad"><div class="notice danger">${H(e.message)}</div><div class="form-actions"><button class="primary" id="btn-reload">Tentar novamente</button></div></div>`;$('#btn-reload').onclick=()=>renderRoute(route);}}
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
 const [base,queima,vencidos,estoque]=await Promise.all([
  getMaps(),
  ...(isAdmin()||isGerente()?[
   request('/queima').catch(e=>({_erro:e.message,registros:[]})),
   request('/vencidos').catch(()=>({registros:[]})),
   request('/estoque').catch(()=>({registros:[]}))
  ]:[Promise.resolve({registros:[]}),Promise.resolve({registros:[]}),Promise.resolve({registros:[]})])
 ]);
 const ativos=base.filter(x=>Number(x.quantidade)>0);
 const now=nowBrISO().slice(0,7),status=counts(ativos);
 const queue=queima.registros||[],removed=vencidos.registros||[],stock=estoque.registros||[];
 const mes=base.filter(x=>String(x.mes_lancamento||'').startsWith(now));
 const semMapa=stock.filter(x=>Number(x.quantidade)>0&&!ativos.some(m=>m.ean===x.ean));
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
 const countStatus={dentro:ativos.filter(x=>statusVal(x.validade,x.secao)[0]==='Vendável').length,proximos:proximos.length,vencidos:status.vencido,sem:semMapa.length},total=Object.values(countStatus).reduce((a,b)=>a+b,0)||1;
 // A resposta atrasada do Dashboard nunca pode substituir uma rota mais recente.
 if(renderEpoch!==routeRenderEpoch||state.route!=='dashboard')return;
 $('#content').innerHTML=header('Painel Conferente','Indicadores calculados sobre os registros da loja. Mês de lançamento separado do vencimento.',
 `${isAdmin()?'<button id="dash-new" class="primary" type="button">Ir para Lançamentos</button>':''}<button id="dash-print" class="btn-outline" type="button">Imprimir resumo</button><button id="dash-refresh" class="btn-outline" type="button">Atualizar</button>`)+
 `<div class="stat-grid"><div class="card stat"><small>Total de lançamentos</small><strong>${base.length}</strong><p class="stat-subtitle">Lançamentos do mês: <b>${mes.length}</b></p></div>
 <div class="card stat"><small>Total lançado na Queima</small><strong>${queima._erro?'—':queimados}</strong><p class="stat-subtitle">${queima._erro?'Consulta indisponível':`Lançamentos do mês: <b>${queimaMes}</b>`}</p></div>
 <div class="card stat warn"><small>A vencer (até 160 dias)</small><strong>${proximos.length}</strong><p class="stat-subtitle">${primeiroPrazo===null?'Sem registros a vencer':`Próxima validade em ${primeiroPrazo} ${primeiroPrazo===1?'dia':'dias'}`}</p></div>
 <div class="card stat danger"><small>Vencidos (regras da loja)</small><strong>${status.vencido}</strong><p>Inclui limite de retirada antecipada</p></div></div>
 <section class="card card-pad dashboard-fast-checks"><div class="page-head"><div><h2>Prazos reais e pendências</h2><p>Contagem de registros ativos pela data de vencimento, sem aplicar antecipações de retirada.</p></div><button type="button" id="dash-go-maps" class="btn-outline">Abrir Mapa de Validade</button></div>
 <div class="stat-grid"><div class="card stat"><small>Vencidos de fato</small><strong>${vencidosReais}</strong></div><div class="card stat"><small>Até 7 dias</small><strong>${prazos[0]}</strong></div><div class="card stat"><small>Até 15 dias</small><strong>${prazos[1]}</strong></div><div class="card stat"><small>Até 30 dias</small><strong>${prazos[2]}</strong></div></div>
 <p class="footer-hint">Registros em mais de um mapa com o mesmo EAN, lote e validade: <strong>${repetidos}</strong> combinação(ões). Produtos sem responsável: <strong>${semResponsavel}</strong>.</p></section>
 ${queima._erro?`<section class="card card-pad queima-progress"><h2>Queima — situação dos produtos</h2><div class="notice warn">Não foi possível carregar a Queima. Atualize o Dashboard para recalcular o gráfico; valores indisponíveis não são considerados como zero.</div></section>`:`<section class="card card-pad queima-progress"><div class="page-head"><div><h2>Queima — situação dos produtos dos mapas</h2><p>Distribuição dos registros ativos dos mapas e dos lançamentos na Queima da loja, sem duplicar relançamentos anteriores.</p></div></div>
 <div class="queima-progress-layout"><div class="queima-donut" role="img" aria-label="${grafico.naoLancados} não lançados na Queima, ${grafico.pendentes} lançados e não aprovados, ${grafico.aprovados} aprovados. Total ${grafico.total} registros." style="--percentual-aprovado:${fimAprovado}%;--percentual-pendente:${fimPendente}%">
 <div class="queima-donut-center"><strong>${grafico.total}</strong><small>Registros</small></div></div>
 <div class="queima-donut-legend"><div><span class="queima-key nao-lancado"></span><span>Não lançados na Queima</span><strong>${grafico.naoLancados} <small>(${grafico.percentuais.naoLancados}%)</small></strong></div><div><span class="queima-key pendente"></span><span>Lançados, não aprovados</span><strong>${grafico.pendentes} <small>(${grafico.percentuais.pendentes}%)</small></strong></div><div><span class="queima-key aprovado"></span><span>Aprovados</span><strong>${grafico.aprovados} <small>(${grafico.percentuais.aprovados}%)</small></strong></div><div class="queima-legend-total"><span>Total de registros acompanhados</span><strong>${grafico.total}</strong></div><small>Base: lançamentos ativos dos mapas + lançamentos sem mapa vinculado na Queima. Cada lançamento é contado uma vez; os estados históricos “Relançado” não são somados.</small></div></div></section>`}
 <div class="split"><section class="card card-pad"><h2>Resumo de validade</h2><div class="kpi-list">
 ${[['Dentro da validade',countStatus.dentro],['A vencer',countStatus.proximos],['Vencidos',countStatus.vencidos],['Sem informação no mapa',countStatus.sem]].map(([label,n])=>`<div><span>${H(label)}${label==='A vencer'&&primeiroPrazo!==null?`<small class="validade-minima">Próximo: ${primeiroPrazo} ${primeiroPrazo===1?'dia':'dias'}</small>`:''}</span><strong>${n} (${Math.round(n/total*100)}%)</strong></div>`).join('')}</div>
 <div class="footer-hint">Regras de corte operacional preservadas: padrão 60 dias, alimentos/nutrição/conveniência 15 dias, Queima sensível 3 dias; faixa de atenção até 160 dias.</div></section>
 <section class="card card-pad"><h2>Totais operacionais</h2><div class="kpi-list"><div><span>Produtos registrados em mapas</span><strong>${ativos.length}</strong></div><div><span>Unidades em mapas</span><strong>${status.total}</strong></div><div><span>Vencidos e retiradas</span><strong>${removed.length}</strong></div><div><span>Saldo Procfit sem mapa</span><strong>${semMapa.length}</strong></div></div></section></div>
 <section class="card card-pad"><div class="page-head"><div><h2>Registros ativos por funcionário</h2><p>Distribuição dos lançamentos ainda presentes nos mapas, não um indicador de desempenho individual. Abas especiais não entram neste resumo.</p></div></div>
 <div class="table-wrap"><table><thead><tr><th>Funcionário / mapa</th><th>Registros ativos</th><th>Unidades</th></tr></thead><tbody>${produtividade.slice(0,15).map(p=>`<tr><td>${H(p.funcionario)}</td><td>${H(p.registros)}</td><td>${H(p.unidades)}</td></tr>`).join('')||'<tr><td colspan="3">Sem lançamentos de funcionários ativos.</td></tr>'}</tbody></table></div>
 <p class="footer-hint">Até 15 mapas com mais registros ativos. Para consultas históricas utilize o Histórico de operações.</p></section>
 <section class="card card-pad" id="dash-central-novidades"><div class="page-head"><div><h2>Central de novidades</h2><p>Acesse os módulos com registros recentes. Abrir a aba marca os avisos atuais como vistos neste navegador.</p></div></div>
 <div class="filter-row">${[['sinalizacoes','Sinalizados'],['perdas','Vencidos / Perdas'],['queima','Queima'],['transferencias','Transferências']].map(([rota,nome])=>{const ultimo=novidadesEstado.ultimos[rota],visto=localStorage.getItem(chaveNovidades(rota))||'';return `<button type="button" class="btn-outline" data-central-rota="${rota}">${H(nome)} ${ultimo&&(!visto||ultimo>visto)?'● Novo':'✓ Visto / sem novidade'}</button>`;}).join('')}</div></section>
 <section class="card card-pad" id="dash-ciclo-mensal"><div class="page-head"><div><h2>Acompanhamento mensal dos mapas</h2><p>Ciclo de ${cicloResumo._erro?'20 a 19':`${dataBR(cicloResumo.inicio)} a ${dataBR(cicloResumo.fim)}`} · O check é renovado no dia 20 sem apagar o histórico anterior.</p></div><label>Consultar ciclo <select id="dash-ciclo-periodo">${Array.from({length:12},(_,i)=>{const [ano,mes]=String(cicloResumo.inicio||nowBrISO().slice(0,7)+'-20').split('-').map(Number);const data=new Date(Date.UTC(ano,mes-1-i,20)).toISOString().slice(0,10);return `<option value="${data}">${dataBR(data)}</option>`;}).join('')}</select></label><button class="btn-outline" type="button" id="dash-ciclo-csv">Exportar ciclo CSV</button><button class="btn-outline" type="button" id="dash-ciclo-reload">Atualizar acompanhamento</button></div>
 <p id="dash-ciclo-contagem" class="footer-hint" aria-live="polite">Carregando indicadores do ciclo…</p>
 ${cicloResumo._erro?`<p class="notice warn">Acompanhamento indisponível. Execute a migração 040 no Supabase. ${H(cicloResumo._erro)}</p>`:`<div class="table-wrap"><table><thead><tr><th>Funcionário</th><th>Produtos no mapa</th><th>Bipados pela pessoa*</th><th>Média dos últimos 3 ciclos com lançamentos</th><th>Finalização sinalizada</th></tr></thead><tbody id="dash-ciclo-linhas">${(cicloResumo.funcionarios||[]).map(u=>`<tr><td>${H(u.nome)}${u.ativo===false?' · Inativo':''}</td><td>${H(u.lancamentos)}</td><td>${H(u.bipados)}</td><td>${Number(u.ciclos_com_historico)>0?H(u.media_historica)+' registro(s) · '+Math.round(100*Number(u.lancamentos||0)/Number(u.media_historica))+'% da média':'Sem referência'}</td><td>${u.finalizado_em?pill('Concluído em '+dtBR(u.finalizado_em),'green'):pill('Não sinalizado','amber')}</td></tr>`).join('')||'<tr><td colspan="5">Carregando acompanhamento mensal…</td></tr>'}</tbody></table></div>
 <p class="footer-hint">Contagem por data de criação do lançamento (inclui registros posteriormente transferidos ou retirados). A média é referência histórica, não uma meta obrigatória. *Bipados pela pessoa são contados pela auditoria dos lançamentos, não pelos produtos atribuídos. A finalização é registrada pelo próprio funcionário.</p>`}</section>
 <section class="card card-pad secondary-card"><div class="page-head"><h2>Produtos que precisam de atenção</h2><button class="btn-outline" id="dash-control" type="button">Abrir Controle de Validade</button></div>
 <div class="filter-row"><input id="dash-search" class="wide" placeholder="Buscar produto ou lote"><select id="dash-status"><option value="">Todos</option><option>Vencido</option><option>A vencer</option></select></div><p class="footer-hint" id="dash-count"></p><div id="dash-table"></div></section>`;
 const draw=()=>{const q=$('#dash-search').value.toLowerCase(),state=$('#dash-status').value,items=atencao.filter(x=>(!state||statusVal(x.validade,x.secao)[0]===state)&&[x.descricao,x.ean,x.lote,x.codigoInterno].join(' ').toLowerCase().includes(q));
 $('#dash-count').textContent=`${items.length} registro(s) de atenção`;
 $('#dash-table').innerHTML=table(['Produto / EAN','Mapa','Lote','Validade','Quantidade','Situação'],items.slice(0,200).map(r=>`<tr><td><strong>${H(r.descricao||r.ean)}</strong><span class="second">${H(r.ean)}</span></td><td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${badgeValidade(r.validade,r.secao)}</td></tr>`));};
 $('#dash-search').oninput=draw;$('#dash-status').onchange=draw;draw();
 $('#dash-central-novidades')?.addEventListener('click',e=>{const rota=e.target.closest('[data-central-rota]')?.dataset.centralRota;if(rota)navigate(rota);});
 let cicloDadosExportacao=null;
 const mostrarCiclo=d=>{
   const linhas=$('#dash-ciclo-linhas');if(state.route!=='dashboard'||!linhas?.isConnected)return;
   if(d._erro){cicloDadosExportacao=null;linhas.innerHTML=`<tr><td colspan="5">Acompanhamento indisponível: ${H(d._erro)}. Confira a migração 040.</td></tr>`;return;}
   cicloDadosExportacao=d;
   const finalizados=d.funcionarios?.filter(u=>!!u.finalizado_em).length||0;
   const info=$('#dash-ciclo-contagem');if(info)info.textContent=`${finalizados} de ${d.funcionarios?.length||0} funcionários sinalizaram a finalização. ${d.funcionarios?.filter(u=>Number(u.lancamentos)>0).length||0} mapas receberam lançamentos neste ciclo.`;
   linhas.innerHTML=(d.funcionarios||[]).map(u=>`<tr><td>${H(u.nome)}${u.ativo===false?' · Inativo':''}</td><td>${H(u.lancamentos)}</td><td>${H(u.bipados)}</td><td>${Number(u.ciclos_com_historico)>0?H(u.media_historica)+' registro(s) · '+Math.round(100*Number(u.lancamentos||0)/Number(u.media_historica))+'% da média':'Sem referência'}</td><td>${u.finalizado_em?pill('Concluído em '+dtBR(u.finalizado_em),'green'):pill('Não sinalizado','amber')}</td></tr>`).join('')||'<tr><td colspan="5">Nenhum funcionário encontrado.</td></tr>';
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
 $('#dash-refresh').onclick=()=>renderRoute(state.route);
 $('#dash-print').onclick=()=>window.print();$('#dash-control').onclick=()=>navigate('controle-validade');$('#dash-new')?.addEventListener('click',abrirNovoLancamento);$('#dash-go-maps').onclick=()=>navigate('mapas');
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
async function lancamentos(emModal=false){
 const saved=state.pending;
 const notice=saved?`<div class="notice warn">Existe uma solicitação ainda não confirmada neste dispositivo (EAN ${H(saved.ean)}). Use <strong>Retomar tentativa</strong> antes de criar outra.</div>`:'';
 const standaloneActions=IS_LAUNCH_PAGE?`<a class="btn-outline" href="/visualizacao.html">◫ Visualizar meu mapa</a>${(isAdmin()||isGerente())?'<a class="btn-outline" href="/#dashboard">← Painel</a>':''}<button type="button" class="btn-outline" id="launch-logout-standalone">Sair da conta</button>`:'';
 const specialOptions=special.map(m=>`<option value="${H(m)}">${H(m)}</option>`).join('');
 // Os administradores podem registrar diretamente nos mapas de funcionários ativos.
 // Gerentes mantêm apenas as abas especiais, respeitando suas permissões.
 let employeeOptions='';
 if(isAdmin()){
   const funcionarios=await staffList();
   employeeOptions=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)
     .map(u=>`<option value="${H(u.nome)}">${H(u.nome)}</option>`).join('');
 }
 const adminControls=(isAdmin()||isGerente())?`<label class="full">Tipo de lançamento<select id="launch-kind" name="tipoRegistro"><option value="mapa">Mapa do funcionário ou especial</option>${isAdmin()?'<option value="transferencia">Transferência recebida</option>':''}</select></label><label id="launch-map-destination" class="full">Mapa de destino<select name="mapa" required>${isAdmin()?`<optgroup label="Funcionários ativos">${employeeOptions}</optgroup>`:""}<optgroup label="Abas especiais">${specialOptions}</optgroup></select></label><div id="launch-transfer-fields" class="form-grid full" hidden><label>Loja de origem<input name="loja_origem" inputmode="numeric" pattern="[0-9]{1,12}" maxlength="12" placeholder="Número da loja de origem"></label><label>Romaneio<input name="romaneio" maxlength="100" placeholder="Número do romaneio"></label><p class="footer-hint full">A loja de destino será sempre a loja da sessão (${H(state.user.loja)}).</p></div>`:
   `<div class="notice full"><strong>Mapa de destino:</strong> ${H(state.user.nome)}. O destino é definido automaticamente pelo seu login.</div>`;
 const launchMarkup=header('Novo lançamento','Registre produtos no mapa selecionado; funcionários lançam no próprio mapa, e gerentes nas abas especiais.',standaloneActions)+
 `<div class="split"><div class="card card-pad"><h2>Dados do produto</h2>${notice}
 <form id="form-launch" class="stack"><div class="form-grid">${adminControls}
 <div class="full product-identity" id="product-identity" aria-live="polite"><strong>Produto não consultado</strong><span>Leia ou digite um EAN para identificar o produto.</span></div>
 <label class="full" for="launch-code-mode">Identificar produto por<select id="launch-code-mode" name="codigo_tipo"><option value="ean">EAN (código de barras)</option><option value="interno">Código Interno</option></select></label>
 <div class="ean-field"><label for="launch-ean" id="launch-code-label">EAN (8 a 14 dígitos)</label><div class="ean-input-row"><input id="launch-ean" name="ean" required inputmode="numeric" pattern="[0-9]{8,14}" autocomplete="off" maxlength="14" placeholder="Bipe ou digite o EAN" ${IS_LAUNCH_PAGE?'':'autofocus'}><button class="btn-outline ean-camera-button" type="button" id="scan-ean" aria-label="Ler EAN pela câmera"><span aria-hidden="true">📷</span><span>Ler câmera</span></button></div></div>
 <label>Lote<input name="lote" required maxlength="100" placeholder="Lote da embalagem"></label>
 <label>Validade (DD/MM/AAAA ou MM/AA)<input id="launch-validade" name="validade_digitada" required type="text" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="Ex.: 31/01/2026 ou 01/26"><small>Digite os números em sequência: 31122026 → 31/12/2026. Somente mês e ano usa o último dia do mês.</small></label>
 <label>Quantidade<input name="quantidade" required type="number" min="1" max="999999" step="1" placeholder="Informe a quantidade"></label></div>
 <div class="notice">A gravação registra o mês automaticamente e mantém o identificador da tentativa caso a conexão caia.</div>
 <div class="form-actions"><button class="btn-outline" type="button" id="lookup-product">Consultar EAN</button>${saved?'<button class="btn-outline" type="button" id="retry-launch">Retomar tentativa pendente</button>':''}<button class="primary" type="submit" id="save-launch">Registrar produto</button></div>
 </form><div id="launch-result" aria-live="polite"></div><div id="launch-recent" class="launch-recent" aria-live="polite"></div>${IS_LAUNCH_PAGE&&!isAdmin()&&!isGerente()?'<section class="launch-monthly-check card card-pad" id="launch-monthly-check"><h3>Finalização do mapa mensal</h3><p id="launch-monthly-status">Consultando ciclo atual…</p><button type="button" class="btn-outline" id="launch-monthly-finish" disabled>Sinalizar mapa finalizado</button></section>':''}</div>
 <div class="card card-pad"><h2>Consulta do catálogo</h2><div id="product-preview" class="notice">Digite o EAN e consulte. Você ainda pode registrar o produto se o catálogo estiver temporariamente indisponível.</div><div class="footer-hint">O nome encontrado também aparece sobre o EAN. Códigos são sempre tratados como texto, inclusive os que começam com zero.</div></div></div>`;
 if(emModal){$('#launch-body').innerHTML=launchMarkup;$('#launch-dialog').showModal();}else{$('#content').innerHTML=launchMarkup;}
 const f=$('#form-launch'),ident=$('#product-identity');
 const chaveR=chaveRascunho(state.user),chaveU=chaveUltimos(state.user);
 const recentes=()=>{try{return JSON.parse(sessionStorage.getItem(chaveU)||'[]');}catch{return [];}};
 const desenharRecentes=()=>{
   const alvo=$('#launch-recent');if(!alvo)return;
   const linhas=recentes();
   alvo.innerHTML=linhas.length?`<h3>Últimos lançamentos confirmados nesta sessão <small>(${linhas.length})</small></h3><ol>${linhas.map((r,i)=>`<li><strong>${H(r.ean)}</strong> · lote ${H(r.lote)} · ${H(r.validade)} · ${H(r.quantidade)} un. ${r.id&&i===0&&!isGerente()?'<button class="btn-outline" type="button" data-corrigir-ultimo="1">Corrigir último</button>':''}</li>`).join('')}</ol>`:'';
 };
 desenharRecentes();
 $('#launch-recent')?.addEventListener('click',async e=>{
   if(!e.target.closest('[data-corrigir-ultimo]'))return;
   const registro=recentes()[0];if(!registro?.id)return toast('Lançamento original não identificado; consulte o mapa para editar.',true);
   const dialog=document.createElement('dialog');dialog.className='dialog';dialog.innerHTML=`<form class="dialog-inner" id="corrigir-ultimo-form"><h3>Corrigir último lançamento</h3><p>EAN ${H(registro.ean)} · altera somente este lançamento, sem cadastrar outro.</p><div class="form-grid"><label>Lote<input name="lote" required maxlength="100" value="${H(registro.lote)}"></label><label>Validade<input name="validade" required type="date" value="${H(registro.validade)}"></label><label>Quantidade<input name="quantidade" required type="number" min="0" max="999999" step="1" value="${H(registro.quantidade)}"></label></div><p class="error-note" hidden role="alert"></p><div class="dialog-actions"><button class="btn-outline" type="button" data-cancelar>Cancelar</button><button class="primary" type="submit">Salvar correção</button></div></form>`;
   document.body.append(dialog);const close=()=>{dialog.close();dialog.remove();};
   dialog.querySelector('[data-cancelar]').onclick=close;
   dialog.querySelector('form').onsubmit=async ev=>{
     ev.preventDefault();const f=ev.currentTarget,btn=f.querySelector('[type=submit]'),d=Object.fromEntries(new FormData(f));
     if(d.validade<=nowBrISO()){const alerta=f.querySelector('.error-note');alerta.textContent='Validade precisa ser futura.';alerta.hidden=false;return;}
     btn.disabled=true;
     try{
       await request('/mapas',{method:'PATCH',body:{id:registro.id,lote:d.lote,validade:d.validade,quantidade:Number(d.quantidade)}});
       const lista=recentes();if(lista[0]?.id===registro.id){lista[0]={...registro,...d,quantidade:Number(d.quantidade)};sessionStorage.setItem(chaveU,JSON.stringify(lista));}
       close();desenharRecentes();toast('Último lançamento corrigido sem duplicar o produto.');
     }catch(err){const alerta=f.querySelector('.error-note');alerta.textContent=err.message;alerta.hidden=false;btn.disabled=false;}
   };
   dialog.showModal();
 });
 if(IS_LAUNCH_PAGE&&!isAdmin()&&!isGerente()){
   const area=$('#launch-monthly-check'),status=$('#launch-monthly-status'),botao=$('#launch-monthly-finish');
   const atualizar=async()=>{
     botao.disabled=true;
     try{
       const r=await request('/mapa-ciclo');const meu=r.funcionarios?.[0];
       status.textContent=`Ciclo ${dataBR(r.inicio)} a ${dataBR(r.fim)} · ${meu?.lancamentos||0} registro(s) no seu mapa · ${meu?.bipados||0} lançamento(s) identificados na auditoria. `+
         (meu?.finalizado_em?`Finalização sinalizada em ${dtBR(meu.finalizado_em)}.`:'Ainda não sinalizado como concluído.');
       botao.hidden=!!meu?.finalizado_em;botao.disabled=!!meu?.finalizado_em;
     }catch(err){status.textContent='Acompanhamento indisponível: '+err.message;botao.disabled=true;}
   };
   botao.onclick=async()=>{
     if(!await confirmDialog('Finalizar mapa do ciclo','Confirma que terminou os lançamentos do mapa deste ciclo? Essa sinalização fica registrada para o conferente.'))return;
     botao.disabled=true;
     try{await request('/mapa-ciclo',{method:'POST',body:{confirmar:true}});toast('Mapa do ciclo sinalizado como concluído.');await atualizar();}
     catch(err){toast(err.message,true);botao.disabled=false;}
   };
   void atualizar();
 }
 let timerRascunho=null;
 function salvarRascunho(){
   clearTimeout(timerRascunho);
   timerRascunho=setTimeout(()=>{if(!f.isConnected||state.pending)return;
     const valores={ean:f.elements.ean.value,lote:f.elements.lote.value,validade:f.elements.validade_digitada.value,quantidade:f.elements.quantidade.value,
       mapa:f.elements.mapa?.value||'',codigo_tipo:IS_LAUNCH_PAGE?'ean':f.elements.codigo_tipo.value,gravadoEm:Date.now()};
     try{sessionStorage.setItem(chaveR,JSON.stringify(valores));}catch{}
   },300);
 }
 f.addEventListener('input',salvarRascunho);
 f.addEventListener('change',salvarRascunho);
 if(!state.pending){
   try{const r=JSON.parse(sessionStorage.getItem(chaveR)||'null');
     if(r&&Date.now()-r.gravadoEm<8*60*60*1000&&[r.ean,r.lote,r.validade,r.quantidade].some(Boolean)){
       for(const campo of ['ean','lote','quantidade'])if(f.elements[campo])f.elements[campo].value=r[campo]||'';
       f.elements.validade_digitada.value=r.validade||'';
       if(r.mapa&&f.elements.mapa&&[...f.elements.mapa.options].some(x=>x.value===r.mapa))f.elements.mapa.value=r.mapa;
       if(!IS_LAUNCH_PAGE&&['ean','interno'].includes(r.codigo_tipo))f.elements.codigo_tipo.value=r.codigo_tipo;
       const info=document.createElement('div');info.className='notice warn';info.id='launch-draft-recovered';info.innerHTML='Rascunho desta sessão recuperado. Confira os campos antes de registrar. <button type="button" class="btn-outline" id="launch-draft-discard">Descartar rascunho</button>';
       f.prepend(info);
       info.querySelector('button').onclick=()=>{sessionStorage.removeItem(chaveR);for(const nome of ['ean','lote','validade_digitada','quantidade'])if(f.elements[nome])f.elements[nome].value='';info.remove();f.elements.ean.focus();};
     }
   }catch{}
 }

 if((isAdmin()||isGerente())&&f.elements.mapa){
   const key=chaveMapaDestino(state.user);
   const guardado=localStorage.getItem(key);
   if([...f.elements.mapa.options].some(o=>o.value===guardado))f.elements.mapa.value=guardado;
   f.elements.mapa.addEventListener('change',()=>{
     if(f.elements.mapa.value)localStorage.setItem(key,f.elements.mapa.value);
   });
 }
 if(IS_LAUNCH_PAGE){const exit=$('#launch-logout-standalone');if(exit)exit.onclick=()=>logout();}
 if(!IS_LAUNCH_PAGE||window.matchMedia('(min-width:768px)').matches)f.elements.ean.focus();
 const mode=f.elements.tipoRegistro;
 if(mode){mode.onchange=()=>{
   const transfer=mode.value==='transferencia';
   $('#launch-transfer-fields').hidden=!transfer;
   $('#launch-map-destination').hidden=transfer;
   f.elements.mapa.required=!transfer;
   f.elements.loja_origem.required=transfer;
   f.elements.romaneio.required=transfer;
   $('#save-launch').textContent=transfer?'Registrar transferência':'Registrar produto';
 };}
 const codigoTipo=f.elements.codigo_tipo, codigoEntrada=f.elements.ean;
 let produtoConsultado=null, codigoConsultado='',consultaId=0,consultaTimer=null;
 const invalidarConsulta=()=>{consultaId++;clearTimeout(consultaTimer);produtoConsultado=null;codigoConsultado='';};
 function atualizarTipoCodigo(){
   const interno=codigoTipo.value==='interno';
   $('#launch-code-label').textContent=interno?'Código Interno':'EAN (8 a 14 dígitos)';
   codigoEntrada.pattern=interno?'[0-9]{1,20}':'[0-9]{8,14}';
   codigoEntrada.maxLength=interno?20:14;
   codigoEntrada.placeholder=interno?'Digite o Código Interno':'Bipe ou digite o EAN';
   $('#scan-ean').hidden=interno;
   ident.innerHTML='<strong>Produto não consultado</strong><span>'+ (interno?'Consulte o Código Interno para identificar o produto.':'Consulte o EAN para confirmar a descrição.')+'</span>';
   $('#product-preview').textContent='Digite o código e consulte o catálogo.';
 }
 // A escolha do identificador persiste por usuário e loja, inclusive ao reabrir o modal.
 const chaveCodigo=chaveTipoCodigo(state.user);
 const codigoSalvo=localStorage.getItem(chaveCodigo);
 if(IS_LAUNCH_PAGE){codigoTipo.value='ean';codigoTipo.closest('label').hidden=true;}
 else if(codigoSalvo==='ean'||codigoSalvo==='interno')codigoTipo.value=codigoSalvo;
 codigoTipo.onchange=()=>{
   if(IS_LAUNCH_PAGE)codigoTipo.value='ean';
   else localStorage.setItem(chaveCodigo,codigoTipo.value);
   invalidarConsulta();codigoEntrada.value='';atualizarTipoCodigo();codigoEntrada.focus();
 };
 atualizarTipoCodigo();
 async function localizarProduto(){
   const codigo=codigoEntrada.value.trim(),interno=codigoTipo.value==='interno';
   if(!new RegExp(interno?'^[0-9]{1,20}$':'^[0-9]{8,14}$').test(codigo))throw new Error(interno?'Informe um Código Interno numérico válido.':'Informe um EAN de 8 a 14 dígitos.');
   const d=await request('/produtos?q='+encodeURIComponent(codigo)+'&limite=20');
   const produto=(d.produtos||[]).find(p=>String(interno?p.codigo_interno:p.ean||'').replace(/^0+(?=\d)/,'')===codigo.replace(/^0+(?=\d)/,''));
   if(!produto)throw new Error((interno?'Código Interno':'EAN')+' não encontrado no catálogo.');
   if(!/^\d{8,14}$/.test(String(produto.ean||'')))throw new Error('Produto sem EAN válido no catálogo. Corrija o cadastro antes de lançar.');
   return produto;
 }
 const validade=f.elements.validade_digitada;
 validade.oninput=()=>{validade.removeAttribute('aria-invalid');const pos=validade.selectionStart;const old=validade.value;validade.value=mascararValidade(old);if(document.activeElement===validade&&pos===old.length)validade.setSelectionRange(validade.value.length,validade.value.length);};
 async function consultarCatalogo(explicita=false){
   clearTimeout(consultaTimer);
   const codigo=codigoEntrada.value.trim(),tipo=codigoTipo.value;
   const valido=tipo==='interno'?/^\d{1,20}$/.test(codigo):/^\d{8,14}$/.test(codigo);
   if(!valido){if(explicita)toast('Informe um código numérico válido antes de consultar.',true);return;}
   if(produtoConsultado&&codigoConsultado===tipo+':'+codigo)return;
   const id=++consultaId;
   $('#product-preview').textContent='Consultando catálogo…';ident.textContent='Consultando produto…';
   try{
     const produto=await localizarProduto();
     if(id!==consultaId||!f.isConnected||codigoEntrada.value.trim()!==codigo||codigoTipo.value!==tipo)return;
     produtoConsultado=produto;codigoConsultado=tipo+':'+codigo;
     ident.innerHTML=`<strong>${H(produto.descricao||'Sem descrição')}</strong><span>${H(produto.secao||'Seção não informada')} · Código interno: ${H(produto.codigo_interno||'—')} · EAN: ${H(produto.ean)}</span>`;
     $('#product-preview').innerHTML=`<strong>${H(produto.descricao||'Sem descrição')}</strong><div class="detail-meta" style="margin-top:12px"><div><small>Código interno</small><strong>${H(produto.codigo_interno||'—')}</strong></div><div><small>EAN</small><strong>${H(produto.ean)}</strong></div><div><small>Seção</small><strong>${H(produto.secao||'—')}</strong></div></div>`;
   }catch(error){
     if(id!==consultaId||!f.isConnected||codigoEntrada.value.trim()!==codigo)return;
     produtoConsultado=null;codigoConsultado='';
     ident.innerHTML='<strong>Produto não identificado</strong><span>Confira o código informado.</span>';
     $('#product-preview').textContent=error.message;
     if(explicita)toast(error.message,true);
   }
 }
 codigoEntrada.oninput=()=>{
   invalidarConsulta();
   ident.innerHTML='<strong>Produto não consultado</strong><span>Identificação automática após digitar o código.</span>';
   $('#product-preview').textContent='Digite o código para consultar automaticamente.';
   const valido=codigoTipo.value==='interno'?/^\d{1,20}$/.test(codigoEntrada.value.trim()):/^\d{8,14}$/.test(codigoEntrada.value.trim());
   if(valido)consultaTimer=setTimeout(()=>{void consultarCatalogo();},350);
 };
 f.querySelector('#scan-ean').onclick=()=>{try{abrirScannerEAN({input:codigoEntrada,onDetected:()=>{if(f.isConnected)codigoEntrada.dispatchEvent(new Event('input',{bubbles:true}));}});}catch(e){toast(e.message,true);}};
 $('#lookup-product').onclick=()=>{void consultarCatalogo(true);};
 // Enter percorre o formulário na ordem operacional, sem gravar antes da quantidade.
 const sequencia=[codigoEntrada,f.elements.lote,validade,f.elements.quantidade];
 sequencia.forEach((campo,indice)=>campo.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing)return;
   if(indice<sequencia.length-1){event.preventDefault();sequencia[indice+1].focus();sequencia[indice+1].select?.();}
 }));
 f.onsubmit=async e=>{
   e.preventDefault();prepararAudio();if(state.pending){toast('Conclua ou confira a solicitação pendente antes de criar outra.',true);return;}
   let iso;try{iso=validadeParaISO(f.elements.validade_digitada.value);}catch(err){toast(err.message,true);validade.focus();return;}
   if(iso<=nowBrISO()){toast('Não é permitido lançar produtos que vencem hoje ou já estão vencidos. Informe uma validade futura.',true);validade.focus();validade.setAttribute('aria-invalid','true');return;}
   validade.removeAttribute('aria-invalid');
   // A API grava por EAN; o Código Interno é convertido pelo catálogo antes de criar a tentativa.
   let eanResolvido=codigoEntrada.value.trim(), produtoParaConfirmacao=null;
   if(codigoTipo.value==='interno'){
     try{
       produtoParaConfirmacao=(produtoConsultado&&codigoConsultado===codigoTipo.value+':'+codigoEntrada.value.trim())?produtoConsultado:await localizarProduto();
       eanResolvido=String(produtoParaConfirmacao.ean);
     }catch(error){toast(error.message,true);codigoEntrada.focus();return;}
   }else if(produtoConsultado&&codigoConsultado===codigoTipo.value+':'+codigoEntrada.value.trim()){
     produtoParaConfirmacao=produtoConsultado;
   }
   const transfer=isAdmin()&&mode?.value==='transferencia';
   const x={requestId:newId(),ownerId:state.user.id,tipoRegistro:transfer?'transferencia':'mapa',ean:eanResolvido,lote:f.elements.lote.value.trim(),validade:iso,quantidade:Number(f.elements.quantidade.value)};
   // Informações apenas para a confirmação visual e para retomar a tentativa.
   if(produtoParaConfirmacao?.codigo_interno)x.codigoInternoConfirmacao=String(produtoParaConfirmacao.codigo_interno);
   if(transfer){x.loja_origem=f.elements.loja_origem.value.trim();x.romaneio=f.elements.romaneio.value.trim();}
   else x.mapa=(isAdmin()||isGerente())?f.elements.mapa.value:state.user.nome;
   if(!/^\d{8,14}$/.test(x.ean)||!x.lote||x.quantidade<=0||(transfer&&(!/^\d{1,12}$/.test(x.loja_origem)||!x.romaneio))){toast('Confira os campos do lançamento.',true);return;}
   state.pending=x;localStorage.setItem(PENDING_KEY,JSON.stringify(x));await submitLaunch(x,f);
 };
 if(saved)$('#retry-launch').onclick=()=>{prepararAudio();submitLaunch(saved,f);};
}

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

async function abrirAtribuicaoPorSecao(origem){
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
        dialog.close();toast(`${r.quantidade} lançamento(s) atribuídos.`);await renderRoute(state.route);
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
function mapsTable(rows,{actions=false,selectable=false}={}){
 return table([...(selectable?['Selecionar']:[]),'Produto / EAN','Mapa','Lote','Validade','Qtd.','Mês lançado','Situação',...(actions?['Ação']:[])],
 rows.map(r=>`<tr>${selectable?`<td><input class="row-select" type="checkbox" data-check-map="${H(r.id)}" aria-label="Selecionar ${H(r.descricao||r.ean)}"></td>`:''}
 <td><span class="product-name">${H(r.descricao||'Sem descrição')}</span>${r.formula_especial?'<span class="pill amber" title="Não pode ser lançado na Queima nem copiado para o Procfit">Fórmula Especial</span>':''}<span class="second">${H(r.codigoInterno||'—')} · ${H(r.ean)}</span></td>
 <td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${H(String(r.mes_lancamento||'').slice(0,7))}</td><td>${badgeValidade(r.validade,r.secao)}${state.mapaEmQueima?.has(String(r.id))?'<div class="queima-mapa-badge"><span class="pill amber">Queima</span></div>':''}</td>
 ${actions?`<td class="row-actions"><button type="button" class="action-link" data-edit="${H(r.id)}">Editar</button>${r.tipo_mapa==='funcionario'?`<button type="button" class="action-link" data-transfer-map="${H(r.id)}" title="Transferir item para outro funcionário" aria-label="Transferir item para outro funcionário">Transferir item</button>`:''}<button type="button" class="action-link danger-text" data-remove-map="${H(r.id)}">Excluir registro</button>${Number(r.quantidade)>0?`${r.validade<nowBrISO()?`<button type="button" class="action-link" data-send-map="${H(r.id)}" data-send-to="vencidos">Lançar como Vencido</button>`:prazoInsuficienteParaQueima(r.validade,nowBrISO())?`<span class="second" title="Queima exige validade de pelo menos 7 dias">Queima bloqueada · menos de 7 dias</span>`:(r.formula_especial||['Termolabil','Psicotropicos','Antibioticos'].includes(r.tipo_mapa)||['Termolabil','Psicotropicos','Antibioticos'].includes(r.mapa_nome))?`<span class="second" title="Produto bloqueado para Queima">Queima bloqueada</span>`:`<button type="button" class="action-link" data-send-map="${H(r.id)}" data-send-to="queima">Lançar na Queima</button>`}${r.tipo_mapa==='Estoque'?`<button type="button" class="action-link" data-descer-map="${H(r.id)}">Descer para mapa</button>`:''}`:''}<button type="button" class="action-link" data-formula-map="${H(r.ean)}" data-formula-value="${r.formula_especial?'false':'true'}">${r.formula_especial?'Retirar Fórmula Especial':'Marcar Fórmula Especial'}</button></td>`:''}</tr>`));
}
async function mapas(forced=''){
 const rows=await getMaps(forced),tipo=forced==='Estoque'?[]:await nomesMapasComFuncionariosAtivos(rows);
 try{const sinal=await request('/mapas/sinalizacoes-queima',{timeout:120000,retries:0});state.mapaEmQueima=new Set((sinal.mapa_ids||[]).map(String));state.mapaEmQueimaDisponivel=true;}catch(err){console.warn('Não foi possível carregar badges Queima:',err.message);state.mapaEmQueima=new Set();state.mapaEmQueimaDisponivel=false;toast('Não foi possível consultar os produtos no Queima. O filtro ficará indisponível até atualizar.',true);}
 const isStock=forced==='Estoque',able=isAdmin();let page=0,selected=new Set(),filtered=[],grupoMapaAtivo='funcionarios';
 const ehMapaEspecial=r=>special.includes(String(r.mapa_nome||''))||special.includes(String(r.tipo_mapa||''))||String(r.tipo_mapa||'').toLowerCase()==='especial';
 const title=isStock?'Estoque':'Mapa de Validade';
 const head=header(title,isStock?'Produtos armazenados antes de irem à seção.':'Mapas de todos os meses; o mês do mapa é o mês seguinte ao lançamento (ex.: novembro lançado em outubro).',
 `${!isStock?'<button type="button" class="primary" id="map-novo">Novo lançamento</button>':''}<button class="btn-outline" id="map-print" type="button">Imprimir mapa</button><button class="btn-outline" id="map-csv" type="button">Exportar CSV</button>${!isStock?'<button class="btn-outline" id="map-copy-procfit" data-icon-keep-label type="button" title="Conferir com estoque e copiar os itens corrigidos para o Conector Procfit" aria-label="Copiar para Procfit após conferência com estoque">Copiar para Procfit</button><button class="btn-outline" id="map-txt" data-icon-keep-label type="button" title="Gerar TXT para a Importação de dados do Procfit, em partes de até 80 produtos">Gerar TXT Procfit</button><label class="checkbox-label" title="Gera um único TXT com todos os produtos, sem dividir em partes"><input type="checkbox" id="map-txt-unico"> Arquivo único</label>':''}`);
 $('#content').innerHTML=head+(isStock?'':`<div class="page-subnav compare-tabs" role="tablist" aria-label="Mapa e conferência"><button id="map-tab-list" type="button" class="btn-outline" role="tab" aria-selected="true">Mapa de Validade</button><button id="map-tab-compare" type="button" class="btn-outline" role="tab" aria-selected="false">Conferir com estoque</button></div>`)+`<section class="card card-pad" id="map-main-card">${!isStock?`<div class="page-subnav compare-tabs map-group-tabs" role="tablist" aria-label="Separar mapas por tipo"><button type="button" id="map-group-staff" class="btn-outline" role="tab" aria-selected="true">Funcionários</button><button type="button" id="map-group-special" class="btn-outline" role="tab" aria-selected="false">Abas especiais</button></div>`:''}<div class="filter-row map-primary-filters">
 <input id="map-search" class="wide" aria-label="Buscar produto ou EAN" placeholder="Produto, EAN ou código interno">
 <input id="map-lot" placeholder="Lote" aria-label="Filtrar lote">
 ${!isStock&&able?`<select id="map-owner"><option value="">Todos os mapas</option>${tipo.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('')}</select>`:''}
 <select id="map-status"><option value="">Todas as situações</option><option value="Vencido">Vencido</option><option value="A vencer">A vencer</option><option value="Vendável">Vendável</option></select>
 ${!isStock?`<label>Situação no Queima <select id="map-queima-status" aria-label="Filtrar produtos que estão ou não estão no Queima" ${state.mapaEmQueimaDisponivel?'':'disabled title="Não foi possível consultar o Queima; atualize a página"'}><option value="">Todos</option><option value="sim">No Queima</option><option value="nao">Fora do Queima</option></select></label>`:''} ${!isStock?`<label>Possíveis duplicidades <select id="map-duplicados" aria-label="Filtrar produtos repetidos por EAN, lote e validade"><option value="">Todos</option><option value="sim">Repetidos</option><option value="nao">Não repetidos</option></select></label>`:''}
 </div><div class="filter-row map-secondary-filters"><label>Mês do mapa <select id="map-month" aria-label="Filtrar mês de referência do mapa (mês seguinte ao lançamento)" title="Exemplo: mapa de novembro lançado em outubro"><option value="">Todos os meses</option>${opcoesMesesMapa(rows,r=>mesReferenciaMapa(r.mes_lancamento))}</select></label><label>Mês lançado <select id="map-launch-month" aria-label="Filtrar mês em que o mapa foi lançado"><option value="">Todos os lançamentos</option>${opcoesMesesMapa(rows,r=>String(r.mes_lancamento||'').slice(0,7))}</select></label><label>Validade a partir de <input type="date" id="map-valid-from" class="filter-date"></label>
 <label>Validade até <input type="date" id="map-valid-to" class="filter-date"></label>
 <label>Linhas por página <select id="map-size"><option>15</option><option>25</option><option>50</option></select></label>
 <button class="btn-outline" id="map-clear" type="button">Limpar filtros</button><button class="btn-outline" id="reload-maps" type="button">Atualizar</button></div>
 ${isStock?'<div class="page-subnav"><button id="stock-all" class="btn-outline" type="button" aria-pressed="true">Estoque atual</button><button id="stock-expired" class="btn-outline" type="button" aria-pressed="false">Vencidos do Estoque</button></div>':''}<div class="panel-actions">${able?'<label class="toolbar-checkbox"><input id="map-select-all" type="checkbox"> Selecionar todos da lista</label><button class="btn-outline" id="map-to-queima" type="button">Lançar na Queima</button><button class="btn-outline" id="map-to-vencidos" type="button">Mover para Vencidos</button><button class="btn-outline" id="map-unselect" type="button">Limpar seleção</button><button class="btn-outline" id="map-formula-on" type="button" data-icon-keep-label disabled>Marcar Fórmulas Especiais</button><button class="btn-outline" id="map-formula-off" type="button" data-icon-keep-label disabled>Desmarcar Fórmulas Especiais</button>'+(isStock?'<button class="btn-outline" id="stock-select-filtered" data-icon-keep-label type="button">Selecionar todos filtrados</button><button class="primary" id="stock-descend-selected" data-icon-keep-label type="button" disabled>Descer selecionados para o mapa</button>':'<button class="btn-outline" id="map-select-filtered" data-icon-keep-label type="button">Selecionar todos filtrados</button><button class="btn-outline" id="map-transfer-bulk" data-icon-keep-label type="button" disabled title="Transferir itens selecionados para outro funcionário">Transferir selecionados</button><button class="btn-outline danger-text" id="map-delete-filtered" data-icon-keep-label type="button" disabled>Excluir em lote</button>'):''}</div>
 <p class="footer-hint" id="map-counter"></p><div id="maps-table"></div><div class="pager"><button id="map-prev" class="btn-outline" type="button">Anterior</button><span id="map-page-label"></span><button id="map-next" class="btn-outline" type="button">Próxima</button></div></section>`+(isStock?'':`<section id="map-compare-section" class="card card-pad" hidden><h2>Conferência do mapa com o estoque importado</h2><p class="footer-hint">Usa os saldos do ODS já importado em <strong>Controle de Estoque / Saldo Procfit</strong>. Considera apenas os mapas dos funcionários e a aba especial <strong>Estoque</strong>; não inclui Termolabil, Psicotropicos e Antibioticos. Não altera nenhuma quantidade dos mapas. O saldo do produto é distribuído entre os lotes, começando pela validade mais próxima.</p><div class="filter-row"><label>Mês do mapa <input id="compare-month" type="month" aria-label="Mês para comparar ao estoque"></label><label>Itens por página <select id="compare-size"><option>25</option><option>50</option><option>100</option></select></label><button class="btn-outline" id="compare-refresh" type="button">Reconsultar estoque</button><button class="btn-outline" id="compare-txt" type="button" data-icon-keep-label title="Gerar TXT com a quantidade corrigida para a Importação de dados do Procfit">Gerar TXT Procfit</button><label class="checkbox-label" title="Gera um único TXT com todos os produtos, sem dividir em partes"><input type="checkbox" id="compare-txt-unico"> Arquivo único</label><button class="btn-outline" id="compare-copy-procfit" data-icon-keep-label type="button" title="Copiar os itens conferidos com quantidade corrigida">Copiar para Conector Procfit — v1.0</button></div><div id="compare-notice" class="notice">Selecione o mês do mapa para comparar com o saldo importado.</div><div id="compare-filtros" class="notice warn compare-filtros" role="status" hidden><span id="compare-filtros-texto"></span><button class="btn-outline" id="compare-limpar-filtros" type="button">Limpar filtros do Mapa</button></div><div id="compare-summary" class="compare-summary" aria-live="polite"></div><div id="compare-table"></div><div class="pager"><button id="compare-prev" class="btn-outline" type="button">Anterior</button><span id="compare-page"></span><button id="compare-next" class="btn-outline" type="button">Próxima</button></div></section>`);

 // Transferência individual: reutiliza a RPC validada e auditada já usada em Funcionários.
 // Origem e destino são identificadores de conta, nunca nomes informados pelo navegador.
 if(!isStock&&able){
  const dlg=document.createElement('dialog');dlg.id='map-transfer-item-dialog';dlg.className='dialog';
  dlg.setAttribute('aria-labelledby','map-transfer-item-title');
  dlg.innerHTML=`<form class="dialog-inner" id="map-transfer-item-form">
    <h2 id="map-transfer-item-title">Transferir item do Mapa de Validade</h2>
    <p id="map-transfer-item-description" class="footer-hint"></p>
    <label>Funcionário de destino<select id="map-transfer-item-target" required><option value="">Selecione um funcionário</option></select></label>
    <p id="map-transfer-item-error" class="notice warn" hidden role="alert"></p>
    <div class="dialog-actions"><button type="button" class="btn-outline" id="map-transfer-item-cancel">Cancelar</button><button type="submit" class="primary" id="map-transfer-item-confirm">Confirmar transferência</button></div>
   </form>`;
  $('#content').append(dlg);
  dlg.addEventListener('close',()=>dlg.remove());
  $('#map-transfer-item-cancel').onclick=()=>dlg.close();
  let itemTransferencia=null,origemTransferencia=null;
  const abrirTransferencia=async reg=>{
   itemTransferencia=reg;origemTransferencia=null;
   const select=$('#map-transfer-item-target');select.innerHTML='<option value="">Carregando funcionários...</option>';
   $('#map-transfer-item-error').hidden=true;
   $('#map-transfer-item-description').textContent=`${reg.descricao||reg.ean} · EAN ${reg.ean} · Lote ${reg.lote} · ${reg.quantidade} unidade(s) · Atual: ${reg.mapa_nome}`;
   dlg.showModal();
   try{
    const funcionarios=await staffList();
    const origem=funcionarios.find(u=>u.perfil==='funcionario'&&(reg.funcionario_id?String(u.id)===String(reg.funcionario_id):u.nome===reg.mapa_nome));
    if(!origem&&reg.mapa_nome!=='Sem responsável')throw new Error('O responsável atual não foi localizado no cadastro. Use a tela Funcionários para conferir a titularidade.');
    origemTransferencia=origem?.id||'flutuando';
    const destinos=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em&&u.id!==origemTransferencia);
    select.innerHTML='<option value="">Selecione um funcionário</option>'+destinos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    if(!destinos.length)throw new Error('Não há outro funcionário ativo disponível para receber este item.');
   }catch(e){$('#map-transfer-item-error').textContent=e.message;$('#map-transfer-item-error').hidden=false;select.innerHTML='<option value="">Indisponível</option>';}
  };
  $('#map-transfer-item-form').onsubmit=async e=>{
   e.preventDefault();const destino=$('#map-transfer-item-target').value,reg=itemTransferencia;
   if(!reg||!origemTransferencia||!destino||destino===origemTransferencia)return;
   const target=state.staff.find(u=>u.id===destino);
   if(!target||target.ativo!==true)return toast('Escolha um funcionário ativo.',true);
   if(!await confirmDialog('Confirmar transferência',`Transferir somente o lançamento ${reg.ean}, lote ${reg.lote}, de ${reg.mapa_nome} para ${target.nome}? A quantidade, validade e mês de lançamento serão preservados.`))return;
   const btn=$('#map-transfer-item-confirm');btn.disabled=true;$('#map-transfer-item-error').hidden=true;
   try{
    const r=await request('/usuarios/transferir',{method:'POST',body:{origem:origemTransferencia,destino,mes:'',secao:'',todos:false,ids:[reg.id]}});
    if(r.quantidade!==1)throw new Error('A transferência não retornou um item transferido. Confira a listagem.');
    dlg.close();toast(`Item transferido para ${target.nome}.`);await renderRoute('mapas');
   }catch(err){$('#map-transfer-item-error').textContent=err.message;$('#map-transfer-item-error').hidden=false;}
   finally{if(btn.isConnected)btn.disabled=false;}
  };
  // Transferência em lote no mapa: cada origem é validada individualmente pela RPC auditada.
  $('#map-transfer-bulk').onclick=async()=>{
   const itens=filtered.filter(r=>selected.has(r.id));
   if(!itens.length)return toast('Selecione itens na aba Funcionários.',true);
   if(itens.some(r=>ehMapaEspecial(r)))return toast('Transfira somente mapas de funcionários. Abas especiais não são elegíveis.',true);
   if(itens.length>10000)return toast('Selecione até 10.000 registros por operação.',true);
   const painel=document.createElement('dialog');painel.className='dialog';painel.id='map-transfer-bulk-dialog';
   painel.innerHTML=`<form class="dialog-inner" id="map-transfer-bulk-form"><h2>Transferir lançamentos selecionados</h2>
    <p id="map-transfer-bulk-info" class="footer-hint">${itens.length} registro(s), incluindo outras páginas. A quantidade, validade, lote e mês serão preservados.</p>
    <label>Funcionário de destino<select required name="destino"><option value="">Carregando funcionários...</option></select></label>
    <p class="notice warn" id="map-transfer-bulk-error" hidden role="alert"></p>
    <div class="dialog-actions"><button class="btn-outline" type="button" id="map-transfer-bulk-cancel">Cancelar</button><button class="primary" type="submit">Transferir ${itens.length} item(ns)</button></div></form>`;
   $('#content').append(painel);painel.addEventListener('close',()=>painel.remove());
   const form=painel.querySelector('form'),erro=painel.querySelector('#map-transfer-bulk-error'),select=form.elements.destino;
   painel.querySelector('#map-transfer-bulk-cancel').onclick=()=>painel.close();
   painel.showModal();let funcionarios=[];
   try{
    funcionarios=await staffList();
    const ativos=funcionarios.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em);
    if(!ativos.length)throw new Error('Nenhum funcionário ativo disponível.');
    select.innerHTML='<option value="">Selecione um funcionário</option>'+ativos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
   }catch(e){erro.hidden=false;erro.textContent=e.message;select.innerHTML='<option value="">Indisponível</option>';}
   form.onsubmit=async e=>{
    e.preventDefault();const destino=select.value,target=funcionarios.find(u=>u.id===destino);
    if(!target||target.ativo!==true)return;
    const origens=new Map();
    for(const r of itens){
     const origem=funcionarios.find(u=>u.perfil==='funcionario'&&(r.funcionario_id?String(u.id)===String(r.funcionario_id):u.nome===r.mapa_nome));
     if(!origem&&r.mapa_nome!=='Sem responsável'){erro.hidden=false;erro.textContent=`Origem não identificada para EAN ${r.ean}, mapa ${r.mapa_nome}.`;return;}
     const origemId=origem?.id||'flutuando';
     if(origemId===destino){erro.hidden=false;erro.textContent='A seleção contém itens já atribuídos ao destino. Retire-os da seleção antes de continuar.';return;}
     if(!origens.has(origemId))origens.set(origemId,[]);
     origens.get(origemId).push(r.id);
    }
    if(!await confirmDialog('Transferir em lote',`Transferir ${itens.length} lançamento(s) de ${origens.size} origem(ns) para ${target.nome}? Cada lote ficará registrado no histórico.`))return;
    const btn=form.querySelector('[type=submit]');btn.disabled=true;select.disabled=true;let feitos=0;
    painel.querySelector('#map-transfer-bulk-cancel').disabled=true;
    painel.oncancel=e=>e.preventDefault();
    try{
     for(const [origem,ids] of origens){for(let i=0;i<ids.length;i+=500){
      const parte=ids.slice(i,i+500);painel.querySelector('#map-transfer-bulk-info').textContent=`Transferindo ${feitos} de ${itens.length} registro(s)...`;
      const r=await request('/usuarios/transferir',{method:'POST',body:{origem,destino,mes:'',secao:'',todos:false,ids:parte},retries:0,timeout:58000});
      if(Number(r.quantidade)!==parte.length)throw new Error(`O servidor confirmou ${r.quantidade} de ${parte.length} itens. Confira o histórico.`);
      feitos+=parte.length;
     }}
     painel.close();toast(`${feitos} lançamento(s) transferido(s) para ${target.nome}.`);await renderRoute('mapas');
    }catch(err){erro.hidden=false;erro.textContent=`${feitos} item(ns) confirmados antes da interrupção. ${err.message} Atualize a tela antes de repetir a operação.`;
     // Não permita reenviar uma seleção potencialmente alterada sem nova consulta.
     btn.disabled=true;select.disabled=true;const c=painel.querySelector('#map-transfer-bulk-cancel');c.disabled=false;c.textContent='Fechar e atualizar';c.onclick=()=>{painel.close();void renderRoute('mapas');};painel.oncancel=null;
    }
   };
  };
  $('#maps-table').addEventListener('click',e=>{const bt=e.target.closest('[data-transfer-map]');if(!bt)return;const reg=rows.find(x=>x.id===bt.dataset.transferMap);if(reg)void abrirTransferencia(reg);});
 }
 const paged=()=>filtered.slice(page*Number($('#map-size').value),(page+1)*Number($('#map-size').value));
 const draw=()=>{
  page=Math.min(page,Math.max(0,Math.ceil(filtered.length/Number($('#map-size').value))-1));
  $('#maps-table').innerHTML=mapsTable(paged(),{actions:able,selectable:able});
  for(const cb of document.querySelectorAll('[data-check-map]'))cb.checked=selected.has(cb.dataset.checkMap);
  $('#map-prev').disabled=page===0;$('#map-next').disabled=(page+1)*Number($('#map-size').value)>=filtered.length;
  if($('#map-select-all')){$('#map-select-all').checked=filtered.length>0&&filtered.every(x=>selected.has(x.id));$('#map-select-all').indeterminate=filtered.some(x=>selected.has(x.id))&&!$('#map-select-all').checked;}
  $('#map-page-label').textContent=`Página ${page+1} de ${Math.max(1,Math.ceil(filtered.length/Number($('#map-size').value)))}`;
  $('#map-counter').textContent=`${filtered.length} registro(s) · ${filtered.reduce((n,r)=>n+Number(r.quantidade||0),0)} unidade(s) · ${selected.size} selecionado(s)`;
  for(const id of ['map-formula-on','map-formula-off'])if($('#'+id))$('#'+id).disabled=!selected.size;
  const mover=$('#map-transfer-bulk');if(mover)mover.disabled=!filtered.some(r=>selected.has(r.id)&&!ehMapaEspecial(r));
  const apagar=$('#map-delete-filtered');
  if(apagar)apagar.disabled=apagar.dataset.excluindo==='1'||!filtered.some(r=>selected.has(r.id));
  const descida=$('#stock-descend-selected');
  if(descida){const validos=[...selected].filter(id=>rows.some(r=>r.id===id&&Number(r.quantidade)>0&&r.tipo_mapa==='Estoque'));
    descida.disabled=!validos.length;descida.textContent=validos.length?`Descer ${validos.length} selecionado(s) para mapa`:'Descer selecionados para o mapa';}

 };
 const chaveDuplicidadeMapa=r=>[r.ean,String(r.lote||'').trim().toUpperCase(),String(r.validade||'').slice(0,10)].join('|');
 const frequenciaMapa=new Map();
 for(const reg of rows){const chave=chaveDuplicidadeMapa(reg);frequenciaMapa.set(chave,(frequenciaMapa.get(chave)||0)+1);}
 // ignorarMesLancamento: a Conferência tem o próprio mês (compare-month) e não pode
 // somar o filtro "mês de lançamento" do Mapa; meses diferentes zeravam a conferência.
 const filtrarMapaLinhas=(incluirAba=true,{ignorarMesLancamento=false}={})=>{const q=$('#map-search').value.toLowerCase().trim(),l=$('#map-lot').value.toLowerCase().trim(),st=$('#map-status').value,owner=$('#map-owner')?.value||forced,
 m=$('#map-month').value,lancamento=ignorarMesLancamento?'':$('#map-launch-month').value,v1=$('#map-valid-from').value,v2=$('#map-valid-to').value,queima=state.mapaEmQueimaDisponivel?($('#map-queima-status')?.value||''):'',duplicados=$('#map-duplicados')?.value||'';
  return rows.filter(r=>(!incluirAba||isStock||(grupoMapaAtivo==='especiais'?ehMapaEspecial(r):!ehMapaEspecial(r)))&&(!owner||r.mapa_nome===owner)&&(!st||statusVal(r.validade,r.secao)[0]===st)
   &&(!queima||(queima==='sim' ? state.mapaEmQueima.has(String(r.id)) : !state.mapaEmQueima.has(String(r.id))))&&(!duplicados||(duplicados==='sim'?(frequenciaMapa.get(chaveDuplicidadeMapa(r))||0)>1:(frequenciaMapa.get(chaveDuplicidadeMapa(r))||0)===1))&&(!m||mesReferenciaMapa(r.mes_lancamento)===m)&&(!lancamento||String(r.mes_lancamento||'').slice(0,7)===lancamento)&&(!v1||r.validade>=v1)&&(!v2||r.validade<=v2)
   &&(!l||String(r.lote).toLowerCase().includes(l))&&(!q||[r.ean,r.codigoInterno,r.descricao,r.secao].join(' ').toLowerCase().includes(q)));
 };
 const apply=()=>{filtered=filtrarMapaLinhas(true);page=0;draw();};
 // As abas reutilizam os mesmos filtros e operações. Apenas a origem dos mapas muda.
 // O responsável exibido no seletor acompanha o conjunto atual e não mistura abas especiais.
 const atualizarListaMapas=()=>{
  const seletor=$('#map-owner');if(!seletor)return;
  const anterior=seletor.value;
  const nomes=grupoMapaAtivo==='especiais'
   ?[...new Set(rows.filter(ehMapaEspecial).map(r=>r.mapa_nome).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'))
   :tipo.filter(nome=>!special.includes(nome));
  seletor.innerHTML='<option value="">Todos os mapas</option>'+nomes.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('');
  if(nomes.includes(anterior))seletor.value=anterior;
 };
 if(!isStock){
  const mudarGrupoMapa=grupo=>{
   if(grupo===grupoMapaAtivo)return;
   grupoMapaAtivo=grupo;
   selected.clear();atualizarListaMapas();
   $('#map-group-staff').setAttribute('aria-selected',String(grupo==='funcionarios'));
   $('#map-group-special').setAttribute('aria-selected',String(grupo==='especiais'));
   apply();
  };
  $('#map-group-staff').onclick=()=>mudarGrupoMapa('funcionarios');
  $('#map-group-special').onclick=()=>mudarGrupoMapa('especiais');
  atualizarListaMapas();
 }
 for(const id of ['map-search','map-lot','map-status','map-queima-status','map-duplicados','map-owner','map-month','map-launch-month','map-valid-from','map-valid-to'])$('#'+id)?.addEventListener('input',apply);
 $('#map-size').onchange=()=>{page=0;draw();};
 $('#map-clear').onclick=()=>{for(const id of ['map-search','map-lot','map-status','map-queima-status','map-duplicados','map-owner','map-month','map-launch-month','map-valid-from','map-valid-to']){const el=$('#'+id);if(el)el.value='';}selected.clear();apply();};
 $('#map-prev').onclick=()=>{if(page){page--;draw();}};$('#map-next').onclick=()=>{if((page+1)*Number($('#map-size').value)<filtered.length){page++;draw();}};
 $('#map-main-card').addEventListener('rv:filtros-restaurados',e=>{const p=Number(e.detail?.paginas?.['map-page-label']);if(p>0){page=Math.min(p-1,Math.max(0,Math.ceil(filtered.length/Number($('#map-size').value))-1));draw();}} ,{once:true});
 $('#reload-maps').onclick=()=>renderRoute(state.route);
 $('#map-print').onclick=()=>printableTable('#maps-table',()=>mapsTable(filtered,{actions:false}));
 $('#map-csv').onclick=()=>exportCsv('mapa-'+nowBrISO()+'.csv',['Mapa','EAN','Codigo interno','Descricao','Lote','Validade','Quantidade','Mes lancamento','Situacao'],filtered.map(r=>[r.mapa_nome,r.ean,r.codigoInterno,r.descricao,r.lote,r.validade,r.quantidade,String(r.mes_lancamento).slice(0,7),statusVal(r.validade,r.secao)[0]]));
 const copiarProcfit=async(registros)=>{
  let bloqueados;
  try{
    // Revalidar antes de copiar. Se outro administrador acabou de marcar
    // Fórmula Especial, nenhuma linha com o EAN pode escapar via cache.
    const atual=await request('/produtos/formulas',{retries:0,timeout:60000});
    bloqueados=new Set(atual.eans||[]);
  }catch(err){
    toast('Não foi possível confirmar as Fórmulas Especiais no catálogo. Cópia bloqueada por segurança: '+err.message,true);return;
  }
  const listaAtual=registros.map(r=>({...r,formulaEspecial:r.formulaEspecial===true||bloqueados.has(String(r.ean))}));
  const resultado=montarListaProcfit(listaAtual,{corrigido:true});
  const modal=$('#procfit-copy-dialog'),campo=$('#procfit-copy-text'),estado=$('#procfit-copy-status');
  if(!resultado.total){toast('Nenhum item com saldo positivo e dados válidos para o Procfit. Verifique a conferência.',true);return;}
  // A prévia permanece disponível caso o navegador bloqueie o Clipboard API.
  campo.value=resultado.texto;
  const i=resultado.ignorados;
  const paginas=Math.max(1,Math.ceil(registros.length/(Number($('#compare-size')?.value)||25)));
  $('#procfit-copy-count').textContent=`Conferência completa: ${registros.length} registro(s) em ${paginas} página(s) · ${resultado.total} copiado(s) · ${i.zerados} com saldo zero ignorado(s) · ${i.formulasEspeciais||0} Fórmula(s) Especial(is) ignorada(s) · ${i.invalidos} inválido(s)`;
  estado.textContent='Preparando cópia para a área de transferência…';
  modal.showModal();
  const manual=()=>{campo.focus();campo.select();campo.setSelectionRange(0,campo.value.length);};
  $('#procfit-copy-select').onclick=()=>{manual();estado.textContent='Texto selecionado. Use Ctrl+C (ou Copiar no celular) e cole no Conector Procfit.';};
  $('#procfit-copy-repeat').onclick=async()=>{
    try{await copiarListaProcfit(campo.value);estado.textContent='Cópia concluída. Abra o Conector Procfit e cole a lista.';}
    catch(err){manual();estado.textContent=`O navegador bloqueou a cópia automática: ${err.message}. O texto está selecionado para Ctrl+C.`;}
  };
  try{
    await copiarListaProcfit(resultado.texto);
    estado.textContent='Copiado! Abra o Conector Procfit — v1.0 e cole a lista.';
    toast(`${resultado.total} lançamento(s) corrigido(s) copiado(s). ${i.zerados} sem saldo ignorado(s).`);
  }catch(err){
    manual();
    estado.textContent=`Cópia automática bloqueada pelo navegador: ${err.message}. Use Ctrl+C com o texto já selecionado.`;
    toast('Permissão para copiar bloqueada: use Ctrl+C na janela aberta.',true);
  }
 };
 // Ambos os formatos exportam a lista filtrada completa (ou apenas os selecionados, se houver).
 const itensParaArquivo=()=>selected.size?filtered.filter(r=>selected.has(r.id)):filtered;
 // TXT para a "Importação de dados de outra fonte" do Procfit (formato validado em 01/12/2026).
 // Revalida Fórmulas Especiais no servidor antes de gerar, como a cópia para o Conector.
 const gerarTxt=async(registros,{corrigido,unico,botao})=>{
  if(botao)botao.disabled=true;
  try{
   let bloqueados;
   try{const atual=await request('/produtos/formulas',{retries:0,timeout:60000});bloqueados=new Set((atual.eans||[]).map(String));}
   catch(err){toast('Não foi possível confirmar as Fórmulas Especiais no catálogo. TXT bloqueado por segurança: '+err.message,true);return;}
   const lista=registros.map(r=>({...r,formulaEspecial:r.formulaEspecial===true||bloqueados.has(String(r.ean))}));
   const r=gerarTxtProcfit(lista,{corrigido,arquivoUnico:unico,itensPorParte:ITENS_POR_PARTE_PADRAO,loja:state.user?.loja||state.loja,data:nowBrISO()});
   const i=r.ignorados;
   const fora=`Fora do TXT: ${i.formulasEspeciais||0} Fórmula(s) Especial(is), ${i.abasEspeciais} de abas especiais (Termolábil/Psicotrópicos/Antibióticos), ${i.foraDoPrazo} com validade após ${r.limite}, ${i.zerados} sem saldo, ${i.invalidos+(i.semSaldo||0)} inválido(s) e ${i.caracteres} com caractere não aceito pelo Procfit.`;
   if(!r.total){toast('Nenhum item para o Procfit. '+fora,true);return;}
   if(r.caracteres.length)console.warn('Itens fora do TXT por caracteres não aceitos (aspas ou fora do ANSI):',r.caracteres);
   baixarArquivoBinario(r.bytes,r.nome);
   toast(r.compactado
     ? `${r.total} produto(s) em ${r.totalPartes} TXT de até ${ITENS_POR_PARTE_PADRAO}. Extraia o ZIP e importe uma parte por vez no Procfit. ${fora}`
     : `${r.total} produto(s) em um TXT${unico&&r.total>ITENS_POR_PARTE_PADRAO?' único (acima de 100 itens a importação pode falhar)':''}. ${fora}`);
  }catch(err){toast('Erro ao gerar TXT: '+err.message,true);}
  finally{if(botao)botao.disabled=false;}
 };
 // Usa todos os produtos dos filtros ativos, ou apenas os selecionados dentro desses filtros.
 $('#map-txt')?.addEventListener('click',()=>void gerarTxt(itensParaArquivo(),{corrigido:false,unico:$('#map-txt-unico')?.checked===true,botao:$('#map-txt')}));
 $('#map-novo')?.addEventListener('click',abrirNovoLancamento);
 $('#maps-table').onclick=async e=>{
   const cb=e.target.closest('[data-check-map]');if(cb){if(cb.checked)selected.add(cb.dataset.checkMap);else selected.delete(cb.dataset.checkMap);draw();return;}
   const edit=e.target.closest('[data-edit]');if(edit){const reg=rows.find(x=>x.id===edit.dataset.edit);if(reg)openMapEdit(reg);return;}
   const remove=e.target.closest('[data-remove-map]');if(remove){const reg=rows.find(x=>x.id===remove.dataset.removeMap);if(!reg)return;
     if(!await confirmDialog('Excluir lançamento',`Excluir o lançamento do mapa ${reg.mapa_nome} (EAN ${reg.ean}, lote ${reg.lote})? Esta ação será registrada na auditoria.`))return;
     try{await request('/mapas',{method:'DELETE',body:{id:reg.id}});toast('Lançamento excluído.');await renderRoute(state.route);}catch(err){toast(err.message,true);}return;
   }
   const descer=e.target.closest('[data-descer-map]');if(descer){const reg=rows.find(x=>x.id===descer.dataset.descerMap);if(!reg)return;
     try{
       const staff=await staffList(),destinos=[...new Set([...staff.filter(x=>x.perfil==='funcionario'&&x.ativo).map(x=>x.nome),...special.filter(x=>x!=='Estoque')])];
       const dlg=$('#stock-descent-dialog'),form=$('#stock-descent-form');
       $('#stock-descent-label').textContent=`${reg.ean} · ${reg.lote} · ${reg.quantidade} unidade(s) disponíveis`;
       form.elements.destino.innerHTML=destinos.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('');
       form.elements.quantidade.max=String(reg.quantidade);form.elements.quantidade.value=String(reg.quantidade);
       form.onsubmit=async ev=>{ev.preventDefault();const quantity=Number(form.elements.quantidade.value);
         if(!Number.isInteger(quantity)||quantity<1||quantity>Number(reg.quantidade)){toast('Quantidade inválida para o Estoque.',true);return;}
         const btn=form.querySelector('[type=submit]');btn.disabled=true;
         try{await request('/mapas/descer',{method:'POST',body:{id:reg.id,destino:form.elements.destino.value,quantidade:quantity,requestId:newId()}});dlg.close();toast('Produto encaminhado ao mapa.');await renderRoute(state.route);}
         catch(err){toast(err.message,true);}finally{btn.disabled=false;}
       };dlg.showModal();
     }catch(err){toast(err.message,true);}return;
   }
   const marcar=e.target.closest('[data-formula-map]');if(marcar){
     const ativo=marcar.dataset.formulaValue==='true',ean=marcar.dataset.formulaMap;
     if(!await confirmDialog('Fórmulas Especiais',`${ativo?'Marcar':'Retirar marcação de'} o EAN ${ean} como Fórmula Especial? Produtos marcados não entram na Queima nem na cópia para Procfit.`))return;
     try{await request('/produtos/formula-especial',{method:'POST',body:{ean,formula_especial:ativo}});toast(`Fórmula Especial ${ativo?'ativada':'desativada'} para ${ean}.`);await renderRoute(state.route);}catch(err){toast(err.message,true);}
     return;
   }
   const send=e.target.closest('[data-send-map]');if(send){const destino=send.dataset.sendTo,reg=rows.find(x=>x.id===send.dataset.sendMap);if(!reg)return;
     if(destino==='queima'&&(prazoInsuficienteParaQueima(reg.validade,nowBrISO())||reg.formula_especial||['Termolabil','Psicotropicos','Antibioticos'].includes(reg.tipo_mapa)))return toast('Este produto não pode entrar na Queima. Verifique o prazo mínimo de 7 dias e as demais restrições.',true);
     const registro=destino==='queima'?await solicitarRegistroQueima([reg]):{};if(destino==='queima'&&!registro)return;
     if(!await confirmDialog(destino==='vencidos'?'Lançar como Vencido':'Lançar na Queima',`Encaminhar ${reg.quantidade} unidade(s) do EAN ${reg.ean} (${reg.mapa_nome})?`))return;
     try{await request('/mapas/encaminhar',{method:'POST',body:{ids:[reg.id],destino,...registro}});toast('Encaminhamento concluído.');await renderRoute(state.route);}catch(err){toast(err.message,true);}return;
   }
 };
 if(able){
  $('#map-select-all').onchange=e=>{for(const r of filtered){if(e.target.checked)selected.add(r.id);else selected.delete(r.id);}draw();};
  $('#map-unselect').onclick=()=>{selected.clear();$('#map-select-all').checked=false;draw();};
  const excluirLote=$('#map-delete-filtered');
  if(excluirLote)excluirLote.onclick=async()=>{
    const ids=filtered.filter(r=>selected.has(r.id)).map(r=>r.id);
    if(!ids.length)return;
    if(ids.length>10000)return toast('Selecione até 10.000 lançamentos. Use os filtros para dividir a seleção.',true);
    if(!await confirmDialog('Excluir em lote',`Excluir ${ids.length} lançamento(s) selecionado(s) nos filtros atuais, incluindo outras páginas? A exclusão será registrada na auditoria.`))return;
    excluirLote.dataset.excluindo='1';excluirLote.disabled=true;
    try{
      const r=await request('/mapas/excluir-lote',{method:'DELETE',body:{ids},retries:0,timeout:58000});
      toast(`${r.quantidade} lançamento(s) excluído(s).`);await renderRoute(state.route);
    }catch(err){toast(err.message,true);}
    finally{delete excluirLote.dataset.excluindo;if(excluirLote.isConnected)draw();}
  };
  if($('#map-select-filtered'))$('#map-select-filtered').onclick=()=>{for(const item of filtered)selected.add(item.id);draw();};
  async function salvarFormulasSelecionadas(ativo){
    // Seleção é de lançamentos; marcação é DO PRODUTO, uma vez por EAN.
    const eans=[...new Set([...selected].map(id=>rows.find(r=>r.id===id)?.ean).filter(Boolean))];
    if(!eans.length)return toast('Selecione pelo menos um produto no mapa.',true);
    if(eans.length>500)return toast('Selecione até 500 EANs por operação de Fórmulas Especiais.',true);
    if(!await confirmDialog('Fórmulas Especiais em lote',`${ativo?'Marcar':'Desmarcar'} ${eans.length} EAN(s)? A regra será aplicada a todos os lançamentos desses produtos e bloqueará Queima/Procfit quando ativada.`))return;
    const b=$('#map-formula-'+(ativo?'on':'off'));b.disabled=true;
    try{
      const resultado=await request('/produtos/formulas-lote',{method:'POST',body:{eans,formula_especial:ativo}});
      toast(`${resultado.selecionados} EAN(s) processados; ${resultado.alterados} alteração(ões) realizadas.`);
      await renderRoute(state.route);
    }catch(err){toast('Nenhuma classificação foi aplicada: '+err.message,true);draw();}
  }
  $('#map-formula-on').onclick=()=>void salvarFormulasSelecionadas(true);
  $('#map-formula-off').onclick=()=>void salvarFormulasSelecionadas(false);
  if(isStock){
   $('#stock-select-filtered').onclick=()=>{for(const r of filtered)if(r.tipo_mapa==='Estoque'&&Number(r.quantidade)>0)selected.add(r.id);draw();};
   $('#stock-descend-selected').onclick=async()=>{
     const aptos=[...selected].map(id=>rows.find(r=>r.id===id)).filter(r=>r&&r.tipo_mapa==='Estoque'&&Number(r.quantidade)>0);
     if(!aptos.length)return toast('Selecione produtos do Estoque com quantidade positiva.',true);
     if(aptos.length>500)return toast('Para movimentações seguras, selecione até 500 registros por operação.',true);
     try{
       const colaboradores=await staffList();
       const destinos=[...new Set([...colaboradores.filter(x=>x.perfil==='funcionario'&&x.ativo).map(x=>x.nome),...special.filter(x=>x!=='Estoque')])];
       if(!destinos.length)return toast('Não há mapas de destino disponíveis.',true);
       const dlg=$('#stock-bulk-dialog'),form=$('#stock-bulk-form');
       dlg.oncancel=e=>{if(form.querySelector('[type=submit]')?.disabled)e.preventDefault();};
       form.elements.destino.innerHTML=destinos.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('');
       const quantidadeTotal=aptos.reduce((n,r)=>n+Number(r.quantidade),0);
       $('#stock-bulk-count').textContent=`${aptos.length} registro(s) · ${quantidadeTotal} unidade(s) selecionadas, incluindo outras páginas.`;
       $('#stock-bulk-feedback').textContent='Todas as unidades disponíveis desses registros serão transferidas para o mesmo mapa de destino. O lote é transacional: se um item falhar, nada será movimentado.';
       const requestId=newId(),ids=aptos.map(x=>x.id);
       form.onsubmit=async event=>{
         event.preventDefault();
         const destino=form.elements.destino.value;
         if(!destino||destino==='Estoque')return toast('Selecione o mapa de destino.',true);
         if(!await confirmDialog('Confirmar descida em lote',`Mover ${ids.length} registros (${quantidadeTotal} unidades, conforme a última consulta) para ${destino}? Esta operação movimenta o Estoque e será auditada.`))return;
         const botao=form.querySelector('[type=submit]'),cancelar=$('#stock-bulk-cancel');botao.disabled=true;cancelar.disabled=true;
         $('#stock-bulk-feedback').textContent='Movimentando lote no Supabase. Não feche a página até receber a confirmação…';
         try{
           const resultado=await request('/mapas/descer-lote',{method:'POST',body:{ids,destino,requestId},timeout:120000,retries:0});
           if(!resultado.sucesso)throw new Error('O Supabase não confirmou a transação. Verifique o estoque antes de tentar novamente.');
           dlg.close();
           toast(`${resultado.movimentados||ids.length} registro(s) encaminhado(s) para ${destino}.`);
           await renderRoute(state.route);
         }catch(err){
           $('#stock-bulk-feedback').textContent=`A movimentação não foi confirmada: ${err.message}. Confira o Estoque antes de repetir; a tentativa mantém o mesmo identificador.`;
           toast(err.message,true);
         }finally{botao.disabled=false;cancelar.disabled=false;}
       };
       dlg.showModal();
     }catch(err){toast(err.message,true);}
   };
  }

  for(const destino of ['queima','vencidos'])$('#map-to-'+destino).onclick=async()=>{
   const ids=[...selected].filter(id=>rows.some(r=>r.id===id&&Number(r.quantidade)>0));
   if(!ids.length)return toast('Selecione ao menos um lançamento.',true);
   if(destino==='queima'&&ids.some(id=>rows.some(r=>r.id===id&&(prazoInsuficienteParaQueima(r.validade,nowBrISO())||r.formula_especial||['Termolabil','Psicotropicos','Antibioticos'].includes(r.tipo_mapa)||['Termolabil','Psicotropicos','Antibioticos'].includes(r.mapa_nome)))))return toast('A seleção contém item com menos de 7 dias de validade, Fórmula Especial ou aba bloqueada para Queima.',true);
   const selecionados=ids.map(id=>rows.find(r=>r.id===id)).filter(Boolean);
   const registro=destino==='queima'?await solicitarRegistroQueima(selecionados):{};if(destino==='queima'&&!registro)return;
   if(!await confirmDialog('Encaminhar '+ids.length+' produto(s)',destino==='queima'?'O lançamento original será preservado e incluído na Queima com motivo 4.':'A quantidade do mapa será zerada e o registro será preservado para auditoria.'))return;
   try{await request('/mapas/encaminhar',{method:'POST',body:{ids,destino,...registro}});toast('Encaminhamento concluído.');renderRoute(state.route);}catch(err){toast(err.message,true);}
  };
 }
 apply();
 if(!isStock){
  let compareActive=false, saldos=null, compareRows=[],comparePage=0,compareResult=null;
  let restaurarPaginaConferencia=null;
  const base=$('#map-main-card'),pane=$('#map-compare-section');
  const desenharComparacao=()=>{
    const tam=Number($('#compare-size').value)||25,total=compareRows.length;
    comparePage=Math.min(comparePage,Math.max(0,Math.ceil(total/tam)-1));
    const pageRows=compareRows.slice(comparePage*tam,(comparePage+1)*tam);
    $('#compare-table').innerHTML=table(['Código interno','EAN (se sem código)','Lote','Validade','Qtd corrigida / mapa','Qtd estoque'],pageRows.map(r=>`<tr>
      <td><strong>${H(r.codigoInterno||'—')}</strong><span class="compare-product-desc">${H(r.descricao||'Sem descrição')}</span></td>
      <td>${r.codigoInterno?'—':H(r.ean)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td>
      <td class="compare-quantity"><strong class="${r.situacao==='reduzido'?'danger-text':''}">${H(r.quantidadeCorrigida)}</strong><small>Mapa: ${H(r.quantidadeMapa)}</small></td>
      <td>${r.situacao==='nao_localizado'?`${H(r.quantidadeEstoque)} <span class="second">Não localizado</span>`:H(r.quantidadeEstoque)}${r.estoqueAtualizadoEm?`<span class="second">${dtBR(r.estoqueAtualizadoEm)}</span>`:''}</td></tr>`));
    $('#compare-page').textContent=`Página ${comparePage+1} de ${Math.max(1,Math.ceil(total/tam))} · ${total} registro(s)`;
    $('#compare-prev').disabled=comparePage===0;
    $('#compare-next').disabled=(comparePage+1)*tam>=total;
  };
  // A Conferência herda os filtros da aba Mapa (busca, lote, responsável...). Um filtro
  // esquecido (ex.: EAN inexistente na busca) zerava a conferência sem explicação.
  const FILTROS_MAPA_CONFERENCIA=[['map-search','busca'],['map-lot','lote'],['map-owner','responsável'],['map-status','situação'],
    ['map-queima-status','em Queima'],['map-duplicados','duplicados'],['map-month','mês de referência'],['map-valid-from','validade a partir de'],['map-valid-to','validade até']];
  const filtrosMapaAtivos=()=>FILTROS_MAPA_CONFERENCIA.map(([id,rotulo])=>{
    const el=$('#'+id);if(!el||!String(el.value||'').trim()||el.disabled)return null;
    const valor=el.tagName==='SELECT'?(el.selectedOptions?.[0]?.textContent||el.value):el.value;
    return `${rotulo} “${String(valor).trim()}”`;
  }).filter(Boolean);
  const avisarFiltrosConferencia=(mes,passaram)=>{
    const caixa=$('#compare-filtros');if(!caixa)return;
    const ativos=mes?filtrosMapaAtivos():[];
    caixa.hidden=!ativos.length;
    if(!ativos.length)return;
    const doMes=rows.filter(r=>String(r.mes_lancamento).slice(0,7)===mes).length;
    $('#compare-filtros-texto').textContent=`Filtros da aba Mapa aplicados: ${ativos.join(', ')}. ${passaram} de ${doMes} lançamento(s) do mês passaram nesses filtros.`;
  };
  const atualizarComparacao=async(atualizarSaldo=false)=>{
    if(!compareActive)return;
    const mes=$('#compare-month').value;
    compareResult=null;compareRows=[];
    avisarFiltrosConferencia('',0);
    if(!mes){$('#compare-notice').textContent='Escolha o mês do lançamento para conferir.';return;}
    const notice=$('#compare-notice');notice.textContent='Comparando mapa com os saldos importados…';
    try{
      if(!saldos||atualizarSaldo){
        // Carrega TODOS os saldos importados, inclusive além da paginação da API.
        saldos=await carregarTodasPaginas(request,urlWithLoja('/estoque'));
      }
      if(!saldos.length){notice.textContent='Não há saldos importados nesta loja. Importe o ODS em Controle de Estoque antes de realizar a conferência.';
        $('#compare-table').innerHTML='';$('#compare-summary').innerHTML='';return;}
      const candidatos=filtrarMapaLinhas(false,{ignorarMesLancamento:true}).filter(r=>String(r.mes_lancamento).slice(0,7)===mes);
      avisarFiltrosConferencia(mes,candidatos.length);
      // Abas especiais são excluídas ANTES de conciliar o saldo. Caso contrário,
      // elas poderiam consumir saldo de um produto e reduzir incorretamente o mapa.
      const lista=filtrarMapasParaConferencia(candidatos);
      const especiaisIgnoradas=candidatos.length-lista.length;
      compareResult=conciliarMapaComEstoque(lista,saldos);compareRows=compareResult.itens;comparePage=restaurarPaginaConferencia??0;restaurarPaginaConferencia=null;
      const res=compareResult.resumo;
      notice.textContent=`Base: ${saldos.length} saldo(s) importado(s) para a loja. Mês ${mes}. Somente funcionários e Estoque; ${especiaisIgnoradas} registro(s) de abas não elegíveis ignorado(s). A conferência é somente leitura. A cópia para Procfit considera todos os registros filtrados, independentemente da página exibida.`;
      $('#compare-summary').innerHTML=`<span>${res.registros} registros</span><span>${res.unidadesMapa} un. no mapa</span><span>${res.unidadesCorrigidas} un. corrigidas (localizadas)</span><span>${res.registrosReduzidos} reduzidos</span><span>${res.naoEncontrados} não localizados (saldo 0)</span>`;
      desenharComparacao();
    }catch(err){notice.textContent='Não foi possível consultar o saldo importado: '+err.message;
      $('#compare-table').innerHTML='';$('#compare-summary').innerHTML='';toast(err.message,true);}
  };
  const mudarAba=async(paraComparacao)=>{
    compareActive=paraComparacao;base.hidden=paraComparacao;pane.hidden=!paraComparacao;
    $('#map-tab-list').setAttribute('aria-selected',String(!paraComparacao));
    $('#map-tab-compare').setAttribute('aria-selected',String(paraComparacao));
    if(paraComparacao){
      // Conferência possui seu próprio mês; não restringir o Mapa de Validade inteiro.
      if(!$('#compare-month').value)$('#compare-month').value=$('#map-launch-month').value||nowBrISO().slice(0,7);
      await atualizarComparacao();
    }
  };
  $('#map-tab-list').onclick=()=>mudarAba(false);
  $('#map-tab-compare').onclick=()=>mudarAba(true);
  $('#compare-month').onchange=()=>atualizarComparacao();
  $('#compare-refresh').onclick=()=>atualizarComparacao(true);
  // Reaproveita o "Limpar filtros" do Mapa (mesmos campos e persistência) e refaz a conferência.
  $('#compare-limpar-filtros').onclick=()=>{$('#map-clear')?.click();comparePage=0;void atualizarComparacao();};
  $('#compare-size').onchange=()=>{comparePage=0;desenharComparacao();};
  $('#map-compare-section').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['compare-page']);if(n>0){restaurarPaginaConferencia=n-1;if(compareRows.length){comparePage=n-1;desenharComparacao();}}},{once:true});
  $('#compare-prev').onclick=()=>{if(comparePage){comparePage--;desenharComparacao();}};
  $('#compare-next').onclick=()=>{if((comparePage+1)*Number($('#compare-size').value)<compareRows.length){comparePage++;desenharComparacao();}};
  // Botão disponível no Mapa: realiza a conferência antes de copiar,
  // mantendo a regra de saldo e bloqueio de Fórmulas Especiais.
  $('#map-copy-procfit').onclick=async()=>{
    const botao=$('#map-copy-procfit');
    botao.disabled=true;
    try{
      await mudarAba(true);
      if(!compareResult)return toast('Não foi possível concluir a conferência. Confira os saldos importados e o mês selecionado.',true);
      await copiarProcfit(filtrarMapasParaConferencia(compareRows));
    }finally{botao.disabled=false;}
  };
  $('#compare-copy-procfit').onclick=()=>{
    if(!compareResult)return toast('Faça a conferência antes de copiar os registros corrigidos.',true);
    // NUNCA usar pageRows / comparePage aqui: a lista completa já contempla
    // todas as páginas da conferência e seus filtros, inclusive 100+ páginas.
    void copiarProcfit(filtrarMapasParaConferencia(compareRows));
  };
  $('#compare-txt').onclick=()=>{
    if(!compareResult)return toast('Abra uma conferência antes de gerar o TXT.',true);
    // Nunca usar pageRows: o TXT leva TODOS os itens elegíveis do filtro, com quantidade corrigida.
    void gerarTxt(filtrarMapasParaConferencia(compareRows),{corrigido:true,unico:$('#compare-txt-unico')?.checked===true,botao:$('#compare-txt')});
  };
 }
 if(isStock){$('#stock-all').onclick=()=>{$('#map-status').value='';$('#stock-all').setAttribute('aria-pressed','true');$('#stock-expired').setAttribute('aria-pressed','false');apply();};$('#stock-expired').onclick=()=>{$('#map-status').value='Vencido';$('#stock-all').setAttribute('aria-pressed','false');$('#stock-expired').setAttribute('aria-pressed','true');apply();};}
 if(isStock&&able){
  $('#content').insertAdjacentHTML('beforeend',`<section class="card card-pad secondary-card"><h2>Descer para o mapa</h2><form id="move-form" class="form-grid"><label>Registro em estoque<select name="id">${rows.filter(r=>Number(r.quantidade)>0).map(r=>`<option value="${H(r.id)}">${H(r.descricao||r.ean)} · ${H(r.lote)} · ${H(r.quantidade)} un.</option>`).join('')}</select></label><label>Mapa de destino<select name="destino"></select></label><label>Quantidade<input name="quantidade" type="number" min="1" step="1" required></label><div class="form-actions"><button class="primary" type="submit">Descer para mapa</button></div></form></section>`);
  const pessoas=await staffList();$('#move-form').elements.destino.innerHTML=pessoas.filter(u=>u.ativo&&u.perfil!=='geral').map(u=>`<option>${H(u.nome)}</option>`).join('')+special.filter(x=>x!=='Estoque').map(x=>`<option>${H(x)}</option>`).join('');
  $('#move-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{await request('/mapas/descer',{method:'POST',body:{id:f.elements.id.value,destino:f.elements.destino.value,quantidade:Number(f.elements.quantidade.value),requestId:newId()}});toast('Estoque transferido para o mapa.');renderRoute(state.route);}catch(err){toast(err.message,true);}};
 }
}
async function produtos(){
 const d=await request('/produtos?limite=200');
 const selecionados=new Set();let apresentados=[];
 $('#content').innerHTML=header('Produtos EAN','Catálogo com EAN, Código Interno, Descrição, Seção e Grupo do relatório ODS.',isAdmin()?'<button class="primary" id="add-product" type="button">Adicionar produto</button>':'')+
 `<section class="card card-pad"><div class="filter-row"><input id="product-search" class="wide" placeholder="EAN, código, descrição ou grupo"><button id="product-go" class="primary" type="button">Pesquisar</button></div>
 ${isAdmin()?'<div class="panel-actions formula-bulk-controls"><label class="toolbar-checkbox"><input id="product-select-page" type="checkbox"> Selecionar resultados desta busca</label><button type="button" class="btn-outline" id="product-formula-on" data-icon-keep-label disabled>Marcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-formula-off" data-icon-keep-label disabled>Desmarcar Fórmulas Especiais</button><button type="button" class="btn-outline" id="product-unselect" disabled>Limpar seleção</button><span id="product-selected-count" role="status" aria-live="polite">0 selecionado(s)</span></div>':''}<div id="product-list"></div></section>`;
 const atualizarSelecao=()=>{
  if(!isAdmin())return;
  const cb=$('#product-select-page');if(!cb)return;
  cb.checked=apresentados.length>0&&apresentados.every(x=>selecionados.has(x.ean));
  cb.indeterminate=apresentados.some(x=>selecionados.has(x.ean))&&!cb.checked;
  for(const id of ['product-formula-on','product-formula-off','product-unselect'])$('#'+id).disabled=!selecionados.size;
  $('#product-selected-count').textContent=`${selecionados.size} EAN(s) selecionado(s)`;
 };
 const render=a=>{
  apresentados=a;
  $('#product-list').innerHTML=table([...(isAdmin()?['Selecionar']:[]),'EAN','Cód. interno','Descrição','Seção','Grupo','Fórmulas Especiais',...(isAdmin()?['Ações']:[])],a.map(r=>`<tr>${isAdmin()?`<td><input type="checkbox" class="row-select" data-select-product="${H(r.ean)}" ${selecionados.has(r.ean)?'checked':''} aria-label="Selecionar EAN ${H(r.ean)}"></td>`:''}<td>${H(r.ean)}</td><td>${H(r.codigo_interno||'—')}</td><td>${H(r.descricao)}</td><td>${H(r.secao||'—')}</td><td>${H(r.grupo||'—')}</td><td>${r.formula_especial?'<span class="pill amber">Sim · Queima/Procfit bloqueados</span>':'Não'}</td>${isAdmin()?`<td><button class="action-link" type="button" title="Editar produto ${H(r.ean)}" aria-label="Editar produto ${H(r.ean)}" data-edit-product="${H(r.id)}">Editar</button><button class="action-link" type="button" data-product-formula="${H(r.ean)}" data-formula-value="${r.formula_especial?'false':'true'}">${r.formula_especial?'Desativar Fórmula Especial':'Ativar Fórmula Especial'}</button></td>`:''}</tr>`));
  atualizarSelecao();
  $('#product-list').querySelectorAll('[data-select-product]').forEach(cb=>cb.addEventListener('change',()=>{
    if(cb.checked)selecionados.add(cb.dataset.selectProduct);else selecionados.delete(cb.dataset.selectProduct);
    atualizarSelecao();
  }));
  $('#product-list').querySelectorAll('[data-edit-product]').forEach(btn=>btn.addEventListener('click',()=>abrirProduto(a.find(x=>x.id===btn.dataset.editProduct))));
  $('#product-list').querySelectorAll('[data-product-formula]').forEach(btn=>btn.addEventListener('click',async()=>{
    const valor=btn.dataset.formulaValue==='true',ean=btn.dataset.productFormula;
    if(!await confirmDialog('Fórmulas Especiais',`${valor?'Ativar':'Desativar'} Fórmula Especial para o EAN ${ean}?`))return;
    try{await request('/produtos/formula-especial',{method:'POST',body:{ean,formula_especial:valor}});toast('Fórmula Especial atualizada.');await search();}catch(err){toast(err.message,true);}
  }));
 };
 render(d.produtos||[]);
 const search=async()=>{try{const q=$('#product-search').value.trim(),r=await request('/produtos?q='+encodeURIComponent(q)+'&limite=100');render(r.produtos||[]);}catch(e){toast(e.message,true);}};
 $('#product-go').onclick=search;$('#product-search').onkeydown=e=>{if(e.key==='Enter')search();};
 if(!isAdmin())return;
 $('#product-select-page').onchange=e=>{for(const p of apresentados){if(e.target.checked)selecionados.add(p.ean);else selecionados.delete(p.ean);}render(apresentados);};
 $('#product-unselect').onclick=()=>{selecionados.clear();render(apresentados);};
 async function aplicarLote(ativo){
   const eans=[...selecionados];
   if(!eans.length)return toast('Selecione os produtos primeiro.',true);
   if(eans.length>500)return toast('Selecione até 500 EANs em uma operação.',true);
   if(!await confirmDialog('Fórmulas Especiais em lote',`${ativo?'Marcar':'Desmarcar'} ${eans.length} produto(s)? A regra vale para todos os mapas desses EANs.`))return;
   const btn=$('#product-formula-'+(ativo?'on':'off'));btn.disabled=true;
   try{
     const resultado=await request('/produtos/formulas-lote',{method:'POST',body:{eans,formula_especial:ativo}});
     selecionados.clear();toast(`${resultado.selecionados} produto(s) processado(s); ${resultado.alterados} alterado(s).`);
     await search();
   }catch(err){toast('Nenhum produto foi atualizado: '+err.message,true);atualizarSelecao();}
 }
 $('#product-formula-on').onclick=()=>void aplicarLote(true);
 $('#product-formula-off').onclick=()=>void aplicarLote(false);
 const dialog=$('#product-dialog'),form=$('#product-modal-form');
 async function carregarSecoes(secaoAtual=''){
  const dados=await request('/produtos/secoes');
  const select=form.elements.secao;
  const opcoes=[...new Set([...(dados.secoes||[]),secaoAtual].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  select.innerHTML='<option value="">Selecione uma seção</option>'+opcoes.map(x=>`<option value="${H(x)}">${H(x)}</option>`).join('');
  select.value=secaoAtual||'';
 }
 async function abrirProduto(produto=null){
   form.reset();form.dataset.editId=produto?.id||'';
   $('#product-modal-error').hidden=true;
   const titulo=dialog.querySelector('h3');if(titulo)titulo.textContent=produto?'Editar produto EAN':'Adicionar produto EAN';
   try{await carregarSecoes(produto?.secao||'');}catch(e){toast('Não foi possível consultar todas as seções: '+e.message,true);form.elements.secao.innerHTML='<option value="">Selecione uma seção</option>';}
   for(const key of ['ean','codigo_interno','descricao','grupo'])if(form.elements[key])form.elements[key].value=produto?.[key]||'';
   if(form.elements.formula_especial)form.elements.formula_especial.checked=produto?.formula_especial===true;
   $('#product-modal-cancel').onclick=()=>dialog.close();
   form.onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(form)),btn=form.querySelector('[type="submit"]');body.formula_especial=form.elements.formula_especial.checked;btn.disabled=true;
     try{
       if(!form.dataset.editId){
         const encontrado=await request('/produtos?q='+encodeURIComponent(body.ean)+'&limite=3');
         const jaExiste=(encontrado.produtos||[]).find(x=>x.ean===body.ean);
         if(jaExiste){dialog.close();toast('EAN já cadastrado. Abrindo a edição.');await abrirProduto(jaExiste);return;}
       }
       await request('/produtos',{method:form.dataset.editId?'PATCH':'POST',body:{...body,...(form.dataset.editId?{id:form.dataset.editId}:{})}});
       dialog.close();toast('Produto salvo no catálogo.');await search();
     }catch(err){$('#product-modal-error').textContent=err.message;$('#product-modal-error').hidden=false;}
     finally{btn.disabled=false;}
   };
   dialog.showModal();
 }
 $('#add-product').onclick=()=>abrirProduto();
}

function openMapEdit(registro){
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
     await request(urlWithLoja('/mapas'),{method:'PATCH',body:{...data,...(state.user.perfil==='geral'?{loja:state.loja}:{})}});
     dialog.close();toast('Produto atualizado no mapa.');await renderRoute(state.route);
   }catch(err){error.textContent=err.message;error.hidden=false;}finally{btn.disabled=false;}
 };
 dialog.showModal();
}

async function pendencias(){
 const data=await request('/pendencias',{timeout:55000});
 const catalogo=data.catalogo||[], migracao=data.migracao||[], lacunas=data.lancamentos||[];
 const all=[...lacunas.map(v=>({...v,_tipo:'lancamento',_id:v.id,tabela_origem:'mapa_lancamentos',
   motivo:'EAN não encontrado no catálogo',dados:{...v.mapa_lancamentos,loja_id:v.loja_id,ean:v.ean,lancamento_id:v.lancamento_id}})),
   ...migracao.map(v=>({...v,_tipo:'migracao',_id:v.origem_migracao})),
   ...catalogo.map(v=>({...v,_tipo:'catalogo',_id:v.codigo_original}))];
 $('#content').innerHTML=header('Pendências','Revise EANs desconhecidos e registros históricos. Ignorar não apaga lançamentos.')+
 `<section class="card card-pad"><div class="stat-grid" style="margin-bottom:20px"><div class="stat card"><small>EANs não encontrados nos lançamentos</small><strong>${lacunas.length}</strong><p>Produtos lançados sem cadastro no catálogo</p></div><div class="stat card"><small>Catálogo para revisão</small><strong>${catalogo.length}</strong><p>Produtos com código de barras incompleto ou irregular</p></div><div class="stat card"><small>Registros operacionais</small><strong>${migracao.length}</strong><p>Mapas, vencidos e Queima</p></div></div>
 <div class="filter-row"><input id="pending-search" class="wide" placeholder="Pesquisar EAN, lote, mapa ou motivo" aria-label="Pesquisar pendências"><select id="pending-kind"><option value="">Todas</option><option value="lancamento">EAN não encontrado</option><option value="catalogo">Produtos EAN legados</option><option value="migracao">Migração de mapas</option></select></div>
 <p id="pending-count" class="footer-hint"></p><div id="pending-table"></div></section>`;
 const area=$('#pending-table');
 const render=()=>{
  const q=$('#pending-search').value.toLowerCase().trim(),tipo=$('#pending-kind').value;
  const selected=all.filter(r=>(!tipo||r._tipo===tipo)&&(!q||[r.codigo_original,r.codigo_interno,r.descricao,r.motivo,r.tabela_origem,JSON.stringify(r.dados||{})].join(' ').toLowerCase().includes(q)));
  $('#pending-count').textContent=`${selected.length} pendência(s) localizada(s).`;
  area.innerHTML=table(['Origem','Identificação','Motivo','Ação'],selected.slice(0,500).map(r=>{
    const d=r.dados||{};const title=r._tipo==='catalogo'?`Código original: ${r.codigo_original}`:`${r.tabela_origem} · ${d.mapa_nome||d.mapa_origem||d.loja_id||'sem loja'}`;
    const sub=r._tipo==='catalogo'?r.descricao||'Sem descrição':`${d.ean||d.codigo_interno||'Sem EAN'} · ${d.lote||'Sem lote'}`;
    return `<tr><td>${pill(r._tipo==='lancamento'?'EAN desconhecido':r._tipo==='catalogo'?'Produto EAN':'Registro','amber')}</td><td><strong>${H(title)}</strong><span class="second">${H(sub)}</span></td><td>${H(r.motivo)}</td><td><button class="action-link" type="button" data-pending-id="${H(r._id)}" data-pending-type="${H(r._tipo)}">Ações</button></td></tr>`;
  }));
  if(selected.length>500)area.insertAdjacentHTML('beforeend','<p class="footer-hint">Exibindo até 500 registros. Use a busca para encontrar os demais.</p>');
 };
 $('#pending-search').addEventListener('input',render);$('#pending-kind').addEventListener('change',render);
 area.onclick=e=>{const b=e.target.closest('[data-pending-id]');if(!b)return;const r=all.find(x=>x._tipo===b.dataset.pendingType&&x._id===b.dataset.pendingId);if(r)openPendingActions(r);};
 render();
}
function openPendingActions(registro){
 const dlg=$('#pending-actions-dialog'),info=$('#pending-action-info'),title=$('#pending-action-title'),details=$('#pending-action-details');
 const isCatalog=registro._tipo==='catalogo',d=registro.dados||{};
 title.textContent=isCatalog?'Ações — Produto EAN':'Ações — Pendência de '+(registro.tabela_origem||'mapa');
 info.textContent=isCatalog?'Revise o código EAN e o cadastro antes de aplicar a correção.':'Confirme lote, validade e quantidade antes de regularizar o registro histórico.';
 details.hidden=true;details.textContent='';
 $('#pending-action-edit').textContent=registro._tipo==='lancamento'?'Corrigir / cadastrar EAN':isCatalog?'Corrigir EAN e cadastro':'Corrigir registro do mapa';
 $('#pending-action-edit').onclick=()=>{dlg.close();openPendingEdit(registro);};
 $('#pending-action-original').onclick=()=>{details.hidden=!details.hidden;details.textContent=JSON.stringify(isCatalog?{
   codigo_original:registro.codigo_original,codigo_interno:registro.codigo_interno,descricao:registro.descricao,secao:registro.secao,motivo:registro.motivo
 }:{origem:registro.tabela_origem,motivo:registro.motivo,dados:d},null,2);};
 $('#pending-action-ignore').onclick=async()=>{
   if(!await confirmDialog('Ignorar pendência',`Ignorar ${registro._tipo==='lancamento'?'o EAN '+registro.ean:'esta pendência'}? O registro original será preservado.`))return;
   const botao=$('#pending-action-ignore');botao.disabled=true;
   try{await request('/pendencias',{method:'POST',body:{acao:'ignorar',tipo:registro._tipo,id:registro._id}});
     dlg.close();toast('Pendência ignorada. O registro original foi mantido.');await renderRoute(state.route);
   }catch(err){toast(err.message,true);}finally{botao.disabled=false;}
 };
 $('#pending-action-cancel').onclick=()=>dlg.close();
 dlg.showModal();
}
function openPendingEdit(r){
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
  try{await request('/pendencias',{method:'PATCH',body:{tipo:r._tipo,id:r._id,correcao},timeout:55000});dialog.close();toast('Pendência corrigida e registrada na auditoria.');await renderRoute(state.route);}
  catch(x){error.textContent=x.message;error.hidden=false;}finally{btn.disabled=false;}
 };
 dialog.showModal();
}

async function saldo(){
 const r=await request(urlWithLoja('/estoque'));const registros=r.registros||[];
 $('#content').innerHTML=header('Saldo importado do Procfit','Saldo por produto na loja. Independente das quantidades dos mapas de validade.')+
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

function parseCSV(txt){const first=(txt.split(/\r?\n/)[0]||''),sep=first.includes('\t')?'\t':first.includes(';')?';':',';const out=[];let row=[],cell='',inQuotes=false;for(let i=0;i<txt.length;i++){const c=txt[i];if(c==='"'){if(inQuotes&&txt[i+1]==='"'){cell+='"';i++;}else inQuotes=!inQuotes;}else if(!inQuotes&&c===sep){row.push(cell);cell='';}else if(!inQuotes&&(c==='\n'||c==='\r')){if(c==='\r'&&txt[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.length))out.push(row);row=[];cell='';}else cell+=c;}row.push(cell);if(row.some(x=>x.length))out.push(row);if(out[0]?.[0])out[0][0]=out[0][0].replace(/^\uFEFF/,'');return out;}
async function painelGeral(){
 const r=await request('/geral',{timeout:55000});const lojas=r.lojas||[],admins=r.administradores||[];
 $('#content').innerHTML=header('Painel Geral','Administração central. Somente o Administrador Geral pode gerenciar todas as lojas e seus administradores.',
 '<button class="btn-outline" id="geral-change-pin" type="button">Alterar minha senha</button><button class="btn-outline" id="geral-store-new" type="button">Cadastrar loja</button><button class="primary" id="geral-admin-new" type="button">Cadastrar administrador</button>')+
 `<div class="stat-grid"><div class="card stat"><small>Lojas cadastradas</small><strong>${lojas.length}</strong><p>Unidades no Supabase</p></div><div class="card stat"><small>Administradores de loja</small><strong>${admins.length}</strong><p>Contas com perfil administrativo</p></div><div class="card stat"><small>Funcionários</small><strong>${H(r.totais?.funcionarios||0)}</strong></div><div class="card stat"><small>Acesso</small><strong>Geral</strong><p>${state.user?.perfilBase==='admin'?'Acesso duplo: use o botão Painel Conferente no topo.':'Administração geral'}</p></div></div>
 <section class="card card-pad"><h2>Unidades cadastradas</h2>${table(['Loja','Nome','Administradores'],lojas.map(l=>`<tr><td>${H(l.id)}</td><td>${H(l.nome||'Loja '+l.id)}</td><td>${H(admins.filter(a=>a.loja_id===l.id).map(a=>a.nome).join(', ')||'Nenhum')}</td></tr>`))}</section>
 <dialog id="geral-store-dialog" class="dialog" aria-labelledby="geral-store-title"><form id="geral-store-form" class="dialog-inner" autocomplete="off">
 <h2 id="geral-store-title">Cadastrar nova loja</h2><p class="footer-hint">O Painel Geral administra todas as lojas. O cadastro não muda a Loja 151 de origem da sua conta.</p>
 <label>Código da loja<input name="codigo" type="text" inputmode="numeric" pattern="[0-9]{1,12}" maxlength="12" placeholder="Ex.: 152" required></label>
 <label>Nome da loja<input name="nome" type="text" minlength="2" maxlength="120" placeholder="Ex.: Loja 152 - Centro" required></label>
 <p class="error-note" id="geral-store-error" role="alert" hidden></p>
 <div class="dialog-actions"><button type="button" class="btn-outline" id="geral-store-cancel">Cancelar</button><button type="submit" class="primary">Cadastrar loja</button></div>
 </form></dialog>`;
 $('#geral-admin-new').onclick=()=>navigate('admins-geral');
 $('#geral-change-pin').onclick=abrirMeuPin;
 $('#geral-store-new').onclick=()=>{
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   const dlg=$('#geral-store-dialog'),form=$('#geral-store-form');
   form.reset();$('#geral-store-error').hidden=true;dlg.showModal();form.elements.codigo.focus();
 };
 $('#geral-store-cancel').onclick=()=>$('#geral-store-dialog').close();
 $('#geral-store-form').onsubmit=async event=>{
   event.preventDefault();
   if(!isGeral())return toast('Acesso exclusivo do Administrador Geral.',true);
   const form=event.currentTarget,save=form.querySelector('[type=submit]'),error=$('#geral-store-error');
   error.hidden=true;save.disabled=true;
   try{
     const codigo=form.elements.codigo.value.trim(),nome=form.elements.nome.value.trim();
     if(!/^\d{1,12}$/.test(codigo))throw new Error('O código deve ter de 1 a 12 números.');
     if(nome.length<2||nome.length>120)throw new Error('Informe um nome de 2 a 120 caracteres.');
     await request('/geral/lojas',{method:'POST',body:{codigo,nome}});
     $('#geral-store-dialog').close();toast(`Loja ${codigo} cadastrada.`);
     await renderRoute('painel-geral'); // atualiza lista e total; novo cadastro aparece no select dos administradores
   }catch(err){error.textContent=err.message;error.hidden=false;}finally{save.disabled=false;}
 };

}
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
async function administradoresGeral(){
 if(!isGeral())throw new Error('Acesso exclusivo do Administrador Geral.');
 const [u,r]=await Promise.all([request('/usuarios'),request('/geral')]);const admins=(u.usuarios||[]).filter(x=>['admin','gerente','funcionario'].includes(x.perfil)),lojas=r.lojas||[];
 $('#content').innerHTML=header('Administradores de loja','Promova qualquer login da loja a Gerente ou Administrador e altere perfis com confirmação. As contas ficam restritas à própria loja.')+
 `<section class="card card-pad"><div class="filter-row"><input class="wide" id="admin-search" placeholder="Nome ou loja"></div><div id="admin-table"></div></section>
 <section class="card card-pad secondary-card"><h2>Cadastrar Administrador ou Gerente</h2><form id="admin-new-form" class="form-grid"><label>Nome<input name="nome" maxlength="120" required></label><label>Loja<select name="loja" required>${lojas.map(l=>`<option value="${H(l.id)}">${H(l.id)} — ${H(l.nome)}</option>`).join('')}</select></label><label>Perfil<select name="perfil"><option value="admin">Administrador</option><option value="gerente">Gerente</option></select></label><label>Matrícula (opcional)<input name="matricula" inputmode="numeric" pattern="[0-9]{1,20}" placeholder="0154575"></label><label>PIN provisório (6 a 12 dígitos)<input name="pin" type="password" autocomplete="new-password" inputmode="numeric" pattern="[0-9]{6,12}" required></label><div class="form-actions"><button class="primary" type="submit">Cadastrar conta de gestão</button></div></form></section>`;
 const render=()=>$('#admin-table').innerHTML=table(['Nome','Loja','Ativo','Ações'],admins.filter(x=>[x.nome,x.loja_id].join(' ').toLowerCase().includes($('#admin-search').value.toLowerCase())).map(x=>`<tr><td>${H(x.nome)}</td><td>${H(x.loja_id)}</td><td>${pill(x.ativo?'Ativo':'Inativo',x.ativo?'green':'red')}</td><td><select aria-label="Perfil de ${H(x.nome)}" data-admin-profile="${H(x.id)}"><option value="funcionario" ${x.perfil==='funcionario'?'selected':''}>Funcionário</option><option value="admin" ${x.perfil==='admin'?'selected':''}>Administrador</option><option value="gerente" ${x.perfil==='gerente'?'selected':''}>Gerente</option></select> <button class="action-link" data-admin-matricula="${H(x.id)}">Matrícula: ${H(x.matricula||'—')}</button> ${x.pin_inicial_pendente?'<span class="pill amber">PIN provisório</span>':''} <button class="action-link" data-admin-pin="${H(x.id)}">Redefinir PIN</button> <button class="action-link" data-admin-toggle="${H(x.id)}">${x.ativo?'Inativar':'Ativar'}</button></td></tr>`));
 $('#admin-search').oninput=render;render();
 $('#admin-table').onchange=async e=>{const sel=e.target.closest('[data-admin-profile]');if(!sel)return;const u=admins.find(v=>v.id===sel.dataset.adminProfile);if(!u||sel.value===u.perfil)return;if(!await confirmDialog('Alterar perfil',`Alterar ${u.nome} para ${sel.value==='gerente'?'Gerente':sel.value==='admin'?'Administrador':'Funcionário'}? A mudança atualiza as permissões desta conta.`)){sel.value=u.perfil;return;}try{await request('/usuarios',{method:'PATCH',body:{id:u.id,perfil:sel.value}});toast('Perfil atualizado.');await renderRoute(state.route);}catch(err){sel.value=u.perfil;toast(err.message,true);}};
 $('#admin-table').onclick=async e=>{const mat=e.target.closest('[data-admin-matricula]');if(mat){const u=admins.find(x=>x.id===mat.dataset.adminMatricula);if(!u)return;const val=prompt('Matrícula de '+u.nome+' (vazio para remover):',u.matricula||'');if(val===null)return;try{await request('/usuarios',{method:'PATCH',body:{id:u.id,matricula:val}});toast('Matrícula atualizada.');await renderRoute(state.route);}catch(er){toast(er.message,true);}return;}const pin=e.target.closest('[data-admin-pin]'),tog=e.target.closest('[data-admin-toggle]');if(pin){const target=admins.find(x=>x.id===pin.dataset.adminPin);if(target)openPinReset(target);return;}
  if(tog){const target=admins.find(x=>x.id===tog.dataset.adminToggle);if(!target)return;if(!await confirmDialog('Alterar acesso',`${target.ativo?'Inativar':'Ativar'} ${target.nome}?`))return;try{await request('/usuarios',{method:'PATCH',body:{id:target.id,ativo:!target.ativo}});toast('Acesso atualizado.');renderRoute(state.route);}catch(err){toast(err.message,true);}}};
 $('#admin-new-form').onsubmit=async e=>{e.preventDefault();const f=e.target,body={...Object.fromEntries(new FormData(f))};try{await request('/usuarios',{method:'POST',body});toast('Administrador cadastrado.');f.reset();renderRoute(state.route);}catch(err){toast(err.message,true);}};
}
function openPinReset(person){
 if(!canManage())return;
 const dlg=$('#pin-dialog'),form=$('#pin-form');form.reset();form.elements.id.value=person.id;$('#pin-target').textContent=`Funcionário: ${person.nome} · Loja ${person.loja_id}`;$('#pin-error').hidden=true;
 $('#pin-cancel').onclick=()=>dlg.close();
 form.onsubmit=async e=>{e.preventDefault();const pin=form.elements.pin.value,confirmar=form.elements.confirmar.value;if(pin!==confirmar){$('#pin-error').textContent='Os PINs digitados são diferentes.';$('#pin-error').hidden=false;return;}
  if(!await confirmDialog('Redefinir PIN',`Redefinir o PIN de ${person.nome}? Todas as sessões existentes serão encerradas.`))return;
  const btn=form.querySelector('[type="submit"]');btn.disabled=true;
  try{await request('/usuarios',{method:'PATCH',body:{id:person.id,pin}});dlg.close();toast('PIN redefinido. Informe o novo código ao funcionário por canal privado.');renderRoute(state.route);}catch(err){$('#pin-error').textContent=err.message;$('#pin-error').hidden=false;}finally{btn.disabled=false;}
 };dlg.showModal();
}
async function usuarios(){
 if(!isAdmin())throw new Error('Funcionários podem ser gerenciados somente por administradores de loja.');
 const [resp,mapasAtivos]=await Promise.all([request('/usuarios'),getMaps()]);
 const usuarios=(resp.usuarios||[]).filter(u=>u.perfil==='funcionario');
 const ativos=usuarios.filter(u=>u.ativo);
 const counts=new Map();
 for(const m of mapasAtivos){if(m.tipo_mapa!=='funcionario')continue;
   const k=m.funcionario_id||`nome:${String(m.mapa_nome||'').toLowerCase()}`;
   counts.set(k,(counts.get(k)||0)+1);
 }
 const quantidadeUsuario=u=>(counts.get(u.id)||0)+(counts.get(`nome:${u.nome.toLowerCase()}`)||0);
 const semResponsavel=mapasAtivos.filter(x=>x.tipo_mapa==='funcionario'&&!x.funcionario_id&&x.mapa_nome==='Sem responsável').length;
 const opUsuario=u=>`<option value="${H(u.id)}">${H(u.nome)}${u.ativo?'':' (inativo)'}</option>`;
 $('#content').innerHTML=header('Funcionários','Edite nomes, transfira lançamentos de qualquer mês e organize as seções sem alterar mapas operacionais.',
 '<button class="primary" id="staff-move-open" type="button">Transferir lançamentos</button><button class="btn-outline" id="staff-sug-secoes" type="button" data-icon-keep-label>Sugestões sem responsável</button>')+
 `<section class="card card-pad"><div class="filter-row"><input id="staff-search" class="wide" placeholder="Buscar funcionário"><select id="staff-filter"><option value="">Todos</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option><option value="com">Com lançamentos</option><option value="sem">Sem lançamentos</option></select><button class="btn-outline" id="staff-print" type="button">Imprimir</button></div>
 <p id="staff-total" class="footer-hint"></p><div class="notice" style="margin-bottom:14px"><strong>Lançamentos sem responsável:</strong> ${semResponsavel}. Utilize <strong>Transferir lançamentos</strong> para atribuí-los a um novo funcionário.</div><div id="staff-list"></div></section>
 <section class="card card-pad secondary-card"><h2>Adicionar funcionário</h2><form id="user-form" class="form-grid"><label>Nome<input name="nome" maxlength="120" required></label><label>Matrícula (opcional)<input name="matricula" inputmode="numeric" pattern="[0-9]{1,20}" placeholder="0154575"></label><label>PIN inicial<input required type="password" name="pin" inputmode="numeric" pattern="[0-9]{6,12}" autocomplete="new-password"></label><div class="form-actions"><button class="primary">Cadastrar funcionário</button></div></form></section>
 <dialog id="staff-rename-dialog" class="dialog operational-dialog"><form id="staff-rename-form" class="dialog-inner"><h2>Editar nome do funcionário</h2><p class="footer-hint">Todos os lançamentos ativos do mapa acompanharão o novo nome, sem alterar os registros históricos de auditoria.</p><label>Novo nome<input name="nome" maxlength="120" minlength="2" required></label><p role="alert" id="staff-rename-error" class="error-note" hidden></p><div class="dialog-actions"><button class="btn-outline" type="button" data-close-staff>Cancelar</button><button class="primary" type="submit">Salvar nome</button></div></form></dialog>
 <dialog id="staff-delete-dialog" class="dialog operational-dialog"><form id="staff-delete-form" class="dialog-inner"><h2>Excluir funcionário</h2><p id="staff-delete-description" class="notice warn"></p><p class="footer-hint">A conta será desativada e o PIN deixará de funcionar. Nenhum lançamento será apagado. O histórico conservará o nome original.</p>
 <label>O que fazer com os lançamentos?<select name="modo" id="staff-delete-mode"><option value="flutuar">Deixar sem responsável (flutuando)</option><option value="transferir">Transferir todos para outro funcionário</option></select></label>
 <label id="staff-delete-destination-wrap" hidden>Funcionário de destino<select name="destino_id" id="staff-delete-destination"><option value="">Escolha um funcionário</option></select></label>
 <p id="staff-delete-error" role="alert" class="error-note" hidden></p><div class="dialog-actions"><button type="button" class="btn-outline" data-close-staff>Cancelar</button><button type="submit" class="btn-outline danger">Confirmar exclusão</button></div></form></dialog>
 <dialog id="staff-move-dialog" class="dialog operational-dialog staff-move-dialog"><div class="dialog-inner"><h2>Transferir lançamentos</h2><p class="footer-hint">O mês é opcional: deixe em branco para selecionar lançamentos de todos os meses. A seção e a escolha dos itens continuam disponíveis. Escolha um destino ou deixe sem responsável.</p>
 <div class="form-grid"><label>Origem<select id="staff-move-source"><option value="">Escolha um responsável</option>${usuarios.map(opUsuario).join('')}<option value="flutuando">Sem responsável (flutuando)</option></select></label>
 <label>Destino<select id="staff-move-target"><option value="">Escolha um destino</option>${ativos.map(opUsuario).join('')}<option value="flutuando">Sem responsável (flutuando)</option></select></label>
 <label>Mês do lançamento (opcional)<input type="month" id="staff-move-month" aria-describedby="staff-move-month-hint"><small id="staff-move-month-hint">Deixe vazio para considerar todos os meses.</small></label>
 <label>Seção<select id="staff-move-section"><option value="">Todas as seções</option></select></label><label>Grupo<select id="staff-move-group"><option value="">Todos os grupos</option></select></label></div>
 <div class="filter-row" style="margin-top:12px"><button class="btn-outline" id="staff-move-reload" type="button">Consultar lançamentos</button></div>
 <p id="staff-move-summary" class="footer-hint" role="status">Selecione a origem; o mês é opcional.</p>
 <label class="checkbox-label"><input id="staff-move-all" type="checkbox">Transferir <strong>todos</strong> os lançamentos filtrados por mês, seção ou grupo (mesmo os que não aparecem na prévia)</label>
 <div class="staff-move-items" id="staff-move-items"></div>
 <p id="staff-move-error" role="alert" class="error-note" hidden></p>
 <div class="dialog-actions"><button class="btn-outline" type="button" data-close-staff>Cancelar</button><button class="primary" id="staff-move-confirm" type="button">Transferir selecionados</button></div></div></dialog>`;
 const render=()=>{const q=$('#staff-search').value.toLowerCase().trim(),f=$('#staff-filter').value;
  const filtrados=usuarios.filter(u=>u.nome.toLowerCase().includes(q)&&(f==='ativo'?u.ativo:f==='inativo'?!u.ativo:f==='com'?quantidadeUsuario(u)>0:f==='sem'?quantidadeUsuario(u)===0:true));
  $('#staff-total').textContent=`${filtrados.length} funcionário(s) · ${usuarios.length} conta(s) cadastrada(s) nesta loja.`;
  $('#staff-list').innerHTML=table(['Funcionário','Matrícula','PIN inicial','Loja','Lançamentos','Situação','Celular próprio','Ações'],filtrados.map(u=>`<tr><td>${H(u.nome)}</td><td>${H(u.matricula||'—')}</td><td>${u.pin_inicial_pendente?'⚠️ Padrão':'Alterado / não identificado'}</td><td>${H(u.loja_id)}</td><td>${quantidadeUsuario(u)}</td><td>${pill(u.ativo?'Ativo':'Inativo',u.ativo?'green':'red')}</td><td>${H(u.celular_proprio?'Sim':'Não')}</td><td class="row-actions"><button class="action-link" data-staff-matricula="${H(u.id)}">Matrícula</button><button class="action-link" data-staff-rename="${H(u.id)}">Editar nome</button><button class="action-link" data-staff-move="${H(u.id)}">Transferir lançamentos</button><button class="action-link danger-text" data-staff-delete="${H(u.id)}">Excluir</button><button class="action-link" data-user="${H(u.id)}" data-flag="ativo">${u.ativo?'Inativar':'Ativar'}</button><button class="action-link" data-user="${H(u.id)}" data-flag="celular_proprio">${u.celular_proprio?'Bloquear':'Permitir'} celular</button><button class="action-link" data-pin="${H(u.id)}">Redefinir PIN</button></td></tr>`));};
 $('#staff-search').oninput=render;$('#staff-filter').onchange=render;render();
 $('#staff-print').onclick=()=>printableTable('#staff-list',()=>$('#staff-list').innerHTML);
 document.querySelectorAll('[data-close-staff]').forEach(x=>x.onclick=()=>x.closest('dialog').close());
 const renomearDlg=$('#staff-rename-dialog'),renomearForm=$('#staff-rename-form');let renameId='';
 function abrirRenomear(user){renameId=user.id;renomearForm.reset();renomearForm.elements.nome.value=user.nome;$('#staff-rename-error').hidden=true;renomearDlg.showModal();renomearForm.elements.nome.focus();}
 renomearForm.onsubmit=async e=>{e.preventDefault();const novo=renomearForm.elements.nome.value.trim(),btn=renomearForm.querySelector('[type="submit"]');btn.disabled=true;
  try{const r=await request('/usuarios',{method:'PATCH',body:{id:renameId,nome:novo}});renomearDlg.close();toast(`${r.quantidade??0} lançamento(s) atualizado(s) com o novo nome.`);await renderRoute('usuarios');}
  catch(err){$('#staff-rename-error').textContent=err.message;$('#staff-rename-error').hidden=false;}finally{btn.disabled=false;}
 };
 const excluirDlg=$('#staff-delete-dialog'),excluirForm=$('#staff-delete-form');let deleteId='';
 function abrirExcluir(user){deleteId=user.id;excluirForm.reset();$('#staff-delete-error').hidden=true;
  $('#staff-delete-description').textContent=`Excluir a conta ${user.nome}? Os ${quantidadeUsuario(user)} lançamento(s) ativos do seu mapa precisam de um destino.`;
  $('#staff-delete-destination').innerHTML='<option value="">Escolha um funcionário</option>'+ativos.filter(x=>x.id!==user.id).map(opUsuario).join('');
  $('#staff-delete-mode').onchange=()=>{const transf=$('#staff-delete-mode').value==='transferir';$('#staff-delete-destination-wrap').hidden=!transf;$('#staff-delete-destination').required=transf;};
  $('#staff-delete-mode').dispatchEvent(new Event('change'));excluirDlg.showModal();
 }
 excluirForm.onsubmit=async e=>{e.preventDefault();const modo=$('#staff-delete-mode').value,destino=$('#staff-delete-destination').value;
  if(modo==='transferir'&&!destino){$('#staff-delete-error').textContent='Selecione um funcionário ativo.';$('#staff-delete-error').hidden=false;return;}
  const resumo=modo==='flutuar'?'sem responsável':`para ${ativos.find(u=>u.id===destino)?.nome||'outro funcionário'}`;
  if(!await confirmDialog('Confirmar exclusão',`Desativar a conta e mover todos os seus lançamentos ${resumo}? Esta operação será auditada.`))return;
  const btn=excluirForm.querySelector('[type="submit"]');btn.disabled=true;
  try{const r=await request('/usuarios',{method:'DELETE',body:{id:deleteId,modo,destino_id:modo==='transferir'?destino:null}});excluirDlg.close();toast(`Funcionário excluído. ${r.quantidade??0} lançamento(s) preservados e movidos.`);await renderRoute('usuarios');}
  catch(err){$('#staff-delete-error').textContent=err.message;$('#staff-delete-error').hidden=false;}finally{btn.disabled=false;}
 };
 let todosOsItens=[];let selecionados=new Set();let cacheOrigem='';let cacheMes='';
 const moveDlg=$('#staff-move-dialog'),selectOrigem=$('#staff-move-source'),selectDestino=$('#staff-move-target'),selectMes=$('#staff-move-month'),selectSecao=$('#staff-move-section'),selectGrupo=$('#staff-move-group');
 function abrirMover(usuario=null){selectOrigem.value=usuario?.id||'';selectDestino.value='';selectMes.value='';selectSecao.innerHTML='<option value="">Todas as seções</option>';selectGrupo.innerHTML='<option value="">Todos os grupos</option>';
  $('#staff-move-all').checked=false;$('#staff-move-error').hidden=true;$('#staff-move-summary').textContent='Escolha a origem. Se desejar, filtre por mês ou seção.';$('#staff-move-items').innerHTML='';todosOsItens=[];selecionados.clear();cacheOrigem='';cacheMes='';moveDlg.showModal();if(usuario)void consultarItens();}
 async function consultarItens(){const origem=selectOrigem.value,mes=selectMes.value;
  if(!origem||(mes&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))){$('#staff-move-summary').textContent='Selecione uma origem e, se informado, um mês válido.';return;}
  const btn=$('#staff-move-reload');btn.disabled=true;$('#staff-move-summary').textContent='Consultando lançamentos…';$('#staff-move-error').hidden=true;
  try{const r=await request('/usuarios/lancamentos?origem='+encodeURIComponent(origem)+(mes?'&mes='+encodeURIComponent(mes):''));
   todosOsItens=r.registros||[];selecionados.clear();cacheOrigem=origem;cacheMes=mes;
   const grupoAnterior=selectGrupo.value;
   const grupos=[...new Set(todosOsItens.map(x=>x.grupo).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
   selectGrupo.innerHTML='<option value="">Todos os grupos</option>'+grupos.map(grupo=>`<option value="${H(grupo)}">${H(grupo)}</option>`).join('');
   if(grupos.includes(grupoAnterior))selectGrupo.value=grupoAnterior;
   const anterior=selectSecao.value;selectSecao.innerHTML='<option value="">Todas as seções</option>'+(r.secoes||[]).map(sec=>`<option value="${H(sec)}">${H(sec)}</option>`).join('');
   if([...selectSecao.options].some(o=>o.value===anterior))selectSecao.value=anterior;$('#staff-move-all').checked=false;desenharItens();
  }catch(err){todosOsItens=[];selecionados.clear();$('#staff-move-summary').textContent='Consulta indisponível.';$('#staff-move-error').textContent=err.message;$('#staff-move-error').hidden=false;}
  finally{btn.disabled=false;}
 }
 function itensFiltrados(){return todosOsItens.filter(x=>(!selectSecao.value||x.secao.toLowerCase().trim()===selectSecao.value.toLowerCase().trim())&&(!selectGrupo.value||x.grupo===selectGrupo.value));}
 function desenharItens(){const filtrados=itensFiltrados(),todos=$('#staff-move-all').checked;
  $('#staff-move-summary').textContent=`${filtrados.length} lançamento(s) · ${selecionados.size} selecionado(s) · ${cacheMes?'mês '+cacheMes:'todos os meses'}. ${filtrados.length>150?'Mostrando os primeiros 150; use “todos os filtrados” para incluir os demais.':''}`;
  $('#staff-move-items').innerHTML=filtrados.length?filtrados.slice(0,150).map(x=>`<label class="staff-move-item"><input type="checkbox" data-transfer-item="${H(x.id)}" ${selecionados.has(x.id)?'checked':''} ${todos?'disabled':''}><span><strong>${H(x.descricao||x.ean)}</strong><small>${H(x.secao||'Sem seção')} · EAN ${H(x.ean)} · Lote ${H(x.lote)} · Val. ${dataBR(x.validade)} · ${H(x.quantidade)} un.</small></span></label>`).join(''):empty('Nenhum lançamento encontrado para os filtros escolhidos.');
  $('#staff-move-confirm').textContent=todos?`Transferir todos (${filtrados.length})`:`Transferir selecionados (${selecionados.size})`;
 }
 $('#staff-move-items').onchange=e=>{const box=e.target.closest('[data-transfer-item]');if(!box)return;if(box.checked)selecionados.add(box.dataset.transferItem);else selecionados.delete(box.dataset.transferItem);desenharItens();};
 $('#staff-move-all').onchange=()=>{selecionados.clear();desenharItens();};
 selectSecao.onchange=()=>{selecionados.clear();$('#staff-move-all').checked=false;desenharItens();};
 selectGrupo.onchange=selectSecao.onchange;
 selectOrigem.onchange=()=>{cacheOrigem='';void consultarItens();};selectMes.onchange=()=>{cacheMes='';void consultarItens();};
 $('#staff-move-reload').onclick=consultarItens;
 $('#staff-move-open').onclick=()=>abrirMover();
 $('#staff-sug-secoes').onclick=()=>abrirAtribuicaoPorSecao('mapas');
 $('#staff-move-confirm').onclick=async()=>{
  const origem=selectOrigem.value,destino=selectDestino.value,mes=selectMes.value,secao=selectSecao.value,todos=$('#staff-move-all').checked;
  if(!origem||!destino||origem===destino){$('#staff-move-error').textContent='Escolha origem e destino diferentes.';$('#staff-move-error').hidden=false;return;}
  if(cacheOrigem!==origem||cacheMes!==mes){$('#staff-move-error').textContent='Atualize a consulta antes de transferir.';$('#staff-move-error').hidden=false;return;}
  const filtrados=itensFiltrados();const ids=filtrados.filter(x=>todos||selecionados.has(x.id)).map(x=>x.id);
  const todosNoServidor=todos&&!selectGrupo.value;
  if(!todosNoServidor&&ids.length>1000){toast('Selecione até 1000 itens por operação. Use o filtro de mês para dividir o grupo.',true);return;}
  if(!(todos?filtrados.length:ids.length)){$('#staff-move-error').textContent='Selecione pelo menos um produto ou todos os filtrados.';$('#staff-move-error').hidden=false;return;}
  const descricaoDestino=destino==='flutuando'?'Sem responsável':usuarios.find(u=>u.id===destino)?.nome;
  const total=todos?filtrados.length:ids.length;
  if(!await confirmDialog('Transferir lançamentos',`Transferir ${total} lançamento(s) de ${mes?'mês '+mes:'todos os meses'}, seção ${secao||'todas'}, grupo ${selectGrupo.value||'todos'}, para ${descricaoDestino}?`))return;
  const btn=$('#staff-move-confirm');btn.disabled=true;$('#staff-move-error').hidden=true;
  try{const r=await request('/usuarios/transferir',{method:'POST',body:{origem,destino,mes,secao,todos:todosNoServidor,ids:todosNoServidor?[]:ids}});
   moveDlg.close();toast(`${r.quantidade??0} lançamento(s) transferido(s).`);await renderRoute('usuarios');
  }catch(err){$('#staff-move-error').textContent=err.message;$('#staff-move-error').hidden=false;}
  finally{btn.disabled=false;}
 };
 $('#staff-list').onclick=async e=>{
  const matricula=e.target.closest('[data-staff-matricula]');if(matricula){const u=usuarios.find(v=>v.id===matricula.dataset.staffMatricula);if(!u)return;const valor=prompt(`Matrícula de ${u.nome} (deixe vazio para remover):`,u.matricula||'');if(valor===null)return;try{await request('/usuarios',{method:'PATCH',body:{id:u.id,matricula:valor}});toast('Matrícula atualizada.');renderRoute(state.route);}catch(err){toast(err.message,true);}return;}

  const rn=e.target.closest('[data-staff-rename]'),del=e.target.closest('[data-staff-delete]'),move=e.target.closest('[data-staff-move]');
  if(rn){const u=usuarios.find(x=>x.id===rn.dataset.staffRename);if(u)abrirRenomear(u);return;}
  if(del){const u=usuarios.find(x=>x.id===del.dataset.staffDelete);if(u)abrirExcluir(u);return;}
  if(move){const u=usuarios.find(x=>x.id===move.dataset.staffMove);if(u)abrirMover(u);return;}
  const pin=e.target.closest('[data-pin]');if(pin){const u=usuarios.find(x=>x.id===pin.dataset.pin);if(u)openPinReset(u);return;}
  const b=e.target.closest('[data-user]');if(!b)return;const u=usuarios.find(x=>x.id===b.dataset.user);if(!u)return;const flag=b.dataset.flag;
  if(!await confirmDialog('Alterar funcionário',`Confirmar alteração de ${flag==='ativo'?'situação':'autorização de celular'} de ${u.nome}?`))return;
  try{
   await request('/usuarios',{method:'PATCH',body:{id:u.id,[flag]:!u[flag]}});
   // Invalidar o cadastro local; o próximo seletor obterá a lista atualizada do servidor.
   state.staff=[];
   toast(flag==='ativo'?(u.ativo?'Funcionário inativado.':'Funcionário ativado e disponível nas listas.'):'Funcionário atualizado.');
   await renderRoute(state.route);
   if(flag==='ativo'&&!u.ativo){
     // O filtro 'Inativos' restaurado automaticamente escondia a conta recém-ativada.
     const filtro=$('#staff-filter');
     if(filtro){filtro.value='';filtro.dispatchEvent(new Event('change',{bubbles:true}));}
   }
  }catch(err){toast(err.message,true);}
 };
 $('#user-form').onsubmit=async e=>{e.preventDefault();const f=e.target;try{await request('/usuarios',{method:'POST',body:{...Object.fromEntries(new FormData(f)),perfil:'funcionario'}});toast('Funcionário cadastrado.');renderRoute(state.route);}catch(err){toast(err.message,true);}};
}
function diasVencimento(iso){const v=Date.parse(String(iso||'').slice(0,10)+'T12:00:00Z'),h=Date.parse(nowBrISO()+'T12:00:00Z');return Number.isFinite(v)?Math.round((v-h)/86400000):null;}
async function controleValidade(){
 const [rows,stock]=await Promise.all([getMaps(),request('/estoque').catch(()=>({registros:[]}))]);
 const nomesAtivosControle=await nomesMapasComFuncionariosAtivos(rows);
 const vivos=rows.filter(x=>Number(x.quantidade)>0),saldos=(stock.registros||[]).filter(x=>Number(x.quantidade)>0),emap=new Set(vivos.map(x=>x.ean));
 const falta=saldos.filter(x=>x.ean&&!emap.has(x.ean));
 const vencidos=vivos.filter(x=>statusVal(x.validade,x.secao)[0]==='Vencido');
 const em7=vivos.filter(x=>{const d=diasVencimento(x.validade);return d!=null&&d>=0&&d<=7;});
 const elegiveis=vivos.filter(x=>elegivelTentativaVenda(x.validade,nowBrISO()));
 let page=0,choice='todos',filtered=[];
 $('#content').innerHTML=header('Controle de Validade','Situação por produto, meses e seções. Os saldos Procfit sem mapa são mostrados separadamente.',
 '<button class="btn-outline" id="ctrl-update" type="button">Atualizar controle</button>')+
 `<div class="stat-grid"><div class="card stat"><small>Dentro da validade</small><strong>${vivos.length-vencidos.length}</strong></div><div class="card stat warn"><small>Vencem em 7 dias</small><strong>${em7.length}</strong></div><div class="card stat danger"><small>Vencidos</small><strong>${vencidos.length}</strong></div><div class="card stat"><small>Saldo sem mapa</small><strong>${falta.length}</strong></div><div class="card stat"><small>Tentativa de Venda (3–9 meses)</small><strong>${elegiveis.length}</strong></div></div>
 <section class="card card-pad"><h2>Controle de vencimentos</h2><div class="filter-row"><input id="ctrl-search" class="wide" placeholder="Produto, EAN, código ou lote"><select id="ctrl-status"><option value="todos">Todas as situações</option><option value="vencido">Vencidos</option><option value="a-vencer">A vencer</option><option value="vendavel">Dentro da validade</option><option value="sete">Vencem em 7 dias</option><option value="elegiveis">Elegíveis de 3 a 9 meses</option></select><select id="ctrl-page-size"><option>15</option><option>25</option><option>50</option></select><button class="btn-outline" id="ctrl-export" type="button">Exportar CSV</button><button class="btn-outline" id="ctrl-print" type="button">Imprimir</button></div><p class="footer-hint" id="ctrl-count"></p><div id="ctrl-list"></div><div class="pager"><button id="ctrl-prev" class="btn-outline">Anterior</button><span id="ctrl-pages"></span><button id="ctrl-next" class="btn-outline">Próxima</button></div></section>
 <section class="card card-pad"><div class="page-head subsection-head"><div><h2>Elegíveis a Tentativa de Venda / Prevenção</h2><p>Validade entre 3 e 9 meses de calendário a partir de hoje (inclusive).</p></div><div class="toolbar"><button class="btn-outline" id="tv-export" type="button">Exportar CSV</button><button class="btn-outline" id="tv-print" type="button">Imprimir</button></div></div><div class="filter-row"><select id="tv-owner"><option value="">Todos os funcionários / abas</option>${nomesAtivosControle.map(nome=>`<option value="${H(nome)}">${H(nome)}</option>`).join('')}</select><input id="tv-search" class="wide" placeholder="Buscar código, descrição, lote ou funcionário"><label>Por página <select id="tv-size"><option>15</option><option>25</option><option>50</option></select></label></div><p id="tv-count" class="footer-hint"></p><div id="tv-list"></div><div class="pager"><button id="tv-prev" type="button" class="btn-outline">Anterior</button><span id="tv-pages"></span><button id="tv-next" type="button" class="btn-outline">Próxima</button></div></section>
 <section class="card card-pad secondary-card"><h2>Saldo Procfit ainda não mapeado</h2><p>Itens com quantidade em estoque, mas sem correspondência no Mapa de Validade. Não são registros de vencimento.</p>${table(['EAN','Descrição','Código interno','Saldo Procfit'],falta.slice(0,200).map(x=>`<tr><td>${H(x.ean)}</td><td>${H(x.descricao)}</td><td>${H(x.codigo_interno)}</td><td>${H(x.quantidade)}</td></tr>`))}</section>`;
 const makeTable=data=>table(['Produto / EAN','Mapa','Lote','Validade','Dias restantes','Quantidade','Status'],data.map(r=>`<tr><td><strong>${H(r.descricao||r.ean)}</strong><span class="second">${H(r.ean)}</span></td><td>${H(r.mapa_nome)}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(diasVencimento(r.validade)??'—')}</td><td>${H(r.quantidade)}</td><td>${badgeValidade(r.validade,r.secao)}</td></tr>`));
 const render=()=>{const q=$('#ctrl-search').value.trim().toLowerCase(),st=$('#ctrl-status').value;
  filtered=vivos.filter(x=>(!q||[x.ean,x.descricao,x.lote,x.codigoInterno].join(' ').toLowerCase().includes(q))&&(st==='todos'||st==='vencido'&&statusVal(x.validade,x.secao)[0]==='Vencido'||st==='a-vencer'&&statusVal(x.validade,x.secao)[0]==='A vencer'||st==='vendavel'&&statusVal(x.validade,x.secao)[0]==='Vendável'||st==='sete'&&em7.includes(x)||st==='elegiveis'&&elegiveis.includes(x)));
  const sz=Number($('#ctrl-page-size').value),np=Math.max(1,Math.ceil(filtered.length/sz));page=Math.min(page,np-1);
  $('#ctrl-list').innerHTML=makeTable(filtered.slice(page*sz,(page+1)*sz));$('#ctrl-count').textContent=`${filtered.length} registros · ${filtered.reduce((n,x)=>n+Number(x.quantidade||0),0)} unidades`;
  $('#ctrl-pages').textContent=`Página ${page+1} de ${np}`;$('#ctrl-prev').disabled=page===0;$('#ctrl-next').disabled=page>=np-1;
 };
 $('#ctrl-search').oninput=()=>{page=0;render();};$('#ctrl-status').onchange=()=>{page=0;render();};$('#ctrl-page-size').onchange=()=>{page=0;render();};
 $('#ctrl-prev').onclick=()=>{page--;render();};$('#ctrl-next').onclick=()=>{page++;render();};
 $('#ctrl-export').onclick=()=>exportCsv('controle-validades-'+nowBrISO()+'.csv',['Mapa','EAN','Descricao','Lote','Validade','Quantidade','Dias','Status'],filtered.map(x=>[x.mapa_nome,x.ean,x.descricao,x.lote,x.validade,x.quantidade,diasVencimento(x.validade),statusVal(x.validade,x.secao)[0]]));
 const eligibleHeader=['Código/EAN','Descrição','Lote','Validade','Dias','Quantidade','Funcionário / Aba','Ações'];
 const tvTable=data=>table(eligibleHeader,data.map(r=>`<tr><td>${H(r.codigoInterno||r.ean)}</td><td>${H(r.descricao||'Sem descrição')}</td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(diasVencimento(r.validade))}</td><td>${H(r.quantidade)}</td><td>${H(r.mapa_nome)}</td><td>${isAdmin()?`<button type="button" class="action-link danger-text" data-tv-retirar="${H(r.id)}" title="Retirar da Loja (registrado no histórico)">Retirar da Loja</button>`:'—'}</td></tr>`));
 let tvPagina=0,tvFiltrados=[];
 const tvRender=()=>{
  const busca=$('#tv-search').value.toLocaleLowerCase('pt-BR').trim(),owner=$('#tv-owner').value;
  tvFiltrados=elegiveis.filter(r=>(!owner||r.mapa_nome===owner)&&(!busca||[r.ean,r.codigoInterno,r.descricao,r.lote,r.mapa_nome].join(' ').toLocaleLowerCase('pt-BR').includes(busca)));
  const size=Number($('#tv-size').value),pages=Math.max(1,Math.ceil(tvFiltrados.length/size));tvPagina=Math.min(tvPagina,pages-1);
  $('#tv-list').innerHTML=tvTable(tvFiltrados.slice(tvPagina*size,(tvPagina+1)*size));
  $('#tv-count').textContent=`${tvFiltrados.length} produtos elegíveis · ${tvFiltrados.reduce((n,r)=>n+Number(r.quantidade||0),0)} unidades`;
  $('#tv-pages').textContent=`Página ${tvPagina+1} de ${pages}`;$('#tv-prev').disabled=tvPagina===0;$('#tv-next').disabled=tvPagina>=pages-1;
 };
 $('#tv-search').oninput=$('#tv-owner').onchange=$('#tv-size').onchange=()=>{tvPagina=0;tvRender();};
 $('#tv-prev').onclick=()=>{tvPagina--;tvRender();};$('#tv-next').onclick=()=>{tvPagina++;tvRender();};
 $('#ctrl-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['ctrl-pages']);if(n>0){page=n-1;render();}},{once:true});
 $('#tv-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['tv-pages']);if(n>0){tvPagina=n-1;tvRender();}},{once:true});
 $('#tv-export').onclick=()=>exportCsv('tentativa-de-venda-'+nowBrISO()+'.csv',eligibleHeader.slice(0,7),tvFiltrados.map(r=>[r.codigoInterno||r.ean,r.descricao,r.lote,r.validade,diasVencimento(r.validade),r.quantidade,r.mapa_nome]));
 $('#tv-print').onclick=()=>printableTable('#tv-list',()=>tvTable(tvFiltrados));
 $('#tv-list').onclick=async e=>{
  const btn=e.target.closest('[data-tv-retirar]');if(!btn||!isAdmin())return;
  const reg=elegiveis.find(x=>x.id===btn.dataset.tvRetirar);if(!reg)return;
  if(!await confirmDialog('Retirar da Loja',`Remover ${reg.descricao||reg.ean} (lote ${reg.lote}) da lista de produtos da loja? O registro será preservado para auditoria.`))return;
  btn.disabled=true;
  try{await request('/mapas/retirar-loja',{method:'POST',body:{id:reg.id}});toast('Registro retirado da loja e auditado.');await renderRoute(state.route);}
  catch(err){toast(err.message,true);btn.disabled=false;}
 };
 tvRender();
 $('#ctrl-print').onclick=()=>printableTable('#ctrl-list',()=>makeTable(filtered));$('#ctrl-update').onclick=()=>renderRoute(state.route);render();
}
async function notificacoes(){
 const d=await request(isGeral()?'/notificacoes/dispositivos':urlWithLoja('/notificacoes/dispositivos'));
 const devices=d.dispositivos||[];
 const own=devices.filter(x=>x.usuario_id===state.user.id);
 const enabled=escolhaPush(state.user)==='sim';
 const isManager=canManage();
 $('#content').innerHTML=header('Notificações','Avisos de validade para todos os usuários que aceitarem receber.')+
 `<section class="card card-pad"><h2>Notificações neste aparelho</h2>
 <p class="footer-hint">Você escolhe receber ou não. Não é necessário marcar Celular próprio ou solicitar aprovação. Os avisos são enviados a cada 8 horas quando há vencimentos que precisam de atenção na loja.</p>
 <div class="form-actions"><button class="primary" id="push-ativar" type="button">${enabled?'Reativar notificações':'Permitir notificações'}</button><button class="btn-outline" id="push-desativar" type="button">Não receber neste aparelho</button><button class="btn-outline" id="push-atualizar" type="button">Atualizar lista</button><button class="btn-outline" id="push-diagnosticar" type="button">Diagnosticar OneSignal</button></div>
 <p class="footer-hint" id="push-status" role="status">Preferência neste aparelho: ${enabled?'Permitir':'Não receber ou ainda não definida'}.</p></section>`+
 (isManager?`<section class="card card-pad"><h2>Aparelhos inscritos</h2><p class="footer-hint">A assinatura é voluntária e individual. O administrador pode enviar um teste, mas não autoriza outros aparelhos.</p>
 <div class="table-wrap"><table><thead><tr><th>Usuário</th><th>Dispositivo</th><th>Estado</th><th>Ações</th></tr></thead><tbody>${devices.map(v=>`<tr><td>${H(v.funcionario)}</td><td>${H(v.nome_dispositivo||'Navegador')}</td><td>${v.ativo&&v.consentimento_em?pill('Recebendo','green'):pill('Desativado','amber')}</td><td>${v.ativo&&v.consentimento_em?`<button type="button" class="btn-outline" data-push-test="${H(v.id)}">Testar</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="4">Nenhum aparelho cadastrado nesta loja.</td></tr>'}</tbody></table></div></section>`:
 `<section class="card card-pad"><h2>Meus aparelhos</h2><p class="footer-hint">${own.length?own.map(v=>(v.ativo&&v.consentimento_em?'Recebendo':'Desativado')+' · '+H(v.nome_dispositivo)).join('<br>'):'Nenhum aparelho vinculado à sua conta.'}</p></section>`);
 $('#push-ativar').onclick=async()=>{
   const btn=$('#push-ativar'),status=$('#push-status');btn.disabled=true;status.textContent='Solicitando permissão ao navegador…';
   try{const r=await ativarPush(state.user,request);status.textContent=r.detalhe||'Notificações ativadas.';toast(status.textContent);}
   catch(e){status.textContent=e.message;toast(e.message,true);}finally{btn.disabled=false;}
 };
 $('#push-desativar').onclick=async()=>{const btn=$('#push-desativar');btn.disabled=true;try{await recusarPush(state.user,request);toast('Notificações desativadas neste aparelho.');await renderRoute('notificacoes');}catch(e){toast(e.message,true);btn.disabled=false;}};
 $('#push-atualizar').onclick=()=>renderRoute('notificacoes');
 $('#push-diagnosticar').onclick=async()=>{
   const btn=$('#push-diagnosticar'),status=$('#push-status');btn.disabled=true;status.textContent='Verificando Site URL e Service Worker…';
   try{const d=await diagnosticarPush();status.textContent=`Origem: ${d.origem} · HTTPS: ${d.https?'sim':'não'} · Permissão: ${d.navegador} · SDK: ${d.sdk} · Worker: ${d.worker} · Assinatura: ${d.assinatura} · Push: ${d.canalPush}. Se usar Brave, confira também os serviços de mensagens push nas configurações de privacidade.`;}
   catch(err){status.textContent='Diagnóstico indisponível: '+err.message;}
   finally{btn.disabled=false;}
 };
 document.querySelectorAll('[data-push-test]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;try{const r=await request('/notificacoes/teste',{method:'POST',body:{id:b.dataset.pushTest,...(isGeral()&&state.loja?{loja:state.loja}:{})}});toast(r.detalhe||'Mensagem aceita pelo OneSignal.');}catch(e){toast(e.message,true);}finally{b.disabled=false;}
 });
}

async function solicitarAprovacaoQueima(registro){
 const dlg=$('#queima-aprovar-dialog'),form=$('#queima-aprovar-form');if(!dlg||!form)return null;
 form.reset();$('#queima-aprovar-item').textContent=`Registro ${registro.registro_queima||'—'} · ${registro.descricao||registro.ean} · Lote ${registro.lote}`;
 return new Promise(resolve=>{let done=false;const finish=x=>{if(done)return;done=true;dlg.close();resolve(x);};
  form.onsubmit=e=>{e.preventDefault();const validade_gondola=form.elements.validade_gondola.value;
   const preco_gondola=Number(form.elements.preco_gondola.value);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(validade_gondola)||!Number.isFinite(preco_gondola)||preco_gondola<0)return toast('Confira validade e preço da gôndola.',true);
   finish({validade_gondola,preco_gondola});};
  dlg.oncancel=e=>{e.preventDefault();finish(null);};$('#queima-aprovar-cancel').onclick=()=>finish(null);
  dlg.showModal();form.elements.validade_gondola.focus();});
}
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
async function generic(pathname,title){
 const d=await request(urlWithLoja('/'+pathname)),rows=d.registros||[];
 if(pathname==='queima'){try{await staffList();}catch(error){console.warn('Nomes dos responsáveis indisponíveis:',error.message);}}
 const isQueima=pathname==='queima',isVenc=pathname==='vencidos',isAudit=pathname==='auditoria',isSinal=pathname==='sinalizacoes',isTrans=pathname==='transferencias';
 // Responsável da Queima: registro importado atribuído prevalece sobre o mapa de origem.
 // Inclui funcionários ativos (mesmo sem itens) e nomes históricos presentes na Queima.
 const responsavelQueima=(r)=>{
  if(r.aprovado_via_importacao===true&&r.sem_responsavel_importacao===true&&!r.responsavel_importacao_id)return '';
  if(r.responsavel_importacao_id){
   const funcionario=state.staff.find(u=>String(u.id)===String(r.responsavel_importacao_id));
   return funcionario?.nome||'';
  }
  const nome=String(r.origem_mapa||'').trim();
  return nome&&!['Estoque','Termolabil','Psicotropicos','Antibioticos','Transferencias'].includes(nome)?nome:'';
 };
 const nomesResponsaveisQueima=isQueima?[...new Set([
  ...state.staff.filter(u=>u.perfil==='funcionario'&&u.ativo===true).map(u=>u.nome),
  ...rows.map(responsavelQueima)
 ].map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')):[];

 let filtered=[],page=0;
 $('#content').innerHTML=header(title,isVenc?'Ocorrências registradas, independentes do filtro mensal do mapa.':'Histórico e operações por loja.',
 (isQueima?'<button class="primary" id="queima-import-open" type="button">Importar Queima ODS</button><button class="btn-outline" id="queima-conferir-mapas" type="button" data-icon-keep-label title="Conferir duplicidades entre Queima e Mapa de Validade">Conferir Queima × Mapas</button><button class="btn-outline" id="queima-recuperar-antigo" type="button" data-icon-keep-label title="Revisar lançamentos retirados na conferência antiga">Recuperar mapas antigos</button><button class="btn-outline" id="queima-relatorio-primeira-open" type="button" data-icon-keep-label>Primeira importação XLSX</button><button class="btn-outline" id="queima-relatorio-open" type="button" data-icon-keep-label>Conferir relatório XLSX</button><button class="btn-outline" id="queima-sug-open" type="button" data-icon-keep-label>Sugestões sem responsável</button>':'')+'<button class="btn-outline" id="gen-print" type="button">Imprimir</button><button class="btn-outline" id="gen-export" type="button">Exportar CSV</button>')+
 `<section class="card card-pad"><div class="filter-row"><input id="gen-search" class="wide" placeholder="Buscar produto, EAN, lote, usuário ou evento"><select id="gen-status"><option value="">Todas as situações</option>
 ${isQueima?'<option value="pendente">Pendente</option><option value="aprovado">Aprovado</option><option value="relancado">Relançado</option>':isSinal?'<option value="aberto">Em aberto</option><option value="resolvido">Resolvido</option><option value="negado">Negado</option>':''}</select>${isQueima?'<label class="queima-import-filter">Aprovação por importação <select id="gen-import-filter" aria-label="Filtrar aprovação via importação"><option value="">Todos os registros</option><option value="todos_importados">Todos aprovados via importação</option><option value="pendentes">Aprovados via importação · a verificar</option><option value="verificados">Importados já verificados</option></select></label><label>Responsável <select id="gen-owner-filter" aria-label="Filtrar responsável da Queima importada"><option value="">Todos</option><option value="sem">Sem responsável</option><option value="com">Com responsável</option><optgroup label="Funcionários">'+nomesResponsaveisQueima.map(nome=>'<option value="func:'+H(nome)+'">'+H(nome)+'</option>').join('')+'</optgroup></select></label>':''}<label>Desde <input id="gen-since" type="date"></label><label>Por página <select id="gen-size"><option>15</option><option>25</option><option>50</option></select></label><button class="btn-outline" id="gen-refresh" type="button">Atualizar</button></div><p id="gen-counter" class="footer-hint"></p><div id="gen-list"></div><div class="pager"><button id="gen-prev" class="btn-outline">Anterior</button><span id="gen-pages"></span><button id="gen-next" class="btn-outline">Próxima</button></div></section>`+
 (!isAudit?`<section class="card card-pad secondary-card"><h2>${isQueima?'Cadastrar produto na Queima':isSinal?'Registrar sinalização':isVenc?'Registrar retirada':'Registrar transferência'}</h2>
 <form id="generic-form" class="form-grid"><label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}" ${isVenc?'':'required'}></label>
 ${isVenc?'<label>Código interno (opcional)<input name="codigo_interno"></label><label class="full">Descrição original<input name="descricao_original"></label>':''}
 ${isSinal?'<label class="full">Motivo / observação<input name="observacao" required maxlength="600"></label>':`<label>Lote<input name="lote" maxlength="100"></label><label>Validade<input type="date" name="validade"></label><label>Quantidade<input type="number" min="1" value="1" name="quantidade" required></label>`}
 ${isTrans?`<label>Loja de origem<input name="loja_origem" inputmode="numeric" pattern="[0-9]{1,12}" required></label><label>Romaneio<input name="romaneio" maxlength="100" required></label><div class="notice full">Loja destino: ${H(state.user.loja)} (automática, não editável).</div>`:''}
 ${isQueima?'<label>Registro da Queima<input name="registro_queima" inputmode="numeric" pattern="[0-9]{1,20}" maxlength="20" placeholder="166240" required></label>':''}
 ${isVenc?'<label>Motivo<select name="motivo"><option value="vencido">Vencido</option><option value="danificado">Danificado</option></select></label>':''}
 <div class="form-actions"><button class="primary">Registrar</button></div></form></section>`:'');
 if(isQueima){
  $('#content').insertAdjacentHTML('beforeend',`<input type="file" id="queima-xls-file" accept=".ods,application/vnd.oasis.opendocument.spreadsheet" hidden>
  <dialog id="queima-import-dialog" class="dialog dialog-wide"><div class="dialog-inner"><h2>Importar Queima do Procfit</h2>
   <p id="queima-import-summary" role="status"></p><div id="queima-import-preview" class="queima-import-preview"></div>
   <div class="dialog-actions"><button type="button" id="queima-import-cancel" class="btn-outline">Cancelar</button>
   <button type="button" id="queima-import-confirm" class="primary">Registrar produtos válidos</button></div></div></dialog>
  <dialog id="queima-mapa-dialog" class="dialog dialog-wide" aria-labelledby="queima-mapa-titulo"><div class="dialog-inner">
   <h2 id="queima-mapa-titulo">Conferir Queima × Mapa de Validade</h2>
   <p class="footer-hint">O item fica no Queima e também no mapa escolhido, com o badge Queima sob a situação. A conferência apenas vincula os registros. Se houver vários mapas, você pode escolher qual manter e solicitar a exclusão dos demais. Nenhum lançamento é excluído sem sua confirmação.</p>
   <p id="queima-mapa-resumo" role="status"></p>
   <div class="queima-conferencia-toolbar"><button type="button" id="queima-mapa-marcar-todos" class="primary">Marcar todos como Queima (sem duplicados)</button><span id="queima-mapa-progress" role="status"></span></div>
   <div class="pager"><button type="button" class="btn-outline" id="queima-mapa-anterior">Anterior</button><span id="queima-mapa-paginacao"></span><button type="button" class="btn-outline" id="queima-mapa-proximo">Próxima</button></div>
   <div id="queima-mapa-lista" class="table-wrap" style="max-height:55vh;overflow:auto"></div>
   <div class="dialog-actions"><button type="button" id="queima-mapa-fechar" class="btn-outline">Fechar</button></div>
  </div></dialog>
  <dialog id="queima-recuperacao-dialog" class="dialog dialog-wide"><div class="dialog-inner">
   <h2>Recuperar conferências antigas</h2><p class="footer-hint">Somente alterações comprovadas pelo histórico podem ser restauradas. O Queima não será alterado. Nenhum registro será restaurado sem sua confirmação.</p>
   <p id="queima-recuperacao-resumo" role="status"></p><div id="queima-recuperacao-lista" class="table-wrap" style="max-height:55vh;overflow:auto"></div>
   <div class="dialog-actions"><button type="button" id="queima-recuperacao-fechar" class="btn-outline">Fechar</button></div>
  </div></dialog>
  <input type="file" id="queima-relatorio-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
  <dialog id="queima-relatorio-dialog" class="dialog dialog-wide" aria-labelledby="queima-relatorio-title"><div class="dialog-inner">
   <h2 id="queima-relatorio-title">Conferir aprovações no relatório Procfit</h2>
   <p class="footer-hint">Colunas: B Produto · H Validade · I Aprovado (S) · J Unidade · L Preço. Itens com N são ignorados.</p>
   <label class="formula-especial-field"><input type="checkbox" id="queima-relatorio-primeira"> <span><strong>Primeira importação:</strong> usar este relatório para cadastrar e aprovar todos os produtos elegíveis com S ainda ausentes da Queima. É possível marcar novamente para recuperar itens não importados anteriormente; os que já existem nunca são alterados.</span></label>
   <p class="notice" role="note"><strong>Todos os itens S ainda não lançados serão cadastrados e aprovados.</strong> Preço, quantidade e catálogo/EAN não são obrigatórios: dados ausentes ficam identificados para edição manual. <strong>Apenas produtos vencidos, que vencem hoje ou sem validade verificável não entram.</strong> Itens com N e produtos já cadastrados não são alterados. Nenhum lote, Registro, preço ou EAN será inventado.</p>
   <p class="footer-hint">A conferência é feita em lotes pequenos para evitar o tempo limite do Supabase. Reimportar o relatório não duplica produtos nem altera aprovados existentes.</p>
   <p id="queima-relatorio-resumo" role="status" aria-live="polite"></p>
   <div id="queima-relatorio-previa" class="queima-import-preview"></div>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-relatorio-cancelar">Fechar</button>
   <button type="button" class="primary" id="queima-relatorio-confirmar" disabled>Confirmar operação</button></div></div></dialog>
  <dialog id="queima-atribuir-dialog" class="dialog" aria-labelledby="queima-atribuir-title"><form id="queima-atribuir-form" class="dialog-inner">
   <h2 id="queima-atribuir-title">Atribuir responsável da Queima</h2><p id="queima-atribuir-item" class="footer-hint"></p>
   <p class="notice">A atribuição identifica o funcionário responsável pela conferência. O relatório não contém Lote; por isso nenhum lançamento de mapa será fabricado.</p>
   <label>Responsável<select name="responsavel_id" id="queima-atribuir-select"><option value="">Carregando funcionários…</option></select></label>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-atribuir-cancelar">Cancelar</button><button type="submit" class="primary">Salvar responsável</button></div></form></dialog>
  <dialog id="queima-sug-dialog" class="dialog dialog-wide" aria-labelledby="queima-sug-title"><div class="dialog-inner">
   <h2 id="queima-sug-title">Sugestões para produtos sem responsável</h2>
   <p class="footer-hint">Sugestões com base no mapa e na organização por grupo da loja. Nenhuma atribuição é feita sem sua confirmação. Não será criado lançamento fictício no mapa.</p>
   <label class="checkbox-label"><input type="checkbox" id="queima-sug-grupo"> Atribuir todos os itens sem responsável do mesmo grupo</label>
   <label class="queima-sug-seletor">Produto sem responsável<select id="queima-sug-produto" aria-label="Selecionar produto sem responsável"></select></label>
   <p id="queima-sug-contexto" class="footer-hint"></p>
   <div id="queima-sug-list" class="queima-sug-list" aria-live="polite">Selecione um produto.</div>
   <label class="queima-sug-seletor">Responsável para atribuição<select id="queima-sug-select" aria-label="Escolher responsável sugerido ou manualmente"><option value="">Selecione um funcionário</option></select></label>
   <div class="dialog-actions"><button type="button" id="queima-sug-cancelar" class="btn-outline">Fechar</button>
   <button type="button" id="queima-sug-confirmar" class="primary" disabled>Confirmar atribuição</button></div></div></dialog>
  <dialog id="queima-detalhes-dialog" class="dialog" aria-labelledby="queima-detalhes-title"><div class="dialog-inner">
   <h2 id="queima-detalhes-title">Detalhes do produto na Queima</h2><div id="queima-detalhes-conteudo"></div>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-detalhes-fechar">Fechar</button></div></div></dialog>
  <dialog id="queima-editar-dialog" class="dialog" aria-labelledby="queima-editar-title"><form id="queima-editar-form" class="dialog-inner">
   <h2 id="queima-editar-title">Editar Queima aprovada</h2><p id="queima-editar-item"></p>
   <div class="form-grid"><label>Quantidade<input name="quantidade" type="number" min="0" max="999999" step="1" required></label>
   <label>Validade do Produto<input name="validade" type="date" required></label>
   <label>Validade da Gôndola<input name="validade_gondola" type="date" required></label>
   <label>Preço da Gôndola (R$)<input name="preco_gondola" type="number" min="0" max="9999999999.99" step="0.01"></label></div>
   <p class="footer-hint">As validades são independentes. Para produtos importados sem preço, deixe o valor em branco até poder informá-lo.</p>
   <div class="dialog-actions"><button type="button" class="btn-outline" id="queima-editar-cancelar">Cancelar</button>
   <button type="submit" class="primary">Salvar correção</button></div></form></dialog>
  <dialog id="queima-aprovar-dialog" class="dialog"><form id="queima-aprovar-form" class="dialog-inner">
   <h2>Aprovar produto na Queima</h2><p id="queima-aprovar-item"></p>
   <div class="form-grid"><label>Validade da Gôndola<input type="date" name="validade_gondola" required></label>
   <label>Preço da Gôndola (R$)<input type="number" name="preco_gondola" min="0" max="9999999999.99" step="0.01" required></label></div>
   <div class="dialog-actions"><button id="queima-aprovar-cancel" type="button" class="btn-outline">Cancelar</button>
   <button type="submit" class="primary">Aprovar com dados da Gôndola</button></div></form></dialog>`);
 }
 $('#gen-list')?.classList.toggle('queima-table-compacta',isQueima);
 const cols=isAudit?['Data / hora','Usuário','Evento','Descrição']:isQueima?['Data','Produto','Descrição','Registro Procfit','Responsável','Validade','Gôndola','Preço','Qtd.','Situação','Ações']:isVenc?['Data','EAN','Descrição','Lote','Validade','Quantidade','Motivo']:isTrans?['Data','EAN','Descrição','Lote','Validade','Quantidade','Loja origem','Loja destino','Romaneio']:['Data','EAN','Descrição','Observação','Situação','Ações'];
 const td=(v)=>`<td>${H(v??'—')}</td>`;
 const renderTable=data=>table(cols,data.map(r=>{
  const ean=r.ean_resolvido||r.ean||(r.codigo_interno?'Cod. '+r.codigo_interno:'EAN não informado'),desc=r.descricao||r.descricao_original||r.produto_relatorio||'Sem descrição cadastrada';
  if(isAudit){const obj=r.dados&&typeof r.dados==='object'?r.dados:{},orig=r.usuarios?.nome||obj.autor_original||obj.nome_usuario||null;
   return `<tr><td>${dtBR(r.criado_em)}</td><td>${H(orig||'Usuário não identificado')}</td><td>${H(r.acao)}</td><td>${H(obj.descricao||[obj.mapa,obj.ean,obj.lote,obj.destino].filter(Boolean).join(' · ')||'Evento registrado')}</td></tr>`;
  }
  if(isQueima){
    const lastMonth=mesBrasil(r.criado_em)!==nowBrISO().slice(0,7),pendente=r.estado==='pendente';
    const primary=pendente?(lastMonth?`<button class="action-link" data-relaunch="${H(r.id)}">Relançar</button>`:`<button class="action-link" data-approve="${H(r.id)}">Aprovar</button>`):`<button type="button" class="action-link" disabled title="Registro não pode ser aprovado novamente">${r.estado==='aprovado'?'Aprovado':'Relançado'}</button>`;
    const editar=r.estado==='aprovado'?` <button type="button" class="action-link" data-edit-burn="${H(r.id)}">Editar</button>`:'';
    const importado=r.aprovado_via_importacao===true;
    const aguardaVerificacao=importado&&r.importacao_verificada_em==null&&r.estado==='aprovado';
    const marcador=aguardaVerificacao?' <span class="pill amber" title="Aprovado pelo relatório Procfit; aguardando conferência manual">Aprovado via importação</span>':'';
    const precoPendente=importado&&r.estado==='aprovado'&&r.preco_gondola==null?' <span class="pill amber" title="Preço ausente no relatório. Preencha pelo botão Editar">Preço pendente</span>':'';
    const verificar=aguardaVerificacao?` <button type="button" class="action-link" data-verify-burn="${H(r.id)}" title="Marcar aprovação importada como conferida sem desfazer a aprovação">Verificado</button>`:'';
    const semResponsavel=r.aprovado_via_importacao===true&&r.estado==='aprovado'&&r.sem_responsavel_importacao===true;
    const nomeResponsavel=responsavelQueima(r)||(semResponsavel?'Sem responsável':(r.responsavel_importacao_id?'Funcionário atribuído':(r.origem_mapa||'—')));
    const badgeResponsavel=semResponsavel?'<span class="pill amber">Sem responsável</span>':H(nomeResponsavel);
    const atribuir=importado&&r.estado==='aprovado'?` <button type="button" class="action-link" data-assign-burn="${H(r.id)}">${semResponsavel?'Atribuir responsável':'Alterar responsável'}</button>`:'';
    const sugestoes=semResponsavel?` <button type="button" class="action-link" data-suggest-burn="${H(r.id)}">Ver sugestões</button>`:'';
    const apagar=` <button type="button" class="action-link danger-text" data-delete-burn="${H(r.id)}">Excluir</button>`;
    const detalhe=` <button type="button" class="action-link" data-details-burn="${H(r.id)}">Ver detalhes</button>`;
    const ações=`<details class="queima-actions-menu"><summary title="Abrir ações deste produto" aria-label="Abrir ações deste produto">⋯</summary><div class="queima-actions-dropdown">${detalhe}${primary}${verificar}${atribuir}${sugestoes}${editar}${apagar}</div></details>`;
    const celula=(valor,adicional='')=>`<span class="queima-cell-text" title="${H(String(valor??'—'))}" ${adicional}>${H(valor??'—')}</span>`;
    const estado=`<span class="pill ${r.estado==='aprovado'?'green':pendente?'amber':''}" title="${H(r.estado)}" aria-label="${H(r.estado)}">${r.estado==='aprovado'?'✓':r.estado==='pendente'?'PEND':'RELAN'}</span>${aguardaVerificacao?'<span class="pill amber" title="Aprovado via importação" aria-label="Aprovado via importação">IMP</span>':''}${precoPendente?'<span class="pill amber" title="Preço pendente" aria-label="Preço pendente">R$?</span>':''}`;
    const dataCompleta=dtBR(r.criado_em);
    const dataCurta=dataBR(String(r.criado_em||'').slice(0,10)).slice(0,5);
    return `<tr><td title="${H(dataCompleta)}">${celula(dataCurta)}</td><td>${celula(ean)}</td><td>${celula(desc)}</td><td>${celula(r.registro_queima||'—')}</td><td>${semResponsavel?'<span class="queima-owner-unassigned" title="Sem responsável">Sem responsável</span>':celula(nomeResponsavel)}</td><td>${celula(dataBR(r.validade))}</td><td>${celula(dataBR(r.validade_gondola))}</td><td>${celula(r.preco_gondola==null?'—':Number(r.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}))}</td><td>${celula(r.quantidade_pendente?'Pendente':r.quantidade)}</td><td><div class="queima-status-inline" title="${H([r.estado,aguardaVerificacao?'Aprovado via importação':'',precoPendente?'Preço pendente':''].filter(Boolean).join(' · '))}">${estado}</div></td><td class="row-actions">${ações}</td></tr>`;
  }
  if(isVenc)return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.lote)}<td>${dataBR(r.validade)}</td>${td(r.quantidade)}${td(r.motivo)}</tr>`;
  if(isTrans)return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.lote)}<td>${dataBR(r.validade)}</td>${td(r.quantidade)}${td(r.loja_origem)}${td(r.loja_destino)}${td(r.romaneio)}</tr>`;
  return `<tr><td>${dtBR(r.criado_em)}</td>${td(ean)}${td(desc)}${td(r.observacao)}<td>${pill(r.situacao||'aberto',r.situacao==='resolvido'?'green':r.situacao==='negado'?'red':'amber')}</td><td>${!r.situacao||r.situacao==='aberto'?`<button class="action-link" data-sinal="${H(r.id)}" data-status="resolvido">Resolver</button> <button class="action-link" data-sinal="${H(r.id)}" data-status="negado">Negar</button>`:'—'}</td></tr>`;
 }));
 let abrirSugestoesQueima=null;
 if(isQueima){
  const dlg=$('#queima-sug-dialog'),produtosSelect=$('#queima-sug-produto'),pessoasSelect=$('#queima-sug-select'),lista=$('#queima-sug-list'),salvar=$('#queima-sug-confirmar');
  const semTitular=rows.filter(x=>x.aprovado_via_importacao===true&&x.estado==='aprovado'&&x.sem_responsavel_importacao===true);
  const botaoGeral=$('#queima-sug-open');

  botaoGeral.textContent=`Sugestões sem responsável (${semTitular.length})`;
  const identificar=x=>`${x.descricao||x.ean_resolvido||x.ean||'Produto'} · ${dataBR(x.validade)} · Registro ${x.registro_queima||'—'}`;
  produtosSelect.innerHTML=semTitular.map(x=>`<option value="${H(x.id)}">${H(identificar(x))}</option>`).join('');
  $('#queima-sug-cancelar').onclick=()=>dlg.close();
  const agrupar=$('#queima-sug-grupo');
  let carregamento=0;
  async function carregarSugestoes(id){
   const versao=++carregamento,produto=semTitular.find(x=>x.id===id);
   if(!produto)return;
   produtosSelect.value=id;
   agrupar.checked=false;agrupar.disabled=!produto.grupo;
   $('#queima-sug-contexto').textContent=identificar(produto);
   lista.textContent='Consultando mapas e organização por grupo…';
   pessoasSelect.innerHTML='<option value="">Aguarde a consulta…</option>';
   salvar.disabled=true;
   try{
    const dados=await request(urlWithLoja('/queima/sugestoes?id='+encodeURIComponent(id)),{retries:0,timeout:50000});
    if(versao!==carregamento||!dlg.open)return;
    pessoasSelect.innerHTML='<option value="">Selecione um funcionário</option>'+(dados.funcionarios||[]).map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    salvar.disabled=true;
    const contexto=[dados.grupo?`Grupo: ${dados.grupo}`:'Grupo não identificado',dados.secao?`Seção: ${dados.secao}`:''].filter(Boolean).join(' · ');
    $('#queima-sug-contexto').textContent=identificar(produto)+' · '+contexto;
    const sugestoes=dados.sugestoes||[];
    const avisoAmostra=dados.consulta_parcial?`<p class="notice warn">${H(dados.aviso)}</p>`:'';
    lista.innerHTML=avisoAmostra+(sugestoes.length?sugestoes.map((s,i)=>`<div class="queima-sug-card">
     <div class="queima-sug-card-top"><strong>${i+1}. ${H(s.nome)}</strong><span class="pill ${s.mesmaValidade?'green':s.grupoOrganizado?'amber':''}">${H(s.nivel)}</span></div>
     <ul>${(s.evidencias||[]).map(t=>`<li>${H(t)}</li>`).join('')}</ul>
     <button type="button" class="btn-outline" data-escolher-sugestao="${H(s.id)}">Escolher funcionário</button>
    </div>`).join(''):'<div class="notice">Não há evidências suficientes nos mapas ou na organização por grupo. Você ainda pode escolher manualmente um funcionário da loja.</div>');
   }catch(err){if(versao!==carregamento||!dlg.open)return;
    // A recomendação pode falhar sem impedir atribuição manual: RPC do banco
    // continua validando perfil ativo e loja do funcionário escolhido.
    const ativos=await staffList().then(equipe=>equipe.filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)).catch(()=>[]);
    if(versao!==carregamento||!dlg.open)return;
    pessoasSelect.innerHTML='<option value="">Selecione um funcionário</option>'+ativos.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    lista.innerHTML=`<p class="notice warn">Sugestões indisponíveis (${H(err.message)}). ${ativos.length?'A atribuição manual continua disponível.':'Recarregue a equipe para fazer a atribuição manual.'}</p>`;
    salvar.disabled=true;
   }
  }
  produtosSelect.onchange=()=>{void carregarSugestoes(produtosSelect.value);};
  pessoasSelect.onchange=()=>{salvar.disabled=!pessoasSelect.value;};
  lista.onclick=e=>{
   const escolher=e.target.closest('[data-escolher-sugestao]');if(!escolher)return;
   if([...pessoasSelect.options].some(o=>o.value===escolher.dataset.escolherSugestao)){
    pessoasSelect.value=escolher.dataset.escolherSugestao;salvar.disabled=false;
    pessoasSelect.focus();
   }
  };
  salvar.onclick=async()=>{
   const id=produtosSelect.value,responsavel_id=pessoasSelect.value;
   if(!semTitular.some(x=>x.id===id)||!responsavel_id||![...pessoasSelect.options].some(o=>o.value===responsavel_id))return;
   const pessoa=pessoasSelect.selectedOptions[0]?.textContent||'funcionário';
   const produto=semTitular.find(x=>x.id===id);
   if(agrupar.checked&&produto.grupo){
    const ids=semTitular.filter(x=>x.grupo===produto.grupo).map(x=>x.id);
    if(!await confirmDialog('Confirmar atribuição em lote',`Atribuir ${ids.length} item(ns) do grupo ${produto.grupo} a ${pessoa}?`))return;
    salvar.disabled=true;
    try{
     const r=await request('/queima',{method:'PATCH',body:{acao:'atribuir_importacao_lote',ids,responsavel_id}});
     dlg.close();toast(`${r.quantidade} item(ns) atribuídos.`);await renderRoute(state.route);
    }catch(err){toast('Não foi possível atribuir: '+err.message,true);salvar.disabled=false;}
    return;
   }
   if(!await confirmDialog('Confirmar atribuição',`Atribuir ${pessoa} ao produto ${semTitular.find(x=>x.id===id)?.descricao||id}? Esta ação não altera a aprovação nem cria mapa.`))return;
   salvar.disabled=true;
   try{await request('/queima',{method:'PATCH',body:{id,acao:'atribuir_importacao',responsavel_id}});
    dlg.close();toast('Responsável atribuído. A aprovação e o registro da Queima foram preservados.');await renderRoute(state.route);
   }catch(err){toast('Não foi possível atribuir: '+err.message,true);salvar.disabled=false;}
  };
  abrirSugestoesQueima=async(id)=>{
   if(!semTitular.length)return toast('Não há produtos aprovados sem responsável para conferir.',true);
   dlg.showModal();await carregarSugestoes(semTitular.some(x=>x.id===id)?id:semTitular[0].id);
  };
  botaoGeral.onclick=()=>abrirAtribuicaoPorSecao('queima');
 }
 const apply=()=>{const q=$('#gen-search').value.toLowerCase(),status=$('#gen-status').value,from=$('#gen-since').value,importFiltro=isQueima?$('#gen-import-filter').value:'',filtroResponsavel=isQueima?$('#gen-owner-filter').value:'';
  filtered=rows.filter(x=>[x.ean,x.ean_resolvido,x.descricao,x.descricao_original,x.lote,x.acao,x.observacao,JSON.stringify(x.dados||{}),x.romaneio].join(' ').toLowerCase().includes(q)&&(!status||String(x.estado||x.situacao)==status)&&(!from||String(x.criado_em||'').slice(0,10)>=from)&&(!importFiltro||(importFiltro==='todos_importados'?x.estado==='aprovado'&&x.aprovado_via_importacao===true:importFiltro==='pendentes'?x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!x.importacao_verificada_em:x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!!x.importacao_verificada_em))&&(!filtroResponsavel||(filtroResponsavel==='sem'?!responsavelQueima(x):filtroResponsavel==='com'?!!responsavelQueima(x):filtroResponsavel.startsWith('func:')?responsavelQueima(x)===filtroResponsavel.slice(5):true)));
  page=0;draw();};
 const draw=()=>{const sz=Number($('#gen-size').value),np=Math.max(1,Math.ceil(filtered.length/sz));page=Math.max(0,Math.min(np-1,page));$('#gen-list').innerHTML=renderTable(filtered.slice(page*sz,(page+1)*sz));$('#gen-counter').textContent=`${filtered.length} registro(s)`+(isQueima?` · ${rows.filter(x=>x.estado==='aprovado'&&x.aprovado_via_importacao===true&&!x.importacao_verificada_em).length} aprovação(ões) importada(s) aguardando verificação · ${rows.filter(x=>x.estado==='aprovado'&&x.aprovado_via_importacao===true&&x.sem_responsavel_importacao===true).length} sem responsável`:``);$('#gen-pages').textContent=`Página ${page+1} de ${np}`;$('#gen-prev').disabled=page===0;$('#gen-next').disabled=page>=np-1;};
 for(const id of ['gen-search','gen-status','gen-since',...(isQueima?['gen-import-filter','gen-owner-filter']:[])])$('#'+id).addEventListener('input',apply);$('#gen-size').onchange=apply;$('#gen-prev').onclick=()=>{page--;draw();};$('#gen-next').onclick=()=>{page++;draw();};
 $('#gen-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['gen-pages']);if(n>0){page=n-1;draw();}},{once:true});
 $('#gen-refresh').onclick=()=>renderRoute(state.route);$('#gen-print').onclick=()=>printableTable('#gen-list',()=>renderTable(filtered));
 const camposExportacao=isQueima?['Registro','Data','EAN','Descrição','Responsável','Lote','Validade','Validade da Gôndola','Preço da Gôndola','Quantidade','Motivo','Situação']:cols;
 $('#gen-export').onclick=()=>exportCsv(`${pathname}-${nowBrISO()}.csv`,camposExportacao,filtered.map(x=>camposExportacao.map(k=>{
  const match={'Registro':x.registro_queima,'Data':x.criado_em,'Data / hora':x.criado_em,'Usuário':x.usuarios?.nome||x.dados?.autor_original||'Não identificado','Evento':x.acao,'Descrição':x.descricao||x.descricao_original||x.dados?.descricao,'Responsável':x.sem_responsavel_importacao?'Sem responsável':(state.staff.find(u=>u.id===x.responsavel_importacao_id)?.nome||x.origem_mapa||''),'EAN':x.ean_resolvido||x.ean||(x.codigo_interno?'Cod. '+x.codigo_interno:''),'Lote':x.lote,'Validade':x.validade,'Validade da Gôndola':x.validade_gondola,'Preço da Gôndola':x.preco_gondola,'Quantidade':x.quantidade,'Motivo':x.motivo,'Situação':x.estado||x.situacao,'Observação':x.observacao,'Loja origem':x.loja_origem,'Loja destino':x.loja_destino,'Romaneio':x.romaneio};return match[k]||'';
 })));
 $('#gen-list').onclick=async e=>{
  const appr=e.target.closest('[data-approve]'),rel=e.target.closest('[data-relaunch]'),sin=e.target.closest('[data-sinal]'),del=e.target.closest('[data-delete-burn]'),edit=e.target.closest('[data-edit-burn]'),verify=e.target.closest('[data-verify-burn]'),assign=e.target.closest('[data-assign-burn]'),detalhes=e.target.closest('[data-details-burn]'),sug=e.target.closest('[data-suggest-burn]');
  if(!appr&&!rel&&!sin&&!del&&!edit&&!verify&&!assign&&!sug&&!detalhes)return;
  const id=appr?.dataset.approve||rel?.dataset.relaunch||sin?.dataset.sinal||del?.dataset.deleteBurn||edit?.dataset.editBurn||verify?.dataset.verifyBurn||assign?.dataset.assignBurn||sug?.dataset.suggestBurn||detalhes?.dataset.detailsBurn,old=rows.find(x=>x.id===id);if(!old)return;
  if(sug){if(abrirSugestoesQueima)await abrirSugestoesQueima(id);return;}
  if(detalhes){
    const dlg=$('#queima-detalhes-dialog'),alvo=$('#queima-detalhes-conteudo');
    const campos=[['Produto',old.descricao||old.descricao_original||old.produto_relatorio],['EAN',old.ean_resolvido||old.ean],
     ['Código interno',old.codigo_interno],['Registro',old.registro_queima],['Lote',old.lote],
     ['Data do lançamento',dtBR(old.criado_em)],['Validade',dataBR(old.validade)],
     ['Validade da gôndola',dataBR(old.validade_gondola)],['Preço da gôndola',old.preco_gondola==null?'Não informado':Number(old.preco_gondola).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})],
     ['Quantidade',old.quantidade_pendente?'Conferir: '+old.quantidade:old.quantidade],['Motivo',old.motivo],['Situação',old.estado],
     ['Responsável',state.staff.find(x=>x.id===old.responsavel_importacao_id)?.nome||'Sem responsável']];
    alvo.innerHTML='<dl class="queima-detalhes-campos">'+campos.map(([nome,valor])=>`<div><dt>${H(nome)}</dt><dd>${H(valor??'—')}</dd></div>`).join('')+'</dl>';
    $('#queima-detalhes-fechar').onclick=()=>dlg.close();dlg.showModal();return;
  }
  if(assign){
    if(old.estado!=='aprovado'||old.aprovado_via_importacao!==true)
      return toast('Esta ação só está disponível para aprovações via importação.',true);
    const dlg=$('#queima-atribuir-dialog'),form=$('#queima-atribuir-form'),sel=$('#queima-atribuir-select');
    let pessoas;
    try{pessoas=(await staffList()).filter(u=>u.perfil==='funcionario'&&u.ativo===true&&!u.excluido_em)
      .sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));}
    catch(err){return toast('Não foi possível carregar funcionários: '+err.message,true);}
    sel.innerHTML='<option value="">Sem responsável</option>'+pessoas.map(u=>`<option value="${H(u.id)}">${H(u.nome)}</option>`).join('');
    sel.value=old.responsavel_importacao_id||'';
    $('#queima-atribuir-item').textContent=`${old.descricao||old.ean} · Validade ${dataBR(old.validade)} · Registro ${old.registro_queima||'não informado'}`;
    $('#queima-atribuir-cancelar').onclick=()=>dlg.close();
    form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity())return;
      const responsavel_id=sel.value,btn=form.querySelector('[type="submit"]');btn.disabled=true;
      try{await request('/queima',{method:'PATCH',body:{id,acao:'atribuir_importacao',responsavel_id}});
        dlg.close();toast(responsavel_id?'Responsável atribuído à Queima.':'Item mantido Sem responsável.');await renderRoute(state.route);
      }catch(err){toast(err.message,true);}finally{btn.disabled=false;}
    };
    dlg.showModal();return;
  }
  if(verify){
    if(old.estado!=='aprovado'||old.aprovado_via_importacao!==true||old.importacao_verificada_em)
      return toast('Este item não está aguardando verificação de importação.',true);
    if(!await confirmDialog('Conferir aprovação importada',`Marcar a aprovação de ${old.descricao||old.ean} como verificada? O marcador será retirado, mas a aprovação e a origem do relatório serão preservadas.`))return;
    verify.disabled=true;
    try{await request('/queima',{method:'PATCH',body:{id,acao:'verificar_importacao'}});
      toast('Importação verificada. Marcador retirado; o registro permanece aprovado.');await renderRoute(state.route);
    }catch(error){toast(error.message,true);verify.disabled=false;}
    return;
  }
  if(edit){
    if(old.estado!=='aprovado')return toast('Somente itens aprovados podem ser editados.',true);
    const dlg=$('#queima-editar-dialog'),form=$('#queima-editar-form');form.reset();
    $('#queima-editar-item').textContent=`${old.descricao||old.ean} · Registro ${old.registro_queima||'não informado'} · Lote ${old.lote||'não informado'}`;
    form.elements.quantidade.min=old.aprovado_via_importacao&&old.quantidade_pendente?'0':'1';
    form.elements.quantidade.value=old.quantidade;
    form.elements.validade.value=String(old.validade||'').slice(0,10);
    form.elements.validade_gondola.value=String(old.validade_gondola||'').slice(0,10);
    form.elements.preco_gondola.value=old.preco_gondola??'';
    $('#queima-editar-cancelar').onclick=()=>dlg.close();
    form.onsubmit=async evt=>{evt.preventDefault();if(!form.reportValidity())return;const btn=form.querySelector('[type=submit]');btn.disabled=true;
      try{const dados={id,acao:'editar_aprovado',quantidade:Number(form.elements.quantidade.value),
       validade:form.elements.validade.value,validade_gondola:form.elements.validade_gondola.value,
       preco_gondola:form.elements.preco_gondola.value.trim()===''?null:Number(form.elements.preco_gondola.value)};
       await request('/queima',{method:'PATCH',body:dados});dlg.close();toast('Produto aprovado corrigido e auditado.');await renderRoute(state.route);
      }catch(error){toast(error.message,true);}finally{btn.disabled=false;}
    };dlg.showModal();return;
  }
  const action=appr?'aprovar':rel?'relançar':del?'excluir':'alterar sinalização para '+sin.dataset.status;
  const detalhe=del?'O item será retirado da lista, inclusive se aprovado, e a exclusão ficará registrada na auditoria. O relatório não o recriará automaticamente.':`Deseja ${action} este registro?`;
  if(!await confirmDialog('Confirmar operação',detalhe))return;
  try{if(appr){const dados=await solicitarAprovacaoQueima(old);if(!dados)return;await request('/queima',{method:'PATCH',body:{id,estado:'aprovado',...dados}});}
   else if(rel)await request('/queima/relancar',{method:'POST',body:{id}});
   else if(del)await request('/queima',{method:'DELETE',body:{id}});
   else await request('/sinalizacoes',{method:'PATCH',body:{id,situacao:sin.dataset.status}});
   toast('Operação registrada.');renderRoute(state.route);
  }catch(err){toast(err.message,true);}
 };
 const form=$('#generic-form');if(form)form.onsubmit=async e=>{e.preventDefault();const btn=form.querySelector('[type="submit"]'),body=Object.fromEntries(new FormData(form));
  for(const key of Object.keys(body))if(body[key]==='')delete body[key];if(body.quantidade)body.quantidade=Number(body.quantidade);if(isTrans){body.requestId=form.dataset.requestId||newId();form.dataset.requestId=body.requestId;}if(isQueima){body.motivo='4';body.estado='pendente';if(prazoInsuficienteParaQueima(body.validade,nowBrISO()))return toast('Queima exige validade de pelo menos 7 dias a partir de hoje.',true);}
  if(isVenc&&!body.ean&&!body.codigo_interno)return toast('Informe EAN ou código interno.',true);
  btn.disabled=true;try{await request('/'+pathname,{method:'POST',body});toast('Registro incluído.');if(isTrans)delete form.dataset.requestId;renderRoute(state.route);}catch(err){toast(err.message,true);}finally{btn.disabled=false;}
 };
 if(isQueima){
   const input=$('#queima-relatorio-file'),dlg=$('#queima-relatorio-dialog'),confirm=$('#queima-relatorio-confirmar');
   const primeira=$('#queima-relatorio-primeira');
   const resumo=$('#queima-relatorio-resumo'),previa=$('#queima-relatorio-previa');
   let relatorio=null,versao=0;
   $('#queima-relatorio-primeira-open').onclick=()=>{primeira.checked=true;confirm.textContent='Cadastrar novos';input.click();};
   $('#queima-relatorio-open').onclick=()=>{primeira.checked=false;confirm.textContent='Aprovar existentes';input.click();};
   $('#queima-relatorio-cancelar').onclick=()=>dlg.close();
   const opcoes=()=>({primeira_carga:primeira.checked,corrigir_aprovados:!primeira.checked});
   const enviarLote=(itens,simular,modo=opcoes())=>request('/queima/conciliar-relatorio',{
    method:'POST',body:{itens,...modo,simular},timeout:65000,retries:0});
   let previaConfirmada=false,emExecucao=false;
   const mostrarResumo=(dados)=>{
    const c=dados.contagem||{};
    const apenasConferir=!primeira.checked;
    resumo.textContent=apenasConferir
      ?`Conferir relatório (sem cadastrar): ${relatorio.resumo.total} linhas · ${c.aprovar_existente||0} aprovação(ões) pendente(s) localizada(s) · ${c.ja_aprovado||0} já aprovados · ${c.sem_correspondencia||0} não encontrados · ${c.ambiguo||0} ambíguos · ${c.sem_preco||0} sem preço para aprovação. Produtos desconhecidos nunca serão cadastrados.`
      :`Primeira importação: ${relatorio.resumo.total} linhas · ${c.cadastrar_e_aprovar||0} novos aptos · ${c.ja_existente||0} existentes ignorados · ${c.ja_excluido||0} excluídos · ${c.vencido||0} vencidos.`;
    previa.innerHTML=`<p>${apenasConferir?'Apenas aprovações de produtos já cadastrados':'Somente novos produtos'}. Até 100 exemplos:</p><div class="table-wrap"><table><thead><tr><th>Linha XLSX</th><th>Código</th><th>Validade</th><th>Ação</th></tr></thead><tbody>${(dados.amostras||[]).map(x=>`<tr><td>${H(x.linha)}</td><td>${H(x.codigo_interno)}</td><td>${dataBR(x.validade)}</td><td>${H(String(x.acao||'').replaceAll('_',' '))}</td></tr>`).join('')}</tbody></table></div>`;
   };
   const conferir=async()=>{
     if(!relatorio||emExecucao)return;
     const v=++versao;previaConfirmada=false;confirm.disabled=true;
     resumo.textContent=primeira.checked?'Comparando produtos novos com a Queima…':'Identificando itens pendentes já existentes para aprovação…';
     try{
      const dados=await executarQueimaEmLotes(relatorio.itens,
       (lote)=>enviarLote(lote,true),{
       simular:true,progresso:({indice,total,executado,reduzido,tamanho})=>{
        if(v===versao)resumo.textContent=reduzido?`Tempo limite no lote ${indice}: dividindo ${tamanho} itens em partes menores, sem gravar nada…`:`Prévia sem gravação: ${executado?'Concluído':'Analisando'} lote ${indice} de ${total}…`;
       }});
      if(v!==versao)return;
      mostrarResumo(dados);previaConfirmada=true;
      confirm.disabled=!Number(primeira.checked?dados.contagem?.cadastrar_e_aprovar: dados.contagem?.aprovar_existente || 0);
     }catch(error){
      if(v!==versao)return;
      confirm.disabled=true;
      resumo.textContent=`Não foi possível concluir a prévia: ${error.message}. Lote(s) analisado(s): ${error.lotesConcluidos||0} de ${error.totalLotes||'?'}. Nenhum lançamento foi alterado; o botão de confirmação permanece bloqueado.`;
      previa.textContent='Erro da prévia. A mensagem inclui o código do Supabase quando disponível. É seguro tentar a conferência novamente.';
      toast('Conferência não concluída. Confira o erro informado no modal.',true);
     }
   };
   primeira.onchange=()=>{if(relatorio&&!emExecucao&&dlg.open)void conferir();};
   input.onchange=async()=>{const file=input.files?.[0];input.value='';if(!file)return;
     confirm.disabled=true;previaConfirmada=false;resumo.textContent='Lendo relatório XLSX…';
     try{relatorio=await lerRelatorioQueimaXlsx(file,{loja:state.loja});
       if(relatorio.itens.length>50000)throw Error('O relatório ultrapassa 50 mil linhas S.');
       if(!relatorio.itens.length)throw Error('Não há itens S válidos neste arquivo.');
       dlg.showModal();await conferir();
     }catch(error){relatorio=null;toast('Falha ao ler relatório: '+error.message,true);resumo.textContent=error.message;}
   };
   $('#queima-relatorio-cancelar').onclick=()=>{
    // Fechar durante uma confirmação não reverte lotes já aplicados.
    if(emExecucao)return toast('A importação está em andamento. Aguarde a conclusão dos lotes.',true);
    ++versao;dlg.close();
   };
   dlg.oncancel=e=>{if(emExecucao){e.preventDefault();toast('A importação está em andamento. Aguarde a conclusão dos lotes.',true);}else ++versao;};
   confirm.onclick=async()=>{
    if(!relatorio||!previaConfirmada||emExecucao)return;
    confirm.disabled=true;
    if(!await confirmDialog(primeira.checked?'Primeira importação':'Conferir aprovações existentes',
      primeira.checked?'Cadastrar somente produtos novos do relatório?':'Aprovar somente itens pendentes já existentes na Queima, com S no relatório, sem cadastrar nenhum novo produto?')){
       confirm.disabled=false;return;
    }
    emExecucao=true;primeira.disabled=true;
    const modoConfirmado=opcoes();
    try{
      const dados=await executarQueimaEmLotes(relatorio.itens,
       lote=>enviarLote(lote,false,modoConfirmado),{
       simular:false,progresso:({indice,total,executado,reduzido,tamanho})=>{
        resumo.textContent=reduzido?`Tempo limite no lote ${indice}: dividindo ${tamanho} itens.`:`${primeira.checked?'Cadastrando novos':'Conferindo aprovações'}: lote ${indice} de ${total}.`;
       }});
      const c=dados.contagem||{};
      dlg.close();previaConfirmada=false;
      toast(primeira.checked?`Primeira importação concluída: ${c.cadastrar_e_aprovar||0} novos cadastrados.`:`Conferência concluída: ${c.aprovar_existente||0} aprovados, ${c.sem_correspondencia||0} não localizados. Nenhum novo cadastro.`);
      await renderRoute(state.route);
    }catch(error){
      previaConfirmada=false;
      resumo.textContent=`A importação parou no lote ${(error.lotesConcluidos||0)+1} de ${error.totalLotes||'?'}. ${error.message} ${error.lotesConcluidos?'Os lotes anteriores foram confirmados. ':''}Reimporte o mesmo relatório para continuar sem duplicar. Registros existentes não terão quantidade alterada.`;
      toast('Importação interrompida. Confira a situação no modal.',true);
    }finally{emExecucao=false;primeira.disabled=false;confirm.disabled=true;}
   };
 }
 if(isQueima){
   const checkBtn=$('#queima-conferir-mapas'),modal=$('#queima-mapa-dialog');
   let conferenciaRegistro='',conferenciaPagina=1,conferenciaItens=[],conferenciaGrupos=[],conferenciaExecutando=false;
   const tamanhoConferencia=20;
   const renderConferencia=()=>{
    const resumo=$('#queima-mapa-resumo'),lista=$('#queima-mapa-lista');
    const totalPaginas=Math.max(1,Math.ceil(conferenciaGrupos.length/tamanhoConferencia));
    conferenciaPagina=Math.min(totalPaginas,Math.max(1,conferenciaPagina));
    const inicio=(conferenciaPagina-1)*tamanhoConferencia;
    const visiveis=conferenciaGrupos.slice(inicio,inicio+tamanhoConferencia).flat();
    const unicos=conferenciaGrupos.filter(g=>g.length===1&&g[0].tipo_mapa==='funcionario'&&!g[0].aba_protegida);
    const duplicados=conferenciaGrupos.filter(g=>g.length>1).length;
    resumo.textContent=(conferenciaRegistro?'Registro Procfit '+conferenciaRegistro+' · ':'')+`${conferenciaGrupos.length} pendente(s), ${duplicados} duplicado(s), ${unicos.length} marcação(ões) individual(is) disponível(is). Os concluídos saem desta lista; o Queima e as quantidades do mapa permanecem intactos.`;
    $('#queima-mapa-paginacao').textContent=`Página ${conferenciaPagina} de ${totalPaginas} · ${conferenciaGrupos.length} produto(s)`;
    $('#queima-mapa-anterior').disabled=conferenciaExecutando||conferenciaPagina<=1;
    $('#queima-mapa-proximo').disabled=conferenciaExecutando||conferenciaPagina>=totalPaginas;
    $('#queima-mapa-marcar-todos').disabled=conferenciaExecutando||!unicos.length||conferenciaItens.length>=1500;
    lista.innerHTML=visiveis.length?`<table><thead><tr><th>Produto / descrição</th><th>Lote / validade</th><th>Queima</th><th>Mapa / responsável</th><th>Qtd. mapa</th><th>Ação</th></tr></thead><tbody>${visiveis.map(r=>{
      const multiplos=conferenciaGrupos.find(g=>g[0].queima_id===r.queima_id)?.length>1;
      const acao=r.tipo_mapa==='funcionario'&&!r.aba_protegida?`<button type="button" class="btn-outline" data-queima-vincular="${H(r.queima_id)}" data-mapa-id="${H(r.mapa_id)}" data-excluir-outros="${multiplos?'1':'0'}" title="${multiplos?'Manter este mapa e arquivar os outros':'Marcar produto como Queima'}">${multiplos?'Manter este mapa / excluir outros':'Marcar como Queima'}</button>`:`<span class="footer-hint">${H(r.aba_protegida?'Aba especial protegida':'Revisar manualmente')}</span>`;
      return `<tr><td><strong>${H(r.descricao||'Descrição indisponível')}</strong><span class="second">${H(r.codigo_interno||r.ean||'—')}</span></td><td>${H(r.lote)}<span class="second">${H(dataBR(r.validade))}</span></td><td>${H(r.quantidade_queima)}<span class="second">Registro ${H(r.registro_queima||'—')}</span></td><td>${H(r.mapa_nome||'—')}</td><td>${H(r.quantidade_mapa)}</td><td>${acao}</td></tr>`;
     }).join('')}</tbody></table>`:'<p>Não há itens pendentes. Os registros já marcados foram removidos da conferência.</p>';
   };
   const mostrarConferencia=async(registro=conferenciaRegistro,{reiniciar=false}={})=>{
    conferenciaRegistro=registro;
    if(reiniciar)conferenciaPagina=1;
    const resumo=$('#queima-mapa-resumo'),lista=$('#queima-mapa-lista');
    resumo.textContent='Conferindo itens '+(registro?'do Registro Procfit '+registro:'do Queima')+'…';lista.innerHTML='';
    if(!modal.open)modal.showModal();
    try{
     const caminho='/queima/conferir-mapas'+(registro?'?registro='+encodeURIComponent(registro):'');
     const resposta=await request(caminho,{timeout:120000,retries:0});
     const dados=resposta.resultado||{};conferenciaItens=dados.itens||[];
     const grupos=new Map();
     for(const r of conferenciaItens){if(!grupos.has(r.queima_id))grupos.set(r.queima_id,[]);grupos.get(r.queima_id).push(r);}
     // Mesmo que um item já esteja vinculado, uma duplicidade ainda exige revisão;
     // somente correspondências únicas vinculadas saem da fila.
     conferenciaGrupos=[...grupos.values()].filter(g=>g.length>1||g[0].lancamento_id!==g[0].mapa_id);
     if(dados.total>conferenciaItens.length)$('#queima-mapa-progress').textContent='A consulta atingiu o limite de resultados; use o filtro por Registro Procfit para processar com segurança.';
     else $('#queima-mapa-progress').textContent='';
     renderConferencia();
    }catch(err){resumo.textContent='Falha na conferência: '+err.message;}
   };
   checkBtn.onclick=()=>mostrarConferencia('',{reiniciar:true});
   checkBtn.addEventListener('conferir-registro-xls',e=>mostrarConferencia(e.detail?.registro||'',{reiniciar:true}));
   $('#queima-mapa-fechar').onclick=()=>{if(!conferenciaExecutando)modal.close();};
   $('#queima-mapa-anterior').onclick=()=>{conferenciaPagina--;renderConferencia();};
   $('#queima-mapa-proximo').onclick=()=>{conferenciaPagina++;renderConferencia();};
   $('#queima-mapa-marcar-todos').onclick=async()=>{
    if(conferenciaExecutando||conferenciaItens.length>=1500)return;
    const elegiveis=conferenciaGrupos.filter(g=>g.length===1&&g[0].tipo_mapa==='funcionario'&&!g[0].aba_protegida).map(g=>g[0]);
    if(!elegiveis.length)return;
    if(!await confirmDialog('Marcar todos como Queima',`Confirmar ${elegiveis.length} produto(s) com correspondência única? Nenhum mapa será excluído e nenhuma quantidade será descontada. Os duplicados continuarão aguardando escolha manual.`))return;
    conferenciaExecutando=true;renderConferencia();let ok=0;const falhas=[];
    try{
     for(const r of elegiveis){
      $('#queima-mapa-progress').textContent=`Marcando ${ok+falhas.length+1} de ${elegiveis.length}…`;
      try{await request('/queima/conferir-mapas',{method:'POST',body:{queima_id:r.queima_id,mapa_id:r.mapa_id,excluir_outros:false,confirmacao:true},timeout:120000,retries:0});ok++;}
      catch(err){falhas.push(`${r.descricao||r.codigo_interno||r.ean}: ${err.message}`);}
     }
    }finally{
     conferenciaExecutando=false;
     await mostrarConferencia(conferenciaRegistro);
     $('#queima-mapa-progress').textContent=`${ok} marcado(s). ${falhas.length} falha(s).`+(falhas.length?' '+falhas.slice(0,3).join(' | '):'');
    }
   };
   $('#queima-mapa-lista').onclick=async e=>{
    const botao=e.target.closest('[data-queima-vincular]');if(!botao||conferenciaExecutando)return;
    const excluir=botao.dataset.excluirOutros==='1';
    const mensagem=excluir?'Manter este lançamento no mapa escolhido e marcar Queima? Os OUTROS mapas do mesmo produto, lote e validade serão arquivados (exclusão lógica). O mapa escolhido e a quantidade dele não serão alterados.':'Manter o produto no Queima e também no mapa escolhido, sem descontar quantidades? Será acrescentada apenas a indicação Queima.';
    if(!await confirmDialog(excluir?'Escolher mapa e excluir duplicidades':'Marcar produto como no Queima',mensagem))return;
    botao.disabled=true;
    try{
     await request('/queima/conferir-mapas',{method:'POST',body:{queima_id:botao.dataset.queimaVincular,mapa_id:botao.dataset.mapaId,excluir_outros:excluir,confirmacao:true}});
     toast(excluir?'Mapa escolhido mantido e demais correspondências arquivadas.':'Vínculo confirmado sem alterar quantidades.');
     await mostrarConferencia(conferenciaRegistro);
    }catch(err){toast('Não foi possível confirmar: '+err.message,true);botao.disabled=false;}
   };
   const recuperarDialog=$('#queima-recuperacao-dialog');
   const mostrarRecuperacao=async()=>{
    const resumo=$('#queima-recuperacao-resumo'),lista=$('#queima-recuperacao-lista');
    if(!recuperarDialog.open)recuperarDialog.showModal();
    resumo.textContent='Verificando histórico de correções antigas…';lista.innerHTML='';
    try{
     const resposta=await request('/queima/recuperar-conferencia-antiga',{timeout:120000,retries:0});
     const itens=resposta.resultado?.itens||[];
     resumo.textContent=`${itens.length} lançamento(s) encontrado(s) no histórico. Apenas registros sem alterações posteriores podem ser restaurados.`;
     lista.innerHTML=itens.length?`<table><thead><tr><th>Mapa</th><th>EAN / lote</th><th>Validade</th><th>Quantidade atual</th><th>Quantidade a recuperar</th><th>Ação</th></tr></thead><tbody>${itens.map(r=>`<tr><td>${H(r.mapa_nome||'—')}</td><td>${H(r.ean||'—')} · ${H(r.lote||'—')}</td><td>${H(dataBR(r.validade))}</td><td>${H(r.quantidade_atual??'—')}</td><td>${H(r.quantidade_movida??'—')}</td><td>${r.pode_recuperar?`<button type="button" class="btn-outline" data-restaurar-antigo="${H(r.auditoria_id)}">Revisar e restaurar</button>`:'<span class="footer-hint">Bloqueado: registro alterado ou sem evidência suficiente</span>'}</td></tr>`).join('')}</tbody></table>`:'<p>Não foram encontradas correções antigas elegíveis para análise.</p>';
    }catch(err){resumo.textContent='Falha na consulta histórica: '+err.message;}
   };
   $('#queima-recuperar-antigo').onclick=mostrarRecuperacao;
   $('#queima-recuperacao-fechar').onclick=()=>recuperarDialog.close();
   $('#queima-recuperacao-lista').onclick=async e=>{
    const botao=e.target.closest('[data-restaurar-antigo]');if(!botao)return;
    const id=Number(botao.dataset.restaurarAntigo);
    if(!await confirmDialog('Restaurar lançamento retirado',`Restaurar somente a quantidade descontada pela conferência antiga deste registro? O produto continuará no Queima e a operação será registrada no histórico.`))return;
    botao.disabled=true;
    try{await request('/queima/recuperar-conferencia-antiga',{method:'POST',body:{auditoria_id:id,confirmacao:true},timeout:120000});toast('Quantidade do mapa restaurada sem alterar o Queima.');await mostrarRecuperacao();}
    catch(err){toast('Recuperação não permitida: '+err.message,true);botao.disabled=false;}
   };
   const file=$('#queima-xls-file'),dlg=$('#queima-import-dialog'),confirm=$('#queima-import-confirm');let preparado=null;
   $('#queima-import-open').onclick=()=>file.click();
   $('#queima-import-cancel').onclick=()=>dlg.close();
   file.onchange=async()=>{const selected=file.files?.[0];file.value='';if(!selected)return;
    try{
      const dados=await lerArquivoQueimaOds(selected),hoje=nowBrISO();
      const limite=limiteMinimoQueima(hoje);
      const vencidos=dados.itens.filter(r=>r.validade<hoje);
      const prazoInsuficiente=dados.itens.filter(r=>r.validade>=hoje&&prazoInsuficienteParaQueima(r.validade,hoje));
      const validos=dados.itens.filter(r=>!prazoInsuficienteParaQueima(r.validade,hoje));
      if(dados.itens.length>3000)throw new Error('Arquivo com mais de 3000 linhas. Divida o relatório.');
      preparado=dados;
      $('#queima-import-summary').textContent=`Registro ${dados.registro} · ${dados.itens.length} linha(s) · ${validos.length} apta(s) (validade mínima ${dataBR(limite)}) · ${vencidos.length} vencida(s) · ${prazoInsuficiente.length} com menos de 7 dias, todas ignoradas. Motivo 4. A aprovação e os dados da gôndola ficam para depois.`;
      const primeiras=dados.itens.slice(0,40);
      $('#queima-import-preview').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Linha</th><th>Produto</th><th>Descrição</th><th>Lote</th><th>Validade</th><th>Qtd.</th><th>Situação</th></tr></thead><tbody>${primeiras.map(x=>`<tr><td>${x.linha}</td><td>${H(x.codigo_interno||x.ean)}</td><td>${H(x.descricao)}</td><td>${H(x.lote)}</td><td>${dataBR(x.validade)}</td><td>${x.quantidade}</td><td>${x.validade<hoje?pill('Vencido · ignorar','red'):prazoInsuficienteParaQueima(x.validade,hoje)?pill('Menos de 7 dias · ignorar','red'):pill('Validar no catálogo','green')}</td></tr>`).join('')}</tbody></table></div>${dados.itens.length>40?`<p>Exibindo 40 de ${dados.itens.length} linhas. A importação considerará todas as linhas.</p>`:''}`;
      confirm.disabled=!validos.length;dlg.showModal();
    }catch(err){preparado=null;toast('Não foi possível ler o ODS: '+err.message,true);}
   };
   confirm.onclick=async()=>{if(!preparado)return;confirm.disabled=true;
    try{const {registro,itens}=preparado;const res=await request('/queima/importar-xls',{method:'POST',body:{registro,itens},timeout:120000,retries:0});
      const r=res.resultado||{};dlg.close();preparado=null;
      toast(`Registro ${registro}: ${r.importados||0} lançado(s); ${r.ignorados_vencidos||0} vencido(s), ${r.ignorados_prazo_insuficiente||0} com menos de 7 dias, ${r.ignorados_duplicados||0} já importado(s), ${r.ignorados_sem_catalogo||0} sem catálogo, ${r.ignorados_formula_especial||0} Fórmula(s) Especial(is), ${r.ignorados_abas_especiais||0} de abas especiais e ${r.ignorados_invalidos||0} inválidos ignorados.`);
      await renderRoute(state.route);
      // Conferência automática SOMENTE do registro importado; não movimenta nem exclui mapas.
      const conferir=$('#queima-conferir-mapas');
      if(conferir)conferir.dispatchEvent(new CustomEvent('conferir-registro-xls',{detail:{registro}}));
    }catch(err){toast('Falha na importação: '+err.message,true);$('#queima-import-summary').textContent='Importação não confirmada: '+err.message+' Confira o Registro antes de repetir.';}
    finally{confirm.disabled=false;}
   };
 }
 apply();
}
async function transferenciasPainel(){
 if(!isAdmin())throw new Error('Somente o Administrador de Loja acessa Transferências.');
 const response=await request('/transferencias');const registros=response.registros||[];
 let page=0,filtered=[];
 $('#content').innerHTML=header('Transferências','Transferências recebidas pela sua loja; todos os movimentos são auditados.',
 '<button class="primary" id="transfer-new" type="button">Registrar Transferência</button><button class="btn-outline" id="transfer-print" type="button">Imprimir</button><button class="btn-outline" id="transfer-csv" type="button">Exportar CSV</button>')+
 `<section class="card card-pad"><div class="filter-row"><input class="wide" id="transfer-search" placeholder="EAN, descrição, lote, romaneio ou origem"><label>Por página <select id="transfer-size"><option>15</option><option>25</option><option>50</option></select></label><button type="button" id="transfer-refresh" class="btn-outline">Atualizar</button></div><p id="transfer-count" class="footer-hint"></p><div id="transfer-list"></div><div class="pager"><button type="button" id="transfer-prev" class="btn-outline">Anterior</button><span id="transfer-pages"></span><button type="button" id="transfer-next" class="btn-outline">Próxima</button></div></section>
 <dialog id="transfer-dialog" class="dialog operational-dialog"><form id="transfer-form" class="dialog-inner"><h2 id="transfer-title">Registrar Transferência</h2><p class="footer-hint">A loja de destino é definida pela sua sessão e não pode ser modificada.</p><div class="form-grid">
 <label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}" maxlength="14" required></label><label>Lote<input name="lote" maxlength="100" required></label>
 <label>Validade<input name="validade" type="date" required></label><label>Quantidade<input name="quantidade" type="number" min="1" max="999999" step="1" required></label>
 <label>Loja de origem<input name="loja_origem" pattern="[0-9]{1,12}" inputmode="numeric" maxlength="12" required></label><label>Romaneio<input name="romaneio" maxlength="100" required></label>
 <div class="notice full">Loja de destino: ${H(state.user.loja)} (automaticamente)</div></div>
 <div class="dialog-actions"><button type="button" id="transfer-cancel" class="btn-outline">Cancelar</button><button type="submit" class="primary" id="transfer-save">Salvar Transferência</button></div><p id="transfer-error" role="alert" class="error-note" hidden></p></form></dialog>`;
 const form=$('#transfer-form'),dlg=$('#transfer-dialog');let editId='',requestId='';
 const renderRows=records=>table(['Data','Produto / EAN','Lote','Validade','Qtd.','Origem','Destino','Romaneio','Ações'],records.map(r=>`<tr><td>${dtBR(r.criado_em)}</td><td><strong>${H(r.descricao||'Sem descrição')}</strong><span class="second">${H(r.ean_resolvido||r.ean)}</span></td><td>${H(r.lote)}</td><td>${dataBR(r.validade)}</td><td>${H(r.quantidade)}</td><td>${H(r.loja_origem)}</td><td>${H(r.loja_destino)}</td><td>${H(r.romaneio)}</td><td class="row-actions"><button type="button" class="action-link" data-transfer-edit="${H(r.id)}">Editar</button><button type="button" class="action-link danger-text" data-transfer-delete="${H(r.id)}">Excluir</button></td></tr>`));
 const draw=()=>{const size=Number($('#transfer-size').value),total=Math.max(1,Math.ceil(filtered.length/size));page=Math.min(page,total-1);$('#transfer-list').innerHTML=renderRows(filtered.slice(page*size,(page+1)*size));$('#transfer-count').textContent=`${filtered.length} transferência(s)`;$('#transfer-pages').textContent=`Página ${page+1} de ${total}`;$('#transfer-prev').disabled=page===0;$('#transfer-next').disabled=page===total-1;};
 const apply=()=>{const q=$('#transfer-search').value.toLowerCase().trim();filtered=registros.filter(r=>[r.ean,r.ean_resolvido,r.descricao,r.lote,r.loja_origem,r.romaneio].join(' ').toLowerCase().includes(q));page=0;draw();};
 const abrir=registro=>{form.reset();editId=registro?.id||'';requestId=editId?'':newId();$('#transfer-title').textContent=editId?'Editar Transferência':'Registrar Transferência';$('#transfer-error').hidden=true;
  if(registro)for(const key of ['ean','lote','validade','quantidade','loja_origem','romaneio'])form.elements[key].value=key==='validade'?String(registro[key]||'').slice(0,10):registro[key]??'';
  dlg.showModal();form.elements.ean.focus();};
 $('#transfer-new').onclick=()=>abrir(null);$('#transfer-cancel').onclick=()=>dlg.close();$('#transfer-refresh').onclick=()=>renderRoute(state.route);
 $('#transfer-search').oninput=apply;$('#transfer-size').onchange=apply;$('#transfer-prev').onclick=()=>{page--;draw();};$('#transfer-next').onclick=()=>{page++;draw();};
 $('#transfer-list').addEventListener('rv:filtros-restaurados',e=>{const n=Number(e.detail?.paginas?.['transfer-pages']);if(n>0){page=n-1;draw();}},{once:true});
 $('#transfer-print').onclick=()=>printableTable('#transfer-list',()=>renderRows(filtered));
 $('#transfer-csv').onclick=()=>exportCsv('transferencias-'+nowBrISO()+'.csv',['Data','EAN','Descrição','Lote','Validade','Quantidade','Origem','Destino','Romaneio'],filtered.map(r=>[r.criado_em,r.ean,r.descricao,r.lote,r.validade,r.quantidade,r.loja_origem,r.loja_destino,r.romaneio]));
 $('#transfer-list').onclick=async e=>{
  const edit=e.target.closest('[data-transfer-edit]'),del=e.target.closest('[data-transfer-delete]');if(!edit&&!del)return;
  const id=edit?.dataset.transferEdit||del?.dataset.transferDelete,reg=registros.find(r=>r.id===id);if(!reg)return;
  if(edit){abrir(reg);return;}
  if(!await confirmDialog('Excluir Transferência',`Excluir a transferência ${reg.romaneio||reg.ean} da listagem? Os dados originais permanecerão na auditoria.`))return;
  del.disabled=true;try{await request('/transferencias',{method:'DELETE',body:{id:reg.id}});toast('Transferência excluída e auditada.');await renderRoute(state.route);}catch(err){toast(err.message,true);del.disabled=false;}
 };
 form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;
  const data={...Object.fromEntries(new FormData(form)),quantidade:Number(form.elements.quantidade.value)};
  if(data.loja_origem===String(state.user.loja))return toast('A loja de origem deve ser diferente da loja de destino.',true);
  if(!editId)data.requestId=requestId;
  const btn=$('#transfer-save');btn.disabled=true;$('#transfer-error').hidden=true;
  try{await request('/transferencias',{method:editId?'PATCH':'POST',body:editId?{...data,id:editId}:data});dlg.close();requestId='';toast(editId?'Transferência atualizada.':'Transferência registrada.');await renderRoute(state.route);}
  catch(err){$('#transfer-error').textContent=err.message;$('#transfer-error').hidden=false;}
  finally{btn.disabled=false;}
 };apply();
}

async function perdas(){
 const [v,m]=await Promise.all([request('/vencidos'),getMaps()]),items=v.registros||[],salon=m.filter(x=>statusVal(x.validade,x.secao)[0]==='Vencido'&&Number(x.quantidade)>0);
 let tab='retirados',q='';const retirados=items.filter(x=>x.motivo!=='danificado'),danificados=items.filter(x=>x.motivo==='danificado');
 const showEan=x=>x.ean_resolvido||x.ean||'Não informado';
 $('#content').innerHTML=header('Perdas e retiradas','Registros de produtos vencidos, danificados e produtos vencidos ainda em mapas.',
 '<button class="btn-outline" id="loss-print" type="button">Imprimir</button>')+
 `<div class="stat-grid"><div class="card stat"><small>Retirados / Vencidos</small><strong>${retirados.length}</strong></div><div class="card stat"><small>Danificados</small><strong>${danificados.length}</strong></div><div class="card stat warn"><small>Vencidos nos mapas</small><strong>${salon.length}</strong></div><div class="card stat"><small>Unidades registradas</small><strong>${items.reduce((a,x)=>a+Number(x.quantidade||0),0)}</strong></div></div>
 <section class="card card-pad"><div class="page-subnav"><button class="btn-outline" data-loss-tab="retirados" aria-pressed="true">Retirados</button><button class="btn-outline" data-loss-tab="danificados" aria-pressed="false">Danificados</button><button class="btn-outline" data-loss-tab="salao" aria-pressed="false">Vencidos no mapa</button></div>
 <div class="filter-row"><input id="loss-search" class="wide" placeholder="Buscar EAN, descrição ou lote"><button id="loss-new" class="primary" type="button">Adicionar danificado</button></div><p id="loss-total" class="footer-hint"></p><div id="loss-list"></div></section>
 <dialog id="loss-edit-dialog" class="dialog operational-dialog"><form id="loss-edit-form" class="dialog-inner"><h2>Editar registro de Perdas</h2><div class="form-grid"><label>EAN<input name="ean" inputmode="numeric" maxlength="14"></label><label>Código interno<input name="codigo_interno"></label><label class="full">Descrição<input name="descricao_original"></label><label>Lote<input name="lote" maxlength="100"></label><label>Validade<input name="validade" type="date"></label><label>Quantidade<input name="quantidade" type="number" min="1" max="999999" step="1" required></label><label>Motivo<select name="motivo"><option value="vencido">Vencido</option><option value="danificado">Danificado</option><option value="retirado">Retirado</option></select></label></div><p id="loss-edit-error" class="error-note" role="alert" hidden></p><div class="dialog-actions"><button type="button" id="loss-edit-cancel" class="btn-outline">Cancelar</button><button class="primary" type="submit" id="loss-edit-save">Salvar alterações</button></div></form></dialog>
 <section class="card card-pad secondary-card" id="loss-form-card" hidden><h2>Registrar produto danificado</h2><form id="loss-form" class="form-grid"><label>EAN<input name="ean" inputmode="numeric" pattern="[0-9]{8,14}"></label><label>Código interno<input name="codigo_interno"></label><label class="full">Descrição<input name="descricao_original" required></label><label>Lote<input name="lote"></label><label>Validade<input name="validade" type="date" required></label><label>Quantidade<input name="quantidade" type="number" min="1" required></label><div class="form-actions"><button class="primary">Salvar danificado</button></div></form></section>`;
 const draw=()=>{const list=tab==='danificados'?danificados:tab==='salao'?salon:retirados,found=list.filter(x=>[x.ean,x.ean_resolvido,x.descricao,x.descricao_original,x.lote].join(' ').toLowerCase().includes(q));
 $('#loss-total').textContent=`${found.length} registro(s)`;
 $('#loss-list').innerHTML=table(['EAN','Descrição','Lote','Validade','Quantidade','Registrado em',...(tab==='salao'?[]:['Ações'])],found.map(x=>`<tr><td>${H(showEan(x))}</td><td>${H(x.descricao||x.descricao_original||'Sem descrição')}</td><td>${H(x.lote)}</td><td>${dataBR(x.validade)}</td><td>${H(x.quantidade)}</td><td>${tab==='salao'?H(x.mapa_nome):dtBR(x.criado_em)}</td>${tab!=='salao'?`<td class="row-actions"><button type="button" class="action-link" data-loss-edit="${H(x.id)}">Editar</button><button type="button" class="action-link danger-text" data-loss-delete="${H(x.id)}">Excluir</button>${tab==='danificados'?(x.retirado_em?pill('Retirado','green'):`<button type="button" class="action-link" data-remove-damaged="${H(x.id)}">Confirmar retirada</button>`):''}</td>`:''}</tr>`));};
 for(const b of document.querySelectorAll('[data-loss-tab]'))b.onclick=()=>{tab=b.dataset.lossTab;document.querySelectorAll('[data-loss-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();};
 $('#loss-search').oninput=e=>{q=e.target.value.toLowerCase();draw();};$('#loss-new').onclick=()=>{$('#loss-form-card').hidden=!$('#loss-form-card').hidden;};
 $('#loss-print').onclick=()=>printableTable('#loss-list',()=>$('#loss-list').innerHTML);
 const editDlg=$('#loss-edit-dialog'),editForm=$('#loss-edit-form');let editId='';$('#loss-edit-cancel').onclick=()=>editDlg.close();
 $('#loss-list').onclick=async e=>{
  const editar=e.target.closest('[data-loss-edit]'),excluir=e.target.closest('[data-loss-delete]'),retirar=e.target.closest('[data-remove-damaged]');
  if(!editar&&!excluir&&!retirar)return;
  const id=editar?.dataset.lossEdit||excluir?.dataset.lossDelete||retirar?.dataset.removeDamaged,item=items.find(x=>x.id===id);if(!item)return;
  if(editar){editId=id;editForm.reset();for(const key of ['ean','codigo_interno','descricao_original','lote','validade','quantidade','motivo'])editForm.elements[key].value=key==='validade'?String(item[key]||'').slice(0,10):(item[key]??'');$('#loss-edit-error').hidden=true;editDlg.showModal();return;}
  if(excluir){if(!await confirmDialog('Excluir registro de Perdas',`Excluir ${item.ean||item.codigo_interno} (lote ${item.lote||'—'}) da listagem? Os dados serão preservados para auditoria.`))return;
   excluir.disabled=true;try{await request('/vencidos',{method:'DELETE',body:{id}});toast('Registro de Perdas excluído.');await renderRoute(state.route);}catch(err){toast(err.message,true);excluir.disabled=false;}return;}
  if(!await confirmDialog('Confirmar retirada','Confirmar que o danificado foi retirado da loja? O registro será preservado no histórico.'))return;
  try{await request('/vencidos/retirar',{method:'POST',body:{id}});toast('Retirada confirmada.');await renderRoute(state.route);}catch(err){toast(err.message,true);}
 };
 editForm.onsubmit=async e=>{e.preventDefault();if(!editForm.reportValidity())return;const btn=$('#loss-edit-save');btn.disabled=true;$('#loss-edit-error').hidden=true;
  const data={...Object.fromEntries(new FormData(editForm)),id:editId,quantidade:Number(editForm.elements.quantidade.value)};
  try{await request('/vencidos',{method:'PATCH',body:data});editDlg.close();toast('Perdas atualizadas.');await renderRoute(state.route);}
  catch(err){$('#loss-edit-error').textContent=err.message;$('#loss-edit-error').hidden=false;}finally{btn.disabled=false;}
 };
 $('#loss-form').onsubmit=async e=>{e.preventDefault();const form=e.target,body={...Object.fromEntries(new FormData(form)),motivo:'danificado',quantidade:Number(form.elements.quantidade.value)};
  if(!body.ean&&!body.codigo_interno)return toast('Informe EAN ou código interno.',true);
  try{await request('/vencidos',{method:'POST',body});toast('Danificado registrado.');renderRoute(state.route);}catch(err){toast(err.message,true);}
 };draw();
}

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
 input.value=valid?saved:'';input.readOnly=valid;clear.hidden=!valid;
 input.title=valid?'Clique no X para trocar de loja':'';
 const save=()=>{const clean=input.value.replace(/\D/g,'').slice(0,12);input.value=clean;
   if(!input.readOnly&&clean)localStorage.setItem(STORE_KEY,clean);
   if(!input.readOnly&&!clean)localStorage.removeItem(STORE_KEY);
 };
 input.addEventListener('input',save);
 input.addEventListener('blur',()=>{save();if(input.value){input.readOnly=true;clear.hidden=false;input.title='Clique no X para trocar de loja';}});
 clear.onclick=()=>{input.readOnly=false;input.value='';localStorage.removeItem(STORE_KEY);clear.hidden=true;input.title='';input.focus();};
}
setupRememberedStore();
configurarMinhaSenha();
configurarAcessoDuplo();
prepararPush();
// Primeiro acesso em qualquer página: pergunta clara antes de pedir permissão nativa.
// Não exige aceitar para usar o sistema e não insiste após uma escolha no dispositivo.
const consentDialog=$('#push-consent-dialog');
function exibirConsentimento(){if(!escolhaPush(state.user)&&!consentDialog.open)consentDialog.showModal();}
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
$('#form-login').onsubmit=async e=>{e.preventDefault();const f=e.target,btn=$('#btn-login');btn.disabled=true;const txt=btn.innerHTML;btn.textContent='Verificando acesso…';$('#login-erro').hidden=true;try{const d=await request('/login',{method:'POST',body:{nome:f.elements.nome.value,loja:f.elements.loja.value,pin:f.elements.pin.value,manterConectado:$('#login-manter').checked},retries:1,timeout:50000});state.token=d.token;state.user=d.usuario;const store=$('#login-manter').checked?localStorage:sessionStorage;store.setItem(TOKEN_KEY,d.token);if(!$('#login-manter').checked)localStorage.removeItem(TOKEN_KEY);else sessionStorage.removeItem(TOKEN_KEY);if(d.usuario.loja)state.loja=String(d.usuario.loja);if(f.elements.loja.value) localStorage.setItem(STORE_KEY,f.elements.loja.value);f.elements.pin.value='';showApp(true);queueMicrotask(oferecerTrocaPinInicial);}catch(x){$('#login-erro').textContent=x.message;$('#login-erro').hidden=false;}finally{btn.disabled=false;btn.innerHTML=txt;}};
$('#btn-logout').onclick=()=>logout();$('#sidebar-collapse').onclick=()=>{if(window.matchMedia('(max-width:900px)').matches){mobileClose();return;}const el=$('#app-shell');const collapsed=el.classList.toggle('sidebar-collapsed');localStorage.setItem(SIDEBAR_KEY,collapsed?'1':'0');$('#sidebar-collapse').textContent='◈';$('#sidebar-collapse').setAttribute('aria-expanded',String(!collapsed));$('#sidebar-collapse').setAttribute('aria-label',collapsed?'Expandir menu':'Recolher menu');$('#sidebar-collapse').title=collapsed?'Expandir menu':'Recolher menu';};
$('#stock-descent-cancel').onclick=()=>$('#stock-descent-dialog').close();$('#ean-scanner-close').onclick=()=>{void fecharScanner();};$('#ean-scanner-cancel').onclick=()=>{void fecharScanner();};document.addEventListener('visibilitychange',()=>{if(document.hidden)void fecharScanner();});window.addEventListener('pagehide',()=>{void fecharScanner();});$('#launch-close').onclick=()=>$('#launch-dialog').close();$('#launch-to-panel').onclick=()=>{$('#launch-dialog').close();if(isAdmin())navigate('dashboard');};$('#launch-dialog').addEventListener('close',()=>{void fecharScanner();if(state.user&&!isGeral()&&state.route==='mapas')renderRoute('mapas');});$('#menu-toggle').onclick=()=>{$('#sidebar').classList.toggle('open');$('#menu-backdrop').hidden=!$('#sidebar').classList.contains('open');};$('#menu-backdrop').onclick=mobileClose;document.addEventListener('keydown',e=>{if(e.key==='Escape')mobileClose();});window.addEventListener('hashchange',()=>{if(state.user){const h=location.hash.slice(1);if(h!==state.route)navigate(h);}});const network=()=>{$('#net-pill').textContent=navigator.onLine?'● Conectado':'● Sem rede';$('#net-pill').classList.toggle('offline',!navigator.onLine);};window.addEventListener('online',network);window.addEventListener('offline',network);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void consultarNovidades();});network();instalarIconesDeAcao();$('#today-label').textContent=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'full'}).format(new Date());restoreSession();
