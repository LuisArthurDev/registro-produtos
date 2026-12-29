import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler,{hashPin} from '../api/index.js';
const token='b'.repeat(64);
const tokenHash=createHash('sha256').update(token).digest('hex');
const session={token_hash:tokenHash,usuario_id:'11111111-1111-4111-8111-111111111111',expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true};
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SECRET_KEY='sb_secret_example';

async function simulate(role,body,{lojaExiste=true}={}){
 const fetchOld=globalThis.fetch;
 const calls=[];
 const actor={id:session.usuario_id,ativo:true,perfil:role,loja_id:role==='geral'?null:'151',titular_painel_geral:true,pin_hash:hashPin('123456'),tentativas:0,bloqueado_ate:null};
 globalThis.fetch=async(url,params)=>{
   const u=new URL(url);
   const endpoint=u.pathname.split('/rest/v1/')[1];
   calls.push({endpoint,method:params.method,body:params.body?JSON.parse(params.body):null});
   let data=null;
   if(endpoint==='sessoes')data=[session];
   else if(endpoint==='usuarios'&&params.method==='GET')data=[actor];
   else if(endpoint==='lojas'&&params.method==='GET')data=lojaExiste?[{id:'152',nome:'Loja 152'}]:[];
   else if(endpoint==='rpc/excluir_loja_cascata_v193')data={sucesso:true,loja:'152',nome:'Loja 152',registros_apagados:42};
   return {ok:true,status:200,text:async()=>JSON.stringify(data)};
 };
 const result={statusCode:0,setHeader(){},end(data){this.data=JSON.parse(data);}};
 try{await handler({url:'/api/index.js?route=geral/lojas/excluir',method:'POST',headers:{host:'localhost',authorization:'Bearer '+token},body},result);}
 finally{globalThis.fetch=fetchOld;}
 return {result,calls};
}

test('Geral exclui loja: confirmação correta chama a RPC com ator e loja certos',async()=>{
 const {result,calls}=await simulate('geral',{codigo:'152',confirmacao:'152'});
 assert.equal(result.statusCode,200);
 assert.equal(result.data.sucesso,true);
 const rpc=calls.find(c=>c.endpoint==='rpc/excluir_loja_cascata_v193');
 assert.ok(rpc,'deve chamar a RPC de exclusão');
 assert.equal(rpc.body.p_ator,session.usuario_id);
 assert.equal(rpc.body.p_loja,'152');
 // Auditoria global (loja_id null), pois a loja já foi apagada.
 const aud=calls.find(c=>c.endpoint==='auditoria'&&c.method==='POST');
 assert.ok(aud);assert.equal(aud.body.loja_id,null);assert.equal(aud.body.acao,'excluir_loja_cascata');
});

test('Confirmação diferente do número da loja não chama a RPC',async()=>{
 const {result,calls}=await simulate('geral',{codigo:'152',confirmacao:'151'});
 assert.equal(result.statusCode,422);
 assert.ok(!calls.some(c=>c.endpoint==='rpc/excluir_loja_cascata_v193'));
});

test('Administrador de Loja não pode excluir loja',async()=>{
 const {result,calls}=await simulate('admin',{codigo:'152',confirmacao:'152'});
 assert.equal(result.statusCode,403);
 assert.ok(!calls.some(c=>c.endpoint==='rpc/excluir_loja_cascata_v193'));
});

test('Loja inexistente retorna 404 sem chamar a RPC',async()=>{
 const {result,calls}=await simulate('geral',{codigo:'152',confirmacao:'152'},{lojaExiste:false});
 assert.equal(result.statusCode,404);
 assert.ok(!calls.some(c=>c.endpoint==='rpc/excluir_loja_cascata_v193'));
});
