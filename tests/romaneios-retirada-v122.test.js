import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {dadosRetirada} from '../api/_lib/romaneios.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sha=t=>createHash('sha256').update(t).digest('hex');
const ANA='a1111111-1111-4111-8111-111111111111',BRUNO='b2222222-2222-4222-8222-222222222222',NOTA='c3333333-3333-4333-8333-333333333333';
const TOK={ana:'1'.repeat(64),bruno:'2'.repeat(64)},AGENTE='a'.repeat(64);

function banco(){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const nota={id:NOTA,loja_id:'151',situacao:'gerando',romaneios:['22728635','22728637'],criado_por:ANA,criado_em:new Date().toISOString(),deposito_faturamento:null,destino:null,destino_nome:null};
 const confs=[{romaneio:'22728635',volumes:2,nota_id:NOTA},{romaneio:'22728637',volumes:1,nota_id:NOTA}];
 const resp=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json'}});
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),t=p.pathname.split('/rest/v1/')[1],m=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  if(t==='sessoes'){const e=Object.entries(TOK).find(([,x])=>q.get('token_hash')===`eq.${sha(x)}`);
   return resp(e?[{token_hash:sha(e[1]),usuario_id:e[0]==='ana'?ANA:BRUNO,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,
    usuario:{id:e[0]==='ana'?ANA:BRUNO,nome:e[0],loja_id:'151',perfil:'admin',ativo:true}}]:[]);}
  if(t==='romaneio_agentes')return resp(m!=='GET'?[]:q.get('token_hash')&&q.get('token_hash')!==`eq.${sha(AGENTE)}`?[]:[{loja_id:'151',ultimo_contato:new Date().toISOString()}]);
  if(t==='romaneio_notas'){
   const s=q.get('situacao');const bate=!s||(s.startsWith('in.(')?s.slice(4,-1).split(',').includes(nota.situacao):s===`eq.${nota.situacao}`);
   if(m==='GET')return resp(bate?[nota]:[]);
   if(m==='PATCH'){if(!bate)return resp([]);Object.assign(nota,body);return resp([nota]);}
  }
  if(t==='romaneio_conferencias')return resp(m==='GET'?confs:[]);
  return resp(m==='GET'?[]:null);
 };
 async function call(quem,route,method='GET',body={}){
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
  const headers=quem==='pc'?{host:'t','x-agente-token':AGENTE}:{host:'t',authorization:'Bearer '+TOK[quem]};
  const [r,qs]=route.split('?');
  await handler({url:'/api/index.js?route='+r+(qs?'&'+qs:''),method,headers,body},res);return res;
 }
 return {nota,call,close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}

test('V122: o PC grava a nota (Ctrl+G) e manda Depósito/Destino; a nota já fica Concluída',async()=>{
 const b=banco();try{
  const r=await b.call('pc','agente/romaneios/nota','POST',{nota_id:NOTA,etapa:'fim',sucesso:true,gravada:true,deposito_faturamento:'9477644',destino:'805',destino_nome:'VENANCIO PRODUTOS FARMACEUTICOS LTDA'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(b.nota.situacao,'concluida');assert.ok(b.nota.concluida_em);
  assert.equal(b.nota.deposito_faturamento,'9477644');assert.equal(b.nota.destino,'805');
 }finally{b.close();}
});

test('V122/V129: Retiradas lista a nota; qualquer conferente imprime se a NF-e está processada (104)',async()=>{
 const b=banco();try{
  Object.assign(b.nota,{situacao:'concluida',deposito_faturamento:'9477644',destino:'805',lancada_em:new Date().toISOString(),nfe_situacao:'standby',nfe_motivo:'539-Rejeicao'});
  const ana=(await b.call('ana','romaneios/retiradas')).data.retiradas[0];
  assert.deepEqual([ana.minha,ana.romaneios,ana.volumes,ana.deposito_faturamento,ana.pronta],[true,2,3,'9477644',false]);
  assert.equal((await b.call('bruno','romaneios/retiradas')).data.retiradas[0].minha,false);
  const standby=await b.call('ana',`romaneios/retirada?id=${NOTA}`);
  assert.equal(standby.statusCode,409);assert.match(standby.data.mensagem,/StandBy/);
  b.nota.nfe_situacao='processada';
  const ok=await b.call('bruno',`romaneios/retirada?ids=${NOTA}`);
  assert.equal(ok.statusCode,200,ok.data?.mensagem);
  assert.deepEqual(ok.data.retirada.linhas.map(l=>[l.romaneio,l.volumes,l.destino]),[['22728635',2,'805'],['22728637',1,'805']]);
  assert.equal(ok.data.retirada.total,3);assert.equal(ok.data.retirada.destino,'805');assert.equal(ok.data.retirada.loja,'151');
 }finally{b.close();}
});

test('V122: concluir à mão guarda o Depósito digitado; valores inválidos são ignorados',async()=>{
 const b=banco();try{
  b.nota.situacao='lancada';
  assert.equal((await b.call('ana','romaneios/notas/concluir','POST',{id:NOTA,deposito_faturamento:'9477645'})).statusCode,200);
  assert.equal(b.nota.deposito_faturamento,'9477645');assert.equal(b.nota.situacao,'concluida');
 }finally{b.close();}
 assert.deepEqual(dadosRetirada({deposito_faturamento:'12a',destino:'80 5'}),{});
 assert.deepEqual(dadosRetirada({deposito_faturamento:' 9477644 ',destino:'805',destino_nome:'X'}),{deposito_faturamento:'9477644',destino:'805',destino_nome:'X'});
});

test('V122: SQL 055, aba Retiradas e impressão com 2 vias',()=>{
 const s=read('supabase/055_retirada_loja_v122.sql');
 assert.match(s,/deposito_faturamento/);assert.match(s,/destino_nome/);
 const t=read('public/assets/telas/romaneios.js');
 assert.match(t,/data-rom-secao="retiradas"/);assert.match(t,/1ª via/);assert.match(t,/2ª via/);assert.match(t,/TOTAL DE VOLUMES/);
 assert.match(t,/romaneios\/retirada\?ids=/);assert.match(t,/data-ret-sel/);
});
