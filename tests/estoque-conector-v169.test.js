// V169: o Conector do PC manda o estoque lido no Procfit (só os saldos que mudaram) pela própria chave.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
const token='a'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const EAN='07898962711477';
function env(){
 const prev=globalThis.fetch,oldU=process.env.SUPABASE_URL,oldS=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_example';
 const calls=[];
 globalThis.fetch=async(url,opt={})=>{
  const u=new URL(url),table=u.pathname.split('/rest/v1/')[1],method=opt.method||'GET',body=opt.body?JSON.parse(opt.body):null;
  calls.push({table,method,body,params:u.searchParams});let result=[];
  if(table==='romaneio_agentes')result=u.searchParams.get('token_hash')===`eq.${hash}`?[{loja_id:'151',ultimo_contato:new Date().toISOString()}]:[];
  if(table==='produtos'){
   if(method==='GET')result=[{id:'p1',ean:EAN,codigo_interno:'97362',descricao:'Alfajor',secao:'ALIMENTOS'}];
   else result=null;
  }
  if(table==='estoque_saldos'||table==='auditoria')result=null;
  return new Response(JSON.stringify(result),{status:200,headers:{'content-type':'application/json'}});
 };
 return {calls,async request(body,chave=token){
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s)}};
  await handler({url:'/api/index.js?route=agente/romaneios/estoque',method:'POST',headers:{host:'mock.test','x-agente-token':chave},body},res);return res;
 },restore(){globalThis.fetch=prev;if(oldU===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldU;if(oldS===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=oldS;}};
}
test('Conector grava saldo pela chave do programa, inclusive saldo 0 (produto zerado)',async()=>{
 const c=env();try{
  const r=await c.request({itens:[{ean:EAN,codigo_interno:'97362',descricao:'Alfajor',secao:'ALIMENTOS',quantidade:0}]});
  assert.equal(r.statusCode,200);assert.equal(r.data.importados,1);
  const post=c.calls.find(x=>x.table==='estoque_saldos'&&x.method==='POST');
  assert.equal(post.body[0].loja_id,'151');assert.equal(post.body[0].quantidade,0);assert.equal(post.body[0].origem,'procfit');
 }finally{c.restore();}
});
test('Conector: chave errada não grava nada',async()=>{
 const c=env();try{
  const r=await c.request({itens:[{ean:EAN,codigo_interno:'97362',quantidade:3}]},'b'.repeat(64));
  assert.equal(r.statusCode,401);assert.ok(!c.calls.some(x=>x.table==='estoque_saldos'));
 }finally{c.restore();}
});
test('Conector: lote acima de 500 linhas é recusado',async()=>{
 const c=env();try{
  const itens=Array.from({length:501},(_,i)=>({ean:EAN,codigo_interno:String(i),quantidade:1}));
  const r=await c.request({itens});
  assert.equal(r.statusCode,400);assert.ok(!c.calls.some(x=>x.table==='estoque_saldos'));
 }finally{c.restore();}
});
