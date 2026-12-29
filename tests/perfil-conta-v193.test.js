import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler,{hashPin} from '../api/index.js';

const token='b'.repeat(64);
const tokenHash=createHash('sha256').update(token).digest('hex');
const USER='22222222-2222-4222-8222-222222222222';
const session={token_hash:tokenHash,usuario_id:USER,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true};
process.env.SUPABASE_URL='https://example.supabase.co';
process.env.SUPABASE_SECRET_KEY='sb_secret_example';

// Simula uma chamada autenticada controlando as respostas do PostgREST por tabela/método/consulta.
async function simulate(role,route,method,body,{conflito=false}={}){
 const fetchOld=globalThis.fetch;
 const calls=[];
 const actor={id:USER,ativo:true,perfil:role,loja_id:'151',nome:'Conferente',nome_normalizado:'conferente',matricula:null,pin_hash:hashPin('123456'),tentativas:0,bloqueado_ate:null};
 globalThis.fetch=async(url,params)=>{
   const u=new URL(url);const endpoint=u.pathname.split('/rest/v1/')[1];const q=u.search;
   calls.push({endpoint,method:params.method,query:q,body:params.body?JSON.parse(params.body):null});
   let out=null;
   if(endpoint==='sessoes') out=params.method==='DELETE'?[]:[session];
   else if(endpoint==='usuarios'){
     if(params.method==='GET') out = q.includes('nome_normalizado') ? (conflito?[{id:'99999999-9999-4999-8999-999999999999'}]:[]) : [actor];
     else out=[{...actor}];
   }
   else if(endpoint==='mapa_lancamentos') out=[];
   else if(endpoint==='auditoria') out=[];
   return {ok:true,status:200,text:async()=>JSON.stringify(out)};
 };
 const result={statusCode:0,setHeader(){},end(data){this.data=JSON.parse(data);}};
 try{await handler({url:'/api/index.js?route='+route,method,headers:{host:'localhost',authorization:'Bearer '+token},body},result);}
 finally{globalThis.fetch=fetchOld;}
 return {result,calls};
}

test('conta/senha: funcionário troca o próprio PIN sem usar a rotina do Geral',async()=>{
 const {result,calls}=await simulate('funcionario','conta/senha','POST',{pinAtual:'123456',pinNovo:'654321',confirmacao:'654321'});
 assert.equal(result.statusCode,200);
 assert.equal(result.data.sucesso,true);
 assert.ok(!calls.some(c=>c.endpoint==='rpc/alterar_pin_geral'),'não deve usar a RPC exclusiva do Geral');
 const patch=calls.find(c=>c.endpoint==='usuarios'&&c.method==='PATCH'&&c.body?.pin_hash);
 assert.ok(patch,'grava novo hash');
 assert.match(patch.body.pin_hash,/^scrypt\$/);
 const del=calls.find(c=>c.endpoint==='sessoes'&&c.method==='DELETE');
 assert.ok(del&&del.query.includes('token_hash=neq.'),'encerra apenas as outras sessões');
 assert.ok(!JSON.stringify(calls).includes('654321'),'o PIN em claro nunca vai ao banco');
});

test('conta/senha: PIN atual errado não grava novo PIN',async()=>{
 const {result,calls}=await simulate('admin','conta/senha','POST',{pinAtual:'000000',pinNovo:'654321',confirmacao:'654321'});
 assert.ok(result.statusCode>=400);
 assert.ok(!calls.some(c=>c.endpoint==='usuarios'&&c.method==='PATCH'&&c.body?.pin_hash),'não altera o hash');
});

test('conta/perfil: altera só a matrícula, sem cascata de mapas',async()=>{
 const {result,calls}=await simulate('funcionario','conta/perfil','PATCH',{matricula:'0123'});
 assert.equal(result.statusCode,200);
 const patch=calls.find(c=>c.endpoint==='usuarios'&&c.method==='PATCH');
 assert.equal(patch.body.matricula,'123','matrícula normalizada remove zeros à esquerda');
 assert.ok(!calls.some(c=>c.endpoint==='mapa_lancamentos'),'matrícula não mexe nos mapas');
});

test('conta/perfil: trocar o nome atualiza o usuário e os mapas vinculados',async()=>{
 const {result,calls}=await simulate('funcionario','conta/perfil','PATCH',{nome:'Maria Souza'});
 assert.equal(result.statusCode,200);
 const patch=calls.find(c=>c.endpoint==='usuarios'&&c.method==='PATCH');
 assert.equal(patch.body.nome,'Maria Souza');
 assert.equal(patch.body.nome_normalizado,'maria souza');
 const cascata=calls.filter(c=>c.endpoint==='mapa_lancamentos'&&c.method==='PATCH');
 assert.equal(cascata.length,2,'atualiza mapas por id e mapas legados pelo nome antigo');
});

test('conta/perfil: nome já usado por outro na loja é recusado',async()=>{
 const {result,calls}=await simulate('funcionario','conta/perfil','PATCH',{nome:'Maria Souza'},{conflito:true});
 assert.equal(result.statusCode,409);
 assert.ok(!calls.some(c=>c.endpoint==='usuarios'&&c.method==='PATCH'),'não grava quando há conflito');
});
