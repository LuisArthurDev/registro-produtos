import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import handler from '../api/index.js';
import {modoDoCodigo, proximaAcao} from '../api/_lib/romaneios.js';
import {modoDoCodigo as modoTela} from '../public/assets/telas/romaneios.js';
import {montarRomaneios, validadeImportada} from '../public/assets/romaneio-importacao.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ADM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',CONF='cccccccc-cccc-4ccc-8ccc-cccccccccccc',ITEM='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const token='7'.repeat(64),hash=createHash('sha256').update(token).digest('hex');
const chaveAgente='e'.repeat(64),hashAgente=createHash('sha256').update(chaveAgente).digest('hex');

function ambiente({perfil='admin',ativa=null,itens=[],agente=true,nota=null}={}){
 const before=globalThis.fetch,u=process.env.SUPABASE_URL,k=process.env.SUPABASE_SECRET_KEY;
 process.env.SUPABASE_URL='https://mock.supabase.co';process.env.SUPABASE_SECRET_KEY='sb_secret_mock';
 const chamadas=[];
 globalThis.fetch=async(url,opts={})=>{
  const p=new URL(url),table=p.pathname.split('/rest/v1/')[1],method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null,q=p.searchParams;
  chamadas.push({table,method,body,q});let data=[];
  if(table==='sessoes')data=[{token_hash:hash,usuario_id:ADM,expira_em:'2099-01-01T00:00:00Z',ultima_atividade:new Date().toISOString(),manter_conectado:true,usuario:{id:ADM,nome:'Conferente',loja_id:'151',perfil,ativo:true}}];
  if(table==='romaneio_agentes')data=method==='GET'?(agente&&(!q.get('token_hash')||q.get('token_hash')===`eq.${hashAgente}`)?[{loja_id:'151',ultimo_contato:null}]:[]):null;
  if(table==='romaneio_conferencias'){
   if(method==='GET'){const s=q.get('situacao');   // respeita o filtro de situação (eq./in./neq.)
    const bate=!ativa?false:!s?true:s.startsWith('eq.')?ativa.situacao===s.slice(3):s.startsWith('neq.')?ativa.situacao!==s.slice(4):s.startsWith('in.(')?s.slice(4,-1).split(',').includes(ativa.situacao):true;
    const rom=q.get('romaneio'),aj=q.get('ajuste_situacao');   // V118: filtro por romaneio; V128: filtro da alteração
    const imp=q.get('importado');   // V160: filtro "sem lista"
    data=bate&&(!aj||aj===`eq.${ativa.ajuste_situacao}`)&&(!rom||!rom.startsWith('eq.')||rom===`eq.${ativa.romaneio}`)
     &&(imp!=='is.null'||!(Array.isArray(ativa.importado)&&ativa.importado.length))?[ativa]:[];}
   else if(method==='POST')data=[{id:CONF,situacao:'abrindo',...body}];
   else data=ativa?[{...ativa,...body}]:[];
  }
  if(table==='romaneio_itens'){
   if(method==='GET')data=q.get('select')==='seq'?(itens.length?[{seq:itens.length}]:[]):itens;
   else if(method==='POST')data=[{id:ITEM,...body}];
   else data=[{id:ITEM,...body}];
  }
  if(table==='romaneio_notas'){
   const s=q.get('situacao'),bate=!nota?false:!s?true:s.startsWith('eq.')?nota.situacao===s.slice(3):s.startsWith('in.(')?s.slice(4,-1).split(',').includes(nota.situacao):true;
   data=method==='GET'?(bate?[nota]:[]):method==='POST'?[{id:NOTA,...body}]:(bate?[{...nota,...body}]:[]);
  }  if(table==='produtos')data=[{codigo_interno:'90581',descricao:'ATODERM GEL BANHO 205G'}];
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
const NOTA='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const conf=(situacao,extra={})=>({id:CONF,loja_id:'151',romaneio:'22966802',volumes:1,situacao,procfit_conferencia:situacao==='abrindo'?null:'18909023',...extra});

test('V100: código L+10 dígitos é etiqueta (F1); EAN é F2; outro código é recusado',()=>{
 assert.deepEqual(modoDoCodigo('L0001661386'),{modo:'F1',codigo:'L0001661386'});
 assert.deepEqual(modoDoCodigo('l0001661386'),{modo:'F1',codigo:'L0001661386'});
 assert.equal(modoDoCodigo('3401399373237').modo,'F2');
 assert.throws(()=>modoDoCodigo('L123'),/Código inválido/);
 assert.equal(modoTela('L0001661386'),'F1');assert.equal(modoTela('7891142205612'),'F2');
});

test('V100: próxima ação do programa: abrir → itens em ordem → finalizar (nunca finaliza com item com erro)',()=>{
 assert.equal(proximaAcao(conf('abrindo'),[]).acao,'abrir');
 const itens=[{id:'2',seq:2,situacao:'pendente'},{id:'1',seq:1,situacao:'pendente'},{id:'0',seq:0,situacao:'lancado'}];
 assert.equal(proximaAcao(conf('aberta'),itens).item.id,'1');
 assert.equal(proximaAcao(conf('finalizando'),itens).acao,'item','itens pendentes saem antes do Ctrl+G');
 assert.equal(proximaAcao(conf('finalizando'),[{seq:1,situacao:'lancado'}]).acao,'finalizar');
 assert.equal(proximaAcao(conf('finalizando'),[{seq:1,situacao:'erro'}]).acao,'nada');
 assert.equal(proximaAcao(conf('aberta'),[{seq:1,situacao:'lancado'}]).acao,'nada');
 assert.equal(proximaAcao(conf('erro'),[]).acao,'nada');
});

test('V100: só o conferente (admin) usa a tela; funcionário recebe 403',async()=>{
 const e=ambiente({perfil:'funcionario'});try{const r=await e.call('romaneios');assert.equal(r.statusCode,403);}finally{e.close();}
});

test('V100/V118: iniciar conferência valida romaneio/volumes; com outra em andamento a nova entra na fila',async()=>{
 let e=ambiente();try{
  assert.equal((await e.call('romaneios','POST',{romaneio:'22A',volumes:1})).statusCode,422);
  assert.equal((await e.call('romaneios','POST',{romaneio:'22966802',volumes:0})).statusCode,422);
  const r=await e.call('romaneios','POST',{romaneio:'22966802',volumes:1});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const ins=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='POST');
  assert.deepEqual({romaneio:ins.body.romaneio,volumes:ins.body.volumes,loja_id:ins.body.loja_id},{romaneio:'22966802',volumes:1,loja_id:'151'});
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta')});try{
  const r=await e.call('romaneios','POST',{romaneio:'1',volumes:1});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.fila,true);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='POST').at(-1).body.situacao,'fila');
  const dup=await e.call('romaneios','POST',{romaneio:'22966802',volumes:1});
  assert.equal(dup.statusCode,409);assert.match(dup.data.mensagem,/22966802 já está em andamento/);
 }finally{e.close();}
});

test('V100/V136: item F2 com lote opcional (validade opcional) e puxa o produto do catálogo; etiqueta F1 vai sem lote',async()=>{
 const e=ambiente({ativa:conf('aberta')});try{
  { const s=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:1}); assert.equal(s.statusCode,200,'V136: sem lote é aceito'); assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body.lote,null); }
  assert.equal((await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:1,lote:'X',validade:'2027-02-30'})).statusCode,422,'validade inválida');
  const semValidade=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:1,lote:'42192br'});
  assert.equal(semValidade.statusCode,200,semValidade.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body.validade,null);
  const r=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:2,lote:'42192br',validade:'2027-03-31'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const f2=e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body;
  assert.deepEqual([f2.modo,f2.seq,f2.quantidade,f2.lote,f2.validade,f2.codigo_interno],['F2',1,2,'42192br','2027-03-31','90581']);
  const r1=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'L0001661386',quantidade:1,lote:'ignorado'});
  assert.equal(r1.statusCode,200,r1.data?.mensagem);
  const f1=e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body;
  assert.deepEqual([f1.modo,f1.lote,f1.validade],['F1',null,null]);
 }finally{e.close();}
});

test('V100: programa do PC sem chave ou com chave errada não acessa nada',async()=>{
 const e=ambiente();try{
  assert.equal((await e.call('agente/romaneios/proximo','GET',{},{authorization:''})).statusCode,401);
  assert.equal((await e.call('agente/romaneios/proximo','GET',{},{authorization:'','x-agente-token':'f'.repeat(64)})).statusCode,401);
 }finally{e.close();}
});

test('V103: sem conferência em andamento o programa recebe ativa=false (libera o PC)',async()=>{
 const e=ambiente();try{
  const p=await e.call('agente/romaneios/proximo','GET',{},{authorization:'','x-agente-token':chaveAgente});
  assert.equal(p.statusCode,200,p.data?.mensagem);assert.equal(p.data.acao,'nada');assert.equal(p.data.ativa,false);
 }finally{e.close();}
});

test('V100: programa recebe "abrir", devolve o número da conferência e depois finaliza com selo Diverg.',async()=>{
 let e=ambiente({ativa:conf('abrindo')});try{
  const h={authorization:'','x-agente-token':chaveAgente};
  const p=await e.call('agente/romaneios/proximo','GET',{},h);
  assert.equal(p.statusCode,200,p.data?.mensagem);assert.equal(p.data.acao,'abrir');assert.equal(p.data.conferencia.romaneio,'22966802');
  assert.equal(p.data.ativa,true,'V103: o programa sabe que há conferência em andamento');
  const r=await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'abrir',sucesso:true,procfit_conferencia:'18909023',
   esperado:[{produto:'90581',descricao:'ATODERM',qtde:2,conf:0}]},h);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const patch=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(patch.body.situacao,'aberta');assert.equal(patch.body.procfit_conferencia,'18909023');assert.equal(patch.body.esperado[0].qtde,2);
 }finally{e.close();}
 e=ambiente({ativa:conf('finalizando'),itens:[{id:ITEM,seq:1,situacao:'lancado'}]});try{
  const h={authorization:'','x-agente-token':chaveAgente};
  assert.equal((await e.call('agente/romaneios/proximo','GET',{},h)).data.acao,'finalizar');
  const r=await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'finalizar',sucesso:true,divergencia:true},h);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1).body.situacao,'divergencia');
 }finally{e.close();}
});

test('V100: erro do programa pausa a conferência e marca o item; finalizar com item em erro é recusado',async()=>{
 let e=ambiente({ativa:conf('aberta')});try{
  const h={authorization:'','x-agente-token':chaveAgente};
  const r=await e.call('agente/romaneios/resultado','POST',{conferencia_id:CONF,acao:'item',item_id:ITEM,sucesso:false,mensagem:'TFErro: Produto não pertence ao romaneio'},h);
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.find(c=>c.table==='romaneio_itens'&&c.method==='PATCH').body.situacao,'erro');
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1).body.situacao,'erro');
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta'),itens:[{id:ITEM,seq:1,situacao:'erro'}]});try{
  assert.equal((await e.call('romaneios/finalizar','POST',{conferencia_id:CONF})).statusCode,409);
 }finally{e.close();}
});

test('V100: aba Romaneios no Painel Conferente (menu, rota só do admin) e SQL 048 com uma conferência ativa por loja',()=>{
 const app=read('public/assets/app.js'),sql=read('supabase/048_conferencia_romaneio_v100.sql');
 assert.match(app,/\['romaneios','box-out','Retiradas'\]/);   // V155: menu "Romaneios" virou "Retiradas"
 assert.match(app,/case 'romaneios':if\(!\(isAdmin\(\)\|\|isGerente\(\)\)\)throw/);   // V166: gerente também
 assert.match(sql,/CREATE UNIQUE INDEX IF NOT EXISTS uq_romaneio_conferencia_ativa/);
 assert.match(sql,/romaneio_item_f2_lote CHECK \(modo='F1' OR lote IS NOT NULL\)/);
 assert.match(sql,/token_hash text NOT NULL UNIQUE/);
});

// V102: no Vercel, todo arquivo em api/ vira uma função própria e "ganha" da rewrite para api/index.js.
// api/romaneios.js fazia /api/romaneios responder 500 em produção (a aba Romaneios ficava vazia).
test('V102: nenhum arquivo solto em api/ tem o nome de uma rota chamada pela tela',()=>{
 const soltos=readdirSync(new URL('../api/',import.meta.url)).filter(f=>f.endsWith('.js')&&f!=='index.js').map(f=>f.slice(0,-3));
 const telas=readdirSync(new URL('../public/assets/telas/',import.meta.url)).map(f=>read('public/assets/telas/'+f)).join('\n')+read('public/assets/app.js');
 for (const nome of soltos) assert.doesNotMatch(telas,new RegExp(`request\\(['\`]/${nome}['\`?]`),`api/${nome}.js engoliria /api/${nome}`);
 assert.ok(!soltos.includes('romaneios')&&!soltos.includes('agente'));
});

test('V105: ver itens de um romaneio da lista e limpar só os cancelados',async()=>{
 let e=ambiente({ativa:conf('finalizada'),itens:[{id:ITEM,seq:1,modo:'F2',codigo:'7899706187565',quantidade:1,lote:'58Z71E',situacao:'lancado'}]});try{
  const r=await e.call('romaneios/itens&conferencia_id='+CONF);
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.conferencia.romaneio,'22966802');assert.equal(r.data.itens[0].lote,'58Z71E');
  assert.equal((await e.call('romaneios/itens&conferencia_id=abc')).statusCode,422,'id inválido');
 }finally{e.close();}
 e=ambiente({ativa:conf('cancelada')});try{
  const r=await e.call('romaneios/limpar','POST',{situacao:'cancelada'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').q.get('situacao'),'eq.cancelada');
  assert.equal((await e.call('romaneios/limpar','POST',{situacao:'aberta'})).statusCode,422,'não limpa conferência em andamento');
  await e.call('romaneios/limpar','POST',{});
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1).q.get('situacao'),'in.(finalizada,divergencia,cancelada)');
 }finally{e.close();}
});
test('V106: planilhas de romaneio: ODS sem validade (romaneio mesclado) e XLS com filial e data do Excel',()=>{
 const ods=[['Produto','Produto','Quantidade','Romaneio'],['96199','RIMEL CAP ACQUAFLORA','1','22728627'],['97045','BICO MAMAD JOAO E MARIA','2',''],
  ['97045','BICO MAMAD JOAO E MARIA','1',''],['8144','FELDENE 20MG 10CPS','2','22728612'],['','','',''],['x','sem codigo','1','']];
 const o=montarRomaneios(ods);
 assert.equal(o.temValidade,false);assert.equal(o.romaneios.length,2);
 assert.deepEqual(o.romaneios[0],{romaneio:'22728627',filial:null,itens:[
  {codigo_interno:'96199',descricao:'RIMEL CAP ACQUAFLORA',validade:null,quantidade:1},{codigo_interno:'97045',descricao:'BICO MAMAD JOAO E MARIA',validade:null,quantidade:3}]});
 assert.equal(o.avisos.length,1,'linha sem código vira aviso');
 const xls=[['Filial','Código','Descriçao','Validade','Qntd','Curva','Destino ','Romaneio'],[151,74747,'CETAPHIL ESP LIMP SUAVE 236ML',46477,2,'D',21,22966802],
  [151,90581,'ATODERM GEL BANHO 205G',46477,2,'E',21,'']];
 const x=montarRomaneios(xls);
 assert.equal(x.temValidade,true);assert.equal(x.romaneios[0].filial,'151');
 assert.deepEqual(x.romaneios[0].itens.map(i=>[i.codigo_interno,i.validade,i.quantidade]),[['74747','2027-03-31',2],['90581','2027-03-31',2]]);
 assert.equal(validadeImportada('31/03/2027'),'2027-03-31');assert.equal(validadeImportada('03/2027'),'2027-03-31');assert.equal(validadeImportada('31/02/2027'),null);
 assert.throws(()=>montarRomaneios([['Produto','Qtd'],['1','1']]),/Romaneio/);
});

test('V106: importar cria pendentes da loja, soma produto repetido e ignora outra filial',async()=>{
 const e=ambiente();try{
  const r=await e.call('romaneios/importar','POST',{arquivo:'V151 TTV QUEIMA.xls',romaneios:[
   {romaneio:'22966802',filial:'151',itens:[{codigo_interno:'074747',descricao:'CETAPHIL',validade:'2027-03-31',quantidade:2},{codigo_interno:'74747',quantidade:1}]},
   {romaneio:'22966803',filial:'152',itens:[{codigo_interno:'287',quantidade:1}]}]});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(r.data.criados,1);assert.deepEqual(r.data.ignorados.map(x=>x.romaneio),['22966803']);
  const ins=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='POST').body;
  assert.equal(ins.length,1);assert.equal(ins[0].situacao,'pendente');assert.equal(ins[0].volumes,1);
  assert.deepEqual(ins[0].importado,[{codigo_interno:'74747',descricao:'CETAPHIL',validade:'2027-03-31',quantidade:3}]);
  assert.equal((await e.call('romaneios/importar','POST',{romaneios:[{romaneio:'1',itens:[{codigo_interno:'1',quantidade:0}]}]})).statusCode,422);
  assert.equal((await e.call('romaneios/importar','POST',{romaneios:[]})).statusCode,422);
 }finally{e.close();}
 const e2=ambiente({ativa:conf('pendente',{procfit_conferencia:null})});try{    // reimportar atualiza o pendente
  const r=await e2.call('romaneios/importar','POST',{romaneios:[{romaneio:'22966802',itens:[{codigo_interno:'90581',quantidade:2}]}]});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.atualizados,1);assert.equal(r.data.criados,0);
 }finally{e2.close();}
});

test('V156: "Romaneios A fazer" — planilha só com a lista de romaneios (sem produtos)',async()=>{
 const lista=[['Registro','Movimento','Romaneio','Origem','Destino','Entidade Destino','Usuário'],['','08/10/2026','22627611','151','805','805','FULANO'],
  ['','08/10/2026','22631994','151','893','46','FULANO'],['','08/10/2026','22631994','151','893','46','FULANO'],['','','','','','','']];
 const o=montarRomaneios(lista);
 assert.equal(o.soLista,true);assert.equal(o.produtos,0);assert.deepEqual(o.avisos,[]);
 assert.deepEqual(o.romaneios,[{romaneio:'22627611',filial:null,itens:[]},{romaneio:'22631994',filial:null,itens:[]}]);
 assert.equal(montarRomaneios([['Produto','Produto','Quantidade','Romaneio'],['96199','RIMEL','1','22728627']]).soLista,false,'com produtos continua igual');
 assert.throws(()=>montarRomaneios([['Codigo','Romaneio'],['1','2']]),/Quantidade/,'só uma das colunas de produto: avisa a que falta');
 const e=ambiente();try{
  const r=await e.call('romaneios/importar','POST',{arquivo:'Romaneios A fazer.ods',romaneios:o.romaneios});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.criados,2);
  const ins=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='POST').body;
  assert.deepEqual(ins.map(x=>[x.romaneio,x.situacao,x.importado]),[['22627611','pendente',null],['22631994','pendente',null]]);
 }finally{e.close();}
 const e2=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:[{codigo_interno:'90581',quantidade:2}]})});try{   // não apaga a lista de produtos
  const r=await e2.call('romaneios/importar','POST',{romaneios:[{romaneio:'22966802',itens:[]}]});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.atualizados,0);assert.equal(r.data.ignorados.length,1);
  assert.equal(e2.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').length,0);
 }finally{e2.close();}
});

test('V106: pendente abre com volumes, o programa do PC ignora pendentes e o cancelar não vai ao Procfit',async()=>{
 const e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:[{codigo_interno:'90581',quantidade:2}]})});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},{'x-agente-token':chaveAgente});
  assert.equal(p.data.acao,'nada');assert.equal(p.data.ativa,false,'pendente não bloqueia o PC');
  assert.equal((await e.call('romaneios/abrir','POST',{conferencia_id:CONF,volumes:0})).statusCode,422);
  const r=await e.call('romaneios/abrir','POST',{conferencia_id:CONF,volumes:3});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const patch=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(patch.q.get('situacao'),'in.(pendente)');assert.deepEqual([patch.body.situacao,patch.body.volumes],['abrindo',3]);
  const c=await e.call('romaneios/cancelar','POST',{conferencia_id:CONF});
  assert.equal(c.statusCode,200,c.data?.mensagem);
  assert.equal(e.chamadas.filter(x=>x.table==='romaneio_conferencias'&&x.method==='PATCH').at(-1).body.situacao,'cancelada');
  assert.ok(!e.chamadas.some(x=>x.table==='romaneio_itens'&&x.method==='PATCH'),'nenhum item mexido');
 }finally{e.close();}
});

test('V106: ao bipar, o código interno do EAN tem de estar na lista importada',async()=>{
 let e=ambiente({ativa:conf('aberta',{importado:[{codigo_interno:'0090581',descricao:'ATODERM',quantidade:2}]})});try{
  const r=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:1,lote:'L1'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body.codigo_interno,'90581');
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta',{importado:[{codigo_interno:'74747',descricao:'CETAPHIL',quantidade:2}]})});try{
  const r=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'3401399373237',quantidade:1,lote:'L1'});
  // V143: fora da lista do site (código ou descrição) não é mais recusado: vai com o código do cadastro e o Procfit confere.
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body.codigo_interno,'90581');
  const f1=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'L0001661386',quantidade:1});
  assert.equal(f1.statusCode,200,'etiqueta F1 o Procfit confere');
 }finally{e.close();}
});

test('V135: produto sem EAN → aceita o código interno (até 7 números) e confere com a lista',async()=>{
 assert.deepEqual(modoDoCodigo('47701'),{modo:'F2',codigo:'47701',interno:true});
 assert.throws(()=>modoDoCodigo('0'),/Código inválido/);
 let e=ambiente({ativa:conf('aberta',{importado:[{codigo_interno:'90581',descricao:'ATODERM',quantidade:2}]})});try{
  const r=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'0090581',quantidade:1,lote:'L1'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const b=e.chamadas.filter(c=>c.table==='romaneio_itens'&&c.method==='POST').at(-1).body;
  assert.deepEqual([b.modo,b.codigo,b.codigo_interno],['F2','0090581','90581']);
  const f=await e.call('romaneios/itens','POST',{conferencia_id:CONF,codigo:'74747',quantidade:1,lote:'L1'});
  assert.equal(f.statusCode,422);assert.match(f.data.mensagem,/74747.*não é do romaneio/);
 }finally{e.close();}
});

test('V106: SQL 050 cria a situação pendente e a lista importada',()=>{
 const s=read('supabase/050_romaneios_importados_v106.sql');
 assert.match(s,/'pendente','abrindo'/);assert.match(s,/importado jsonb/);assert.match(s,/uq_romaneio_pendente/);
});
test('V108: Gerar nota só com romaneios Finalizados (Diverg. fica de fora) e marca os romaneios',async()=>{
 let e=ambiente({ativa:conf('finalizada')});try{
  assert.equal((await e.call('romaneios/notas','POST',{conferencias:[]})).statusCode,422);
  const r=await e.call('romaneios/notas','POST',{conferencias:[CONF]});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  assert.deepEqual(e.chamadas.find(c=>c.table==='romaneio_notas'&&c.method==='POST').body.romaneios,['22966802']);
  const marca=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH');
  assert.equal(marca.body.nota_id,NOTA);assert.equal(marca.q.get('id'),`in.(${CONF})`);
 }finally{e.close();}
 for (const s of ['aberta','divergencia','cancelada']){ e=ambiente({ativa:conf(s)});try{
  const r=await e.call('romaneios/notas','POST',{conferencias:[CONF]});assert.equal(r.statusCode,409,s);assert.match(r.data.mensagem,/não está Finalizado/);
 }finally{e.close();} }
 e=ambiente({ativa:conf('finalizada'),nota:{id:NOTA,situacao:'gerando',romaneios:['1']}});try{
  assert.equal((await e.call('romaneios/notas','POST',{conferencias:[CONF]})).statusCode,409,'uma nota por vez');
 }finally{e.close();}
});

test('V108: programa do PC recebe a nota sem conferência ativa e avisa início/fim; cancelar libera os romaneios',async()=>{
 const H={'x-agente-token':chaveAgente};
 let e=ambiente({nota:{id:NOTA,situacao:'pendente',romaneios:['22966802','22966803']}});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},H);
  assert.equal(p.data.acao,'nota');assert.deepEqual(p.data.nota.romaneios,['22966802','22966803']);assert.equal(p.data.ativa,false);
  assert.equal((await e.call('agente/romaneios/nota','POST',{nota_id:NOTA,etapa:'inicio'},H)).statusCode,200);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_notas'&&c.method==='PATCH').at(-1).body.situacao,'gerando');
 }finally{e.close();}
 e=ambiente({nota:{id:NOTA,situacao:'gerando',romaneios:['1']}});try{
  assert.equal((await e.call('agente/romaneios/nota','POST',{nota_id:NOTA,etapa:'fim',sucesso:true},H)).statusCode,200);
  const b=e.chamadas.filter(c=>c.table==='romaneio_notas'&&c.method==='PATCH').at(-1).body;
  assert.equal(b.situacao,'lancada');assert.match(b.mensagem,/manualmente/);
  assert.equal((await e.call('agente/romaneios/nota','POST',{nota_id:NOTA,etapa:'xyz'},H)).statusCode,422);
 }finally{e.close();}
 e=ambiente({ativa:conf('aberta'),nota:{id:NOTA,situacao:'pendente',romaneios:['1']}});try{
  assert.notEqual((await e.call('agente/romaneios/proximo','GET',{},H)).data.acao,'nota','conferência em andamento vem antes');
 }finally{e.close();}
 e=ambiente({nota:{id:NOTA,situacao:'lancada',romaneios:['1']}});try{
  assert.equal((await e.call('romaneios/notas/cancelar','POST',{id:NOTA})).statusCode,200);
  const lib=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH');
  assert.equal(lib.body.nota_id,null);assert.equal(lib.q.get('nota_id'),`eq.${NOTA}`);
  assert.equal((await e.call('romaneios/notas/concluir','POST',{id:NOTA})).statusCode,200);
 }finally{e.close();}
});

test('V113: cancelar no site depois do Procfit faz o PC apertar o X (conferência e nota); pendente não',async()=>{
 const H={'x-agente-token':chaveAgente},MSG='Cancelado no site. O programa do PC vai apertar o X no Procfit.';
 let e=ambiente({ativa:conf('aberta')});try{
  assert.equal((await e.call('romaneios/cancelar','POST',{conferencia_id:CONF})).statusCode,200);
  const b=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1).body;
  assert.deepEqual([b.situacao,b.mensagem],['cancelada',MSG]);
  assert.ok(b.limpo_em,'V115: a conferência cancelada sai do histórico');
  const novo=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='POST').at(-1)?.body;
  assert.ok(novo,'V115: o romaneio volta para os pendentes');
  assert.deepEqual([novo.situacao,novo.romaneio],['pendente','22966802']);
 }finally{e.close();}
 e=ambiente({ativa:conf('cancelada',{mensagem:MSG})});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},H);
  assert.equal(p.data.acao,'fechar');assert.deepEqual(p.data.fechar,{alvo:'conferencia',id:CONF,romaneio:'22966802'});
  const q=e.chamadas.find(c=>c.table==='romaneio_conferencias'&&c.method==='GET').q;
  assert.equal(q.get('mensagem'),`eq.${MSG}`);assert.match(q.get('atualizado_em'),/^gte\./,'cancelamento antigo não aperta X');
  assert.equal((await e.call('agente/romaneios/fechado','POST',{alvo:'conferencia',id:CONF,sucesso:true},H)).statusCode,200);
  const f=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.match(f.body.mensagem,/X apertado/);assert.equal(f.q.get('mensagem'),`eq.${MSG}`);
  assert.equal((await e.call('agente/romaneios/fechado','POST',{alvo:'x',id:CONF},H)).statusCode,422);
 }finally{e.close();}
 e=ambiente({nota:{id:NOTA,situacao:'lancada',romaneios:['1']}});try{
  assert.equal((await e.call('romaneios/notas/cancelar','POST',{id:NOTA})).statusCode,200);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_notas'&&c.method==='PATCH').at(-1).body.mensagem,MSG);
 }finally{e.close();}
 e=ambiente({nota:{id:NOTA,situacao:'pendente',romaneios:['1']}});try{
  assert.equal((await e.call('romaneios/notas/cancelar','POST',{id:NOTA})).statusCode,200);
  assert.equal(e.chamadas.filter(c=>c.table==='romaneio_notas'&&c.method==='PATCH').at(-1).body.mensagem,null,'pendente nunca foi ao Procfit');
 }finally{e.close();}
 e=ambiente({nota:{id:NOTA,situacao:'cancelada',mensagem:MSG,romaneios:['1']}});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},H);
  assert.equal(p.data.acao,'fechar');assert.deepEqual(p.data.fechar,{alvo:'nota',id:NOTA});
 }finally{e.close();}
});

test('V108: SQL 051 cria a fila de notas (uma ativa por loja)',()=>{
 const s=read('supabase/051_romaneio_notas_v108.sql');
 assert.match(s,/romaneio_notas/);assert.match(s,/uq_romaneio_nota_ativa/);assert.match(s,/nota_id uuid/);assert.match(s,/ENABLE ROW LEVEL SECURITY/);
});
test('V110: pendente com produto com validade é marcado (validade mais próxima)',async()=>{
 const e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:[{codigo_interno:'1',quantidade:1,validade:'2027-05-31'},{codigo_interno:'2',quantidade:2,validade:'2027-03-31'},{codigo_interno:'3',quantidade:1,validade:null}]})});try{
  const r=await e.call('romaneios');
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const p=r.data.pendentes[0];
  assert.deepEqual([p.com_validade,p.validade_mais_proxima,p.importado_itens,p.importado_unidades],[2,'2027-03-31',3,4]);
  assert.equal(p.importado_arquivo,undefined,'o arquivo importado não vai mais para a tela');
 }finally{e.close();}
});
// V160: pendentes importados sem lista — o PC busca os itens no Procfit quando está livre e para se algo entrar na frente.
test('V160: PC livre recebe itens_pendente para o pendente sem lista (com lista: nada)',async()=>{
 let e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:null})});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},{'x-agente-token':chaveAgente});
  assert.equal(p.data.acao,'itens_pendente',p.data?.mensagem);assert.equal(p.data.ativa,false);
  assert.deepEqual(p.data.pendente,{...conf('pendente',{procfit_conferencia:null,importado:null})});
  const g=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='GET').at(-1);
  assert.equal(g.q.get('importado'),'is.null');assert.match(g.q.get('or'),/^\(mensagem\.is\.null,atualizado_em\.lt\./);
 }finally{e.close();}
 e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:[{codigo_interno:'90581',quantidade:2}]})});try{
  const p=await e.call('agente/romaneios/proximo','GET',{},{'x-agente-token':chaveAgente});
  assert.equal(p.data.acao,'nada');
 }finally{e.close();}
});
test('V160: itens-pendente grava a lista só no pendente sem lista; erro vai para a mensagem',async()=>{
 const e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:null})});try{
  const r=await e.call('agente/romaneios/itens-pendente','POST',{id:CONF,itens:[{codigo_interno:'90581',quantidade:2},{codigo_interno:'90581',quantidade:1}]},{'x-agente-token':chaveAgente});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.itens,1);assert.equal(r.data.unidades,3);
  const patch=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(patch.q.get('situacao'),'eq.pendente');assert.equal(patch.q.get('importado'),'is.null');
  assert.equal(patch.body.importado[0].descricao,'ATODERM GEL BANHO 205G');assert.equal(patch.body.mensagem,null);
  await e.call('agente/romaneios/itens-pendente','POST',{id:CONF,erro:'Pesquisei o romaneio e a tela mostra nada'},{'x-agente-token':chaveAgente});
  const p2=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.match(p2.body.mensagem,/^Itens não lidos no Procfit: Pesquisei/);assert.equal(p2.body.importado,undefined);
 }finally{e.close();}
});
test('V160: tem-acao avisa o PC quando há conferência (para a busca) e não quando só há pendente',async()=>{
 let e=ambiente({ativa:conf('fila',{procfit_conferencia:null})});try{
  const r=await e.call('agente/romaneios/tem-acao','GET',{},{'x-agente-token':chaveAgente});
  assert.equal(r.statusCode,200,r.data?.mensagem);assert.equal(r.data.acao,true);assert.equal(r.data.motivo,'conferência de romaneio');
  assert.ok(!e.chamadas.some(c=>c.method!=='GET'&&c.table==='romaneio_conferencias'),'só leitura');
 }finally{e.close();}
 e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:null})});try{
  const r=await e.call('agente/romaneios/tem-acao','GET',{},{'x-agente-token':chaveAgente});
  assert.equal(r.data.acao,false,JSON.stringify(r.data));
 }finally{e.close();}
});

// V161: invalidar romaneio pendente com observação; lista para e-mail; apagar.
test('V161: invalidar exige observação e só vale para pendente; grava cancelada com INVALIDADO',async()=>{
 const e=ambiente({ativa:conf('pendente',{procfit_conferencia:null,importado:null})});try{
  const sem=await e.call('romaneios/invalidar','POST',{conferencia_id:CONF,observacao:' '});
  assert.equal(sem.statusCode,422);
  const r=await e.call('romaneios/invalidar','POST',{conferencia_id:CONF,observacao:'Chegou sem a caixa 2'});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const patch=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(patch.q.get('situacao'),'in.(pendente)');assert.equal(patch.body.situacao,'cancelada');
  assert.match(patch.body.mensagem,/^INVALIDADO:\{/);
  assert.equal(JSON.parse(patch.body.mensagem.slice(11)).obs,'Chegou sem a caixa 2');
 }finally{e.close();}
 const e2=ambiente({ativa:conf('aberta')});try{
  const r=await e2.call('romaneios/invalidar','POST',{conferencia_id:CONF,observacao:'Teste de invalidar'});
  assert.equal(r.statusCode,409);
 }finally{e2.close();}
});
test('V161: apagar invalidados filtra só os invalidados ainda na lista',async()=>{
 const e=ambiente({ativa:conf('pendente')});try{
  const r=await e.call('romaneios/invalidados/apagar','POST',{ids:[CONF]});
  assert.equal(r.statusCode,200,r.data?.mensagem);
  const patch=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(patch.q.get('situacao'),'eq.cancelada');assert.equal(patch.q.get('mensagem'),'like.INVALIDADO*');
  assert.equal(patch.q.get('limpo_em'),'is.null');assert.equal(patch.q.get('id'),`in.(${CONF})`);assert.ok(patch.body.limpo_em);
  await e.call('romaneios/limpar','POST',{});
  const lim=e.chamadas.filter(c=>c.table==='romaneio_conferencias'&&c.method==='PATCH').at(-1);
  assert.equal(lim.q.get('or'),'(mensagem.is.null,mensagem.not.like.INVALIDADO*)');
 }finally{e.close();}
});
