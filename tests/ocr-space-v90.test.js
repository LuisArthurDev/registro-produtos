import test from 'node:test';
import assert from 'node:assert/strict';
import {reconhecerMapaOCRSpace} from '../api/ocr-space.js';
import {interpretarLinhasFoto,validarLinhaFoto} from '../public/assets/foto-mapa.js';
const image='data:image/png;base64,'+Buffer.alloc(256,65).toString('base64');
const validFetch=async(url,opts)=>{
 assert.equal(url,'https://api.ocr.space/parse/image');
 assert.equal(opts.headers.apikey,'minha-chave-ficticia');
 assert.equal(opts.body.get('OCREngine'),'3');
 assert.equal(opts.body.get('isTable'),'true');
 assert.equal(opts.body.get('base64Image'),image);
 return {ok:true,status:200,json:async()=>({IsErroredOnProcessing:false,ParsedResults:[{ParsedText:'7891234567890; L-1; 30/12/2099; 2'}]})};
};
test('OCR.space usa Engine 3 e retorna apenas texto para revisão, sem gravar produtos',async()=>{
 const v=await reconhecerMapaOCRSpace({imagem:image,apikey:'minha-chave-ficticia',fetchImpl:validFetch});
 assert.equal(v.provedor,'OCR.space');assert.equal(v.gravados,0);
 const linhas=interpretarLinhasFoto(v.texto);assert.equal(linhas.length,1);
 assert.equal(linhas[0].selecionado,false);assert.equal(linhas[0].codigo,'7891234567890');
});
test('OCR não é iniciado sem chave e rejeita arquivos indevidos',async()=>{
 await assert.rejects(reconhecerMapaOCRSpace({imagem:image,apikey:''}),/OCR_SPACE_API_KEY/);
 await assert.rejects(reconhecerMapaOCRSpace({imagem:'data:text/html;base64,QUJD',apikey:'abc'}),/Imagem inválida/);
 const oversize='data:image/png;base64,'+Buffer.alloc(1_100_000,65).toString('base64');
 await assert.rejects(reconhecerMapaOCRSpace({imagem:oversize,apikey:'abc'}),/até 1 MB/);
});
test('OCR não mascara falhas do provedor nem cadastra sem revisar',async()=>{
 await assert.rejects(reconhecerMapaOCRSpace({imagem:image,apikey:'abc',fetchImpl:async()=>({ok:true,status:200,json:async()=>({IsErroredOnProcessing:true,ErrorMessage:['Limite atingido']})})}),/não conseguiu processar/i);
 const linhas=interpretarLinhasFoto('7891234567890; L-1; 01/01/2027; 2');
 assert.equal(linhas[0].selecionado,false);
 assert.equal(validarLinhaFoto({...linhas[0],validade:'30/12/2099'}).quantidade,2);
});
