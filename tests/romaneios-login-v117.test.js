import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {cifrarLogin, decifrarLogin} from '../api/_lib/romaneios.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ADM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const token='7'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const chaveAgente='e'.repeat(64),hashAgente=createHash('sha256').update(chaveAgente).digest('hex');
const H={'x-agente-token':chaveAgente};

/** Banco simulado só com o necessário: sessão do conferente e a linha do programa do PC (com as colunas login_*). */
function ambiente(agente={}){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const linha={loja_id:'151',ultimo_contato:new Date().toISOString(),versao:'conector-romaneio-8.13',...agente},chamadas=[];
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),table=p.pathname.split('/rest/v1/')[1],method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  chamadas.push({table,method,body,q});let data=[];
  if(table==='sessoes')data=[{token_hash:hash,usuario_id:ADM,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,usuario:{id:ADM,nome:'Conferente',loja_id:'151',perfil:'admin',ativo:true}}];
  if(table==='romaneio_agentes'){
   if(method==='GET')data=!q.get('token_hash')||q.get('token_hash')===`eq.${hashAgente}`?[{...linha}]:[];
   else if(method==='PATCH'){
    const cond=q.get('login_senha_em');
    if(cond&&cond!==`eq.${linha.login_senha_em}`)data=[];
    else{Object.assign(linha,body);data=[{...linha}];}
   }
  }
  if(table==='auditoria')data=null;
  return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
 };
 return {linha,chamadas,
  async call(route,method='GET',body={},headers={}){
   const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
   await handler({url:'/api/index.js?route='+route,method,headers:{host:'mock.test',authorization:'Bearer '+token,...headers},body},res);return res;
  },
  close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}

test('V117: senha do Procfit é cifrada (AES-GCM) e não aparece em texto puro',()=>{
 const u=process.env.SUPABASE_SECRET_KEY;process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 try{
  const c=cifrarLogin({usuario:'LUIS RIBEIRO',senha:'Segredo#123'});
  assert.match(c,/^v1:/);assert.ok(!c.includes('Segredo'));
  assert.deepEqual(decifrarLogin(c),{usuario:'LUIS RIBEIRO',senha:'Segredo#123'});
  assert.notEqual(cifrarLogin({usuario:'a',senha:'b'}),cifrarLogin({usuario:'a',senha:'b'}),'IV novo a cada vez');
  const [v,iv,tag,ct]=c.split(':');
  assert.throws(()=>decifrarLogin([v,iv,tag,Buffer.from('x'+Buffer.from(ct,'base64').toString('latin1'),'latin1').toString('base64')].join(':')));
 }finally{if(u===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=u;}
});

test('V117: o programa do PC pede o login, o site mostra o quadro e a senha vai uma vez só',async()=>{
 const e=ambiente();try{
  assert.equal((await e.call('romaneios/login','POST',{usuario:'LUIS',senha:'x'})).statusCode,409,'sem pedido do PC não aceita senha');
  assert.equal((await e.call('agente/romaneios/login','POST',{etapa:'pedir',usuario:'LUIS RIBEIRO'},H)).statusCode,200);
  const tela=await e.call('romaneios');
  assert.equal(tela.statusCode,200,tela.data?.mensagem);
  assert.equal(tela.data.agente.login.usuario,'LUIS RIBEIRO');assert.equal(tela.data.agente.login.enviado,false);
  assert.equal((await e.call('agente/romaneios/login','GET',{},H)).data.senha,null,'ainda sem senha');
  assert.equal((await e.call('romaneios/login','POST',{usuario:'',senha:'x'})).statusCode,422);
  assert.equal((await e.call('romaneios/login','POST',{usuario:'LUIS RIBEIRO',senha:''})).statusCode,422);
  assert.equal((await e.call('romaneios/login','POST',{usuario:'LUIS RIBEIRO',senha:'Segredo#123'})).statusCode,200);
  assert.ok(!JSON.stringify(e.chamadas.filter(c=>c.table!=='romaneio_agentes'||c.method!=='GET')).includes('Segredo'),'senha nunca vai em texto puro ao banco');
  assert.equal((await e.call('romaneios')).data.agente.login.enviado,true);
  const r=await e.call('agente/romaneios/login','GET',{},H);
  assert.deepEqual([r.data.pedido,r.data.usuario,r.data.senha],[true,'LUIS RIBEIRO','Segredo#123']);
  assert.equal(e.linha.login_senha,null,'apagada ao ser buscada');
  assert.equal((await e.call('agente/romaneios/login','GET',{},H)).data.senha,null,'segunda busca não traz a senha');
  assert.equal((await e.call('agente/romaneios/login','POST',{etapa:'fim'},H)).statusCode,200);
  assert.equal(e.linha.login_pedido_em,null);
  assert.equal((await e.call('romaneios')).data.agente.login,null,'quadro some depois do login');
  assert.equal((await e.call('agente/romaneios/login','GET',{},H)).data.pedido,false);
  assert.equal((await e.call('agente/romaneios/login','POST',{etapa:'x'},H)).statusCode,422);
 }finally{e.close();}
});

test('V117: senha velha (mais de 3 min) não é entregue; cancelar no site apaga o pedido',async()=>{
 const velho=new Date(Date.now()-5*60000).toISOString();
 let e=ambiente({login_pedido_em:new Date().toISOString(),login_senha:'v1:a:b:c',login_senha_em:velho});try{
  const r=await e.call('agente/romaneios/login','GET',{},H);
  assert.deepEqual([r.data.pedido,r.data.senha],[true,null]);assert.equal(e.linha.login_senha,null);
 }finally{e.close();}
 e=ambiente({login_pedido_em:new Date(Date.now()-20*60000).toISOString()});try{
  assert.equal((await e.call('agente/romaneios/login','GET',{},H)).data.pedido,false,'pedido de mais de 15 min expira');
 }finally{e.close();}
 e=ambiente({login_pedido_em:new Date().toISOString(),login_mensagem:'Senha inválida'});try{
  assert.equal((await e.call('romaneios')).data.agente.login.mensagem,'Senha inválida');
  assert.equal((await e.call('romaneios/login/cancelar','POST',{})).statusCode,200);
  assert.equal(e.linha.login_pedido_em,null);
 }finally{e.close();}
});

test('V117: SQL 053 e quadro de login na aba Romaneios',()=>{
 const s=read('supabase/053_login_procfit_v117.sql');
 for(const c of ['login_pedido_em','login_usuario','login_mensagem','login_senha','login_senha_em'])assert.match(s,new RegExp(`ADD COLUMN IF NOT EXISTS ${c}\\b`));
 const t=read('public/assets/telas/romaneios.js');
 assert.match(t,/O Procfit pediu login/);assert.match(t,/type="password"/);assert.match(t,/\/romaneios\/login/);
 assert.match(t,/chave === chaveLogin\) return/,'não redesenha o formulário enquanto a senha é digitada');
});
