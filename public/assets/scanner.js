/**
 * Leitor de EAN por câmera, usado no formulário de Lançamentos e no modal do Painel Conferente.
 * Não envia imagens ou vídeo ao servidor e nunca grava o produto sozinho.
 * API nativa primeiro; html5-qrcode (versão fixada) para Safari/iOS e outros navegadores.
 */
import { tocarBipe } from './som.js';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
const LIBRARY_URLS = [
  'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html5-qrcode/2.3.8/html5-qrcode.min.js',
];
let active = null;
let loaderPromise = null;
let generation = 0;

export function normalizarEAN(texto) {
  const codigo = String(texto ?? '').trim();
  // Preserva zeros à esquerda: nunca converter para Number/parseInt.
  return /^\d{8,14}$/.test(codigo) ? codigo : '';
}

// V140: etiqueta "L" + 10 números (Romaneios e Transferência). Só com a opção etiquetas; o Lançamentos não lê.
export const ETIQUETA_L = /^L\d{10}$/;
export function normalizarCodigo(texto, etiquetas=false) {
  const ean = normalizarEAN(texto);
  if (ean || !etiquetas) return ean;
  const c = String(texto ?? '').trim().replace(/^\*|\*$/g, '').toUpperCase();   // Code 39 pode vir com * nas pontas
  return ETIQUETA_L.test(c) ? c : '';
}

// Leitura em vários frames: não aceitar a primeira decodificação isolada.
// O checksum não é suficiente: 80050087 e 80052487 são ambos EAN-8 válidos.
export const LEITURAS_MINIMAS = 4;
export const TEMPO_MINIMO_MS = 350;
export function registrarLeituraConsecutiva(estado, raw, agora=Date.now(), etiquetas=false) {
  const codigo=normalizarCodigo(raw, etiquetas);
  if(!codigo) {estado.codigo='';estado.contagem=0;return {codigo:'',confirmado:false,contagem:0};}
  if(estado.codigo!==codigo || agora-(estado.ultimoInstante??agora)>1700) {
    estado.codigo=codigo;estado.contagem=1;estado.inicio=agora;
  } else if(agora-(estado.ultimoInstante??0)>=65) {
    estado.contagem++;
  }
  estado.ultimoInstante=agora;
  return {codigo,contagem:estado.contagem,confirmado:estado.contagem>=LEITURAS_MINIMAS && agora-estado.inicio>=TEMPO_MINIMO_MS};
}

export function mensagemErroCamera(erro) {
  const code = String(erro?.name || erro?.message || erro || '');
  if (/NotAllowed|PermissionDenied|denied|permission/i.test(code)) return 'Câmera bloqueada. Autorize o acesso à câmera nas configurações do navegador e tente novamente.';
  if (/NotFound|DevicesNotFound|no camera|not found/i.test(code)) return 'Nenhuma câmera foi encontrada neste dispositivo.';
  if (/NotReadable|TrackStart|Could not start|in use/i.test(code)) return 'A câmera está sendo usada por outro aplicativo. Feche-o e tente novamente.';
  if (/Overconstrained/i.test(code)) return 'Não foi possível selecionar a câmera traseira neste dispositivo.';
  if (/timeout|script|library|carregar leitor|rede/i.test(code)) return 'Não foi possível carregar o leitor neste navegador. Confira a conexão e tente novamente.';
  return 'Não foi possível iniciar o leitor. Confira a permissão da câmera e tente novamente.';
}

function setStatus(text, isError=false) {
  const el=document.getElementById('ean-scanner-status');
  if(el){el.textContent=text;el.classList.toggle('danger-text',!!isError);}
}
/* V134: linha embaixo do leitor com "EAN · descrição" (opção descrever), para saber qual produto vai ser bipado. */
function setProduto(ean, info){
  let el=document.getElementById('ean-scanner-produto');
  const st=document.getElementById('ean-scanner-status');
  if(!el&&!ean)return;
  if(!el&&typeof st?.after==='function'&&typeof document.createElement==='function'){el=document.createElement('p');el.id='ean-scanner-produto';el.setAttribute('aria-live','polite');st.after(el);}
  if(!el)return;
  if(!ean){el.hidden=true;el.textContent='';el.className='';return;}
  el.hidden=false;el.className=info?.aviso?'aviso':info?.texto?'ok':'';
  el.replaceChildren();
  const b=document.createElement('strong');b.textContent=ean;el.append(b,document.createTextNode(' · '+(info?.texto||(info===undefined?'consultando…':'sem cadastro no site'))));
}
function consultar(session, ean){
  if(!session.descrever)return Promise.resolve(null);
  if(!session.descs.has(ean)){
    session.descs.set(ean,Promise.resolve().then(()=>session.descrever(ean)).catch(()=>null).then(info=>{
      if(active===session&&session.ultimoEan===ean)setProduto(ean,info);return info;}));
  }
  return session.descs.get(ean);
}
function dialog(){return document.getElementById('ean-scanner-dialog');}
function view(){return document.getElementById('ean-scanner-view');}

function addScript(url){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=url;script.async=true;
    const timer=setTimeout(()=>{script.remove();reject(new Error('timeout carregar leitor'));},12000);
    script.onload=()=>{clearTimeout(timer);resolve();};
    script.onerror=()=>{clearTimeout(timer);script.remove();reject(new Error('library unavailable'));};
    document.head.append(script);
  });
}
async function carregarBiblioteca(){
  if(globalThis.Html5Qrcode)return;
  if(!loaderPromise)loaderPromise=(async()=>{
    for(const url of LIBRARY_URLS){
      try{await addScript(url);if(globalThis.Html5Qrcode)return;}catch{}
    }
    throw new Error('Não foi possível carregar leitor pela rede');
  })().catch(e=>{loaderPromise=null;throw e;});
  return loaderPromise;
}

async function parar(session){
  if(!session)return;
  session.stopping=true;session.cancelled=true;
  if(session.frame)cancelAnimationFrame(session.frame);
  if(session.stream){for(const track of session.stream.getTracks())track.stop();session.stream=null;}
  if(session.video){session.video.pause();session.video.srcObject=null;session.video=null;}
  if(session.html5){
    // Se o start() ainda estiver aguardando permissão, o término será feito ao resolvê-lo.
    if(session.html5Started&&!session.html5Stopped){session.html5Stopped=true;try{await session.html5.stop();}catch{}try{session.html5.clear();}catch{}}
  }
  if(active===session)active=null;
}
export async function fecharScanner(){
  const old=active;
  if(dialog()?.open)dialog().close();
  await parar(old);
}

// V168: câmera contínua — depois de ler, o mesmo código só conta de novo quando a câmera sai dele por este tempo.
export const SAIR_DO_CODIGO_MS = 1000;
/** V168: o código ainda é o que acabou de ser lido (a câmera não saiu dele)? Atualiza o "visto por último". */
export function aindaNoMesmoCodigo(estado, ean, agora=Date.now()){
  if(!estado.ultimoLido||estado.ultimoLido!==ean||agora-estado.ultimoLidoVisto>=SAIR_DO_CODIGO_MS)return false;
  estado.ultimoLidoVisto=agora;return true;
}
const outraJanelaAberta=()=>typeof document.querySelectorAll==='function'&&[...document.querySelectorAll('dialog[open]')].some(d=>d.id!=='ean-scanner-dialog');

function reconhecer(session, raw){
  if(active!==session||session.cancelled||session.detected||session.confirmando)return;
  // V168: na contínua, com outra janela aberta por cima (ex.: Lote e Validade), a câmera não conta bipes.
  if(session.continuo&&outraJanelaAberta())return;
  const ean=normalizarCodigo(raw, session.etiquetas);
  if(!ean){setStatus('Código inválido. Centralize o código e aproxime a câmera, com boa iluminação.');return;}
  const etiqueta=ETIQUETA_L.test(ean);
  const now=Date.now();
  if(session.continuo&&aindaNoMesmoCodigo(session,ean,now))return;
  // Evita abrir a confirmação continuamente após o operador rejeitar uma leitura.
  if(session.rejeitado===ean && now<session.rejeitadoAte)return;
  if(session.descrever&&session.ultimoEan!==ean){
    session.ultimoEan=ean;
    // V140: etiqueta L não tem cadastro no site: o Procfit identifica o produto.
    if(etiqueta)setProduto(ean,{texto:'etiqueta (o Procfit identifica o produto)'});
    else{setProduto(ean,undefined);void consultar(session,ean);}
  }
  const leitura=registrarLeituraConsecutiva(session.consenso,ean,now,session.etiquetas);
  if(!leitura.confirmado){setStatus('Confirmando leitura: '+ean+' ('+leitura.contagem+'/'+LEITURAS_MINIMAS+'). Mantenha a câmera parada.');return;}
  if(ean.length===8){
    session.confirmando=true;
    const aceito=globalThis.confirm('Confira os 8 dígitos antes de usar o código:\n\n'+ean+'\n\nO número na embalagem é exatamente este?');
    session.confirmando=false;
    if(!aceito){
      session.consenso={};session.rejeitado=ean;session.rejeitadoAte=Date.now()+1800;
      setStatus('Leitura descartada. Reposicione a câmera para ler novamente.');
      return;
    }
  }
  if(session.continuo){
    // V168: não fecha a câmera: conta o bipe, mostra o produto embaixo e já espera o próximo código.
    session.ultimoLido=ean;session.ultimoLidoVisto=now;session.consenso={};session.lidos++;
    try{session.onDetected?.(ean);}catch{}
    tocarBipe();
    try{navigator.vibrate?.(60);}catch{}
    setStatus(`✓ Lido: ${ean} · ${session.lidos} bipe(s) nesta câmera. Aponte para o próximo. Para contar o mesmo produto de novo, tire a câmera do código e aponte de novo.`);
    if(etiqueta)setProduto(ean,{texto:'etiqueta (o Procfit identifica o produto)'});
    else if(session.descrever)void consultar(session,ean).then(info=>{if(active===session&&session.ultimoLido===ean)setProduto(ean,info);});
    return;
  }
  session.detected=true;
  const input=session.input;
  if(input?.isConnected){
    input.value=ean;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  // V150: avisa a tela mesmo se o campo foi redesenhado com a câmera aberta (antes a leitura se perdia).
  try{session.onDetected?.(ean);}catch{}
  if(input?.isConnected)input.focus({preventScroll:true});
  tocarBipe();
  try{navigator.vibrate?.(60);}catch{}
  session.porLeitura=true;   // V149: fechou por causa da leitura (não pelo botão)
  if(!session.descrever){void fecharScanner();return;}
  // V134: mostra o produto lido embaixo do leitor por um instante antes de fechar.
  setStatus('Código lido.');
  void (async()=>{
    const info=etiqueta?{texto:'etiqueta (o Procfit identifica o produto)'}
      :await Promise.race([consultar(session,ean),new Promise(r=>setTimeout(()=>r(null),2000))]);
    if(active!==session)return;
    setProduto(ean,info);
    await new Promise(r=>setTimeout(r,1300));
    if(active===session)void fecharScanner();
  })();
}

async function iniciarNativo(session){
  if(typeof globalThis.BarcodeDetector!=='function')return false;
  let formatos=[];
  try{formatos=(await BarcodeDetector.getSupportedFormats()).filter(x=>FORMATS.includes(x));}catch{return false;}
  if(!formatos.length)return false;
  const detector=new BarcodeDetector({formats:formatos});
  setStatus('Solicitando permissão para a câmera…');
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  session.stream=stream;
  if(session.cancelled){await parar(session);return true;}
  const video=document.createElement('video');video.autoplay=true;video.muted=true;video.playsInline=true;video.setAttribute('playsinline','');
  session.video=video;video.srcObject=stream;view().replaceChildren(video);
  try{await video.play();}catch(e){if(session.cancelled)return true;throw e;}
  if(session.cancelled){await parar(session);return true;}
  setStatus('Centralize o código e mantenha a câmera parada para confirmar a leitura.');
  let busy=false,last=0;
  const tick=async t=>{
    if(session.cancelled||active!==session||session.detected)return;
    session.frame=requestAnimationFrame(tick);
    if(busy||t-last<130||video.readyState<2)return;
    last=t;busy=true;
    try{const found=await detector.detect(video);if(found.length)reconhecer(session,found[0].rawValue);}catch(e){
      // Problemas momentâneos na captura não devem desligar a câmera.
      if(/NotSupported|NotImplemented/i.test(String(e)))setStatus('Leitor nativo indisponível. Feche e reabra a câmera para tentar novamente.',true);
    }finally{busy=false;}
  };
  session.frame=requestAnimationFrame(tick);
  return true;
}

async function iniciarAlternativo(session){
  setStatus('Carregando leitor de código de barras compatível com este navegador…');
  await carregarBiblioteca();
  if(session.cancelled||active!==session)return;
  const supported=globalThis.Html5QrcodeSupportedFormats;
  if(!supported)throw new Error('Leitor incompatível');
  const formats=['EAN_13','EAN_8','UPC_A','UPC_E','CODE_128','CODE_39','ITF'].map(k=>supported[k]).filter(x=>x!==undefined);
  const reader=new Html5Qrcode('ean-scanner-view',{formatsToSupport:formats,verbose:false});
  session.html5=reader;
  setStatus('Solicitando permissão para a câmera…');
  try{
    await reader.start({facingMode:'environment'}, {fps:10,qrbox:(w,h)=>({width:Math.round(Math.min(340,w*.9)),height:Math.round(Math.min(160,h*.55))})},raw=>reconhecer(session,raw),()=>{});
    session.html5Started=true;
    if(session.cancelled||active!==session){await parar(session);return;}
    setStatus('Centralize o EAN e mantenha a câmera parada. Códigos de 8 dígitos exigem confirmação.');
  }catch(e){
    // Alguns aparelhos não aceitam facingMode; tenta uma câmera disponível.
    if(session.cancelled)return;
    try{
      const devices=await Html5Qrcode.getCameras(), id=devices[0]?.id;
      if(!id)throw e;
      await reader.start(id,{fps:10},raw=>reconhecer(session,raw),()=>{});
      session.html5Started=true;
      if(session.cancelled){await parar(session);return;}
      setStatus('Centralize o EAN e mantenha a câmera parada. Códigos de 8 dígitos exigem confirmação.');
    }catch{throw e;}
  }
}

/** V149: a câmera da leitura anterior já foi desligada por completo (o leitor alternativo demora a soltar)? */
export const scannerLivre=()=>!active&&!dialog()?.open;

/** Devolve true se abriu; false se a câmera anterior ainda está sendo desligada (tente de novo em seguida).
 * onClose(motivo): 'leitura' = fechou sozinha depois de ler; 'usuario' = fechada pelo botão, ESC ou troca de tela. */
export function abrirScannerEAN({input,onDetected,descrever,etiquetas=false,onClose,continuo=false}={}){
  if(!input?.isConnected)throw new Error('Campo EAN não está disponível.');
  if(!globalThis.isSecureContext||!navigator.mediaDevices?.getUserMedia){
    throw new Error('A câmera precisa de HTTPS e de um navegador que permita acesso à câmera.');
  }
  if(active||dialog()?.open)return false;
  const d=dialog();if(!d)throw new Error('Janela do scanner não foi encontrada.');
  const session={id:++generation,input,onDetected,cancelled:false,detected:false,stopping:false,stream:null,video:null,html5:null,html5Started:false,frame:null,consenso:{},confirmando:false,rejeitado:null,rejeitadoAte:0,descrever:typeof descrever==='function'?descrever:null,descs:new Map(),ultimoEan:'',etiquetas:!!etiquetas,porLeitura:false,continuo:!!continuo,ultimoLido:'',ultimoLidoVisto:0,lidos:0};
  active=session;
  view().replaceChildren();view().removeAttribute('style');setStatus('Preparando câmera…');setProduto('');
  d.showModal();
  const fechar=()=>{const p=parar(session);try{onClose?.(session.porLeitura?'leitura':'usuario',p);}catch{}};
  d.addEventListener('close',fechar,{once:true});
  void (async()=>{
    try{const ok=await iniciarNativo(session);if(!ok&&!session.cancelled)await iniciarAlternativo(session);}
    catch(e){
      if(!session.cancelled&&active===session){setStatus(mensagemErroCamera(e),true);await parar(session);}
    }
  })();
  return true;
}
