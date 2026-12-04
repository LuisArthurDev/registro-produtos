import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {nfeResultado, nfePronta} from '../api/_lib/romaneios.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sha=t=>createHash('sha256').update(t).digest('hex');
const ANA='a1111111-1111-4111-8111-111111111111';
const N1='c3333333-3333-4333-8333-333333333331',N2='c3333333-3333-4333-8333-333333333332',IMP='d4444444-4444-4444-8444-444444444444';
const TOK='1'.repeat(64),AGENTE='a'.repeat(64);

/** Filtro PostgREST simples: eq., in.(), lte., is.null. */
const bate=(row,q)=>[...q.entries()].every(([k,v])=>{
 if(['select','order','limit','offset'].includes(k))return true;
 const x=row[k]==null?null:String(row[k]);
 if(v.startsWith('eq.'))return x===v.slice(3);
 if(v.startsWith('in.('))return v.slice(4,-1).split(',').includes(x);
 if(v.startsWith('lte.'))return x!=null&&x<=v.slice(4);
 if(v==='is.null')return x==null;
 return true;
});
function banco(){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const t0=new Date(Date.now()-3600000).toISOString();
 const tabelas={
  romaneio_notas:[
   {id:N1,loja_id:'151',situacao:'concluida',romaneios:['22728662','22728696'],criado_por:ANA,criado_em:t0,deposito_faturamento:'9477655',destino:'805',nfe_situacao:null},
   {id:N2,loja_id:'151',situacao:'concluida',romaneios:['22966802'],criado_por:ANA,criado_em:new Date().toISOString(),deposito_faturamento:'9477700',destino:'893',nfe_situacao:null}],
  romaneio_conferencias:[{id:'e1',loja_id:'151',romaneio:'22728662',volumes:2,nota_id:N1},{id:'e2',loja_id:'151',romaneio:'22728696',volumes:1,nota_id:N1},
   {id:'e3',loja_id:'151',romaneio:'22966802',volumes:3,nota_id:N2}],
  romaneio_agentes:[{loja_id:'151',token_hash:sha(AGENTE),ultimo_contato:new Date().toISOString(),impressoras:null}],
  romaneio_impressoes:[]
 };
 const resp=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json'}});
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),t=p.pathname.split('/rest/v1/')[1],m=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  if(t==='sessoes')return resp(q.get('token_hash')===`eq.${sha(TOK)}`?[{token_hash:sha(TOK),usuario_id:ANA,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,
   usuario:{id:ANA,nome:'ana',loja_id:'151',perfil:'admin',ativo:true}}]:[]);
  const tab=tabelas[t];
  if(!tab)return resp(m==='GET'?[]:null);
  let achados=tab.filter(r=>bate(r,q));
  if(m==='GET'){
   const o=q.get('order');if(o){const [c,dir]=o.split('.');achados=[...achados].sort((a,b)=>String(a[c]).localeCompare(String(b[c]))*(dir==='desc'?-1:1));}
   return resp(achados);
  }
  if(m==='PATCH'){achados.forEach(r=>Object.assign(r,body));return resp(achados);}
  if(m==='POST'){
   if(t==='romaneio_impressoes'&&tab.some(r=>['pendente','imprimindo','erro'].includes(r.situacao)))return resp({message:'duplicate'},409);
   const r={id:IMP,situacao:'pendente',criado_em:new Date().toISOString(),...body};tab.push(r);return resp([r]);
  }
  return resp(null);
 };
 async function call(quem,route,method='GET',body={}){
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
  const headers=quem==='pc'?{host:'t','x-agente-token':AGENTE}:{host:'t',authorization:'Bearer '+TOK};
  const [r,qs]=route.split('?');
  await handler({url:'/api/index.js?route='+r+(qs?'&'+qs:''),method,headers,body},res);return res;
 }
 return {tabelas,call,close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}

test('V129: Motivo 104 = processada; outro = StandBy',()=>{
 assert.deepEqual(nfeResultado('104-Lote processado'),{nfe_situacao:'processada',nfe_motivo:'104-Lote processado'});
 assert.equal(nfeResultado('539-Rejeicao: duplicidade').nfe_situacao,'standby');
 assert.equal(nfeResultado('1040-x').nfe_situacao,'standby');
 assert.equal(nfeResultado('').nfe_situacao,'standby');
 assert.equal(nfePronta({situacao:'concluida',nfe_situacao:'processada'}),true);
 assert.equal(nfePronta({situacao:'concluida',nfe_situacao:'standby'}),false);
});

test('V129: nota gravada pede a verificação; o PC lê o Motivo e o Depósito fica processado ou em StandBy',async()=>{
 const b=banco();try{
  const [n1,n2]=b.tabelas.romaneio_notas;
  Object.assign(n1,{situacao:'gerando'});
  assert.equal((await b.call('pc','agente/romaneios/nota','POST',{nota_id:N1,etapa:'fim',sucesso:true,gravada:true})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificar');assert.ok(Date.parse(n1.nfe_verificar_em)>Date.now()+30000,'espera ~1 min');
  // Ainda não chegou a hora: nada a fazer.
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'nada');
  n1.nfe_verificar_em=new Date(Date.now()-1000).toISOString();
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'verificar_nfe');assert.deepEqual([p.verificar.nota_id,p.verificar.romaneio,p.verificar.deposito_faturamento],[N1,'22728662','9477655']);
  assert.equal((await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'inicio'})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificando');
  assert.equal((await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'fim',sucesso:true,motivo:'539-Rejeicao'})).statusCode,200);
  assert.equal(n1.nfe_situacao,'standby');assert.equal(n1.nfe_motivo,'539-Rejeicao');
  // StandBy: não entra na retirada nem nos documentos; "Verificar de novo" pede outra leitura.
  assert.equal((await b.call('ana',`romaneios/retirada?ids=${N1}`)).statusCode,409);
  assert.equal((await b.call('ana','romaneios/notas/verificar','POST',{id:N1})).statusCode,200);
  assert.equal(n1.nfe_situacao,'verificar');
  await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'inicio'});
  await b.call('pc','agente/romaneios/nfe','POST',{nota_id:N1,etapa:'fim',sucesso:true,motivo:'104-Lote processado'});
  assert.equal(n1.nfe_situacao,'processada');assert.equal(n1.nfe_mensagem,null);
  // Retirada de vários Depósitos: só com todos processados; linhas de todos, do mais antigo ao mais novo.
  assert.equal((await b.call('ana',`romaneios/retirada?ids=${N1},${N2}`)).statusCode,409);
  n2.nfe_situacao='processada';
  const r=await b.call('ana',`romaneios/retirada?ids=${N2},${N1}`);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.deepEqual(r.data.retirada.linhas.map(l=>[l.romaneio,l.destino]),[['22728662','805'],['22728696','805'],['22966802','893']]);
  assert.equal(r.data.retirada.total,6);
 }finally{b.close();}
});

test('V129: Imprimir documentos — impressoras do PC, fila, ordem dos Depósitos e StandBy no meio',async()=>{
 const b=banco();try{
  const [n1,n2]=b.tabelas.romaneio_notas;n1.nfe_situacao='processada';n2.nfe_situacao='processada';
  assert.equal((await b.call('pc','agente/romaneios/impressoras','POST',{impressoras:['BALCAO (EPSON L6490 Series)','TESOURARIA'],padrao:'BALCAO (EPSON L6490 Series)'})).statusCode,200);
  const lista=(await b.call('ana','romaneios/retiradas')).data;
  assert.deepEqual(lista.impressoras,['BALCAO (EPSON L6490 Series)','TESOURARIA']);assert.equal(lista.impressora_padrao,'BALCAO (EPSON L6490 Series)');
  assert.equal((await b.call('ana','romaneios/impressoes','POST',{notas:[N1],impressora:'OUTRA'})).statusCode,422);
  const ok=await b.call('ana','romaneios/impressoes','POST',{notas:[N2,N1],impressora:'TESOURARIA'});
  assert.equal(ok.statusCode,200,ok.data?.mensagem);
  assert.deepEqual(b.tabelas.romaneio_impressoes[0].notas,[N1,N2],'mais antigo primeiro');
  assert.equal((await b.call('ana','romaneios/impressoes','POST',{notas:[N1],impressora:'TESOURARIA'})).statusCode,409,'uma por vez');
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.equal(p.acao,'imprimir');assert.equal(p.impressao.impressora,'TESOURARIA');
  assert.deepEqual(p.impressao.depositos.map(d=>[d.deposito_faturamento,d.romaneios]),[['9477655',['22728662','22728696']],['9477700',['22966802']]]);
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'inicio'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'progresso',progresso:'Romaneio 2 de 3'});
  assert.equal(b.tabelas.romaneio_impressoes[0].progresso,'Romaneio 2 de 3');
  // NF-e do 2º Depósito sem 104: a impressão para e o Depósito volta a StandBy.
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:false,mensagem:'NF-e sem 104',standby:{nota_id:N2,motivo:'204-Duplicidade'}});
  assert.equal(b.tabelas.romaneio_impressoes[0].situacao,'cancelada');assert.equal(n2.nfe_situacao,'standby');
  // Agora dá para pedir outra; termina impressa.
  b.tabelas.romaneio_impressoes.length=0;
  await b.call('ana','romaneios/impressoes','POST',{notas:[N1],impressora:'TESOURARIA'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'inicio'});
  await b.call('pc','agente/romaneios/impressao','POST',{id:IMP,etapa:'fim',sucesso:true});
  assert.equal(b.tabelas.romaneio_impressoes[0].situacao,'impressa');
 }finally{b.close();}
});

test('V129: apagar Depósito some com ele e com os romaneios dele (o Procfit não é mexido)',async()=>{
 const b=banco();try{
  const r=await b.call('ana','romaneios/notas/apagar','POST',{id:N1});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(b.tabelas.romaneio_notas[0].situacao,'apagada');
  assert.deepEqual(b.tabelas.romaneio_conferencias.map(c=>!!c.limpo_em),[true,true,false]);
  assert.deepEqual((await b.call('ana','romaneios/retiradas')).data.retiradas.map(n=>n.id),[N2]);
  assert.equal((await b.call('ana','romaneios/notas/apagar','POST',{id:N1})).statusCode,409);
 }finally{b.close();}
});

test('V129: SQL 058 e tela (seleção, documentos, verificar, apagar com confirmação)',()=>{
 const s=read('supabase/058_documentos_retirada_v129.sql');
 for(const x of ['nfe_situacao','romaneio_impressoes','impressoras','apagada'])assert.match(s,new RegExp(x));
 const t=read('public/assets/telas/romaneios.js');
 for(const x of ['data-ret-sel','data-ret-docs','data-ret-verificar','data-ret-apagar','Apagar Depósito de Faturamento','StandBy'])assert.ok(t.includes(x),x);
});

test('V129: fila offline — pausado, o PC não pega nada; "Enviar fila" volta a entregar',async()=>{
 const b=banco();try{
  const [n1]=b.tabelas.romaneio_notas;n1.nfe_situacao='verificar';n1.nfe_verificar_em=new Date(Date.now()-1000).toISOString();
  assert.equal((await b.call('ana','romaneios/fila','POST',{pausar:true})).statusCode,200);
  assert.equal(b.tabelas.romaneio_agentes[0].fila_pausada,true);
  const p=(await b.call('pc','agente/romaneios/proximo')).data;
  assert.deepEqual([p.acao,p.ativa,p.fila_pausada],['nada',false,true]);
  assert.equal((await b.call('ana','romaneios')).data.agente.fila_pausada,true);
  assert.equal((await b.call('ana','romaneios/fila','POST',{pausar:false})).statusCode,200);
  assert.equal((await b.call('pc','agente/romaneios/proximo')).data.acao,'verificar_nfe');
 }finally{b.close();}
});
