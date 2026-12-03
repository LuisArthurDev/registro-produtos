import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash, randomUUID} from 'node:crypto';
import handler from '../api/index.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sha=t=>createHash('sha256').update(t).digest('hex');
const USERS={ana:'1'.repeat(64),bruno:'2'.repeat(64)},AGENTE='a'.repeat(64),ATIVAS=['abrindo','aberta','finalizando','erro'];
const EAN='3401399373237',MSG_X='Cancelado no site. O programa do PC vai apertar o X no Procfit.';

/** Banco falso com as regras reais: 1 conferência no Procfit por loja, (conferencia_id, seq) único. */
function banco(){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const confs=[],itens=[];let n=0;
 const filtra=(lista,q)=>lista.filter(r=>[...q.entries()].every(([c,v])=>{
  if(['select','order','limit','offset','on_conflict'].includes(c))return true;
  if(v.startsWith('eq.'))return String(r[c]??'')===v.slice(3);
  if(v.startsWith('neq.'))return String(r[c]??'')!==v.slice(4);
  if(v.startsWith('in.('))return v.slice(4,-1).split(',').includes(String(r[c]));
  if(v==='is.null')return r[c]==null;
  return true;}));
 const resp=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json'}});
 const ordena=(r,o)=>o==='criado_em.asc'?[...r].sort((a,b)=>a.n-b.n):o==='seq.desc'?[...r].sort((a,b)=>b.seq-a.seq):o==='seq.asc'?[...r].sort((a,b)=>a.seq-b.seq):r;
 const conflito=(c,sit)=>ATIVAS.includes(sit)&&confs.some(o=>o!==c&&o.loja_id===c.loja_id&&ATIVAS.includes(o.situacao));
 globalThis.fetch=async(url,opts={})=>{
  await new Promise(r=>setTimeout(r,Math.random()*8));
  const p=new URL(url),t=p.pathname.split('/rest/v1/')[1],m=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  if(t==='sessoes'){const e=Object.entries(USERS).find(([,x])=>q.get('token_hash')===`eq.${sha(x)}`);
   return resp(e?[{token_hash:sha(e[1]),usuario_id:randomUUID(),expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,usuario:{id:randomUUID(),nome:e[0],loja_id:'151',perfil:'admin',ativo:true}}]:[]);}
  if(t==='romaneio_agentes')return resp(m!=='GET'?[]:q.get('token_hash')&&q.get('token_hash')!==`eq.${sha(AGENTE)}`?[]:[{loja_id:'151',ultimo_contato:new Date().toISOString()}]);
  if(t==='romaneio_conferencias'){
   if(m==='GET')return resp(ordena(filtra(confs,q),q.get('order')));
   if(m==='POST'){const novos=[].concat(body).map(b=>({id:randomUUID(),n:n++,situacao:'abrindo',procfit_conferencia:null,finalizar_pedido_em:null,...b}));
    if(novos.some(c=>conflito(c,c.situacao)))return resp({code:'23505',message:'duplicate key'},409);
    confs.push(...novos);return resp(novos,201);}
   if(m==='PATCH'){const alvo=filtra(confs,q);if(alvo.some(c=>conflito(c,body.situacao)))return resp({code:'23505',message:'duplicate key'},409);
    alvo.forEach(c=>Object.assign(c,body));return resp(alvo);}
  }
  if(t==='romaneio_itens'){
   if(m==='GET'){const r=ordena(filtra(itens,q),q.get('order'));return resp(q.get('select')==='seq'?r.slice(0,1):r);}
   if(m==='POST'){if(itens.some(i=>i.conferencia_id===body.conferencia_id&&i.seq===body.seq))return resp({code:'23505',message:'duplicate seq'},409);
    const i={id:randomUUID(),situacao:'pendente',...body};itens.push(i);return resp([i],201);}
   if(m==='PATCH'){const alvo=filtra(itens,q);alvo.forEach(i=>Object.assign(i,body));return resp(alvo);}
  }
  if(t==='produtos')return resp([{codigo_interno:'90581',descricao:'PRODUTO TESTE'}]);
  return resp(m==='GET'?[]:null);                // romaneio_notas, auditoria…
 };
 async function call(quem,route,method='GET',body={}){
  const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
  const headers=quem==='pc'?{host:'t','x-agente-token':AGENTE}:{host:'t',authorization:'Bearer '+USERS[quem]};
  await handler({url:'/api/index.js?route='+route,method,headers,body},res);return res;
 }
 /** O programa do PC: faz tudo o que houver e devolve as ações na ordem. */
 async function pc(){
  const feitas=[];
  for(let i=0;i<60;i++){const p=(await call('pc','agente/romaneios/proximo')).data;if(p.acao==='nada')break;
   feitas.push(`${p.acao} ${p.conferencia.romaneio}`);
   const b={conferencia_id:p.conferencia.id,acao:p.acao,sucesso:true};
   if(p.acao==='abrir')b.procfit_conferencia=String(18900000+i);
   if(p.acao==='item')b.item_id=p.item.id;
   await call('pc','agente/romaneios/resultado','POST',b);}
  return feitas;
 }
 const porRom=r=>confs.find(c=>c.romaneio===r&&c.situacao!=='cancelada');
 return {confs,itens,call,pc,porRom,
  close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}

test('V118: o próximo romaneio entra na fila, recebe bipes e finalização antecipada; o PC abre e finaliza sozinho',async()=>{
 const b=banco();try{
  assert.equal((await b.call('ana','romaneios','POST',{romaneio:'1001',volumes:1})).data.conferencia.situacao,'abrindo');
  const r2=await b.call('bruno','romaneios','POST',{romaneio:'1002',volumes:2});
  assert.equal(r2.statusCode,200,r2.data?.mensagem);assert.equal(r2.data.fila,true);assert.equal(r2.data.conferencia.situacao,'fila');
  const dup=await b.call('ana','romaneios','POST',{romaneio:'1002',volumes:1});
  assert.equal(dup.statusCode,409);assert.match(dup.data.mensagem,/1002 já está na fila/);
  // bipes nos dois ao mesmo tempo (o 1002 ainda nem foi ao Procfit)
  for(const [quem,rom] of [['ana','1001'],['bruno','1002'],['bruno','1002']])
   assert.equal((await b.call(quem,'romaneios/itens','POST',{conferencia_id:b.porRom(rom).id,codigo:EAN,quantidade:1,lote:'L'})).statusCode,200);
  const tela=(await b.call('ana','romaneios')).data;
  assert.equal(tela.ativa.romaneio,'1001');assert.deepEqual(tela.fila.map(c=>[c.romaneio,c.itens.length]),[['1002',2]]);
  assert.ok(!tela.conferencias.some(c=>c.romaneio==='1002'),'fila não aparece no histórico');
  // finalização do 1002 pedida antes de ele abrir; depois disso não aceita mais itens
  assert.equal((await b.call('bruno','romaneios/finalizar','POST',{conferencia_id:b.porRom('1002').id})).data.antecipado,true);
  assert.equal(b.porRom('1002').situacao,'fila');
  assert.equal((await b.call('bruno','romaneios/itens','POST',{conferencia_id:b.porRom('1002').id,codigo:EAN,quantidade:1,lote:'L'})).statusCode,409);
  assert.deepEqual(await b.pc(),['abrir 1001','item 1001']);
  await b.call('ana','romaneios/finalizar','POST',{conferencia_id:b.porRom('1001').id});
  assert.deepEqual(await b.pc(),['finalizar 1001','abrir 1002','item 1002','item 1002','finalizar 1002'],'abre o próximo da fila sozinho');
  assert.deepEqual(b.confs.map(c=>`${c.romaneio}=${c.situacao}`),['1001=finalizada','1002=finalizada']);
 }finally{b.close();}
});

test('V118: dois logins iniciando ao mesmo tempo: um vai ao Procfit, o outro para a fila (nenhum é recusado)',async()=>{
 const b=banco();try{
  const rs=await Promise.all([b.call('ana','romaneios','POST',{romaneio:'2001',volumes:1}),b.call('bruno','romaneios','POST',{romaneio:'2002',volumes:1})]);
  assert.deepEqual(rs.map(r=>r.statusCode),[200,200]);
  assert.deepEqual(b.confs.map(c=>c.situacao).sort(),['abrindo','fila']);
 }finally{b.close();}
});

test('V118: bipes em rajada no mesmo romaneio são todos gravados, sem número repetido',async()=>{
 const b=banco();try{
  await b.call('ana','romaneios','POST',{romaneio:'3001',volumes:1});await b.pc();
  const id=b.porRom('3001').id;
  const rs=await Promise.all(Array.from({length:6},(_,i)=>b.call(i%2?'bruno':'ana','romaneios/itens','POST',{conferencia_id:id,codigo:EAN,quantidade:i+1,lote:'L'+i})));
  assert.deepEqual(rs.map(r=>r.statusCode),Array(6).fill(200),rs.map(r=>r.data?.mensagem).join('|'));
  assert.equal(new Set(b.itens.map(i=>i.seq)).size,6);
 }finally{b.close();}
});

test('V118: item com erro pode ser excluído para bipar de novo; item já no Procfit não',async()=>{
 const b=banco();try{
  await b.call('ana','romaneios','POST',{romaneio:'4001',volumes:1});await b.pc();
  const id=b.porRom('4001').id;
  await b.call('ana','romaneios/itens','POST',{conferencia_id:id,codigo:EAN,quantidade:1,lote:'A'});
  const [it]=b.itens;
  await b.call('pc','agente/romaneios/resultado','POST',{conferencia_id:id,acao:'item',item_id:it.id,sucesso:false,mensagem:'Produto não pertence'});
  assert.equal(it.situacao,'erro');assert.equal(b.porRom('4001').situacao,'erro');
  const del=await b.call('ana','romaneios/itens','DELETE',{id:it.id});
  assert.equal(del.statusCode,200);assert.equal(del.data.retomada,true);
  assert.equal(it.situacao,'cancelado');assert.equal(b.porRom('4001').situacao,'aberta','excluir já retoma a conferência');
  assert.equal((await b.call('ana','romaneios/itens','POST',{conferencia_id:id,codigo:EAN,quantidade:1,lote:'B'})).statusCode,200,'bipa de novo sem tocar em Retomar');
  assert.deepEqual(await b.pc(),['item 4001']);
  const lancado=b.itens.find(i=>i.situacao==='lancado');
  assert.equal((await b.call('ana','romaneios/itens','DELETE',{id:lancado.id})).statusCode,409);
 }finally{b.close();}
});

test('V118: cancelar um romaneio da fila não pede o X no Procfit e ele volta para os pendentes',async()=>{
 const b=banco();try{
  await b.call('ana','romaneios','POST',{romaneio:'5001',volumes:1});
  await b.call('ana','romaneios','POST',{romaneio:'5002',volumes:1});
  const fila=b.porRom('5002');
  assert.equal((await b.call('ana','romaneios/cancelar','POST',{conferencia_id:fila.id})).statusCode,200);
  assert.equal(fila.situacao,'cancelada');assert.notEqual(fila.mensagem,MSG_X);
  assert.ok(b.confs.some(c=>c.romaneio==='5002'&&c.situacao==='pendente'),'voltou para os pendentes');
  assert.deepEqual(await b.pc(),['abrir 5001'],'nada de X para o cancelado da fila');
 }finally{b.close();}
});

test('V118: SQL 054 e tela (fila, conferidos ocultos, excluir item com erro)',()=>{
 const s=read('supabase/054_fila_romaneios_v118.sql');
 assert.match(s,/'pendente','fila','abrindo'/);assert.match(s,/uq_romaneio_em_andamento/);
 const t=read('public/assets/telas/romaneios.js');
 assert.match(t,/data-rom-conferidos/);assert.match(t,/Mostrar conferidos/);assert.match(t,/Próximo romaneio/);
 assert.match(t,/\['pendente','erro'\]\.includes\(i\.situacao\)/);
});
