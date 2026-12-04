import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {proximaAcao, linhaNaGrade, itensAjuste} from '../api/_lib/romaneios.js';
import {codigosAMais, sugestaoAjuste} from '../public/assets/telas/romaneios.js';

const ADM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',CONF='cccccccc-cccc-4ccc-8ccc-cccccccccccc',ITEM='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const token='7'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const chaveAgente='e'.repeat(64),hashAgente=createHash('sha256').update(chaveAgente).digest('hex');
const H={authorization:'','x-agente-token':chaveAgente};

function ambiente({ativa=null,itens=[]}={}){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const chamadas=[];
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),table=p.pathname.split('/rest/v1/')[1],method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  chamadas.push({table,method,body,q});let data=[];
  if(table==='sessoes')data=[{token_hash:hash,usuario_id:ADM,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,usuario:{id:ADM,nome:'Conferente',loja_id:'151',perfil:'admin',ativo:true}}];
  if(table==='romaneio_agentes')data=method==='GET'?(!q.get('token_hash')||q.get('token_hash')===`eq.${hashAgente}`?[{loja_id:'151',ultimo_contato:null}]:[]):null;
  if(table==='romaneio_conferencias'){
   const s=q.get('situacao');
   const filtro=(f,v)=>!f?true:f.startsWith('eq.')?v===f.slice(3):f.startsWith('in.(')?f.slice(4,-1).split(',').includes(v):true;
   const bate=!!ativa&&filtro(s,ativa.situacao)&&filtro(q.get('ajuste_situacao'),ativa.ajuste_situacao)&&filtro(q.get('mensagem'),ativa.mensagem??null);
   data=method==='GET'?(bate?[ativa]:[]):method==='PATCH'?(bate?[{...ativa,...body}]:[]):[{id:CONF,...body}];
  }
  if(table==='romaneio_itens')data=method==='GET'?itens:[{id:ITEM,...body}];
  if(table==='romaneio_notas')data=[];
  if(table==='auditoria')data=null;
  return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
 };
 return {chamadas,
  async call(route,method='GET',body={},headers={}){
   const res={statusCode:0,setHeader(){},end(s){this.data=JSON.parse(s);}};
   await handler({url:'/api/index.js?route='+route,method,headers:{host:'mock.test',authorization:'Bearer '+token,...headers},body},res);return res;
  },
  close(){globalThis.fetch=before;if(u===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=u;if(k===undefined)delete process.env.SUPABASE_SECRET_KEY;else process.env.SUPABASE_SECRET_KEY=k;}};
}
const conf=(situacao,extra={})=>({id:CONF,loja_id:'151',romaneio:'23049429',volumes:1,situacao,procfit_conferencia:'18921803',nota_id:null,...extra});
const patches=e=>e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH');

test('V128: Editar um Diverg. volta para a conferência guardando o nº do Procfit a corrigir',async()=>{
 let e=ambiente({ativa:conf('divergencia')});try{
  const r=await e.call('romaneios/editar','POST',{conferencia_id:CONF});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const b=patches(e).at(-1).body;
  assert.deepEqual([b.situacao,b.editar_procfit,b.procfit_conferencia,b.finalizar_pedido_em],['abrindo','18921803',null,null]);
  assert.equal(patches(e).at(-1).q.get('situacao'),'in.(divergencia)','só sai de "divergencia"');
 }finally{e.close();}
 for (const s of ['finalizada','aberta','cancelada']){ e=ambiente({ativa:conf(s)});try{
  assert.equal((await e.call('romaneios/editar','POST',{conferencia_id:CONF})).statusCode,409,s);
 }finally{e.close();} }
 e=ambiente({ativa:conf('divergencia',{nota_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'})});try{
  assert.equal((await e.call('romaneios/editar','POST',{conferencia_id:CONF})).statusCode,409,'já em nota');
 }finally{e.close();}
});

test('V128: o programa recebe "abrir" com editar=true e finaliza do mesmo jeito (Diverg. + Ctrl+G)',()=>{
 const a=proximaAcao(conf('abrindo',{procfit_conferencia:null,editar_procfit:'18921803'}),[]);
 assert.equal(a.acao,'abrir');assert.equal(a.conferencia.editar,true);assert.equal(a.conferencia.editar_procfit,'18921803');
 assert.equal(proximaAcao(conf('abrindo',{procfit_conferencia:null}),[]).conferencia.editar,undefined,'conferência nova não edita');
 const f=proximaAcao(conf('finalizando',{editar_procfit:'18921803'}),[{id:'1',seq:1,situacao:'lancado',modo:'F2'}]);
 assert.equal(f.acao,'finalizar');assert.equal(f.conferencia.editar,true);
});

test('V128: apagar vem antes dos itens novos e leva a linha do item na grade F2',()=>{
 const itens=[{id:'a',seq:1,situacao:'lancado',modo:'F2'},{id:'f1',seq:2,situacao:'lancado',modo:'F1'},{id:'x',seq:3,situacao:'cancelado',modo:'F2'},
  {id:'b',seq:4,situacao:'apagado',modo:'F2'},{id:'c',seq:5,situacao:'apagar',modo:'F2'},{id:'d',seq:6,situacao:'pendente',modo:'F2'}];
 const a=proximaAcao(conf('aberta'),itens);
 assert.equal(a.acao,'apagar');assert.equal(a.item.id,'c');assert.equal(a.item.linha,2,'só conta F2 que estão no Procfit');
 assert.equal(linhaNaGrade(itens,'a'),1);assert.equal(linhaNaGrade(itens,'b'),null);
 assert.equal(proximaAcao(conf('finalizando'),itens).acao,'apagar','apaga antes do Ctrl+G');
});

test('V128: pedir para apagar só vale para item F2 já no Procfit',async()=>{
 let e=ambiente({ativa:conf('aberta'),itens:[{id:ITEM,conferencia_id:CONF,situacao:'lancado',modo:'F2'}]});try{
  const r=await e.call('romaneios/itens/apagar','POST',{id:ITEM});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const p=e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='PATCH').at(-1);
  assert.equal(p.body.situacao,'apagar');assert.equal(p.q.get('situacao'),'eq.lancado');
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta'),itens:[{id:ITEM,conferencia_id:CONF,situacao:'pendente',modo:'F2'}]});try{
  assert.equal((await e.call('romaneios/itens/apagar','POST',{id:ITEM})).statusCode,409);
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta'),itens:[{id:ITEM,conferencia_id:CONF,situacao:'lancado',modo:'F1'}]});try{
  assert.equal((await e.call('romaneios/itens/apagar','POST',{id:ITEM})).statusCode,409,'F1 não');
 }finally{e.close();}
 e=ambiente({ativa:conf('divergencia'),itens:[{id:ITEM,conferencia_id:CONF,situacao:'lancado',modo:'F2'}]});try{
  assert.equal((await e.call('romaneios/itens/apagar','POST',{id:ITEM})).statusCode,409,'sem Editar antes');
 }finally{e.close();}
});

test('V128: resultado do apagar: OK → apagado; falha antes do OK → volta "No Procfit" e para',async()=>{
 let e=ambiente({ativa:conf('aberta')});try{
  const r=await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'apagar',item_id:ITEM,sucesso:true,esperado:[{produto:'8404',descricao:'X',qtde:2,conf:2}]},H);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='PATCH').at(-1).body.situacao,'apagado');
  assert.equal(patches(e).at(-1).body.esperado[0].conf,2);
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta')});try{
  await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'apagar',item_id:ITEM,sucesso:false,apagou:false,mensagem:'linha não achada'},H);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='PATCH').at(-1).body.situacao,'lancado');
  assert.equal(patches(e).at(-1).body.situacao,'erro');
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta')});try{
  await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'apagar',item_id:ITEM,sucesso:false,apagou:true,mensagem:'Diverg. não bateu'},H);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='PATCH').at(-1).body.situacao,'apagado','OK já apertado: não volta');
  assert.equal(patches(e).at(-1).body.situacao,'erro');
 }finally{e.close();}
});

test('V128: cancelar a correção volta para Diverg. (não vira pendente) e pede o X se já foi ao Procfit',async()=>{
 let e=ambiente({ativa:conf('aberta',{editar_procfit:'18921803'})});try{
  const r=await e.call('romaneios/cancelar','POST',{conferencia_id:CONF});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.edicao,true);
  const b=patches(e)[0].body;
  assert.equal(b.situacao,'divergencia');assert.match(b.mensagem,/apertar o X/);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='POST').length,0,'não cria pendente');
 }finally{e.close();}
 e=ambiente({ativa:conf('fila',{procfit_conferencia:null,editar_procfit:'18921803'})});try{
  await e.call('romaneios/cancelar','POST',{conferencia_id:CONF});
  const b=patches(e)[0].body;
  assert.equal(b.procfit_conferencia,'18921803');assert.doesNotMatch(b.mensagem,/apertar o X/);
 }finally{e.close();}
});

test('V128: o site marca como "a mais" o produto com Conferido > Esperado no Diverg. ou acima da lista importada',()=>{
 const c={esperado:[{produto:'0008404',qtde:2,conf:3},{produto:'90581',qtde:1,conf:1}],
  importado:[{codigo_interno:'777',quantidade:1}],itens:[{situacao:'lancado',codigo_interno:'777',quantidade:2},{situacao:'apagado',codigo_interno:'90581',quantidade:5}]};
 assert.deepEqual([...codigosAMais(c)].sort(),['777','8404']);
});

test('V128: tela tem Editar no Diverg., Apagar no item e a SQL 057',()=>{
 const tela=readFileSync(new URL('../public/assets/telas/romaneios.js',import.meta.url),'utf8');
 assert.match(tela,/data-rom-editar/);assert.match(tela,/data-rom-apagar/);assert.match(tela,/\/romaneios\/itens\/apagar/);
 const sql=readFileSync(new URL('../supabase/057_editar_divergencia_v128.sql',import.meta.url),'utf8');
 assert.match(sql,/editar_procfit/);assert.match(sql,/'apagar','apagado'/);
});

// ------------------------------------------------ V128: alterar o romaneio na Transferencia de Produtos entre Estoque
test('V128 ajuste: sugestão vem do Diverg. e a lista é validada',()=>{
 const s=sugestaoAjuste([{produto:'0078724',descricao:'LIFTACTIV',qtde:1,conf:0},{produto:'89161',qtde:1,conf:1},{produto:'5',qtde:1,conf:2}]);
 assert.deepEqual(s.map(x=>[x.produto,x.qtde_atual,x.qtde_nova]),[['78724',1,0],['5',1,2]]);
 assert.deepEqual(itensAjuste([{produto:'078724',qtde_atual:1,qtde_nova:0}]),[{produto:'78724',descricao:'',qtde_atual:1,qtde_nova:0}]);
 assert.throws(()=>itensAjuste([]),/pelo menos um/);
 assert.throws(()=>itensAjuste([{produto:'1',qtde_nova:-1}]),/inválida/);
 assert.throws(()=>itensAjuste([{produto:'1',qtde_nova:2},{produto:'01',qtde_nova:3}]),/duas vezes/);
 assert.throws(()=>itensAjuste([{produto:'1',qtde_atual:2,qtde_nova:2}]),/já está/);
});
test('V128 ajuste: pedir, o PC pega quando não há conferência, e informa o fim',async()=>{
 let e=ambiente({ativa:conf('divergencia')});try{
  const r=await e.call('romaneios/ajustar','POST',{conferencia_id:CONF,itens:[{produto:'78724',qtde_atual:1,qtde_nova:0}]});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const p=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(p.body.ajuste_situacao,'pendente');assert.equal(p.body.ajuste[0].qtde_nova,0);
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta')});try{
  assert.equal((await e.call('romaneios/ajustar','POST',{conferencia_id:CONF,itens:[{produto:'1',qtde_nova:1}]})).statusCode,409,'só com Diverg.');
 }finally{e.close();}
 e=ambiente({ativa:conf('divergencia',{ajuste_situacao:'pendente',ajuste:[{produto:'78724',qtde_nova:2}]})});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},H);
  assert.equal(p.data.acao,'ajuste',JSON.stringify(p.data));assert.equal(p.data.ajuste.romaneio,'23049429');assert.equal(p.data.ajuste.itens[0].qtde_nova,2);
  const i=await e.call('agente/romaneios/ajuste','POST',{id:CONF,etapa:'inicio'},H);assert.equal(i.statusCode,200,i.data?.mensagem);
  assert.equal(e.chamadas.at(-1).body?.ajuste_situacao??e.chamadas.filter(c=>c.method==='PATCH').at(-1).body.ajuste_situacao,'alterando');
 }finally{e.close();}
 e=ambiente({ativa:conf('divergencia',{ajuste_situacao:'alterando'})});try{
  const f=await e.call('agente/romaneios/ajuste','POST',{id:CONF,etapa:'fim',sucesso:true},H);assert.equal(f.statusCode,200,f.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.method==='PATCH').at(-1).body.ajuste_situacao,'alterado','sem gravar: o usuário grava no Procfit');
  assert.equal((await e.call('romaneios/ajustar/acao','POST',{conferencia_id:CONF,tipo:'cancelar'})).statusCode,409,'não cancela no meio');
 }finally{e.close();}
});
test('V128 ajuste: SQL 057 cria as colunas da alteração',()=>{
 const s=readFileSync(new URL('../supabase/057_editar_divergencia_v128.sql',import.meta.url),'utf8');
 assert.match(s,/ajuste jsonb/);assert.match(s,/'pendente','alterando','alterado','gravado','erro','cancelado'/);
});test('V128 ajuste: gravado e Diverg. relido sem diferença = romaneio Finalizado',async()=>{
 const e=ambiente({ativa:conf('divergencia',{ajuste_situacao:'alterando'})});try{
  const esperado=[{produto:'78724',descricao:'LIFTACTIV',qtde:2,conf:2}];
  const f=await e.call('agente/romaneios/ajuste','POST',{id:CONF,etapa:'fim',sucesso:true,gravado:true,esperado,divergencia:false},H);
  assert.equal(f.statusCode,200,f.data?.mensagem);
  const b=e.chamadas.filter(c=>c.method==='PATCH').at(-1).body;
  assert.equal(b.ajuste_situacao,'gravado');assert.equal(b.situacao,'finalizada');assert.equal(b.esperado.length,1);
 }finally{e.close();}
});test('V128 ajuste: Diverg. vazio (só lista produtos com diferença) = romaneio Finalizado',async()=>{
 const e=ambiente({ativa:conf('divergencia',{ajuste_situacao:'alterando'})});try{
  const f=await e.call('agente/romaneios/ajuste','POST',{id:CONF,etapa:'fim',sucesso:true,gravado:true,esperado:[],divergencia:false},H);
  assert.equal(f.statusCode,200,f.data?.mensagem);
  const b=e.chamadas.filter(c=>c.method==='PATCH').at(-1).body;
  assert.equal(b.ajuste_situacao,'gravado');assert.equal(b.situacao,'finalizada');assert.equal(b.esperado.length,0);
 }finally{e.close();}
});