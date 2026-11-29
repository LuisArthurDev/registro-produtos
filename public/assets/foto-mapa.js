import { validadeParaISO } from './validade.js';

// Importação assistida. O OCR não autoriza gravação e não preenche registros de forma silenciosa.
export function interpretarLinhasFoto(texto=''){
  return String(texto).split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map((linha,indice)=>{
    const partes=linha.split(/[;\t|]+/).map(x=>x.trim()).filter(Boolean);
    let codigo='',lote='',validade='',quantidade='';
    if(partes.length>=4){[codigo,lote,validade,quantidade]=partes;}
    else{
      const m=linha.match(/^\s*(\d{4,14})\s+([\w./-]{1,35})\s+(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{8})\s+(\d{1,6})\s*$/);
      if(m)[,codigo,lote,validade,quantidade]=m;
    }
    // OCR manuscrito é ambíguo: nunca selecionamos automaticamente nenhuma linha.
    return {indice,original:linha,codigo,lote,validade,quantidade,selecionado:false,descricao:'',ean:'',codigo_interno:''};
  }).filter(r=>r.codigo||r.lote||r.validade).slice(0,150);
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=()=>globalThis.crypto?.randomUUID?.()||`foto-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const hoje=()=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
function dataHoje(){const d=hoje();return `${d.year}-${d.month}-${d.day}`;}
export function validarLinhaFoto(linha){
  const codigo=String(linha.codigo||'').trim();
  if(!/^\d{1,20}$/.test(codigo))throw new Error('Código/EAN numérico inválido.');
  if(!String(linha.lote||'').trim()||String(linha.lote).length>100)throw new Error('Lote ausente ou inválido.');
  const validade=validadeParaISO(String(linha.validade||'').trim());
  if(validade<=dataHoje())throw new Error('Validade hoje ou vencida; lançamento bloqueado.');
  const qtd=String(linha.quantidade||'').trim();
  if(!/^\d{1,6}$/.test(qtd)||Number(qtd)<1)throw new Error('Quantidade deve ser inteira e positiva.');
  return {codigo,validade,lote:String(linha.lote).trim(),quantidade:Number(qtd)};
}
async function otimizarFoto(arquivo){
  if(!/^image\/(jpeg|png|webp)$/i.test(arquivo.type))throw new Error('Use uma foto JPG, PNG ou WEBP.');
  if(arquivo.size>12*1024*1024)throw new Error('Foto muito grande (máximo 12 MB).');
  const bitmap=await createImageBitmap(arquivo);
  try{
    const escala=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const tela=document.createElement('canvas');tela.width=Math.round(bitmap.width*escala);tela.height=Math.round(bitmap.height*escala);
    tela.getContext('2d').drawImage(bitmap,0,0,tela.width,tela.height);
    // A API gratuita OCR.space aceita até 1 MB de imagem. Reserva margem
    // para base64/headers sem destruir a legibilidade desnecessariamente.
    const maxBytes=950_000;
    for(const qualidade of [.84,.74,.64,.52]){
      const foto=tela.toDataURL('image/jpeg',qualidade);
      const bytes=Math.floor((foto.length-foto.indexOf(',')-1)*3/4);
      if(bytes<=maxBytes)return foto;
    }
    throw new Error('A fotografia continua muito grande para a OCR.space gratuita. Recorte a folha, aproxime a câmera e fotografe apenas uma página.');
  }finally{bitmap.close();}
}
export function abrirImportacaoFoto({request,toast,usuario,funcionarios=[],mapasEspeciais=[]}){
  document.querySelector('#foto-mapa-dialog')?.remove();
  const dlg=document.createElement('dialog');dlg.id='foto-mapa-dialog';dlg.className='dialog dialog-wide foto-mapa-dialog';
  const destinos=[...funcionarios.filter(u=>u.ativo&&u.perfil==='funcionario').map(u=>u.nome),...mapasEspeciais.filter(x=>x!=='Estoque')];
  dlg.innerHTML=`<div class="dialog-inner foto-mapa-workspace">
    <div class="foto-mapa-header"><div><h2>Importar mapa por foto</h2><p>Fotografe um mapa manuscrito, revise as linhas e escolha quais serão registradas.</p></div><button type="button" class="icon-button" id="foto-mapa-fechar" aria-label="Fechar">×</button></div>
    <div class="notice warn">Nenhum lançamento é automático. Confira código, lote, validade e quantidade antes de registrar. A fotografia é enviada à OCR.space apenas quando você solicita o reconhecimento; não fica salva neste sistema. Evite incluir informações pessoais desnecessárias.</div>
    <div class="foto-mapa-inputs"><label>Foto do mapa<input type="file" id="foto-mapa-file" accept="image/jpeg,image/png,image/webp" capture="environment"></label><button type="button" class="btn-outline" id="foto-mapa-ler">Reconhecer escrita (OCR.space)</button><label><input id="foto-mapa-consentimento" type="checkbox"> Autorizo o envio desta foto ao serviço OCR.space para reconhecimento de texto.</label>
    <label>Mapa de destino<select id="foto-mapa-destino"><option value="">Selecione o responsável</option>${destinos.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></label></div>
    <div class="foto-mapa-cols"><div><h3>Foto original</h3><img id="foto-mapa-preview" alt="Prévia da fotografia do mapa" hidden><p class="footer-hint">Fotos nítidas, sem sombra e com uma linha por produto ajudam na leitura.</p></div><div><label>Texto reconhecido (editável)<textarea id="foto-mapa-texto" rows="9" placeholder="Uma linha por produto: código; lote; validade; quantidade"></textarea></label><p class="footer-hint">Se o OCR confundir a letra, corrija o texto aqui. Separe as colunas por ponto e vírgula.</p><button type="button" id="foto-mapa-converter" class="btn-outline">Preparar prévia de conferência</button> <button type="button" id="foto-mapa-catalogo" class="btn-outline">Conferir códigos no catálogo</button></div></div>
    <p id="foto-mapa-estado" role="status" class="footer-hint"></p><div class="foto-mapa-tabela" id="foto-mapa-resultado"></div>
    <div class="dialog-actions"><button type="button" id="foto-mapa-cancelar" class="btn-outline">Fechar</button><button type="button" id="foto-mapa-registrar" class="primary" disabled>Registrar itens revisados</button></div>
   </div>`;
  document.body.append(dlg);dlg.showModal();
  const get=id=>dlg.querySelector('#'+id),state={linhas:[],foto:null,submetendo:false};
  const fechar=()=>{if(!state.submetendo)dlg.close();};
  get('foto-mapa-fechar').onclick=fechar;get('foto-mapa-cancelar').onclick=fechar;
  dlg.addEventListener('close',()=>dlg.remove(),{once:true});
  get('foto-mapa-file').onchange=async()=>{
    const arquivo=get('foto-mapa-file').files?.[0];if(!arquivo)return;
    try{state.foto=await otimizarFoto(arquivo);const img=get('foto-mapa-preview');img.src=state.foto;img.hidden=false;get('foto-mapa-estado').textContent='Foto preparada; clique em Reconhecer escrita.';}
    catch(e){state.foto=null;toast(e.message,true);}
  };
  get('foto-mapa-ler').onclick=async()=>{
    if(!state.foto)return toast('Escolha uma fotografia primeiro.',true);
    if(!get('foto-mapa-consentimento').checked)return toast('Confirme que autoriza o envio da fotografia à OCR.space.',true);
    const btn=get('foto-mapa-ler');btn.disabled=true;get('foto-mapa-estado').textContent='Reconhecendo escrita da fotografia…';
    try{const r=await request('/mapas/foto-ocr',{method:'POST',body:{imagem:state.foto},timeout:60000,retries:0});get('foto-mapa-texto').value=r.texto||'';get('foto-mapa-estado').textContent='Texto recebido. Corrija as linhas e prepare a conferência.';}
    catch(e){get('foto-mapa-estado').textContent='OCR indisponível. A foto permanece para conferência; você pode digitar ou colar o texto manualmente.';toast(e.message,true);}
    finally{btn.disabled=false;}
  };
  function lerCampos(){
    state.linhas.forEach((r,i)=>{const tr=get('foto-mapa-resultado').querySelector(`[data-foto-linha="${i}"]`);if(!tr)return;
      for(const campo of ['codigo','lote','validade','quantidade'])r[campo]=tr.querySelector(`[data-campo="${campo}"]`)?.value||'';
      r.selecionado=!!tr.querySelector('[data-campo="selecionado"]')?.checked;
    });
  }
  function desenhar(){
    const alvo=get('foto-mapa-resultado');
    alvo.innerHTML=state.linhas.length?`<table class="foto-tabela"><thead><tr><th>Revisado</th><th>Código / EAN</th><th>Lote</th><th>Validade</th><th>Qtd.</th><th>Catálogo</th></tr></thead><tbody>${state.linhas.map((r,i)=>`<tr data-foto-linha="${i}"><td><input aria-label="Selecionar linha ${i+1}" data-campo="selecionado" type="checkbox" ${r.selecionado?'checked':''}></td><td><input data-campo="codigo" aria-label="Código linha ${i+1}" value="${esc(r.codigo)}"></td><td><input data-campo="lote" aria-label="Lote linha ${i+1}" value="${esc(r.lote)}"></td><td><input data-campo="validade" aria-label="Validade linha ${i+1}" value="${esc(r.validade)}"></td><td><input data-campo="quantidade" type="number" min="1" aria-label="Quantidade linha ${i+1}" value="${esc(r.quantidade)}"></td><td><span data-catalogo>${esc(r.descricao||'A verificar')}</span></td></tr>`).join('')}</tbody></table><p class="footer-hint">Marque somente linhas que você revisou. A consulta ao catálogo será obrigatória na gravação.</p>`:'<p class="notice">Não foi possível reconhecer linhas estruturadas. Corrija o texto usando código; lote; validade; quantidade.</p>';
    get('foto-mapa-registrar').disabled=!state.linhas.length;
  }
  get('foto-mapa-converter').onclick=()=>{state.linhas=interpretarLinhasFoto(get('foto-mapa-texto').value);desenhar();get('foto-mapa-estado').textContent=`${state.linhas.length} linha(s) preparadas. Revise antes de selecionar. Limite de 150 linhas por fotografia; divida mapas maiores.`;};
  get('foto-mapa-resultado').addEventListener('input',e=>{
    if(e.target.matches('[data-campo="codigo"]')){
      const tr=e.target.closest('[data-foto-linha]');const i=Number(tr?.dataset.fotoLinha);
      if(state.linhas[i]){state.linhas[i].ean='';state.linhas[i].descricao='';tr.querySelector('[data-catalogo]').textContent='Código alterado; confira novamente';}
    }
  });
  get('foto-mapa-catalogo').onclick=async()=>{
    lerCampos();const botao=get('foto-mapa-catalogo');botao.disabled=true;
    get('foto-mapa-estado').textContent='Conferindo os códigos no catálogo…';
    let encontrados=0;
    try{
      for(const [i,linha] of state.linhas.entries()){
        const alvo=get('foto-mapa-resultado').querySelector(`[data-foto-linha="${i}"] [data-catalogo]`);
        if(!/^\d{1,20}$/.test(String(linha.codigo||'').trim())){if(alvo)alvo.textContent='Revise o código';continue;}
        try{const r=await request('/produtos?q='+encodeURIComponent(linha.codigo)+'&limite=20');
          const produto=(r.produtos||[]).find(p=>String(p.ean)===linha.codigo||String(p.codigo_interno||'').replace(/^0+(?=\d)/,'')===linha.codigo.replace(/^0+(?=\d)/,''));
          if(produto){linha.ean=String(produto.ean);linha.descricao=String(produto.descricao||'Produto sem descrição');encontrados++;}
          if(alvo)alvo.textContent=produto?`${linha.descricao} · EAN ${linha.ean}`:'Não encontrado';
        }catch(e){if(alvo)alvo.textContent='Consulta falhou';}
      }
      get('foto-mapa-estado').textContent=`${encontrados} produto(s) localizados de ${state.linhas.length}. Selecione apenas os que foram conferidos.`;
    }finally{botao.disabled=false;}
  };
  get('foto-mapa-registrar').onclick=async()=>{
    if(state.submetendo)return;
    lerCampos();const linhas=state.linhas.filter(x=>x.selecionado),destino=get('foto-mapa-destino').value;
    if(!destino)return toast('Escolha um mapa de destino.',true);
    if(!linhas.length)return toast('Marque pelo menos uma linha revisada.',true);
    if(!destinos.includes(destino))return toast('Mapa de destino inválido.',true);
    const prontas=[];
    for(const linha of linhas){
      try{
        if(!linha.ean||!linha.descricao)throw new Error('Use Conferir códigos no catálogo antes de selecionar esta linha.');
        const dados=validarLinhaFoto(linha);
        const consulta=await request('/produtos?q='+encodeURIComponent(dados.codigo)+'&limite=20');
        const produto=(consulta.produtos||[]).find(p=>String(p.ean)===dados.codigo||String(p.codigo_interno||'').replace(/^0+(?=\d)/,'')===dados.codigo.replace(/^0+(?=\d)/,''));
        if(!produto||!/^\d{8,14}$/.test(String(produto.ean)))throw new Error('Produto não identificado com EAN válido no catálogo.');
        prontas.push({...dados,ean:String(produto.ean),descricao:produto.descricao,requestId:linha.requestId||uuid(),linha});
      }catch(e){return toast(`Linha ${linha.indice+1}: ${e.message}`,true);}
    }
    if(!window.confirm(`Registrar ${prontas.length} produto(s) no mapa ${destino}? Confira todos os dados antes de continuar.`))return;
    state.submetendo=true;get('foto-mapa-registrar').disabled=true;get('foto-mapa-estado').textContent='Registrando itens revisados…';
    let salvos=0,duplicados=0;const erros=[];
    for(const r of prontas){
      try{const resp=await request('/mapas',{method:'POST',body:{requestId:r.requestId,ownerId:usuario.id,tipoRegistro:'mapa',mapa:destino,ean:r.ean,lote:r.lote,validade:r.validade,quantidade:r.quantidade},timeout:60000,retries:0});
        if(resp.status==='duplicate'){duplicados++;continue;}
        if(resp.sucesso===false)throw new Error(resp.mensagem||'Sem confirmação do servidor.');
        r.linha.selecionado=false;r.linha.importado=true;salvos++;
      }catch(e){erros.push(`Linha ${r.linha.indice+1}: ${e.message}`);/* preserve o mesmo requestId para tentar novamente */r.linha.requestId=r.requestId;}
    }
    state.linhas=state.linhas.filter(x=>!x.importado);desenhar();state.submetendo=false;
    get('foto-mapa-estado').textContent=`Registrados: ${salvos}. Duplicados não registrados: ${duplicados}. Falhas: ${erros.length}. ${erros.slice(0,2).join(' | ')}`;
    toast(`${salvos} lançamento(s) confirmado(s). ${duplicados} duplicado(s) ignorado(s).${erros.length?' Há falhas para revisar.':''}`,!!erros.length);
  };
}
