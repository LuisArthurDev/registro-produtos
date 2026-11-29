// OCR.space - processamento de escrita manuscrita; nunca autoriza gravação de produtos.
export async function reconhecerMapaOCRSpace({imagem,apikey,fetchImpl=fetch,timeoutMs=45000}){
  const key=String(apikey||'').trim();
  if(!key)throw Object.assign(new Error('OCR.space não configurado: defina OCR_SPACE_API_KEY nas variáveis de ambiente do Vercel.'),{status:503});
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(imagem||''));
  if(!match)throw Object.assign(new Error('Imagem inválida. Use fotografia JPG, PNG ou WEBP.'),{status:422});
  const tamanho=Buffer.byteLength(match[2],'base64');
  if(tamanho>1024*1024)throw Object.assign(new Error('A OCR.space gratuita aceita imagens de até 1 MB. Reduza a fotografia e tente novamente.'),{status:413});
  if(tamanho<100)throw Object.assign(new Error('A fotografia não contém dados suficientes.'),{status:422});
  const form=new FormData();
  form.set('base64Image',imagem);
  form.set('OCREngine','3');
  form.set('language','auto');
  form.set('isTable','true');
  form.set('isOverlayRequired','false');
  form.set('detectOrientation','true');
  const ctl=new AbortController();
  const timer=setTimeout(()=>ctl.abort(),timeoutMs);
  try{
    const response=await fetchImpl('https://api.ocr.space/parse/image',{
      method:'POST',headers:{apikey:key},body:form,signal:ctl.signal
    });
    let result;
    try{result=await response.json();}catch{throw Object.assign(new Error('A OCR.space retornou uma resposta inválida.'),{status:502});}
    const error=Array.isArray(result?.ErrorMessage)?result.ErrorMessage.join('; '):String(result?.ErrorMessage||result?.ErrorDetails||'');
    if(!response.ok||result?.IsErroredOnProcessing||!Array.isArray(result?.ParsedResults)){
      // Evitar expor mensagens arbitrárias ou detalhes sensíveis do provedor.
      throw Object.assign(new Error('A OCR.space não conseguiu processar a foto'+(error?': '+error.slice(0,180):'.')),{status:response.status===429?429:502});
    }
    const texto=result.ParsedResults.map(p=>String(p?.ParsedText||'').trim()).filter(Boolean).join('\n').slice(0,15000);
    if(!texto)throw Object.assign(new Error('Nenhum texto foi identificado na foto. Tente uma imagem mais nítida.'),{status:422});
    return {sucesso:true,texto,leituraAutomatica:true,gravados:0,provedor:'OCR.space',engine:3};
  }catch(error){
    if(error.name==='AbortError')throw Object.assign(new Error('A OCR.space demorou demais. Tente uma foto menor.'),{status:504});
    throw error;
  }finally{clearTimeout(timer);}
}
