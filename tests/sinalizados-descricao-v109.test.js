import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';

const ADM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',token='7'.repeat(64),hash=createHash('sha256').update(token).digest('hex');

test('V109: aba Sinalizados mostra a descrição do produto (catálogo pelo EAN)',async()=>{
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 globalThis.fetch=async(url)=>{
  const p=new URL(url),table=p.pathname.split('/rest/v1/')[1];let data=[];
  if(table==='sessoes')data=[{token_hash:hash,usuario_id:ADM,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,usuario:{id:ADM,nome:'Conferente',loja_id:'151',perfil:'admin',ativo:true}}];
  if(table==='sinalizacoes')data=[{id:'s1',loja_id:'151',ean:'7891142205612',observacao:'Embalagem amassada',situacao:'aberto',criado_em:'2026-12-02T10:00:00Z'}];
  if(table==='produtos')data=[{ean:'7891142205612',descricao:'ATODERM GEL BANHO 205G',codigo_interno:'90581',secao:null,grupo:null}];
  return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
 };
 try{
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
  await handler({url:'/api/index.js?route=sinalizacoes',method:'GET',headers:{host:'mock.test',authorization:'Bearer '+token},body:{}},res);
  assert.equal(res.statusCode,200,res.data?.mensagem);
  assert.equal(res.data.registros[0].descricao,'ATODERM GEL BANHO 205G');
 }finally{
  globalThis.fetch=before;
  if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;
  if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;
 }
});
