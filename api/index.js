import { randomBytes, createHash } from 'node:crypto';
import { tratarNotificacoes } from './notificacoes.js';
import { reconhecerMapaOCRSpace } from './ocr-space.js';
import { inicioCicloMapa, fimCicloMapa } from './ciclo-mapa.js';
import { elegivelTentativaVenda } from '../public/assets/tentativa.js';
import { chaveSecao, secaoPadraoIgnorada, secaoNaoVisivel } from './secoes.js';
import { ordenarSugestoesQueima } from './sugestoes-queima.js';
import { romaneiosUsuario } from './_lib/romaneios.js'; // em _lib: arquivo em api/ com nome de rota vira função própria no Vercel (V102)
import { guardarEstoqueGlp1 } from './_lib/glp1.js';   // V178

import { urlBase, secret, bad, norm, json, db, rows, one, parametrosPaginacaoCompleta, requestBody } from './_lib/supabase.js';
import { normalizarNome, eanValido, dataValida, hojeSaoPaulo, limiteMinimoQueima, prazoInsuficienteParaQueima, validadeVencidaParaQueima, validarRegistroQueima, validarPrazoQueima, matriculaNormalizada } from './_lib/regras.js';
import { hashPin, validarPin, cleanUser, actorLoja, admin, geral, podeMapa, audit, authenticate, LIMITE_LOGIN_IP, ipDaRequisicao, login, alternarModo, alterarMeuPinGeral } from './_lib/acesso.js';
// Compatibilidade: estes nomes continuam importáveis de api/index.js (testes e módulos existentes).
export { normalizarNome, eanValido, dataValida, hojeSaoPaulo, limiteMinimoQueima, prazoInsuficienteParaQueima, validadeVencidaParaQueima, hashPin, validarPin, LIMITE_LOGIN_IP, ipDaRequisicao };
const cleanProduct=p=>({ean:norm(p.ean),codigo_interno:norm(p.codigo_interno)||null,descricao:norm(p.descricao),secao:norm(p.secao),...('grupo' in p?{grupo:norm(p.grupo)}:{}),...('formula_especial' in p?{formula_especial:p.formula_especial}:{}),atualizado_em:new Date().toISOString()});
const specials=['Estoque','Termolabil','Psicotropicos','Antibioticos'];
const queimaMapasProibidos=new Set(specials.filter(x=>x!=='Estoque'));
const validarFlagFormula=(val)=>{if(typeof val!=='boolean')throw bad('Fórmula Especial deve ser verdadeiro ou falso.',422);return val;};
async function produtoFormulaEspecial(ean){return (await one('produtos',{ean:`eq.${ean}`,select:'formula_especial'}))?.formula_especial===true;}
async function validarLiberacaoQueima({ean,lancamento_id,origem_mapa},loja){
 if(queimaMapasProibidos.has(origem_mapa))throw bad('Abas especiais (exceto Estoque) não podem lançar na Queima.',409);
 if(lancamento_id){
  const item=await one('mapa_lancamentos',{id:`eq.${norm(lancamento_id)}`,loja_id:`eq.${loja}`,select:'id,ean,tipo_mapa,mapa_nome'});
  if(!item)throw bad('Registro de origem não encontrado nesta loja.',404);
  if(item.ean!==ean||queimaMapasProibidos.has(item.tipo_mapa)||queimaMapasProibidos.has(item.mapa_nome))throw bad('Este mapa não pode lançar produtos na Queima.',409);
 }
 if(await produtoFormulaEspecial(ean))throw bad('Fórmula Especial: produto bloqueado para Queima.',409);
 // Queima manual sem origem: se o EAN só aparece em mapas especiais
 // protegidos, não permitir contornar o bloqueio omitindo origem_mapa.
 if(!lancamento_id&&!origem_mapa){
  const mapas=await rows('mapa_lancamentos',{loja_id:`eq.${loja}`,ean:`eq.${ean}`,excluido_em:'is.null',select:'tipo_mapa,mapa_nome'},250,20);
  const interditos=mapas.filter(m=>queimaMapasProibidos.has(m.tipo_mapa)||queimaMapasProibidos.has(m.mapa_nome));
  const permitidos=mapas.filter(m=>!queimaMapasProibidos.has(m.tipo_mapa)&&!queimaMapasProibidos.has(m.mapa_nome));
  if(interditos.length&&!permitidos.length)throw bad('Este EAN só aparece em mapas especiais, que não podem entrar na Queima.',409);
 }
}
function validarDadosGondola(body){
 const validade=norm(body.validade_gondola),precoTexto=norm(body.preco_gondola).replace(',','.');
 const preco=Number(precoTexto);
 if(!dataValida(validade)||!precoTexto||!Number.isFinite(preco)||preco<0||preco>9999999999.99||Math.abs(Math.round(preco*100)-preco*100)>1e-7)
  throw bad('Informe Validade da Gôndola e Preço da Gôndola válido (até duas casas decimais).',422);
 return {validade_gondola:validade,preco_gondola:preco};
}
// V175: preço e validade da gôndola são digitados à mão (Painel e Visualização). Com os dois, o banco marca cestao=true.
async function gravarGondola(actor,loja,body){
 const id=norm(body.id);
 if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
 const dados=body.limpar===true?{validade_gondola:null,preco_gondola:null}:validarDadosGondola(body);
 const filtro={id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'in.(pendente,aprovado)'};
 const atual=await one('queima',filtro);
 // V176: excluído sozinho por 2 meses sem gôndola volta para a Queima ao receber preço e validade.
 const recuperar=Boolean(atual?.excluido_em)&&atual.motivo_exclusao==='sem_gondola_2_meses'&&body.limpar!==true;
 if(!atual||atual.excluido_em&&!recuperar)throw bad('Registro de Queima não encontrado, excluído ou relançado. Atualize a lista.',404);
 const r=await db('queima',{method:'PATCH',
   params:{...filtro,...(recuperar?{motivo_exclusao:'eq.sem_gondola_2_meses'}:{excluido_em:'is.null'})},
   body:{...dados,...(recuperar?{excluido_em:null,excluido_por:null,motivo_exclusao:null}:{}),atualizado_em:new Date().toISOString()},prefer:'return=representation'});
 if(!r?.length)throw bad('Este item foi alterado por outra operação. Atualize a lista.',409);
 await audit(actor,'gondola_queima',{id,ean:atual.ean,lote:atual.lote,
   antes:{validade_gondola:atual.validade_gondola,preco_gondola:atual.preco_gondola},depois:dados,...(recuperar?{recuperado:true}:{})});
 // V177: a marca Verificar Cestão é só do Painel Conferente.
 if(actor.perfil!=='admin'){delete r[0].verificar_cestao_em;delete r[0].cestao_verificado_em;}
 return {sucesso:true,recuperado:recuperar,registro:r[0]};
}
// V176: exclusão automática (SQL 077), no máximo uma vez por hora por loja. Falha aqui nunca impede de ver a Queima.
const ultimaLimpezaQueima=new Map();
async function limparQueimaAutomatico(loja){
 if(Date.now()-(ultimaLimpezaQueima.get(loja)||0)<36e5)return;
 ultimaLimpezaQueima.set(loja,Date.now());
 try{await db('rpc/limpar_queima_v176',{method:'POST',body:{p_loja_id:loja}});}
 catch(e){ultimaLimpezaQueima.delete(loja);console.warn('Limpeza automática da Queima indisponível:',e?.message);}
}
// Item do Cestão: acha os lançamentos da Queima pelo código lido (EAN, outro EAN do mesmo produto ou código interno)
// ou pelo nome. Traz também os excluídos por 2 meses sem gôndola, que voltam ao salvar. O mais recente vem primeiro.
async function buscarItemCestao(loja,query){
 const lido=norm(query.get('codigo'));
 if(!/^\d{1,20}$/.test(lido)){
  if(lido.length<3||lido.length>100)throw bad('Informe o código ou pelo menos 3 letras do nome.',422);
  let r;
  try{r=await db('rpc/buscar_queima_nome_v176',{method:'POST',body:{p_loja_id:loja,p_texto:lido}});}
  catch(e){if(/PGRST202|Could not find the function/i.test(String(e?.message)))throw bad('A busca por nome ainda está sendo instalada. Tente em um minuto.',503);throw e;}
  return {sucesso:true,porNome:true,descricao:'',total:r?.total||0,itens:r?.itens||[]};
 }
 const zeros=(v,tamanhos)=>{const s=v.replace(/^0+(?=\d)/,'');return [...new Set([v,s,...tamanhos.map(n=>s.padStart(n,'0'))])];};
 const select='ean,descricao,codigo_interno';
 let eans=zeros(lido,[8,12,13,14]).filter(eanValido),internos=[];
 let produtos=eans.length&&lido.length>=8?await rows('produtos',{ean:`in.(${eans.join(',')})`,select},100,1):[];
 if(!produtos.length){
  internos=zeros(lido,[5,6,7,8]);
  produtos=await rows('produtos',{codigo_interno:`in.(${internos.join(',')})`,select},100,1);
 }else{
  internos=[...new Set(produtos.map(p=>norm(p.codigo_interno)).filter(c=>/^\d{1,20}$/.test(c)).flatMap(c=>zeros(c,[5,6,7,8])))];
  if(internos.length)produtos.push(...await rows('produtos',{codigo_interno:`in.(${internos.join(',')})`,select},100,1));
 }
 eans=[...new Set([...eans,...produtos.map(p=>norm(p.ean)).filter(eanValido)])];
 const camposQueima='id,ean,codigo_interno,descricao_original,produto_relatorio,lote,validade,quantidade,quantidade_pendente,estado,registro_queima,criado_em,excluido_em,validade_gondola,preco_gondola';
 const base={loja_id:`eq.${loja}`,estado:'in.(pendente,aprovado)',order:'criado_em.desc,id.asc',select:camposQueima};
 const procurar=filtro=>Promise.all([
  eans.length?rows('queima',{...base,...filtro,ean:`in.(${eans.join(',')})`},200,3):[],
  internos.length?rows('queima',{...base,...filtro,codigo_interno:`in.(${internos.join(',')})`},200,3):[]
 ]).then(x=>x.flat());
 const [ativos,excluidos]=await Promise.all([procurar({excluido_em:'is.null'}),
  procurar({motivo_exclusao:'eq.sem_gondola_2_meses'}).catch(()=>[])]);
 const itens=[...new Map([...ativos,...excluidos].map(x=>[x.id,x])).values()]
  .sort((a,b)=>Number(Boolean(a.excluido_em))-Number(Boolean(b.excluido_em))||String(b.criado_em).localeCompare(String(a.criado_em)));
 return {sucesso:true,descricao:produtos[0]?.descricao||itens[0]?.descricao_original||itens[0]?.produto_relatorio||'',itens};
}
const getTipo=nome=>specials.includes(nome)?nome:'funcionario';

// Seções fixas ignoradas em toda a aplicação e seções excluídas pelo gestor da própria loja.
async function secoesExcluidas(loja){
 const removidas=new Set();
 if(loja){
  const configuradas=await rows('organizacao_secoes',{
   loja_id:`eq.${loja}`,excluida_das_listas:'eq.true',select:'secao_chave'
  },250,4);
  for(const row of configuradas)removidas.add(chaveSecao(row.secao_chave));
 }
 return removidas;
}
async function gruposExcluidos(loja){
 const excluidos=new Set();
 if(loja){
  const linhas=await rows('organizacao_grupos',{loja_id:`eq.${loja}`,excluida_das_listas:'eq.true',select:'grupo_chave'},250,5);
  for(const item of linhas)excluidos.add(chaveSecao(item.grupo_chave));
 }
 return excluidos;
}
async function exclusoesDaLoja(loja){
 const [secoes,grupos]=await Promise.all([secoesExcluidas(loja),gruposExcluidos(loja)]);
 return {secoes,grupos};
}
function produtoOculto(p,exclusoes){return secaoNaoVisivel(p?.secao,exclusoes.secoes)||exclusoes.grupos.has(chaveSecao(p?.grupo));}
async function verificarProdutoVisivel(ean,loja){
 const produto=await one('produtos',{ean:`eq.${ean}`,select:'secao,grupo'});
 if(produto&&produtoOculto(produto,await exclusoesDaLoja(loja)))
   throw bad('A seção ou grupo deste produto está excluído das operações desta loja.',409);
}
// Resolve EAN em registros legados sem relacionamento com produtos, antes de ocultá-los.
async function filtrarRegistrosSecao(registros,loja){
 if(!registros?.length)return [];
 const excluidas=await exclusoesDaLoja(loja);
 const desconhecidos=[...new Set(registros.filter(r=>!(r.secao||r.produtos?.secao||r.catalogo?.secao||r.grupo||r.produtos?.grupo||r.catalogo?.grupo)&&eanValido(r.ean)).map(r=>r.ean))];
 const mapa=new Map();
 for(let i=0;i<desconhecidos.length;i+=70){
  const achados=await rows('produtos',{ean:`in.(${desconhecidos.slice(i,i+70).join(',')})`,select:'ean,secao,grupo'},100,2);
  for(const p of achados)mapa.set(p.ean,p);
 }
 return registros.filter(r=>!produtoOculto({secao:r.secao||r.produtos?.secao||r.catalogo?.secao||mapa.get(r.ean)?.secao,grupo:r.grupo||r.produtos?.grupo||r.catalogo?.grupo||mapa.get(r.ean)?.grupo},excluidas));
}
// Lançamentos históricos sem produto_id ainda precisam respeitar Fórmulas Especiais.
async function formulasSemVinculo(registros){
 const faltantes=[...new Set(registros.filter(r=>!r.produtos&&eanValido(r.ean)).map(r=>r.ean))];
 const m=new Map();
 for(let i=0;i<faltantes.length;i+=70){
  const encontrados=await rows('produtos',{ean:`in.(${faltantes.slice(i,i+70).join(',')})`,select:'ean,formula_especial'},100,2);
  for(const r of encontrados)m.set(r.ean,r.formula_especial===true);
 }
 return r=>r.produtos?.formula_especial===true||m.get(r.ean)===true;
}
async function produtos(req,actor,pathname,body,query){
 if(req.method==='GET'&&pathname==='/produtos/formulas'){
   admin(actor);
   // Reconsulta o banco antes da cópia para não depender de marcações em cache.
   const produtos=await rows('produtos',{formula_especial:'eq.true',select:'ean,codigo_interno',order:'ean.asc'},500,100);
   // V127: o mesmo Código Interno pode ter vários EANs; a Fórmula Especial vale para o código inteiro.
   const codigos=[...new Set(produtos.map(p=>norm(p.codigo_interno).replace(/^0+(?=\d)/,'')).filter(Boolean))];
   return {sucesso:true,eans:produtos.map(p=>p.ean),codigos};
 }
 if(req.method==='GET'&&pathname==='/produtos/varios-eans'){
   // V127: Códigos Internos com mais de um EAN no catálogo (SQL 056). Somente leitura.
   let lista;
   try{lista=await db('rpc/codigos_varios_eans_v127',{method:'POST',body:{p_limite:5000}});}
   catch(e){if(/codigos_varios_eans_v127|PGRST202|42883/.test(String(e.message)))throw bad('Rode a SQL 056 no Supabase para listar os códigos com vários EANs.',503);throw e;}
   return {sucesso:true,codigos:(lista||[]).map(x=>({codigo:x.codigo,total:Number(x.total)||0,eans:x.eans||[],descricoes:(x.descricoes||[]).filter(Boolean)}))};
 }
 if(req.method==='GET'&&pathname==='/produtos/secoes'){
   const sec=await db('rpc/listar_secoes_catalogo',{method:'POST',body:{}});
   const {secoes}=await exclusoesDaLoja(actor.loja_id);
   return {sucesso:true,secoes:(sec||[]).filter(x=>!secaoNaoVisivel(x,secoes))};
 }
 if(req.method==='GET'){
   const filtro=norm(query.get('q'));if(filtro.length>100)throw bad('Pesquisa muito longa.');
   let params={select:'id,ean,codigo_interno,descricao,secao,grupo,formula_especial',order:'descricao.asc'};
   const digitos=filtro.replace(/[^\d]/g,''),semZeros=digitos.replace(/^0+(?=\d)/,'');
   const soCodigo=/^\d{1,40}$/.test(filtro),sz=v=>norm(v).replace(/^0+(?=\d)/,'');
   // V127: pesquisa só com dígitos acha o código com ou sem zeros à esquerda (123 = 000123).
   if(filtro)params.or=`(ean.eq.${digitos||'000'},codigo_interno.eq.${digitos||'000'},codigo_interno.eq.${semZeros||'000'},${soCodigo?`codigo_interno.like.*${semZeros},`:''}descricao.ilike.*${filtro.replace(/[%,()]/g,'')}*,grupo.ilike.*${filtro.replace(/[%,()]/g,'')}*)`;
   // O "termina com" do like pega também 9123 ao buscar 123: descarta o que não bate de verdade.
   const bate=p=>!soCodigo||p.ean===digitos||sz(p.codigo_interno)===semZeros||String(p.descricao||'').includes(filtro)||String(p.grupo||'').includes(filtro);
   const exclusoes=await exclusoesDaLoja(actor.loja_id);
   const limite=Math.max(1,Math.min(Number(query.get('limite'))||80,200));
   // V190: paginação no servidor. "pagina" (base 0) devolve a faixa [pagina*limite, +limite);
   // um registro a mais indica se há próxima página. Sem "pagina", comporta-se como antes (página 0).
   const paginaPedida=Math.max(0,Math.min(Number(query.get('pagina'))||0,10000));
   const alvo=(paginaPedida+1)*limite;
   const encontrados=[];
   for(let dbPagina=0;dbPagina<200&&encontrados.length<=alvo;dbPagina++){
     const lote=await db('produtos',{params:{...params,limit:250,offset:dbPagina*250}});
     if(!Array.isArray(lote))throw bad('Resposta inválida do catálogo.',502);
     encontrados.push(...lote.filter(p=>bate(p)&&!produtoOculto(p,exclusoes)));
     if(lote.length<250)break;
   }
   const temMais=encontrados.length>alvo;
   const produtos=encontrados.slice(paginaPedida*limite,alvo);
   // V127: lista todos os EANs do mesmo Código Interno (um código pode ter vários EANs no catálogo).
   const codigos=[...new Set(produtos.flatMap(p=>[norm(p.codigo_interno),sz(p.codigo_interno)]).filter(c=>/^\d{1,40}$/.test(c)))],porCodigo=new Map();
   for(let i=0;i<codigos.length;i+=65){
     for(const p of await rows('produtos',{codigo_interno:`in.(${codigos.slice(i,i+65).join(',')})`,select:'ean,codigo_interno',order:'ean.asc'},500,4)){
       const c=sz(p.codigo_interno);if(!porCodigo.has(c))porCodigo.set(c,new Set());porCodigo.get(c).add(p.ean);
     }
   }
   return {sucesso:true,pagina:paginaPedida,temMais,limite,produtos:produtos.map(p=>({...p,eans_do_codigo:[...(porCodigo.get(sz(p.codigo_interno))||[p.ean])]}))};
 }
 admin(actor);
 if(pathname==='/produtos/formulas-lote'){
   if(req.method!=='POST')throw bad('Método não permitido.',405);
   const eans=body.eans,ativo=validarFlagFormula(body.formula_especial);
   if(!Array.isArray(eans)||eans.length<1||eans.length>500)throw bad('Selecione de 1 a 500 produtos.',422);
   if(eans.some(x=>typeof x!=='string'||!eanValido(x))||new Set(eans).size!==eans.length)
     throw bad('A seleção contém EAN inválido ou repetido.',422);
   // A função PostgreSQL valida todos os produtos e grava em UMA transação;
   // nenhuma alteração parcial é permitida quando houver EAN inexistente.
   const resultado=await db('rpc/marcar_formulas_especiais_lote',{method:'POST',body:{p_usuario:actor.id,p_loja:actor.loja_id,p_eans:eans,p_ativo:ativo}});
   try{await audit(actor,'marcar_formulas_especiais_lote',{quantidade:eans.length,alterados:resultado?.alterados,ativo});}
   catch(e){console.error('Falha ao auditar a classificação em lote:',e.message);}
   return {sucesso:true,selecionados:eans.length,alterados:Number(resultado?.alterados||0),formula_especial:ativo};
 }
 if(pathname==='/produtos/formula-especial'){
   if(req.method!=='POST')throw bad('Método não permitido.',405);
   const ean=norm(body.ean),valor=validarFlagFormula(body.formula_especial);
   if(!eanValido(ean))throw bad('EAN inválido.',422);
   const anterior=await one('produtos',{ean:`eq.${ean}`,select:'id,formula_especial'});
   if(!anterior)throw bad('Cadastre o produto em Produtos EAN para marcar Fórmula Especial.',404);
   await db('produtos',{method:'PATCH',params:{id:`eq.${anterior.id}`},body:{formula_especial:valor,atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
   await audit(actor,'alterar_formula_especial',{ean,ativo:valor});
   return {sucesso:true,ean,formula_especial:valor};
 }
 if(pathname==='/produtos/importar'){
   if(!Array.isArray(body.produtos)||body.produtos.length>500)throw bad('Envie um lote de até 500 produtos.');
   const lista=body.produtos.map(cleanProduct);
   if(lista.some(x=>'formula_especial' in x&&typeof x.formula_especial!=='boolean'))throw bad('Fórmula Especial deve ser verdadeiro ou falso.',422);
   if(lista.some(x=>!eanValido(x.ean)))throw bad('Há EANs inválidos no lote.');
   await db('produtos',{method:'POST',body:lista,params:{on_conflict:'ean'},prefer:'resolution=merge-duplicates,return=minimal'});
   await audit(actor,'importar_produtos',{quantidade:lista.length});return {sucesso:true,importados:lista.length};
 }
 const p=cleanProduct(body);
 if('formula_especial' in p)validarFlagFormula(p.formula_especial);
 if(!eanValido(p.ean)||!p.descricao||p.descricao.length>350||p.secao.length>120||(p.grupo&&p.grupo.length>120))throw bad('Confira EAN, descrição, seção e Grupo.',422);
 if(req.method==='POST'&&pathname==='/produtos'){
   if(await one('produtos',{ean:`eq.${p.ean}`,select:'id'}))throw bad('EAN já cadastrado. Use Editar produto.',409);
   const item=await db('produtos',{method:'POST',body:p,prefer:'return=representation'});
   await audit(actor,'cadastrar_produto',{id:item[0]?.id,ean:p.ean});return {sucesso:true,produto:item[0]};
 }
 if(req.method==='PATCH'&&pathname==='/produtos'){
   const id=norm(body.id);if(!/^[a-f\d-]{36}$/i.test(id))throw bad('Identificador inválido.',422);
   const anterior=await one('produtos',{id:`eq.${id}`,select:'id,ean,codigo_interno,descricao,secao,grupo,formula_especial'});
   if(!anterior)throw bad('Produto não encontrado.',404);
   const similar=await one('produtos',{ean:`eq.${p.ean}`,select:'id'});
   if(similar&&similar.id!==id)throw bad('Esse EAN pertence a outro produto.',409);
   const patch={ean:p.ean,codigo_interno:p.codigo_interno,descricao:p.descricao,secao:p.secao,atualizado_em:p.atualizado_em};
   // Grupo só é alterado em edição manual explícita ou pela atualização segura do ODS.
   if('grupo' in p)patch.grupo=p.grupo;
   if('formula_especial' in p)patch.formula_especial=p.formula_especial;
   await db('produtos',{method:'PATCH',params:{id:`eq.${id}`},body:patch,prefer:'return=minimal'});
   await audit(actor,'editar_produto',{id,ean_anterior:anterior.ean,ean_novo:p.ean});return {sucesso:true,produto:{...anterior,...patch}};
 }
 throw bad('Método não permitido.',405);
}
async function mapas(req,actor,pathname,body,query){
  const loja=actorLoja(actor,body.loja||query.get('loja'));
  // V185: itens que saíram do mapa pela importação de estoque zerado — conferir, devolver ao mapa ou apagar do sistema.
  // Fica antes do GET genérico do mapa (que responde a qualquer GET e retornaria antes daqui).
  if(pathname==='/mapas/retirados-estoque'&&req.method==='GET'){
    if(actor.perfil!=='admin')throw bad('Somente o Administrador de Loja pode ver os itens tirados do mapa.',403);
    const bruto=await rows('mapa_lancamentos',{loja_id:`eq.${loja}`,excluido_em:'not.is.null',motivo_exclusao:'eq.estoque_zerado',
      select:'*,produtos(codigo_interno,descricao,secao,grupo)',order:'excluido_em.desc,id.asc'},800,20);
    const registros=(bruto||[]).map(r=>({id:r.id,ean:r.ean,lote:r.lote,validade:r.validade,quantidade:r.quantidade,mapa_nome:r.mapa_nome,tipo_mapa:r.tipo_mapa,excluido_em:r.excluido_em,
      codigoInterno:r.produtos?.codigo_interno||'',descricao:r.produtos?.descricao||'',secao:r.produtos?.secao||''}));
    return {sucesso:true,registros};
  }
  if(pathname==='/mapas/retirados-estoque/voltar'&&req.method==='POST'){
    if(actor.perfil!=='admin')throw bad('Somente o Administrador de Loja pode devolver itens ao mapa.',403);
    const id=norm(body.id),item=await one('mapa_lancamentos',{id:`eq.${id}`,loja_id:`eq.${loja}`,motivo_exclusao:'eq.estoque_zerado',select:'id,ean,lote,validade,quantidade,mapa_nome'});
    if(!item)throw bad('Item não encontrado entre os tirados por estoque zerado.',404);
    await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,motivo_exclusao:'eq.estoque_zerado'},
      body:{excluido_em:null,excluido_por:null,motivo_exclusao:null,retirada_loja_em:null,retirada_loja_por:null,atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
    await audit(actor,'mapa_estoque_zerado_voltar',{id,ean:item.ean,lote:item.lote,validade:item.validade,mapa:item.mapa_nome});
    return {sucesso:true};
  }
  if(pathname==='/mapas/retirados-estoque/apagar'&&req.method==='POST'){
    if(actor.perfil!=='admin')throw bad('Somente o Administrador de Loja pode apagar itens do sistema.',403);
    const id=norm(body.id),item=await one('mapa_lancamentos',{id:`eq.${id}`,loja_id:`eq.${loja}`,motivo_exclusao:'eq.estoque_zerado',select:'id,ean,lote,validade,quantidade,mapa_nome'});
    if(!item)throw bad('Item não encontrado entre os tirados por estoque zerado.',404);
    await db('mapa_lancamentos',{method:'DELETE',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,motivo_exclusao:'eq.estoque_zerado'},prefer:'return=minimal'});
    await audit(actor,'mapa_estoque_zerado_apagar',{id,ean:item.ean,lote:item.lote,validade:item.validade,quantidade:item.quantidade,mapa:item.mapa_nome});
    return {sucesso:true};
  }
  if(req.method==='GET'){
    const nome=norm(query.get('mapa'));
    if(nome)podeMapa(actor,nome);
    const params={loja_id:`eq.${loja}`,excluido_em:'is.null',select:'*,produtos(codigo_interno,descricao,secao,grupo,formula_especial)',order:'validade.asc'};
    if(actor.perfil==='funcionario')params.mapa_nome=`eq.${actor.nome}`;
    else if(nome)params.mapa_nome=`eq.${nome}`;
    // Ordenação estável evita empates de validade produzirem saltos entre lotes.
    params.order='validade.asc,id.asc';
    const pagina=parametrosPaginacaoCompleta(query);
    const bruto=pagina?await db('mapa_lancamentos',{params:{...params,limit:pagina.limit,offset:pagina.offset}})
      :await rows('mapa_lancamentos',params,800,20);
    if(!Array.isArray(bruto))throw bad('Consulta inválida de mapas.',502);
    const registros=await filtrarRegistrosSecao(bruto,loja);
    const formulaDoRegistro=await formulasSemVinculo(registros);
    return {sucesso:true,...(pagina?{paginado:true,
      proximoOffset:bruto.length===pagina.limit?pagina.offset+pagina.limit:null}:{}),
      registros:registros.map(r=>({...r,codigoInterno:r.produtos?.codigo_interno||'',descricao:r.produtos?.descricao||'',secao:r.produtos?.secao||'',grupo:r.produtos?.grupo||'',formula_especial:formulaDoRegistro(r)}))};
  }
  if(pathname==='/mapas/retirar-loja'){
    if(req.method!=='POST')throw bad('Método não permitido.',405);
    if(actor.perfil!=='admin')throw bad('Somente o Administrador de Loja pode retirar registros.',403);
    const id=norm(body.id),item=await one('mapa_lancamentos',{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'});
    if(!item)throw bad('Registro não encontrado ou já retirado.',404);
    const hoje=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date());
    // A regra corresponde à Tentativa de Venda do painel legado (meses de calendário).
    if(!elegivelTentativaVenda(item.validade,hoje)||Number(item.quantidade)<=0)throw bad('Este registro não está elegível a Tentativa de Venda.',409);
    await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'},body:{excluido_em:new Date().toISOString(),excluido_por:actor.id,retirada_loja_em:new Date().toISOString(),retirada_loja_por:actor.id},prefer:'return=minimal'});
    await audit(actor,'retirar_da_loja_tentativa_venda',{id,ean:item.ean,lote:item.lote,validade:item.validade,quantidade:item.quantidade,mapa:item.mapa_nome});
    return {sucesso:true};
  }
  if(pathname==='/mapas/descer-lote'){
    if(req.method!=='POST')throw bad('Método não permitido.',405);
    if(actor.perfil!=='admin')throw bad('Somente o Administrador de Loja pode descer itens do Estoque.',403);
    const ids=body.ids, destino=norm(body.destino),requestId=norm(body.requestId);
    if(!Array.isArray(ids)||ids.length<1||ids.length>500||ids.some(id=>!/^[-a-f0-9]{36}$/i.test(norm(id)))||new Set(ids).size!==ids.length)
      throw bad('Selecione de 1 a 500 registros diferentes para descer.',422);
    if(!requestId||requestId.length<16||requestId.length>100)throw bad('Identificador da movimentação inválido.',422);
    if(!destino||destino==='Estoque'||destino==='Transferencias')throw bad('Mapa de destino inválido.',422);
    if(!specials.includes(destino)){
      const pessoa=await one('usuarios',{loja_id:`eq.${loja}`,nome_normalizado:`eq.${normalizarNome(destino)}`,ativo:'eq.true',perfil:'eq.funcionario',excluido_em:'is.null',select:'id'});
      if(!pessoa)throw bad('O funcionário de destino deve estar ativo e pertencer à loja.',403);
    }
    const resultado=await db('rpc/descer_estoque_lote',{method:'POST',body:{p_request_id:requestId,p_origem_ids:ids,p_destino:destino,p_usuario_id:actor.id,p_loja_id:loja}});
    if(resultado?.sucesso!==true)throw bad('O Supabase não confirmou a movimentação.',502);
    await audit(actor,'descer_estoque_lote',{loja,destino,registros:ids.length,movimentados:resultado.movimentados,unidades:resultado.unidades_novas});
    return resultado;
  }
  if(pathname.endsWith('/descer')){
    admin(actor);const destino=norm(body.destino);if(!destino||destino==='Estoque')throw bad('Destino inválido.');
    const origem=await one('mapa_lancamentos',{id:`eq.${body.id}`,loja_id:`eq.${loja}`,tipo_mapa:'eq.Estoque',excluido_em:'is.null'});
    if(!origem)throw bad('Registro não localizado no Estoque.',404);
    // Somente mapa do funcionário da loja ou uma categoria especial é permitido.
    if(!specials.includes(destino)){
      const pessoa=await one('usuarios',{loja_id:`eq.${loja}`,nome_normalizado:`eq.${normalizarNome(destino)}`,ativo:'eq.true'});
      if(!pessoa||pessoa.perfil==='geral')throw bad('Funcionário de destino inválido.',403);
    }
    const resultado=await db('rpc/descer_estoque',{method:'POST',body:{p_request_id:norm(body.requestId),p_origem_id:origem.id,p_destino:destino,p_quantidade:Number(body.quantidade),p_usuario_id:actor.id,p_loja_id:loja}});
    await audit(actor,'descer_estoque',{origem:origem.id,destino,quantidade:body.quantidade});return resultado;
  }
  if(req.method==='POST'){
    let mapa=actor.perfil==='funcionario'?actor.nome:norm(body.mapa||actor.nome);
    podeMapa(actor,mapa);
    const tipo=getTipo(mapa),ean=norm(body.ean),lote=norm(body.lote).toUpperCase(),validade=norm(body.validade),quantidade=Number(body.quantidade);
    if(!eanValido(ean)||!dataValida(validade)||lote.length<1||lote.length>100||!Number.isInteger(quantidade)||quantidade<1||quantidade>999999)throw bad('EAN, lote, validade ou quantidade inválidos.');
    if(validade<=hojeSaoPaulo())throw bad('Não é permitido lançar produtos com validade de hoje ou anterior.',422);
    await verificarProdutoVisivel(ean,loja);
    if(tipo==='Estoque'&&new Date(validade)<new Date(new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}))){} // Não alterar regra de validade dos mapas especiais.
    if(tipo!=='funcionario')admin(actor);
    if(tipo==='funcionario'&&actor.perfil==='gerente')throw bad('Gerentes só podem lançar nas abas especiais.',403);
    let dono=null;
    if(tipo==='funcionario'&&actor.perfil==='admin'){
      const destino=await one('usuarios',{loja_id:`eq.${loja}`,nome_normalizado:`eq.${normalizarNome(mapa)}`,ativo:'eq.true',select:'id,nome,perfil,ativo'});
      if(!destino||destino.perfil!=='funcionario')throw bad('Escolha um funcionário ativo da loja para o lançamento.',403);
      // V132: grava com o nome do cadastro (não como foi digitado) e no id do FUNCIONÁRIO, não do administrador —
      // antes o lançamento ficava fora da Visualização do funcionário.
      mapa=destino.nome;dono=destino.id;
    }
    if(actor.perfil==='geral')throw bad('Administrador Geral não realiza lançamentos no Painel Conferente.',403);
    const registro=await db('rpc/gravar_lancamento',{method:'POST',body:{p_request_id:norm(body.requestId),p_usuario_id:actor.id,p_loja_id:loja,p_mapa_nome:mapa,p_tipo_mapa:tipo,p_ean:ean,p_lote:lote,p_validade:validade,p_quantidade:quantidade,p_confirmar_duplicado:body.confirmarDuplicado===true}});
    if(registro.status==='saved'&&dono&&registro.id)
      await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${registro.id}`,loja_id:`eq.${loja}`},body:{funcionario_id:dono}});
    if(registro.status==='saved'){
      await audit(actor,'lancamento',{id:registro.id,mapa,ean});
      // A trigger SQL 016 abre a pendência atomicamente com o lançamento.
      // Consulta após o RPC para avisar o operador sem exigir outra ação.
      const pendencia=await one('lancamento_pendencias',{lancamento_id:`eq.${registro.id}`,status:'eq.pendente',select:'id'});
      registro.pendenciaEan=!!pendencia;
    }
    return {sucesso:registro.status==='saved',...registro};
  }
  const id=norm(body.id);if(!/^[a-f0-9-]{36}$/.test(id))throw bad('Identificador inválido.');
  const existente=await one('mapa_lancamentos',{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'});if(!existente)throw bad('Registro não encontrado.',404);
  if(actor.perfil==='funcionario'){
    // Um funcionário só edita/exclui o seu próprio mapa da loja. Confia na sessão,
    // nunca em mapa, nome, loja ou funcionário informados pelo navegador.
    // V132: lançado pelo administrador no mapa do funcionário (id do administrador) também é do funcionário.
    const deOutro=existente.funcionario_id&&existente.funcionario_id!==actor.id&&
      (await one('usuarios',{id:`eq.${existente.funcionario_id}`,select:'perfil'}))?.perfil==='funcionario';
    if(existente.tipo_mapa!=='funcionario'||(existente.funcionario_id!==actor.id&&(normalizarNome(existente.mapa_nome)!==(actor.nome_normalizado||normalizarNome(actor.nome))||deOutro)))
      throw bad('Você só pode alterar lançamentos vinculados ao seu login.',403);
  }else if(actor.perfil!=='admin')throw bad('Essa operação pertence ao Painel Conferente.',403);
  if(req.method==='PATCH'){
    const patch={};let produtoNovo=null;
    if(body.ean!==undefined){if(!eanValido(norm(body.ean)))throw bad('EAN deve ter de 8 a 14 dígitos.');await verificarProdutoVisivel(norm(body.ean),loja);patch.ean=norm(body.ean);const produto=await one('produtos',{ean:`eq.${patch.ean}`,select:'id,codigo_interno,descricao,secao,grupo,formula_especial'});patch.produto_id=produto?.id||null;produtoNovo=produto||{};}
    if(body.quantidade!==undefined){if(!Number.isInteger(Number(body.quantidade))||Number(body.quantidade)<0||Number(body.quantidade)>999999)throw bad('Quantidade inválida.');patch.quantidade=Number(body.quantidade);}
    if(body.lote!==undefined){if(!norm(body.lote)||norm(body.lote).length>100)throw bad('Lote obrigatório, com no máximo 100 caracteres.');patch.lote=norm(body.lote).toUpperCase();}
    if(body.validade!==undefined){if(!dataValida(body.validade))throw bad('Data inválida.');patch.validade=body.validade;}
    if(!Object.keys(patch).length)throw bad('Nenhum campo válido.');
    await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`},body:{...patch,atualizado_em:new Date().toISOString()}});
    await audit(actor,'editar_mapa',{id,mapa:existente.mapa_nome,antes:{ean:existente.ean,lote:existente.lote,validade:existente.validade,quantidade:existente.quantidade},alterado:patch});
    // V177: devolve o que mudou (e os dados do produto do EAN) para a tela atualizar só a linha.
    return {sucesso:true,registro:{id,...patch,...(produtoNovo?{codigoInterno:produtoNovo.codigo_interno||'',descricao:produtoNovo.descricao||'',secao:produtoNovo.secao||'',grupo:produtoNovo.grupo||'',formula_especial:produtoNovo.formula_especial===true}:{})}};
  }
  if(req.method==='DELETE'){
    await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'},body:{excluido_em:new Date().toISOString(),excluido_por:actor.id}});
    await audit(actor,'excluir_mapa',{id,modo:'exclusao_logica',anterior:{ean:existente.ean,lote:existente.lote,validade:existente.validade,quantidade:existente.quantidade}});return {sucesso:true};
  }
  throw bad('Método não permitido.',405);
}
// Visualização independente: leitura de histórico, retiradas e sinalizações.
// Tudo filtrado no servidor, inclusive para usuários que tentem manipular a URL.
async function visualizacao(req,actor,pathname,body,query){
 const loja=actorLoja(actor,query.get('loja'));
 if(actor.perfil==='geral')throw bad('O Administrador Geral utiliza o Painel Geral.',403);
 const employee=actor.perfil==='funcionario';
 // Mesmo fluxo de visualização; o funcionário vê somente o próprio mapa,
 // enquanto o admin de loja vê somente Estoque, Termolabil, Psicotropicos e Antibioticos.
 // V132: lançamentos feitos pelo ADMINISTRADOR no mapa do funcionário ficavam com o id do administrador e/ou o
 // nome como foi digitado → sumiam da Visualização. Agora vale: mesmo nome (sem acento/maiúscula) e o lançamento
 // não pertence a OUTRO funcionário (id nulo, o próprio, ou de um administrador/gerente).
 const outrosFuncionarios=employee?new Set((await rows('usuarios',{loja_id:`eq.${loja}`,perfil:'eq.funcionario',select:'id'},500,4))
   .map(u=>u.id).filter(x=>x!==actor.id)):new Set();
 const meuNome=actor.nome_normalizado||normalizarNome(actor.nome);
 const allowed=x=>x&&x.loja_id===loja&&(employee?
   (x.tipo_mapa==='funcionario'&&(x.funcionario_id===actor.id||
    (normalizarNome(x.mapa_nome)===meuNome&&(!x.funcionario_id||!outrosFuncionarios.has(x.funcionario_id))))):
   specials.includes(x.tipo_mapa)&&x.mapa_nome===x.tipo_mapa);
 // Nome gravado com outra grafia (maiúsculas/espaços) também entra; a conferência final é o allowed().
 const nomeIlike=`"${String(actor.nome||'').trim().replace(/\s+/g,'*').replace(/["\\]/g,'')}"`;
 const meusParams={tipo_mapa:'eq.funcionario',or:`(funcionario_id.eq.${actor.id},mapa_nome.ilike.${nomeIlike})`};
 const allowedRows=async()=>rows('mapa_lancamentos',employee?{
   loja_id:`eq.${loja}`,...meusParams,excluido_em:'is.null',
   select:'id,loja_id,tipo_mapa,mapa_nome,funcionario_id,ean,validade,excluido_em,produtos(secao,grupo,formula_especial)'
  }:{
   loja_id:`eq.${loja}`,tipo_mapa:`in.(${specials.join(',')})`,excluido_em:'is.null',
   select:'id,loja_id,tipo_mapa,mapa_nome,funcionario_id,ean,validade,excluido_em,produtos(secao,grupo,formula_especial)'
  },500,20);
 const getRecord=async id=>{
   if(!/^[0-9a-f-]{36}$/i.test(norm(id)))throw bad('Registro inválido.',422);
   const r=await one('mapa_lancamentos',{id:`eq.${id}`,loja_id:`eq.${loja}`});
   if(!r)throw bad('Registro não encontrado.',404);
   if(!allowed(r))throw bad(employee?'Este registro não pertence ao seu mapa.':'A Visualização do administrador permite somente as abas especiais.',403);
   const permitted=await filtrarRegistrosSecao([r],loja);
   if(!permitted.length)throw bad('Seção excluída das listagens operacionais.',404);
   return r;
 };
 if(pathname==='/visualizacao/mapas'&&req.method==='GET'){
   const mapa=norm(query.get('mapa'));
   if(mapa&&(employee?normalizarNome(mapa)!==(actor.nome_normalizado||normalizarNome(actor.nome)):!specials.includes(mapa)))
     throw bad('Mapa não autorizado para esta conta.',403);
   const params={loja_id:`eq.${loja}`,excluido_em:'is.null',select:'*,produtos(codigo_interno,descricao,secao,grupo,formula_especial)',order:'validade.asc'};
   if(employee)Object.assign(params,meusParams);
   else{params.tipo_mapa=`in.(${specials.join(',')})`;if(mapa)params.mapa_nome=`eq.${mapa}`;}
   const lista=(await filtrarRegistrosSecao(await rows('mapa_lancamentos',params,800,20),loja)).filter(allowed);
   const formulaDoRegistro=await formulasSemVinculo(lista);
   return {sucesso:true,registros:lista.map(r=>({...r,codigoInterno:r.produtos?.codigo_interno||'',descricao:r.produtos?.descricao||'',secao:r.produtos?.secao||'',grupo:r.produtos?.grupo||'',formula_especial:formulaDoRegistro(r)})),
     abasPermitidas:employee?[actor.nome]:specials};
 }
 if(pathname==='/visualizacao/vencidos'&&req.method==='GET'){
   // Retiradas legadas podem não ter lancamento_id: mapa_origem pode identificá-las.
   // O resultado é filtrado antes de qualquer resposta ao navegador.
   const [regs,owners]=await Promise.all([
     rows('vencidos',{loja_id:`eq.${loja}`,excluido_em:'is.null',select:'*',order:'criado_em.desc'},500,20),
     allowedRows()
   ]);
   const ids=new Set((await filtrarRegistrosSecao(owners.filter(allowed),loja)).map(x=>x.id));
   // Registros antigos podem não possuir ID original. Nesse caso, validar a origem nominal.
   const permitted=regs.filter(x=>ids.has(x.lancamento_id)||(!x.lancamento_id&&
     (employee?normalizarNome(x.mapa_origem)===(actor.nome_normalizado||normalizarNome(actor.nome)):
       specials.includes(x.mapa_origem))));
   return {sucesso:true,registros:await filtrarRegistrosSecao(await enriquecerRegistros(permitted,'vencidos'),loja)};
 }
 if(pathname==='/visualizacao/sinalizacoes'&&req.method==='GET'){
   const [regs,owners]=await Promise.all([
     rows('sinalizacoes',{loja_id:`eq.${loja}`,select:'id,lancamento_id,ean,observacao,situacao,criado_em,atualizado_por',order:'criado_em.desc'},500,20),
     allowedRows()
   ]);
   const ids=new Set((await filtrarRegistrosSecao(owners.filter(allowed),loja)).map(x=>x.id));
   return {sucesso:true,registros:regs.filter(x=>ids.has(x.lancamento_id))};
 }
 if(pathname==='/visualizacao/queima-aprovados'&&req.method==='GET'){
   // Somente os produtos do próprio mapa do funcionário, inclusive itens
   // de relatório associados a ele após atribuição na Queima.
   // O administrador fica restrito às abas especiais da sua loja.
   const mapa=norm(query.get('mapa'));
   if(mapa&&(employee?normalizarNome(mapa)!==(actor.nome_normalizado||normalizarNome(actor.nome)):!specials.includes(mapa)))
      throw bad('Mapa não autorizado para esta conta.',403);
   const mapasPermitidos=(await filtrarRegistrosSecao(
     (await allowedRows()).filter(allowed),loja)).filter(x=>!mapa||x.mapa_nome===mapa);
   const ids=new Set(mapasPermitidos.map(x=>x.id));
   const chaves=new Set(mapasPermitidos.filter(x=>x.ean&&x.validade).map(x=>`${x.ean}|${x.validade}`));
   const base={loja_id:`eq.${loja}`,excluido_em:'is.null',
     select:'id,lancamento_id,loja_id,ean,codigo_interno,descricao_original,produto_relatorio,lote,validade,validade_gondola,preco_gondola,quantidade,quantidade_pendente,motivo,estado,origem_mapa,registro_queima,responsavel_importacao_id,criado_em,aprovado_via_importacao',
     order:'criado_em.desc,id.desc'};
   const encontrados=[];
   if(employee){
     encontrados.push(...await rows('queima',{...base,responsavel_importacao_id:`eq.${actor.id}`},300,30));
   }
   const allIds=[...ids];
   for(let i=0;i<allIds.length;i+=70){
     encontrados.push(...await rows('queima',{...base,lancamento_id:`in.(${allIds.slice(i,i+70).join(',')})`},300,20));
   }
   // Registros mais antigos podem não trazer lancamento_id.
   const origens=employee?[actor.nome]:mapa?[mapa]:specials;
   for(const origem of origens){
     if(!origem)continue;
     encontrados.push(...await rows('queima',{...base,origem_mapa:`eq.${origem}`},300,20));
   }
   const permitidos=[...new Map(encontrados.map(x=>[x.id,x])).values()].filter(x=>{
     if(x.loja_id!==loja||x.excluido_em)return false;
     if(employee&&x.responsavel_importacao_id===actor.id)return true;
     if(x.responsavel_importacao_id&&employee&&x.responsavel_importacao_id!==actor.id)return false;
     if(x.lancamento_id&&ids.has(x.lancamento_id))return true;
     return origens.includes(x.origem_mapa)&&Boolean(x.ean)&&chaves.has(`${x.ean}|${x.validade}`);
   });
   const catalogo=new Map(),eans=[...new Set(permitidos.map(x=>x.ean).filter(Boolean))];
   for(let i=0;i<eans.length;i+=70){
     const encontrados=await rows('produtos',{ean:`in.(${eans.slice(i,i+70).join(',')})`,select:'ean,descricao,codigo_interno'},200,5);
     for(const produto of encontrados)catalogo.set(produto.ean,produto);
   }
   permitidos.sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))||String(b.id).localeCompare(String(a.id)));
   return {sucesso:true,registros:permitidos.map(x=>({...x,
     descricao:x.descricao_original||catalogo.get(x.ean)?.descricao||x.produto_relatorio||'Produto não identificado',
     codigoInterno:x.codigo_interno||catalogo.get(x.ean)?.codigo_interno||''})),
     aviso:'A quantidade informada na Queima pode estar incorreta e não representa necessariamente o saldo do estoque.'};
 }
 // V97: CONSULTA (somente leitura) de TODOS os itens da Queima da loja, independente de seção, grupo ou mapa.
 // Não altera nada; a exclusão continua só pelas telas de gestão.
 if(pathname==='/visualizacao/queima-consulta'&&req.method==='GET'){
   await limparQueimaAutomatico(loja);
   // V176: "meu" = responsável pelo importado, ou item do mapa do funcionário.
   const meusMapas=new Set(employee?(await allowedRows()).filter(allowed).map(x=>x.id):[]);
   const meu=x=>employee&&(x.responsavel_importacao_id?x.responsavel_importacao_id===actor.id
     :meusMapas.has(x.lancamento_id)||normalizarNome(x.origem_mapa||'')===(actor.nome_normalizado||normalizarNome(actor.nome)));
   const registros=await rows('queima',{loja_id:`eq.${loja}`,excluido_em:'is.null',
     select:'id,lancamento_id,responsavel_importacao_id,ean,codigo_interno,descricao_original,produto_relatorio,lote,validade,validade_gondola,preco_gondola,quantidade,quantidade_pendente,estado,origem_mapa,registro_queima,criado_em',
     order:'validade.asc,id.asc'},1000,15);
   // Descrição/código do catálogo só para quem não trouxe do relatório (menos consultas).
   const faltam=[...new Set(registros.filter(x=>x.ean&&(!x.descricao_original||!x.codigo_interno)).map(x=>x.ean))],catalogo=new Map();
   for(let i=0;i<faltam.length;i+=150){
     for(const p of await rows('produtos',{ean:`in.(${faltam.slice(i,i+150).join(',')})`,select:'ean,descricao,codigo_interno'},200,2))catalogo.set(p.ean,p);
   }
   return {sucesso:true,somenteConsulta:true,registros:registros.map(x=>({...x,meu:meu(x),
     descricao:x.descricao_original||catalogo.get(x.ean)?.descricao||x.produto_relatorio||'Produto não identificado',
     codigoInterno:x.codigo_interno||catalogo.get(x.ean)?.codigo_interno||''})),
     aviso:'Consulta de todos os itens da Queima da loja. A quantidade informada pode estar incorreta e não representa necessariamente o saldo do estoque.'};
 }
 // V97: na consulta, quem acessa a Visualização (funcionário ou admin) pode APAGAR o registro da Queima
 // JUNTO com o lançamento do mapa de origem (mesma transação, SQL 045; travas de produto/lote/validade) ...
 if(pathname==='/visualizacao/queima-apagar'&&req.method==='POST'){
   const id=norm(body.id);
   if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
   let resultado;
   try{resultado=await db('rpc/excluir_queima_e_mapa_v97',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_queima_id:id}});}
   catch(err){
     if(/PGRST202|excluir_queima_e_mapa_v97|Could not find the function/i.test(String(err?.message)))
       throw bad('Função de exclusão ainda não instalada: rode o SQL 045_apagar_queima_e_mapa_v97.sql no Supabase.',503);
     throw err;
   }
   await audit(actor,'excluir_queima_e_mapa_v97',{queima_id:id,mapa_id:resultado?.mapa_id||null,mapa_excluido:resultado?.mapa_excluido===true});
   return {sucesso:true,mapaExcluido:resultado?.mapa_excluido===true};
 }
 // ... e MARCAR COMO APROVADO um item pendente, com as MESMAS regras da aprovação na tela Queima:
 // Validade e Preço da Gôndola obrigatórios; somente pendente; somente lançamento do mês atual.
 if(pathname==='/visualizacao/queima-aprovar'&&req.method==='POST'){
   const id=norm(body.id);
   if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
   const dados=validarDadosGondola(body);
   const atual=await one('queima',{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'});
   if(!atual)throw bad('Registro de Queima não encontrado ou excluído. Atualize a lista.',404);
   if(atual.estado!=='pendente')throw bad('Somente uma Queima pendente pode ser marcada como aprovada.',409);
   const mesAtual=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7);
   if(String(atual.criado_em).slice(0,7)!==mesAtual)throw bad('Queima de mês anterior: peça ao administrador para relançar antes de aprovar.',409);
   const agora=new Date().toISOString();
   const r=await db('queima',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'eq.pendente',excluido_em:'is.null'},
     body:{estado:'aprovado',...dados,atualizado_em:agora},prefer:'return=representation'});
   if(!r?.length)throw bad('Este item foi alterado por outra operação. Atualize a lista.',409);
   await audit(actor,'aprovar_queima_visualizacao',{id,registro_queima:atual.registro_queima,ean:atual.ean,lote:atual.lote,...dados});
   return {sucesso:true,registro:r[0]};
 }
 // V175: preço e validade da gôndola, também em item já aprovado.
 if(pathname==='/visualizacao/queima-cestao'&&req.method==='GET')return buscarItemCestao(loja,query);
 if(pathname==='/visualizacao/queima-gondola'&&req.method==='POST')return gravarGondola(actor,loja,body);
 if(pathname==='/visualizacao/queima-excluir'&&req.method==='POST'){
   const id=norm(body.id);
   if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
   const result=await db('rpc/excluir_queima_e_mapa_v80',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_queima_id:id}});
   await audit(actor,'excluir_queima_e_mapa_v80',{queima_id:id,mapa_id:result?.mapa_id});
   return {sucesso:true,resultado:result};
 }
 if(pathname==='/visualizacao/queima'&&req.method==='GET'){
   const item=await getRecord(query.get('id'));
   const selecao='id,criado_em,atualizado_em,ean,lote,validade,quantidade,motivo,estado,origem_mapa,validade_gondola,preco_gondola';
   const linked=await rows('queima',{loja_id:`eq.${loja}`,lancamento_id:`eq.${item.id}`,select:selecao,order:'criado_em.desc,id.desc'},500,100);
   // Historial do PRODUTO inteiro: inclui outros lotes, repetições e aprovados.
   // Funcionário só consulta Queimas oriundas do próprio mapa; administrador de
   // loja pode consultar todos os lotes do EAN dentro da sua própria loja.
   const byProduct=item.ean?await rows('queima',{
      loja_id:`eq.${loja}`,ean:`eq.${item.ean}`,
      ...(employee?{origem_mapa:`eq.${actor.nome}`}:{ }),
      select:selecao,order:'criado_em.desc,id.desc'},500,100):[];
   const registros=[...new Map([...linked,...byProduct].map(x=>[x.id,x])).values()]
      .sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em))||String(b.id).localeCompare(String(a.id)));
   return {sucesso:true,registros};
 }
 if(pathname==='/visualizacao/sinalizar'&&req.method==='POST'){
   const item=await getRecord(body.id);
   if(item.excluido_em)throw bad('O lançamento foi retirado do mapa.',409);
   const motivo=norm(body.motivo);
   if(!['Não Entrou na Queima','Muita Quantidade','Outras'].includes(motivo))throw bad('Escolha um motivo válido.',422);
   const obs=norm(body.observacao);
   if(motivo==='Outras'&&(!obs||obs.length>500))throw bad('Descreva o motivo (até 500 caracteres).',422);
   const texto=motivo==='Outras'?`Outras: ${obs}`:motivo;
   const created=await db('sinalizacoes',{method:'POST',body:{
      loja_id:loja,lancamento_id:item.id,ean:item.ean,observacao:texto,
      atualizado_por:actor.id,situacao:'aberto'
   },prefer:'return=representation'});
   await audit(actor,'sinalizar_lancamento',{id:item.id,sinalizacao_id:created[0]?.id,motivo:texto});
   return {sucesso:true};
 }
 if(pathname==='/visualizacao/retirar'&&req.method==='POST'){
   const item=await getRecord(body.id);
   if(item.excluido_em)throw bad('O registro já foi excluído.',409);
   const resultado=await db('rpc/retirar_vencido_visualizacao',{method:'POST',body:{p_loja:loja,p_usuario:actor.id,p_lancamento:item.id}});
   await audit(actor,'encaminhar_vencidos_visualizacao',{id:item.id,quantidade:item.quantidade});
   return {sucesso:true,resultado};
 }
 throw bad('Rota de visualização inválida.',404);
}
async function stock(req,actor,pathname,body,query){
  const loja=actorLoja(actor,body.loja||query.get('loja'));
  if(req.method==='GET'){
    const params={loja_id:`eq.${loja}`,select:'quantidade,atualizado_em,produto_id,produtos(ean,codigo_interno,descricao,secao,grupo)',order:'atualizado_em.desc,produto_id.asc'};
    if(query.get('comSaldo')==='1')params.quantidade='neq.0'; // V179: Dashboard e Controle não precisam dos zerados
    const pagina=parametrosPaginacaoCompleta(query);
    if(pagina){
      const r=await db('estoque_saldos',{params:{...params,limit:pagina.limit,offset:pagina.offset}});
      if(!Array.isArray(r))throw bad('Consulta inválida de estoque.',502);
      return {sucesso:true,paginado:true,
        proximoOffset:r.length===pagina.limit?pagina.offset+pagina.limit:null,
        registros:await filtrarRegistrosSecao(r.map(x=>({...x,...x.produtos,produtos:undefined})),loja)};
    }
    const r=await rows('estoque_saldos',params,800,20);
    return {sucesso:true,registros:await filtrarRegistrosSecao(r.map(x=>({...x,...x.produtos,produtos:undefined})),loja)};
  }
  admin(actor);
  return importarSaldos(loja,body.itens,actor,300);
}
/* Importação de saldos usada pela tela (lotes de 300, enviados em paralelo pela V180). Saldo 0 é aceito: zera um produto que tinha estoque.
 * V179: saldo negativo também é gravado, para a loja ver e corrigir no Procfit. */
async function importarSaldos(loja,lista,actor,limite=300){
  const body={itens:lista};
  if(!Array.isArray(body.itens)||body.itens.length>limite)throw bad(`Envie até ${limite} linhas por lote.`);
  const codigos=[...new Set(body.itens.map(x=>norm(x.codigo_interno)).filter(x=>/^\d{1,40}$/.test(x)))];
  const catalogo=new Map();
  for(let i=0;i<codigos.length;i+=150){
    const encontrados=await rows('produtos',{codigo_interno:`in.(${codigos.slice(i,i+150).join(',')})`,select:'ean,codigo_interno,descricao,secao,grupo'},250,6);
    for(const p of encontrados){
      const codigo=norm(p.codigo_interno);
      if(!catalogo.has(codigo))catalogo.set(codigo,p);
      else if(catalogo.get(codigo)?.ean!==p.ean)catalogo.set(codigo,null);
    }
  }
  const validos=new Map(),ignorados=[];let recuperados=0,duplicados=0;
  for(const [i,x] of body.itens.entries()){
    let ean=norm(x.ean),codigo=norm(x.codigo_interno),qtd=Number(x.quantidade);
    const existente=catalogo.get(codigo);
    // Não inventa EAN, só recupera o valor exato de uma correspondência única do cadastro.
    if(existente&&(!eanValido(ean)|| (ean!==existente.ean&&existente.ean.endsWith(ean)&&/^0+$/.test(existente.ean.slice(0,-ean.length))))) {
      ean=existente.ean;recuperados++;
    }
    // V180: o mesmo Código Interno pode ter outro EAN no Procfit (reembalagem) ou ser produto novo.
    // Com EAN válido, grava mesmo que não bata com o cadastro: o upsert por EAN cadastra o novo
    // ou, se o EAN já existir, atualiza o Código Interno dele. Antes essas linhas eram descartadas.
    if(!eanValido(ean)||!Number.isFinite(qtd)){
      if(ignorados.length<30)ignorados.push({linha:i+1,ean:norm(x.ean),codigo_interno:codigo,motivo:'EAN não localizado ou saldo inválido'});
      continue;
    }
    if(secaoPadraoIgnorada(x.secao))continue;
    const item={ean,codigo_interno:codigo||null,descricao:norm(x.descricao),secao:norm(x.secao),quantidade:qtd};
    if(validos.has(ean))duplicados++;
    validos.set(ean,item);
  }
  const itens=[...validos.values()];
  if(!itens.length)return {sucesso:true,importados:0,recuperados,duplicados,ignorados,ignoradosTotal:body.itens.length};
  // Preserva o Grupo existente: estoque não deve reconfigurar responsáveis.
  const produtos=itens.map(x=>({ean:x.ean,codigo_interno:x.codigo_interno,descricao:x.descricao,secao:x.secao,atualizado_em:new Date().toISOString()}));
  await db('produtos',{method:'POST',params:{on_conflict:'ean'},body:produtos,prefer:'resolution=merge-duplicates,return=minimal'});
  const existentes=await rows('produtos',{ean:`in.(${itens.map(p=>'"'+p.ean+'"').join(',')})`,select:'id,ean'},500,2);
  const ids=new Map(existentes.map(p=>[p.ean,p.id]));
  const saldos=itens.filter(x=>ids.has(x.ean)).map(x=>({loja_id:loja,produto_id:ids.get(x.ean),quantidade:x.quantidade,origem:'procfit',atualizado_em:new Date().toISOString()}));
  await db('estoque_saldos',{method:'POST',params:{on_conflict:'loja_id,produto_id'},body:saldos,prefer:'resolution=merge-duplicates,return=minimal'});
  await guardarEstoqueGlp1(loja,saldos);
  // V185: produto que ficou com saldo zerado sai do mapa de validade (todos os tipos), mas fica recuperável em
  // "Itens tirados do mapa" (motivo_exclusao='estoque_zerado') para a loja conferir antes de apagar de vez.
  const tiradosDoMapa=await tirarDoMapaPorEstoqueZerado(loja,actor,saldos,itens);
  await audit(actor,'importar_estoque',{quantidade:saldos.length,recuperados,duplicados,ignorados:body.itens.length-saldos.length,tiradosDoMapa});
  return {sucesso:true,importados:saldos.length,recuperados,duplicados,ignorados,ignoradosTotal:body.itens.length-saldos.length,tiradosDoMapa};
}
/* V185: tira do mapa de validade (todos os tipos) as linhas ativas dos produtos que ficaram com saldo zerado.
 * Soft-delete recuperável (motivo_exclusao='estoque_zerado'): a loja confere em "Itens tirados do mapa" e depois apaga. */
async function tirarDoMapaPorEstoqueZerado(loja,actor,saldos,itens){
  const ids=[...new Set(saldos.filter(s=>Number(s.quantidade)===0).map(s=>s.produto_id).filter(Boolean))];
  const eans=[...new Set(itens.filter(x=>Number(x.quantidade)===0).map(x=>x.ean).filter(eanValido))];
  if(!ids.length&&!eans.length)return 0;
  const quando=new Date().toISOString();
  let tirados=0;
  const marcar=async(campo,valores,citar)=>{
    for(let i=0;i<valores.length;i+=100){
      const lista=valores.slice(i,i+100).map(v=>citar?'"'+v+'"':v).join(',');
      const r=await db('mapa_lancamentos',{method:'PATCH',
        params:{loja_id:`eq.${loja}`,[campo]:`in.(${lista})`,excluido_em:'is.null'},
        body:{excluido_em:quando,excluido_por:actor.id,motivo_exclusao:'estoque_zerado',atualizado_em:quando},
        prefer:'return=representation'});
      tirados+=Array.isArray(r)?r.length:0;
    }
  };
  if(ids.length)await marcar('produto_id',ids,false);   // primeiro por produto_id
  if(eans.length)await marcar('ean',eans,true);          // depois por EAN (pega linhas antigas sem produto_id)
  return tirados;
}
async function staff(req,actor,body,query){
  admin(actor);const loja=actor.perfil==='geral'?norm(body.loja||query.get('loja')):actor.loja_id;
  if(req.method==='GET'){
    const params={select:'id,nome,matricula,loja_id,perfil,especial,ativo,celular_proprio',excluido_em:'is.null',order:'nome.asc'};
    if(actor.perfil!=='geral'||loja)params.loja_id=`eq.${loja}`;
    return {sucesso:true,usuarios:await rows('usuarios',params,200)};
  }
  const nome=norm(body.nome);
  if(req.method==='POST'){
    if(nome.length<2||nome.length>120)throw bad('Nome inválido.');
    if(specials.some(x=>normalizarNome(x)===normalizarNome(nome))||normalizarNome(nome)==='sem responsavel')throw bad('Nome reservado para mapa especial ou pendências.');
    const perfil=body.perfil||'funcionario';
    if(!['funcionario','admin','gerente'].includes(perfil))throw bad('O perfil Geral é exclusivo e não pode ser criado por este painel.',403);
    if(actor.perfil==='admin'&&perfil!=='funcionario')throw bad('Somente o Geral pode criar administradores.',403);
    if(['admin','gerente'].includes(perfil))geral(actor);
    if(!loja)throw bad('Loja obrigatória.');
    const data={nome,nome_normalizado:normalizarNome(nome),loja_id:loja,perfil,ativo:true,especial:body.especial===true,matricula:matriculaNormalizada(body.matricula),pin_hash:hashPin(body.pin)};
    const u=await db('usuarios',{method:'POST',body:data,prefer:'return=representation'});
    await audit(actor,'cadastrar_usuario',{id:u[0].id,nome});return {sucesso:true,usuario:cleanUser(u[0])};
  }
  const id=norm(body.id);if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador inválido.',422);const user=await one('usuarios',{id:`eq.${id}`});if(!user)throw bad('Usuário não encontrado.',404);
  if(user.excluido_em)throw bad('Conta excluída. O histórico foi preservado.',410);
  if(actor.perfil!=='geral'&&(user.loja_id!==actor.loja_id||user.perfil!=='funcionario'))throw bad('Somente o Administrador Geral gerencia contas administrativas.',403);
  if(req.method==='PATCH'){
    const patch={};
    if(body.ativo!==undefined)patch.ativo=!!body.ativo;
    if(body.especial!==undefined)patch.especial=!!body.especial;
    if(body.celular_proprio!==undefined)patch.celular_proprio=!!body.celular_proprio;
    if(body.pin!==undefined){patch.pin_hash=hashPin(body.pin);patch.tentativas=0;patch.bloqueado_ate=null;}
    if(body.matricula!==undefined)patch.matricula=matriculaNormalizada(body.matricula);
    if(body.nome!==undefined){
      if(user.perfil!=='funcionario'||actor.perfil!=='admin')throw bad('A renomeação de funcionários deve ser realizada pela loja.',403);
      if(Object.keys(body).some(k=>!['id','nome'].includes(k)))throw bad('Altere o nome separadamente dos demais campos.',422);
      const novo=norm(body.nome),normalizado=normalizarNome(novo);
      if(novo.length<2||novo.length>120||specials.some(x=>normalizarNome(x)===normalizado)||normalizado==='sem responsavel')throw bad('Nome inválido ou reservado.',422);
      const resultado=await db('rpc/renomear_funcionario_v12',{method:'POST',body:{p_administrador:actor.id,p_loja:actor.loja_id,p_funcionario:user.id,p_nome:novo,p_nome_normalizado:normalizado}});
      return resultado;
    }
    if(body.perfil!==undefined){if(!['funcionario','admin','gerente'].includes(body.perfil))throw bad('O perfil Geral é exclusivo e não pode ser atribuído por este painel.',403);if(actor.perfil!=='geral'&&body.perfil!=='funcionario')throw bad('Somente o Administrador Geral define administradores.',403);if(body.perfil!==user.perfil&&actor.perfil!=='geral')throw bad('Alteração de perfil restrita ao Administrador Geral.',403);patch.perfil=body.perfil;}
    if(!Object.keys(patch).length)throw bad('Nenhuma alteração.');
    if(body.ativo===false&&user.ativo===true&&user.perfil==='funcionario'){
      await db('rpc/inativar_funcionario_desvincular_v83',{method:'POST',body:{p_loja:user.loja_id,p_ator:actor.id,p_funcionario:id}});
      delete patch.ativo;
    }
    if(Object.keys(patch).length)await db('usuarios',{method:'PATCH',params:{id:`eq.${id}`},body:patch});
    if(body.ativo===false||body.pin!==undefined)await db('sessoes',{method:'DELETE',params:{usuario_id:`eq.${id}`}});
    await audit(actor,body.pin!==undefined?'redefinir_pin':'editar_usuario',{id,campos:Object.keys(patch).filter(x=>x!=='pin_hash')});return {sucesso:true};
  }
  if(req.method==='DELETE'){
    if(actor.perfil!=='admin'||user.perfil!=='funcionario'||user.excluido_em)throw bad('Só funcionários da própria loja podem ser excluídos.',403);
    const modo=norm(body.modo),destino=norm(body.destino_id);
    if(!['transferir','flutuar'].includes(modo))throw bad('Escolha como distribuir os lançamentos.',422);
    if(modo==='transferir'&&!/^[a-f0-9-]{36}$/i.test(destino))throw bad('Selecione um funcionário de destino.',422);
    if(modo==='flutuar'&&destino)throw bad('A opção sem responsável não permite destinatário.',422);
    return db('rpc/excluir_funcionario_v12',{method:'POST',body:{p_administrador:actor.id,p_loja:actor.loja_id,p_funcionario:user.id,p_destino:modo==='transferir'?destino:null,p_modo:modo}});
  }
  throw bad('Método não permitido.',405);
}
// Auto-edição do próprio perfil (qualquer usuário autenticado): nome e/ou matrícula.
// O nome é chave dos mapas do funcionário, então mantemos a mesma cascata da rotina de renomear.
async function editarMeuPerfil(actor,body){
  const patch={};
  const tem=k=>Object.prototype.hasOwnProperty.call(body||{},k);
  if(tem('matricula'))patch.matricula=matriculaNormalizada(body.matricula);
  let nomeNovo=null;const nomeAntigo=actor.nome;
  if(tem('nome')){
    const novo=norm(body.nome),normalizado=normalizarNome(novo);
    if(novo.length<2||novo.length>120)throw bad('Nome inválido.',422);
    if(specials.some(x=>normalizarNome(x)===normalizado)||normalizado==='sem responsavel')throw bad('Nome reservado para mapa especial ou pendências.',422);
    const existe=await one('usuarios',{loja_id:`eq.${actor.loja_id}`,nome_normalizado:`eq.${normalizado}`,id:`neq.${actor.id}`,select:'id'});
    if(existe)throw bad('Já existe outro usuário com esse nome na loja.',409);
    patch.nome=novo;patch.nome_normalizado=normalizado;nomeNovo=novo;
  }
  if(!Object.keys(patch).length)throw bad('Nenhuma alteração informada.',422);
  const agora=new Date().toISOString();patch.atualizado_em=agora;
  await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:patch});
  if(nomeNovo){
    // Mapas vinculados por id e mapas legados (sem funcionario_id) que ainda usam o nome antigo.
    await db('mapa_lancamentos',{method:'PATCH',params:{loja_id:`eq.${actor.loja_id}`,tipo_mapa:'eq.funcionario',excluido_em:'is.null',funcionario_id:`eq.${actor.id}`},body:{mapa_nome:nomeNovo,atualizado_em:agora}});
    await db('mapa_lancamentos',{method:'PATCH',params:{loja_id:`eq.${actor.loja_id}`,tipo_mapa:'eq.funcionario',excluido_em:'is.null',funcionario_id:'is.null',mapa_nome:`eq.${nomeAntigo}`},body:{funcionario_id:actor.id,mapa_nome:nomeNovo,atualizado_em:agora}});
  }
  await audit(actor,'editar_proprio_perfil',{campos:Object.keys(patch).filter(k=>k!=='atualizado_em'),...(nomeNovo?{nome_anterior:nomeAntigo,nome_novo:nomeNovo}:{})});
  const atualizado=await one('usuarios',{id:`eq.${actor.id}`});
  return {sucesso:true,usuario:cleanUser(atualizado)};
}
// Troca do próprio PIN para qualquer usuário (a rotina /conta/pin é exclusiva do Geral).
async function alterarMinhaSenha(actor,sessao,body){
  const atual=String(body?.pinAtual??''),novo=String(body?.pinNovo??''),confirmacao=String(body?.confirmacao??'');
  if(!/^\d{6,12}$/.test(novo))throw bad('O novo PIN deve conter de 6 a 12 dígitos.',422);
  if(novo!==confirmacao)throw bad('A confirmação não corresponde ao novo PIN.',422);
  if(novo===atual)throw bad('Escolha um PIN diferente do atual.',422);
  if(actor.bloqueado_ate&&Date.parse(actor.bloqueado_ate)>Date.now())throw bad('Aguarde o fim do bloqueio temporário antes de alterar o PIN.',429);
  if(!validarPin(atual,actor.pin_hash)){
    const n=(Number(actor.tentativas)||0)+1;
    await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{tentativas:n>=5?0:n,bloqueado_ate:n>=5?new Date(Date.now()+15*60000).toISOString():null}});
    throw bad(n>=5?'Muitas tentativas incorretas. Aguarde 15 minutos.':'PIN atual incorreto.',n>=5?429:422);
  }
  await db('usuarios',{method:'PATCH',params:{id:`eq.${actor.id}`},body:{pin_hash:hashPin(novo),tentativas:0,bloqueado_ate:null}});
  // Encerra as demais sessões, preservando a atual.
  await db('sessoes',{method:'DELETE',params:{usuario_id:`eq.${actor.id}`,token_hash:`neq.${sessao.token_hash}`}});
  await audit(actor,'alterar_proprio_pin',{outras_sessoes_encerradas:true});
  return {sucesso:true,mensagem:'Seu PIN foi atualizado e as demais sessões foram encerradas.'};
}
function validarMesTitularidade(mes){const valor=norm(mes);if(!valor)return null;if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(valor))throw bad('Mês inválido: informe AAAA-MM ou deixe em branco para todos os meses.',422);return valor+'-01';}
async function listarLancamentosTitularidade(actor,query){
  if(actor.perfil!=='admin')throw bad('Somente o administrador da loja pode transferir lançamentos.',403);
  const origem=norm(query.get('origem')),mes=validarMesTitularidade(query.get('mes'));
  if(!origem)throw bad('Escolha um funcionário ou itens sem responsável.',422);
  const base={loja_id:`eq.${actor.loja_id}`,tipo_mapa:'eq.funcionario',excluido_em:'is.null',...(mes?{mes_lancamento:`eq.${mes}`} : {}),select:'id,funcionario_id,mapa_nome,ean,lote,validade,quantidade,mes_lancamento,produtos(descricao,secao,grupo)',order:'validade.asc'};
  let lista=[];
  if(origem==='flutuando')lista=await rows('mapa_lancamentos',{...base,funcionario_id:'is.null',mapa_nome:'eq.Sem responsável'},500,10);
  else {
    if(!/^[a-f0-9-]{36}$/i.test(origem))throw bad('Funcionário de origem inválido.',422);
    const u=await one('usuarios',{id:`eq.${origem}`,loja_id:`eq.${actor.loja_id}`,perfil:'eq.funcionario',excluido_em:'is.null'});
    if(!u)throw bad('Funcionário de origem não encontrado nesta loja.',404);
    const [ativos,legados]=await Promise.all([
      rows('mapa_lancamentos',{...base,funcionario_id:`eq.${origem}`},500,10),
      rows('mapa_lancamentos',{...base,funcionario_id:'is.null',mapa_nome:`eq.${u.nome}`},500,10)
    ]);
    lista=[...ativos,...legados];
  }
  const vistos=new Set();lista=lista.filter(x=>{if(vistos.has(x.id))return false;vistos.add(x.id);return true;});
  // Lançamentos legados podem não ter produto_id. Resolvemos a seção pelo EAN
  // para que os filtros por seção funcionem também nesses registros importados.
  const semProduto=[...new Set(lista.filter(x=>!x.produtos&&eanValido(x.ean)).map(x=>x.ean))];
  const catalogo=new Map();
  for(let i=0;i<semProduto.length;i+=70){
    for(const p of await rows('produtos',{ean:`in.(${semProduto.slice(i,i+70).join(',')})`,select:'ean,secao,grupo,descricao'},100,2))catalogo.set(p.ean,p);
  }
  const dados=await filtrarRegistrosSecao(lista.map(x=>({...x,catalogo:x.produtos||catalogo.get(x.ean)||{}})),actor.loja_id);
  return {sucesso:true,quantidade:dados.length,secoes:[...new Set(dados.map(x=>norm(x.catalogo?.secao)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')),
    registros:dados.map(x=>({id:x.id,ean:x.ean,lote:x.lote,validade:x.validade,quantidade:x.quantidade,mes_lancamento:x.mes_lancamento,
      mapa_nome:x.mapa_nome,grupo:norm(x.catalogo?.grupo),secao:norm(x.catalogo?.secao),descricao:norm(x.catalogo?.descricao)}))};
}
async function transferirTitularidade(actor,body){
  if(actor.perfil!=='admin')throw bad('Somente o administrador da loja pode transferir lançamentos.',403);
  const origem=norm(body.origem),destino=norm(body.destino),mes=validarMesTitularidade(body.mes),secao=norm(body.secao);
  const uid=/^[a-f0-9-]{36}$/i;
  if(origem!=='flutuando'&&!uid.test(origem))throw bad('Origem inválida.',422);
  if(destino!=='flutuando'&&!uid.test(destino))throw bad('Destino inválido.',422);
  if(origem===destino)throw bad('Origem e destino devem ser diferentes.',422);
  if(secao.length>150)throw bad('Seção inválida.',422);
  const todos=body.todos===true,ids=body.ids||[];
  if(!Array.isArray(ids)||(!todos&&(ids.length<1||ids.length>1000))||ids.some(x=>!uid.test(x)))throw bad('Selecione itens válidos ou todos os filtrados.',422);
  return db('rpc/transferir_lancamentos_v12',{method:'POST',body:{p_administrador:actor.id,p_loja:actor.loja_id,
    p_origem:origem==='flutuando'?null:origem,p_destino:destino==='flutuando'?null:destino,
    p_mes:mes,p_secao:secao||null,p_ids:todos?[]:ids,p_todos:todos}});
}
// V144: troca de mapas entre dois funcionários (troca definitiva de seções). A prévia traz os lançamentos dos dois
// (seção, grupo e quantidade) para a tela mostrar o que cada um recebe; a troca é feita de uma vez no banco (SQL 066).
const UID_TROCA=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function previaTrocaMapas(actor,query){
  if(actor.perfil!=='admin')throw bad('Somente o administrador da loja pode trocar mapas.',403);
  const a=norm(query.get('a')),b=norm(query.get('b'));
  if(!UID_TROCA.test(a)||!UID_TROCA.test(b)||a===b)throw bad('Escolha dois funcionários diferentes.',422);
  const [ra,rb]=await Promise.all([a,b].map(id=>listarLancamentosTitularidade(actor,new URLSearchParams({origem:id}))));
  const enxuto=(r,dono)=>(r.registros||[]).map(x=>({id:x.id,dono,secao:x.secao,grupo:x.grupo,quantidade:x.quantidade}));
  return {sucesso:true,registros:[...enxuto(ra,'a'),...enxuto(rb,'b')]};
}
async function trocarMapas(actor,body){
  if(actor.perfil!=='admin')throw bad('Somente o administrador da loja pode trocar mapas.',403);
  const a=norm(body.a),b=norm(body.b),todo=body.modo==='todo';
  if(!UID_TROCA.test(a)||!UID_TROCA.test(b)||a===b)throw bad('Escolha dois funcionários diferentes.',422);
  if(!['todo','partes'].includes(body.modo))throw bad('Escolha mapa inteiro ou por seção/grupo.',422);
  const lista=v=>Array.isArray(v)?[...new Set(v.map(norm).filter(Boolean))]:[];
  const secoes=todo?[]:lista(body.secoes),grupos=todo?[]:lista(body.grupos);
  if(secoes.length>300||grupos.length>300||[...secoes,...grupos].some(x=>x.length>150))throw bad('Seleção de seções/grupos inválida.',422);
  if(!todo&&!secoes.length&&!grupos.length)throw bad('Marque pelo menos uma seção ou um grupo.',422);
  try{
    return await db('rpc/trocar_mapas_v144',{method:'POST',body:{p_administrador:actor.id,p_loja:actor.loja_id,p_a:a,p_b:b,
      p_todo:todo,p_secoes:secoes,p_grupos:grupos,p_trocar_quadro:body.trocar_quadro!==false}});
  }catch(e){
    if(/trocar_mapas_v144/.test(String(e?.message||''))&&/not find|does not exist|schema cache/i.test(String(e?.message||'')))
      throw bad('Rode a SQL 066 no Supabase para usar a troca de mapas.',409);
    throw e;
  }
}
async function atribuicaoPorSecao(req,actor,body,query){
  if(actor.perfil!=='admin')throw bad('Atribuição exclusiva do administrador da loja.',403);
  const loja=actor.loja_id,origem=norm(body.origem||query.get('origem'));
  if(!['mapas','queima'].includes(origem))throw bad('Origem inválida.',422);
  if(req.method==='POST'){
    const lotes=body.lotes,uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    if(!Array.isArray(lotes)||!lotes.length||lotes.length>500||lotes.some(l=>!l||!uid.test(norm(l.responsavel_id))||
       !Array.isArray(l.ids)||!l.ids.length||l.ids.some(id=>typeof id!=='string'||!uid.test(id))))
      throw bad('Defina um responsável e selecione registros válidos para cada seção.',422);
    const ids=lotes.flatMap(l=>l.ids);
    if(ids.length>10000||new Set(ids).size!==ids.length)throw bad('Quantidade de itens inválida ou seleção duplicada.',422);
    return db('rpc/atribuir_sem_responsavel_secoes_v55',{method:'POST',body:{
      p_loja:loja,p_admin:actor.id,p_origem:origem,p_lotes:lotes
    }});
  }
  if(req.method!=='GET')throw bad('Método não permitido.',405);
  const [funcionarios,configSecoes,configGrupos,registros]=await Promise.all([
    rows('usuarios',{loja_id:`eq.${loja}`,perfil:'eq.funcionario',ativo:'eq.true',excluido_em:'is.null',select:'id,nome',order:'nome.asc,id.asc'}),
    rows('organizacao_secoes',{loja_id:`eq.${loja}`,select:'secao_chave,responsavel_id'}),
    rows('organizacao_grupos',{loja_id:`eq.${loja}`,select:'grupo_chave,responsavel_id'}),
    origem==='mapas'
      ?listarLancamentosTitularidade(actor,new URLSearchParams({origem:'flutuando'})).then(r=>r.registros)
      :rows('queima',{loja_id:`eq.${loja}`,excluido_em:'is.null',estado:'eq.aprovado',aprovado_via_importacao:'eq.true',
        sem_responsavel_importacao:'eq.true',responsavel_importacao_id:'is.null',
        select:'id,ean,codigo_interno,descricao_original,quantidade',order:'id.asc'})
        .then(r=>enriquecerRegistros(r,'queima')).then(r=>filtrarRegistrosSecao(r,loja))
  ]);
  const ativos=new Set(funcionarios.map(u=>u.id));
  const porSecao=new Map(configSecoes.map(x=>[chaveSecao(x.secao_chave),x.responsavel_id]));
  const porGrupo=new Map(configGrupos.map(x=>[chaveSecao(x.grupo_chave),x.responsavel_id]));
  const secoes=new Map();
  for(const item of registros){
    const chave=chaveSecao(item.secao);
    if(!secoes.has(chave))secoes.set(chave,{nome:norm(item.secao)||'Sem seção',ids:[],unidades:0,grupos:new Set()});
    const secao=secoes.get(chave);
    secao.ids.push(item.id);
    secao.unidades+=Number(item.quantidade)||0;
    secao.grupos.add(chaveSecao(item.grupo));
  }
  return {sucesso:true,funcionarios,secoes:[...secoes].map(([chave,{grupos,...secao}])=>{
    const titular=chave?porSecao.get(chave):null;
    const destinos=new Set([...grupos].map(grupo=>porGrupo.get(grupo)));
    const consenso=destinos.size===1?[...destinos][0]:null;
    return {...secao,responsavel_id:ativos.has(titular)?titular:ativos.has(consenso)?consenso:null};
  }).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'))};
}
// V177: registro recém-gravado com a descrição do catálogo. O registro já está salvo: falha aqui não vira erro.
async function enriquecerSalvo(registro, table) {
  try{return (await enriquecerRegistros([registro],table))[0];}
  catch(e){console.warn('Descrição do registro salvo indisponível:',e?.message);return registro;}
}
async function enriquecerRegistros(registros, table) {
  // V109: Sinalizados também recebe a descrição do catálogo pelo EAN (antes aparecia "Sem descrição cadastrada").
  if (!['queima','vencidos','transferencias','sinalizacoes'].includes(table) || !registros.length) return registros;
  const eans=[...new Set(registros.map(x=>norm(x.ean)).filter(eanValido))];
  const internos=[...new Set(registros.filter(x=>!eanValido(x.ean)).map(x=>norm(x.codigo_interno)).filter(Boolean))];
  let produtos=[];
  for(let i=0;i<eans.length;i+=70){
    const grupo=eans.slice(i,i+70);
    const encontrados=await rows('produtos',{ean:`in.(${grupo.join(',')})`,select:'ean,descricao,codigo_interno,secao,grupo'},100,2);
    produtos.push(...encontrados);
  }
  for(let i=0;i<internos.length;i+=70){
    const grupo=internos.slice(i,i+70).filter(x=>/^\d{1,20}$/.test(x));
    if(grupo.length)produtos.push(...await rows('produtos',{codigo_interno:`in.(${grupo.join(',')})`,select:'ean,descricao,codigo_interno,secao,grupo'},100,2));
  }
  const porEan=new Map(produtos.map(x=>[x.ean,x]));
  const porInterno=new Map();
  for(const x of produtos){const codigo=norm(x.codigo_interno);if(!codigo)continue;if(!porInterno.has(codigo))porInterno.set(codigo,x);else porInterno.set(codigo,null);}
  return registros.map(x=>{const encontrado=porEan.get(norm(x.ean))||porInterno.get(norm(x.codigo_interno));return {...x,descricao:encontrado?.descricao||norm(x.descricao_original)||null,secao:encontrado?.secao||null,grupo:encontrado?.grupo||null,ean_resolvido:eanValido(x.ean)?x.ean:encontrado?.ean||null};});
}

// Sugestões por evidências reais da MESMA loja. Operação apenas de leitura:
// a atribuição continua pela RPC v45, exigindo confirmação do administrador.
async function sugestoesResponsavelQueima(req,actor,query){
 if(req.method!=='GET')throw bad('Método não permitido.',405);
 if(actor.perfil!=='admin')throw bad('Somente administrador da loja pode sugerir responsáveis.',403);
 const loja=actorLoja(actor,query.get('loja'));
 let consultaParcial=false;
 const id=norm(query.get('id'));
 if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador de Queima inválido.',422);
 const item=await one('queima',{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null',
  select:'id,ean,validade,estado,aprovado_via_importacao,sem_responsavel_importacao'});
 if(!item||item.estado!=='aprovado'||item.aprovado_via_importacao!==true||item.sem_responsavel_importacao!==true)
  throw bad('Produto importado sem responsável não encontrado nesta loja. Atualize a lista.',409);
 const ean=norm(item.ean);
 const funcionarios=[];
 let ultimoFuncionario;
 for(;;){
  const lote=await db('usuarios',{params:{loja_id:`eq.${loja}`,perfil:'eq.funcionario',ativo:'eq.true',
   excluido_em:'is.null',select:'id,nome,perfil,ativo,excluido_em',order:'id.asc',limit:200,
   ...(ultimoFuncionario?{id:`gt.${ultimoFuncionario}`}:{})}});
  if(!lote.length)break;
  funcionarios.push(...lote);
  ultimoFuncionario=lote.at(-1).id;
 }
 funcionarios.sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
 let grupo='',secao='',responsavelGrupoId=null,mapasProduto=[],mapasGrupo=[];
 if(eanValido(ean)){
  const produto=await one('produtos',{ean:`eq.${ean}`,select:'ean,secao,grupo'});
  grupo=norm(produto?.grupo);secao=norm(produto?.secao);
  // Consulta limitada por relevância, sem tentar esgotar todos os mapas históricos.
  // rows(...,300,5) encerrava em 413 se 1500 ou mais registros fossem encontrados.
  try{
   mapasProduto=(await db('mapa_lancamentos',{params:{loja_id:`eq.${loja}`,ean:`eq.${ean}`,
    tipo_mapa:'eq.funcionario',excluido_em:'is.null',select:'funcionario_id,ean,validade',
    order:'criado_em.desc',limit:180}})).slice(0,180);
   consultaParcial ||= mapasProduto.length>=180;
  }catch(erro){console.warn('[Sugestoes Queima] Historico de EAN indisponivel:',erro?.upstreamCode||erro?.status||'erro');consultaParcial=true;}
  if(grupo){
   try{
    const organizado=await one('organizacao_grupos',{loja_id:`eq.${loja}`,grupo_chave:`eq.${grupo.trim().toLowerCase()}`,
     select:'responsavel_id,grupo'});
    responsavelGrupoId=organizado?.responsavel_id||null;
   }catch(erro){
    consultaParcial=true;
    console.warn('[Sugestoes Queima] Organização indisponível:',erro?.upstreamCode||erro?.status||'erro');
   }
   // Usa uma amostra dos mapas de outros produtos do mesmo grupo e seção.
   try{
    const relacionados=await db('produtos',{params:{grupo:`eq.${grupo}`,secao:`eq.${secao}`,
      select:'ean',order:'ean.asc',limit:70}});
    consultaParcial ||= relacionados.length>=70;
    const codigos=[...new Set(relacionados.map(p=>norm(p.ean)).filter(x=>eanValido(x)&&x!==ean))].slice(0,65);
    for(let i=0;i<codigos.length;i+=30){
     const amostra=await db('mapa_lancamentos',{params:{loja_id:`eq.${loja}`,
      tipo_mapa:'eq.funcionario',excluido_em:'is.null',ean:`in.(${codigos.slice(i,i+30).join(',')})`,
      select:'funcionario_id,ean',order:'criado_em.desc',limit:120}});
     consultaParcial ||= amostra.length>=120;
     mapasGrupo.push(...amostra.slice(0,120));
    }
   }catch(erro){
    consultaParcial=true;
    console.warn('[Sugestoes Queima] Amostra de grupo indisponivel:',erro?.upstreamCode||erro?.status||'erro');
   }
  }
 }
 const sugestoes=ordenarSugestoesQueima({funcionarios,mapasProduto,mapasGrupo,responsavelGrupoId,validadeProduto:item.validade,limite:6});
 return {sucesso:true,queima_id:item.id,grupo,secao,ean,validade:item.validade,
  sugestoes,funcionarios:funcionarios.map(u=>({id:u.id,nome:u.nome})),consulta_parcial:consultaParcial,
  aviso:consultaParcial?'Histórico consultado por amostragem. As sugestões são indicativas; confira a organização antes de atribuir.':'Sugestões baseadas em mapas e na organização por grupo; não são atribuições automáticas.'};
}

async function genericRecords(req,actor,body,query,table,extras={}) {
  const loja=actorLoja(actor,body.loja||query.get('loja'));
  if(req.method==='GET') {
    admin(actor);
    if(table==='queima')await limparQueimaAutomatico(loja);
    const regs=await rows(table,{[extras.lojaCol||'loja_id']:`eq.${loja}`,...(['vencidos','transferencias','queima'].includes(table)?{excluido_em:'is.null'}:{}),select:'*',order:'criado_em.desc'},700,10);return {sucesso:true,registros:await filtrarRegistrosSecao(await enriquecerRegistros(regs,table),loja)};
  }
  admin(actor);
  if(req.method==='POST'){
    const payload={...body};delete payload.loja;delete payload.sessao;
    const allowed=extras.allowed||['ean','lote','validade','quantidade','motivo','observacao','romaneio','loja_origem','loja_destino','lancamento_id','estado','origem_mapa','codigo_interno','descricao_original','mapa_origem','validade_gondola','preco_gondola','registro_queima'];
    const data=Object.fromEntries(Object.entries(payload).filter(([k])=>allowed.includes(k)));
    data[extras.lojaCol||'loja_id']=loja;
    if(extras.usuarioCol!==false)data[extras.usuarioCol||'usuario_id']=actor.id;
    if(data.ean&&!eanValido(data.ean))throw bad('EAN inválido.');
    if(table==='queima'&&!eanValido(data.ean))throw bad('EAN obrigatório na Queima.');
    if(table==='vencidos'&&!data.ean&&!data.codigo_interno)throw bad('Informe EAN ou código interno para a retirada.');
    if(table==='queima'){
      data.registro_queima=validarRegistroQueima(body.registro_queima);
      validarPrazoQueima(data.validade);
      await validarLiberacaoQueima({ean:norm(data.ean),lancamento_id:data.lancamento_id,origem_mapa:data.origem_mapa},loja);
      data.estado='pendente';data.motivo='4';
      // No cadastro da Queima NÃO se informa gôndola; esses campos são da aprovação.
      delete data.validade_gondola;delete data.preco_gondola;
    }
    if(table==='transferencias'){
      if(actor.perfil!=='admin')throw bad('Somente o administrador da loja pode registrar transferências.',403);
      if(!/^\d{1,12}$/.test(norm(data.loja_origem)))throw bad('Informe a loja de origem numérica.',422);
      if(norm(data.loja_origem)===norm(loja))throw bad('A loja de origem deve ser diferente da loja de destino.',422);
      if(!norm(data.romaneio)||norm(data.romaneio).length>100)throw bad('Informe o romaneio com até 100 caracteres.',422);
      if(!dataValida(data.validade)||!norm(data.lote)||norm(data.lote).length>100)throw bad('Confira lote e validade.',422);
      if(data.validade<=hojeSaoPaulo())throw bad('Não é permitido lançar transferências com validade de hoje ou anterior.',422);
      if(!/^[a-zA-Z0-9-]{16,100}$/.test(norm(body.requestId)))throw bad('Identificador único da transferência ausente.',422);
      data.request_id=norm(body.requestId);
      // O Procfit pode informar uma loja de origem ainda ausente do cadastro local.
      await db('lojas',{method:'POST',params:{on_conflict:'id'},body:{id:norm(data.loja_origem),nome:`Loja ${norm(data.loja_origem)}`},prefer:'resolution=ignore-duplicates,return=minimal'});
    }
    if(data.quantidade!==undefined&&(!Number.isInteger(Number(data.quantidade))||Number(data.quantidade)<1))throw bad('Quantidade inválida.');
    const r=await db(table,{method:'POST',body:data,...(table==='transferencias'?{params:{on_conflict:'request_id'},prefer:'resolution=ignore-duplicates,return=representation'}:{prefer:'return=representation'})});
    if(table==='transferencias'&&!r?.length)return {sucesso:true,idempotente:true,status:'saved'};
    await audit(actor,'cadastrar_'+table,{id:r[0].id});return {sucesso:true,status:'saved',registro:await enriquecerSalvo(r[0],table)};
  }
  if(req.method==='DELETE'&&table==='queima'){
    const id=norm(body.id);
    if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador inválido.',422);
    const atual=await one('queima',{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'});
    if(!atual)throw bad('Registro de Queima não encontrado ou já excluído.',404);
    // Exclusão lógica preserva auditoria e a chave da planilha; não importa
    // novamente a mesma ocorrência se o arquivo for reenviado.
    const atualizado=await db('queima',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,excluido_em:'is.null'},
      body:{excluido_em:new Date().toISOString(),excluido_por:actor.id,atualizado_em:new Date().toISOString()},prefer:'return=representation'});
    if(!atualizado?.length)throw bad('Registro modificado por outra operação; atualize e tente novamente.',409);
    await audit(actor,'excluir_queima',{id,estado_anterior:atual.estado,registro_queima:atual.registro_queima,
      origem_relatorio_chave:atual.origem_relatorio_chave,quantidade:atual.quantidade});return {sucesso:true};
  }
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='atribuir_importacao_lote'){
    const uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    const ids=body.ids,responsavel=norm(body.responsavel_id);
    if(!Array.isArray(ids)||!ids.length||ids.length>2000||ids.some(id=>typeof id!=='string'||!uid.test(id))||!uid.test(responsavel))
      throw bad('Seleção ou responsável inválido.',422);
    return db('rpc/atribuir_responsavel_queima_lote_v54',{method:'POST',body:{
      p_loja_id:loja,p_usuario_id:actor.id,p_ids:ids,p_responsavel_id:responsavel
    }});
  }
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='atribuir_importacao'){
    const id=norm(body.id),responsavel=norm(body.responsavel_id);
    if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador de Queima inválido.',422);
    if(responsavel&&!/^[a-f0-9-]{36}$/i.test(responsavel))throw bad('Responsável inválido.',422);
    // Verificação de titular, loja e situação é repetida dentro da RPC transacional.
    // Não criar mapa com Lote fictício: relatório Procfit não possui Lote.
    const result=await db('rpc/atribuir_responsavel_queima_importada_v45',{method:'POST',body:{
      p_loja_id:loja,p_usuario_id:actor.id,p_queima_id:id,p_responsavel_id:responsavel||null
    }});
    return {sucesso:true,resultado:result};
  }
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='verificar_importacao'){
    const id=norm(body.id);
    if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador de Queima inválido.',422);
    // Ao verificar, não desfazer a aprovação nem apagar a procedência do relatório.
    const atual=await one('queima',{id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'eq.aprovado',
      aprovado_via_importacao:'eq.true',importacao_verificada_em:'is.null',excluido_em:'is.null'});
    if(!atual)throw bad('Este item não está aguardando verificação de importação. Atualize a lista.',409);
    const instante=new Date().toISOString();
    const atualizado=await db('queima',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'eq.aprovado',
      aprovado_via_importacao:'eq.true',importacao_verificada_em:'is.null',excluido_em:'is.null'},
      body:{importacao_verificada_em:instante,importacao_verificada_por:actor.id,atualizado_em:instante},
      prefer:'return=representation'});
    if(!atualizado?.length)throw bad('Este item foi verificado ou alterado por outra sessão. Atualize a lista.',409);
    await audit(actor,'verificar_aprovacao_importada',{id,ean:atual.ean,
      origem_relatorio_chave:atual.origem_relatorio_chave,verificado_em:instante});
    return {sucesso:true,registro:atualizado[0]};
  }
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='cestao_verificado'){
    // V177: tira a marca "Verificar Cestão"; a conferência do relatório não marca este item de novo.
    const id=norm(body.id);
    if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador de Queima inválido.',422);
    const instante=new Date().toISOString();
    const r=await db('queima',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,verificar_cestao_em:'not.is.null',excluido_em:'is.null'},
      body:{verificar_cestao_em:null,cestao_verificado_em:instante,atualizado_em:instante},prefer:'return=representation'});
    if(!r?.length)throw bad('Este item não está marcado para verificar o cestão. Atualize a lista.',409);
    await audit(actor,'verificar_cestao_queima',{id,ean:r[0].ean,lote:r[0].lote});
    return {sucesso:true,registro:r[0]};
  }
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='gondola')return gravarGondola(actor,loja,body);
  if(req.method==='PATCH'&&table==='queima'&&body.acao==='editar_aprovado'){
    const id=norm(body.id);
    if(!/^[a-f0-9-]{36}$/i.test(id))throw bad('Identificador inválido.',422);
    const atual=await one('queima',{id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'eq.aprovado',excluido_em:'is.null'});
    if(!atual)throw bad('Somente itens aprovados e não excluídos podem ser editados.',409);
    // A validade do produto e a da gôndola são independentes. Pode corrigir
    // um aprovado sem alterar sua situação ou os dados da importação.
    const qt=Number(body.quantidade),validade=norm(body.validade),validadeGondola=norm(body.validade_gondola)||null;
    // Queimas importadas podem trazer quantidade desconhecida (zero + pendente).
    // Corrigir apenas as datas NÃO obriga inventar unidades para esse registro.
    const manterQuantidadePendente=atual.aprovado_via_importacao===true&&atual.quantidade_pendente===true&&qt===0;
    if(!Number.isSafeInteger(qt)||qt<1&&!manterQuantidadePendente||qt>999999)
      throw bad('Quantidade deve ser inteira de 1 a 999999, ou permanecer 0 quando importada como pendente.',422);
    if(!dataValida(validade))throw bad('Informe uma validade válida para o produto.',422);
    // V175: gôndola é opcional na correção; sem preço ou sem validade o item não fica no cestão.
    if(validadeGondola&&!dataValida(validadeGondola))throw bad('Informe uma validade válida para a gôndola.',422);
    const precoTexto=body.preco_gondola==null?'':norm(body.preco_gondola).replace(',','.');
    const preco=precoTexto===''?null:Number(precoTexto);
    if(preco!==null&&(!Number.isFinite(preco)||preco<0||preco>9999999999.99||Math.abs(preco*100-Math.round(preco*100))>1e-7))
      throw bad('Preço da gôndola inválido.',422);
    const patch={quantidade:qt,quantidade_pendente:manterQuantidadePendente,validade,validade_gondola:validadeGondola,
      preco_gondola:preco,atualizado_em:new Date().toISOString()};
    const atualizado=await db('queima',{method:'PATCH',params:{id:`eq.${id}`,loja_id:`eq.${loja}`,estado:'eq.aprovado',excluido_em:'is.null',
      ...(atual.atualizado_em?{atualizado_em:`eq.${atual.atualizado_em}`}:{})},body:patch,prefer:'return=representation'});
    if(!atualizado?.length)throw bad('Registro modificado por outra operação. Atualize antes de editar.',409);
    await audit(actor,'editar_queima_aprovada',{id,antes:{quantidade:atual.quantidade,validade:atual.validade,validade_gondola:atual.validade_gondola,preco_gondola:atual.preco_gondola},depois:patch});
    return {sucesso:true,registro:atualizado[0]};
  }
  if(req.method==='DELETE'&&['vencidos','transferencias'].includes(table)){
    const id=norm(body.id),key=extras.lojaCol||'loja_id';
    if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
    const antigo=await one(table,{id:`eq.${id}`,[key]:`eq.${loja}`,excluido_em:'is.null'});
    if(!antigo)throw bad('Registro não encontrado ou excluído anteriormente.',404);
    await db(table,{method:'PATCH',params:{id:`eq.${id}`,[key]:`eq.${loja}`,excluido_em:'is.null'},body:{excluido_em:new Date().toISOString(),excluido_por:actor.id,atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
    await audit(actor,'excluir_'+table,{id,antes:antigo});return {sucesso:true};
  }
  if(req.method==='PATCH'&&['vencidos','transferencias'].includes(table)){
    const id=norm(body.id),key=extras.lojaCol||'loja_id';
    if(!/^[0-9a-f-]{36}$/i.test(id))throw bad('ID inválido.',422);
    const antigo=await one(table,{id:`eq.${id}`,[key]:`eq.${loja}`,excluido_em:'is.null'});
    if(!antigo)throw bad('Registro não encontrado ou excluído anteriormente.',404);
    const campos=table==='vencidos'?['ean','codigo_interno','descricao_original','lote','validade','quantidade','motivo']:['ean','lote','validade','quantidade','loja_origem','romaneio'];
    const patch=Object.fromEntries(Object.entries(body).filter(([c])=>campos.includes(c)));
    if(!Object.keys(patch).length)throw bad('Informe os campos a alterar.',422);
    if(patch.ean!==undefined&&patch.ean!==''&&!eanValido(patch.ean))throw bad('EAN inválido.',422);
    if(table==='transferencias'){
      if(patch.ean!==undefined&&!eanValido(patch.ean))throw bad('EAN obrigatório.',422);
      if(patch.loja_origem!==undefined){const origem=norm(patch.loja_origem);if(!/^\d{1,12}$/.test(origem)||origem===loja)throw bad('Loja de origem inválida.',422);await db('lojas',{method:'POST',params:{on_conflict:'id'},body:{id:origem,nome:`Loja ${origem}`},prefer:'resolution=ignore-duplicates,return=minimal'});patch.loja_origem=origem;}
      if(patch.romaneio!==undefined&&(!norm(patch.romaneio)||norm(patch.romaneio).length>100))throw bad('Romaneio obrigatório (até 100 caracteres).',422);
    }else if(patch.motivo!==undefined&&!['danificado','vencido','retirado'].includes(norm(patch.motivo)))throw bad('Motivo inválido.',422);
    if(patch.validade!==undefined&&patch.validade!==null&&patch.validade!==''&&!dataValida(patch.validade))throw bad('Data de validade inválida.',422);
    if(table==='transferencias'&&patch.validade!==undefined&&!dataValida(patch.validade))throw bad('Validade obrigatória.',422);
    if(patch.quantidade!==undefined&&(!Number.isInteger(Number(patch.quantidade))||Number(patch.quantidade)<=0||Number(patch.quantidade)>999999))throw bad('Quantidade inválida.',422);
    if(patch.lote!==undefined&&norm(patch.lote).length>100)throw bad('Lote muito longo.',422);
    if(table==='vencidos'&&patch.ean==='')patch.ean=null;
    patch.atualizado_em=new Date().toISOString();
    await db(table,{method:'PATCH',params:{id:`eq.${id}`,[key]:`eq.${loja}`,excluido_em:'is.null'},body:patch,prefer:'return=minimal'});
    await audit(actor,'editar_'+table,{id,antes:antigo,campos:Object.keys(patch).filter(c=>c!=='atualizado_em')});return {sucesso:true,registro:await enriquecerSalvo({...antigo,...patch},table)};
  }
  if(req.method==='PATCH'){
    const atual=await one(table,{id:`eq.${body.id}`,[extras.lojaCol||'loja_id']:`eq.${loja}`,...(table==='queima'?{excluido_em:'is.null'}:{})});if(!atual)throw bad('Não encontrado.',404);
    const allowed=extras.patchAllowed||['estado','observacao','situacao'];const patch=Object.fromEntries(Object.entries(body).filter(([k])=>allowed.includes(k)));
    if(table==='queima'&&patch.estado&&!['pendente','aprovado'].includes(patch.estado))throw bad('Use a operação de relançar para preservar o histórico.');
    if(table==='queima'&&patch.estado==='aprovado'){
      Object.assign(patch,validarDadosGondola(body));
      if(atual.estado!=='pendente')throw bad('Somente uma Queima pendente pode ser aprovada.',409);
      // O front exige relançar o mês anterior; mesmo a chamada direta não pode aprovar.
      const [yy,mm]=String(atual.criado_em).slice(0,7).split('-');
      const nowParts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
      if(`${yy}-${mm}`!==`${nowParts.year}-${nowParts.month}`)throw bad('Queima de mês anterior: relance antes de aprovar.',409);
    }
    if(table==='queima'&&patch.estado!=='aprovado'&&(body.validade_gondola!==undefined||body.preco_gondola!==undefined))throw bad('Validade e Preço da Gôndola só podem ser informados na aprovação.',422);
    if(table==='sinalizacoes'&&patch.situacao&&!['aberto','resolvido','negado'].includes(patch.situacao))throw bad('Situação inválida.');
    if(!Object.keys(patch).length)throw bad('Nenhuma alteração válida.');
    await db(table,{method:'PATCH',params:{id:`eq.${atual.id}`},body:patch});await audit(actor,'atualizar_'+table,{id:atual.id});return {sucesso:true};
  }
  throw bad('Método não permitido.',405);
}
// Pendências históricas: original imutável; correções ficam em tabelas operacionais
// e o registro pendente recebe um marcador e um resumo auditável.
const lojaCorreta=v=>/^\d{1,12}$/.test(norm(v));
const dataMapMes=v=>/^\d{4}-(0[1-9]|1[0-2])-01$/.test(norm(v));
function validatePendingBasic(d,{quantidadeMin=0}={}){
  if(!lojaCorreta(d.loja_id))throw bad('Informe uma loja numérica válida.');
  if(d.ean&&!eanValido(d.ean))throw bad('EAN deve ter de 8 a 14 dígitos.');
  if(d.validade&&!dataValida(d.validade))throw bad('Validade inválida.');
  if(!Number.isInteger(Number(d.quantidade))||Number(d.quantidade)<quantidadeMin||Number(d.quantidade)>999999)throw bad('Quantidade inválida.');
}
function pendingVisible(actor,item){
  if(actor.perfil==='geral')return true;
  return String(item?.dados?.loja_id||'')===String(actor.loja_id||'');
}
async function pendencias(req,actor,body,query){
  admin(actor);
  if(req.method==='GET'){
    const [catalogo,migracao,lancamentos]=await Promise.all([
      rows('catalogo_pendencias',{status:'eq.pendente',select:'codigo_original,codigo_interno,descricao,secao,motivo,status',order:'importado_em.asc'},500,5),
      rows('migracao_pendencias',{status:'eq.pendente',select:'origem_migracao,tabela_origem,motivo,dados,status',order:'importado_em.asc'},500,5),
      rows('lancamento_pendencias',{status:'eq.pendente',...(actor.perfil==='geral'?{}:{loja_id:`eq.${actor.loja_id}`}),
        select:'id,lancamento_id,loja_id,ean,status,criado_em,mapa_lancamentos(mapa_nome,lote,validade,quantidade,mes_lancamento,excluido_em)',order:'criado_em.desc'},500,12)
    ]);
    const visiveis=migracao.filter(x=>pendingVisible(actor,x));
    const excluidas=await exclusoesDaLoja(actor.loja_id);
    const catalogoVisivel=catalogo.filter(x=>!produtoOculto(x,excluidas));
    const migracaoVisivel=visiveis.filter(x=>!produtoOculto(x.dados,excluidas));
    const pendenciasLancamento=lancamentos.filter(x=>!x.mapa_lancamentos?.excluido_em);
    return {sucesso:true,catalogo:catalogoVisivel,migracao:migracaoVisivel,lancamentos:pendenciasLancamento,
      totais:{catalogo:catalogoVisivel.length,migracao:migracaoVisivel.length,lancamentos:pendenciasLancamento.length}};
  }
  if(req.method==='POST'&&body.acao==='ignorar'){
    const tipo=norm(body.tipo),id=norm(body.id);
    if(!['catalogo','migracao','lancamento'].includes(tipo)||!id)throw bad('Pendência inválida.',422);
    if(tipo==='lancamento'){
      const item=await one('lancamento_pendencias',{id:`eq.${id}`,status:'eq.pendente',select:'*'});
      if(!item)throw bad('Pendência não encontrada ou já resolvida.',409);
      if(actor.perfil!=='geral'&&String(item.loja_id)!==String(actor.loja_id))throw bad('Pendência de outra loja.',403);
      await db('lancamento_pendencias',{method:'PATCH',params:{id:`eq.${id}`,status:'eq.pendente'},
        body:{status:'ignorada',ignorado_em:new Date().toISOString(),ignorado_por:actor.id,atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
      await audit(actor,'ignorar_pendencia_ean',{id,lancamento_id:item.lancamento_id,ean:item.ean});
    }else{
      const table=tipo==='catalogo'?'catalogo_pendencias':'migracao_pendencias';
      const chave=tipo==='catalogo'?'codigo_original':'origem_migracao';
      const item=await one(table,{[chave]:`eq.${id}`,status:'eq.pendente',select:'*'});
      if(!item)throw bad('Pendência não encontrada ou já resolvida.',409);
      if(tipo==='migracao'&&!pendingVisible(actor,item))throw bad('Pendência de outra loja.',403);
      await db(table,{method:'PATCH',params:{[chave]:`eq.${id}`,status:'eq.pendente'},
        body:{status:'ignorado',corrigido_em:new Date().toISOString(),corrigido_por:actor.id,
          resultado:{acao:'ignorar',observacao:'Registro preservado para auditoria.'}},prefer:'return=minimal'});
      await audit(actor,'ignorar_pendencia',{tipo,id});
    }
    return {sucesso:true,detalhe:'Pendência ignorada. O lançamento não foi excluído.'};
  }
  if(req.method!=='PATCH')throw bad('Método não permitido.',405);
  const tipo=norm(body.tipo),id=norm(body.id),entrada=body.correcao;
  if(!['catalogo','migracao','lancamento'].includes(tipo)||!id||!entrada||typeof entrada!=='object'||Array.isArray(entrada))throw bad('Dados de correção inválidos.');
  if(tipo==='lancamento'){
    const pend=await one('lancamento_pendencias',{id:`eq.${id}`,status:'eq.pendente',select:'*'});
    if(!pend)throw bad('Pendência não encontrada ou já resolvida.',409);
    if(actor.perfil!=='geral'&&String(pend.loja_id)!==String(actor.loja_id))throw bad('Pendência de outra loja.',403);
    const ean=norm(entrada.ean),descricao=norm(entrada.descricao),secao=norm(entrada.secao);
    if(!eanValido(ean))throw bad('Informe um EAN válido.',422);
    let prod=await one('produtos',{ean:`eq.${ean}`,select:'id,ean'});
    if(!prod){
      if(!descricao||!secao)throw bad('Produto não cadastrado: informe descrição e seção.',422);
      await db('produtos',{method:'POST',body:{ean,descricao,secao,atualizado_em:new Date().toISOString()},
        params:{on_conflict:'ean'},prefer:'resolution=ignore-duplicates,return=minimal'});
      prod=await one('produtos',{ean:`eq.${ean}`,select:'id,ean'});
      if(!prod)throw bad('Não foi possível cadastrar o EAN.',409);
    }
    await db('mapa_lancamentos',{method:'PATCH',params:{id:`eq.${pend.lancamento_id}`,loja_id:`eq.${pend.loja_id}`,
      excluido_em:'is.null'},body:{ean,produto_id:prod.id,atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
    // O gatilho do mapa resolve a pendência do lançamento sem apagar seu histórico.
    await db('lancamento_pendencias',{method:'PATCH',params:{id:`eq.${id}`,status:'eq.pendente'},
      body:{status:'resolvida',atualizado_em:new Date().toISOString()},prefer:'return=minimal'});
    await audit(actor,'resolver_pendencia_ean',{pendencia:id,lancamento_id:pend.lancamento_id,ean});
    return {sucesso:true,resultado:{ean,produto_id:prod.id}};
  }
  const table=tipo==='catalogo'?'catalogo_pendencias':'migracao_pendencias';
  const key=tipo==='catalogo'?'codigo_original':'origem_migracao';
  const pend=await one(table,{[key]:`eq.${id}`,status:'eq.pendente',select:'*'});
  if(!pend)throw bad('Pendência não encontrada ou já resolvida. Atualize a lista.',409);
  const store=norm(entrada.loja_id||pend.dados?.loja_id);
  if(tipo==='migracao'){
    if(!pendingVisible(actor,pend))throw bad('Pendência fora da sua loja.',403);
    if(actor.perfil!=='geral'&&store!==String(actor.loja_id))throw bad('Não é permitido transferir pendências para outra loja.',403);
  }
  let resultado;
  if(tipo==='catalogo'){
    const ean=norm(entrada.ean),descricao=norm(entrada.descricao??pend.descricao),secao=norm(entrada.secao??pend.secao),codigo=norm(entrada.codigo_interno??pend.codigo_interno)||null;
    if(!eanValido(ean)||!descricao)throw bad('Informe EAN válido e descrição.');
    const existing=await one('produtos',{ean:`eq.${ean}`,select:'id,ean,codigo_interno,descricao,secao'});
    if(existing&&(norm(existing.descricao)!==descricao || (codigo&&existing.codigo_interno&&norm(existing.codigo_interno)!==codigo) || (secao&&existing.secao&&norm(existing.secao)!==secao)))throw bad('Este EAN já existe com dados diferentes. Confira no cadastro de produtos antes de corrigir.',409);
    if(!existing)await db('produtos',{method:'POST',body:{ean,descricao,secao,codigo_interno:codigo},params:{on_conflict:'ean'},prefer:'resolution=ignore-duplicates,return=minimal'});
    resultado={ean,descricao,secao,codigo_interno:codigo,origem_codigo:pend.codigo_original};
  }else{
    const orig=pend.dados||{};const origem=pend.tabela_origem;
    const ean=norm(entrada.ean??orig.ean),lote=norm(entrada.lote??orig.lote),validade=norm(entrada.validade??orig.validade);
    const quantidade=Number(entrada.quantidade??orig.quantidade);
    const nova={...orig,loja_id:store,ean,lote,validade,quantidade};
    if(!['mapa_lancamentos','vencidos','queima'].includes(origem))throw bad('Este tipo de pendência exige revisão pelo administrador geral.',422);
    validatePendingBasic(nova,{quantidadeMin:origem==='mapa_lancamentos'?0:origem==='queima'?0:1});
    if(origem==='mapa_lancamentos'){
      if(!eanValido(ean)||!lote||lote.length>100||!dataValida(validade)||!dataMapMes(norm(orig.mes_lancamento)))throw bad('Confira EAN, lote (máximo 100 caracteres), validade e mês original do mapa.');
      const mapa=norm(orig.mapa_nome),tipoMapa=norm(orig.tipo_mapa);
      if(tipoMapa!=='funcionario'&&!specials.includes(tipoMapa))throw bad('Tipo de mapa desconhecido.');
      let usuario=null;
      if(tipoMapa==='funcionario'&&mapa!=='Sem responsável'){
        usuario=await one('usuarios',{loja_id:`eq.${store}`,nome_normalizado:`eq.${normalizarNome(mapa)}`,select:'id'});
        if(!usuario)throw bad('Funcionário do mapa não está cadastrado na loja. Cadastre-o primeiro.',409);
      }
      const prod=await one('produtos',{ean:`eq.${ean}`,select:'id'});
      const item={origem_migracao:pend.origem_migracao,loja_id:store,mapa_nome:mapa,tipo_mapa:tipoMapa,funcionario_id:usuario?.id||null,produto_id:prod?.id||null,ean,lote:lote.toUpperCase(),validade,quantidade,mes_lancamento:orig.mes_lancamento,criado_em:orig.criado_em||new Date().toISOString()};
      await db('mapa_lancamentos',{method:'POST',body:item,params:{on_conflict:'origem_migracao'},prefer:'resolution=ignore-duplicates,return=minimal'});
      resultado={tabela:origem,loja_id:store,ean,lote:item.lote,validade,quantidade,mes_lancamento:item.mes_lancamento};
    } else if(origem==='vencidos'){
      if(!dataValida(validade))throw bad('Validade inválida.');
      const item={origem_migracao:pend.origem_migracao,loja_id:store,ean:eanValido(ean)?ean:null,codigo_interno:norm(orig.codigo_interno)||null,descricao_original:norm(orig.descricao_original),mapa_origem:norm(orig.mapa_origem),linha_original:norm(orig.linha_original),lote:lote||null,validade,quantidade,criado_em:orig.criado_em||new Date().toISOString()};
      await db('vencidos',{method:'POST',body:item,params:{on_conflict:'origem_migracao'},prefer:'resolution=ignore-duplicates,return=minimal'});
      resultado={tabela:origem,loja_id:store,ean:item.ean,lote,validade,quantidade};
    }else{
      if(!eanValido(ean)||!dataValida(validade))throw bad('EAN e validade obrigatórios para Queima.');
      const item={origem_migracao:pend.origem_migracao,loja_id:store,ean,lote:lote||null,validade,quantidade,estado:['pendente','aprovado','relancado'].includes(orig.estado)?orig.estado:'pendente',origem_mapa:norm(orig.origem_mapa)||null,criado_em:orig.criado_em||new Date().toISOString()};
      await db('queima',{method:'POST',body:item,params:{on_conflict:'origem_migracao'},prefer:'resolution=ignore-duplicates,return=minimal'});
      resultado={tabela:origem,loja_id:store,ean,lote,validade,quantidade};
    }
  }
  // Se a atualização do marcador falhar, o reenvio por origem_migracao é idempotente.
  await db(table,{method:'PATCH',params:{[key]:`eq.${id}`,status:'eq.pendente'},body:{status:'corrigido',corrigido_em:new Date().toISOString(),corrigido_por:actor.id,resultado}});
  await audit(actor,'corrigir_pendencia',{tipo,id,resultado});
  return {sucesso:true,resultado};
}

// Cadastro GLOBAL de lojas: não utiliza actor.loja_id nem aceita loja implícita (151).
async function cadastrarLojaGeral(actor,body){
  geral(actor); // exige sessão autenticada em modo Geral, inclusive no perfil duplo
  const id=norm(body.codigo??body.id),nome=norm(body.nome).replace(/\s+/g,' ');
  if(!/^\d{1,12}$/.test(id))throw bad('Informe um código de loja numérico de 1 a 12 dígitos.',422);
  if(nome.length<2||nome.length>120)throw bad('Informe o nome da loja com 2 a 120 caracteres.',422);
  if(await one('lojas',{id:`eq.${id}`,select:'id'}))throw bad(`A loja ${id} já está cadastrada.`,409);
  const inserted=await db('lojas',{
    method:'POST',params:{on_conflict:'id'},body:{id,nome},
    prefer:'resolution=ignore-duplicates,return=representation'
  });
  // Evita substituir uma loja existente mesmo em cadastros concorrentes.
  if(!Array.isArray(inserted)||inserted.length!==1)throw bad('Loja já cadastrada. Atualize a lista.',409);
  // Painel Geral não é de uma loja específica: auditoria de ação global tem loja_id null.
  try{await db('auditoria',{method:'POST',body:{loja_id:null,usuario_id:actor.id,acao:'cadastrar_loja_geral',dados:{codigo:id,nome}},prefer:'return=minimal'});}
  catch(err){console.error('Falha ao auditar cadastro global de loja:',err.message);}
  return {sucesso:true,loja:{id,nome}};
}

// Exclusão GLOBAL de loja em cascata (V193): apaga a loja e TODOS os seus dados.
// Irreversível. A rotina no banco (excluir_loja_cascata_v193) é transacional:
// se faltar alguma tabela, faz rollback e nada é apagado (falha segura).
async function excluirLojaGeral(actor,body){
  geral(actor); // exige a conta titular do Painel Geral
  const id=norm(body.codigo??body.id),confirmacao=norm(body.confirmacao);
  if(!/^\d{1,12}$/.test(id))throw bad('Código de loja inválido.',422);
  // Dupla confirmação: é preciso digitar o número exato da loja.
  if(confirmacao!==id)throw bad('Para confirmar, digite o número exato da loja.',422);
  const loja=await one('lojas',{id:`eq.${id}`,select:'id,nome'});
  if(!loja)throw bad(`A loja ${id} não existe ou já foi removida.`,404);
  const res=await db('rpc/excluir_loja_cascata_v193',{method:'POST',body:{p_ator:actor.id,p_loja:id}});
  const resumo=Array.isArray(res)?res[0]:res;
  // A loja (e sua auditoria) já foram apagadas; este registro é global (loja_id null).
  try{await db('auditoria',{method:'POST',body:{loja_id:null,usuario_id:actor.id,acao:'excluir_loja_cascata',dados:{codigo:id,nome:loja.nome,registros_apagados:resumo&&resumo.registros_apagados}},prefer:'return=minimal'});}
  catch(err){console.error('Falha ao auditar exclusão de loja:',err.message);}
  return {sucesso:true,loja:{id,nome:loja.nome},resumo};
}

async function painelGeral(actor) {
  geral(actor);
  const [lojas,admins,usuarios]=await Promise.all([
    rows('lojas',{select:'id,nome',order:'id.asc'},500,5),
    rows('usuarios',{perfil:'in.(admin,gerente)',select:'id,nome,loja_id,perfil,ativo,matricula',order:'loja_id.asc'},500,5),
    rows('usuarios',{select:'loja_id,perfil,ativo'},500,10)
  ]);
  return {sucesso:true,lojas,administradores:admins,totais:{lojas:lojas.length,administradores:admins.filter(x=>x.perfil==='admin').length,gerentes:admins.filter(x=>x.perfil==='gerente').length,funcionarios:usuarios.filter(u=>u.perfil==='funcionario').length}};
}
async function encaminharMapa(req,actor,body){
  admin(actor);
  const loja=actorLoja(actor,body.loja);
  const ids=body.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>!/^[0-9a-f-]{36}$/i.test(norm(id))))throw bad('Selecione de 1 a 100 registros válidos.');
  if(!['queima','vencidos'].includes(body.destino))throw bad('Destino inválido.');
  if(new Set(ids).size!==ids.length)throw bad('Não repita o mesmo registro na seleção.',422);
  let registroQueima=null;
  if(body.destino==='queima'){
    registroQueima=validarRegistroQueima(body.registro_queima);
    const itens=await rows('mapa_lancamentos',{
      loja_id:`eq.${loja}`,id:`in.(${ids.join(',')})`,select:'id,ean,validade,tipo_mapa,mapa_nome'},250,2);
    if(itens.length!==ids.length)throw bad('Algum registro não foi localizado para a Queima.',404);
    for(const item of itens)validarPrazoQueima(item.validade);
    if(itens.some(r=>queimaMapasProibidos.has(r.tipo_mapa)||queimaMapasProibidos.has(r.mapa_nome)))
      throw bad('Abas especiais (exceto Estoque) não podem lançar na Queima.',409);
    const eans=[...new Set(itens.map(x=>x.ean).filter(eanValido))];
    for(let i=0;i<eans.length;i+=70){
      const especiais=await rows('produtos',{ean:`in.(${eans.slice(i,i+70).join(',')})`,formula_especial:'eq.true',select:'ean'},100,2);
      if(especiais.length)throw bad('Fórmula Especial: a seleção contém produto bloqueado para Queima.',409);
    }
  }
  const rpc=body.destino==='queima'?'rpc/encaminhar_mapa_queima_v40':'rpc/encaminhar_mapa';
  const payload=body.destino==='queima'?{
    p_loja_id:loja,p_usuario_id:actor.id,p_ids:ids,p_registro:registroQueima
  }:{p_loja_id:loja,p_usuario_id:actor.id,p_ids:ids,p_destino:body.destino};
  const resultado=await db(rpc,{method:'POST',body:payload});
  await audit(actor,'encaminhar_mapa',{ids,destino:body.destino,...(registroQueima?{registro_queima:registroQueima}:{})});
  return {sucesso:true,resultado};
}
// V76: conferência restrita por Registro Procfit. Nunca reduz quantidades.
async function conferirQueimaMapa(req,actor,body,query){
 admin(actor);const loja=actorLoja(actor,body.loja);
 if(req.method==='GET'){
  const registro=norm(query.get('registro'));
  if(registro&&!/^\d{1,20}$/.test(registro))throw bad('Registro Procfit inválido.',422);
  const resultado=await db('rpc/conferir_queima_mapa_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_registro:registro||null}});
  // V96: data de cada lançamento de mapa, para a conferência automática manter o MAIS RECENTE.
  const itens=Array.isArray(resultado?.itens)?resultado.itens:[];
  const ids=[...new Set(itens.map(i=>i.mapa_id).filter(Boolean))],datas=new Map();
  for(let i=0;i<ids.length;i+=150){
   const lote=await rows('mapa_lancamentos',{loja_id:`eq.${loja}`,id:`in.(${ids.slice(i,i+150).join(',')})`,select:'id,criado_em'},200,1);
   for(const m of lote)datas.set(m.id,m.criado_em);
  }
  for(const it of itens)it.mapa_criado_em=datas.get(it.mapa_id)||null;
  return {sucesso:true,resultado};
 }
 if(req.method==='POST'){
  const uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  if(!uid.test(norm(body.queima_id))||!uid.test(norm(body.mapa_id)))throw bad('Identificadores inválidos.',422);
  if(body.confirmacao!==true)throw bad('Confirme a ação no modal.',422);
  const resultado=await db('rpc/vincular_queima_mapa_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_queima_id:body.queima_id,p_mapa_id:body.mapa_id,p_excluir_outros:body.excluir_outros===true}});
  await audit(actor,'vincular_queima_mapa_v76',{queima_id:body.queima_id,mapa_mantido:body.mapa_id,excluir_outros:body.excluir_outros===true,resultado});
  return {sucesso:true,resultado};
 }
 throw bad('Método não permitido.',405);
}
// V98: lançamentos DUPLICADOS dentro do próprio Queima: mesmo produto (código interno, ou o código do catálogo
// pelo EAN, ou o próprio EAN), mesmo LOTE e mesma VALIDADE, entre pendentes e aprovados (relançado/excluído é
// histórico). Fica o APROVADO (se houver mais de um aprovado, o mais atual); sem aprovado, fica o MAIS ATUAL.
// Itens sem lote ou sem validade nunca são tratados como duplicados (não dá para ter certeza).
export function agruparDuplicadosQueima(registros,codigoPorEan=new Map()){
 const semZeros=v=>String(v??'').trim().replace(/^0+(?=\d)/,'');
 const grupos=new Map();
 for(const r of registros){
  const lote=String(r.lote??'').trim().toUpperCase();
  if(!lote||!r.validade||!['pendente','aprovado'].includes(r.estado))continue;
  const codigo=semZeros(r.codigo_interno)||semZeros(codigoPorEan.get(r.ean));
  // V127: sem código, o EAN é comparado sem zeros à esquerda (07891… = 7891…).
  const produto=codigo?'cod:'+codigo:(semZeros(r.ean)?'ean:'+semZeros(r.ean):'');
  if(!produto)continue;
  const chave=[produto,lote,r.validade].join('|');
  if(!grupos.has(chave))grupos.set(chave,[]);
  grupos.get(chave).push(r);
 }
 const recente=(a,b)=>String(b.criado_em||'').localeCompare(String(a.criado_em||''))||String(b.id).localeCompare(String(a.id));
 return [...grupos.values()].filter(g=>g.length>1).map(g=>{
  const ordenados=[...g].sort((a,b)=>(a.estado==='aprovado'?0:1)-(b.estado==='aprovado'?0:1)||recente(a,b));
  return {fica:ordenados[0],apagar:ordenados.slice(1)};
 });
}
async function duplicadosQueima(loja){
 const registros=await rows('queima',{loja_id:`eq.${loja}`,excluido_em:'is.null',estado:'in.(pendente,aprovado)',
   select:'id,ean,codigo_interno,descricao_original,produto_relatorio,lote,validade,quantidade,estado,registro_queima,criado_em',order:'id.asc'},1000,30);
 const eans=[...new Set(registros.filter(r=>!String(r.codigo_interno??'').trim()&&r.ean).map(r=>r.ean))],codigoPorEan=new Map(),descricao=new Map();
 for(let i=0;i<eans.length;i+=150){
  for(const p of await rows('produtos',{ean:`in.(${eans.slice(i,i+150).join(',')})`,select:'ean,codigo_interno,descricao'},200,2)){codigoPorEan.set(p.ean,p.codigo_interno);descricao.set(p.ean,p.descricao);}
 }
 const nome=r=>({...r,descricao:r.descricao_original||descricao.get(r.ean)||r.produto_relatorio||'Produto não identificado'});
 return agruparDuplicadosQueima(registros,codigoPorEan).map(g=>({fica:nome(g.fica),apagar:g.apagar.map(nome)}));
}
async function duplicadosQueimaRota(req,actor,body){
 admin(actor);const loja=actorLoja(actor,body.loja);
 if(req.method==='GET'){
  const grupos=await duplicadosQueima(loja);
  return {sucesso:true,grupos,total_apagar:grupos.reduce((s,g)=>s+g.apagar.length,0)};
 }
 if(req.method==='POST'){
  if(body.confirmacao!==true)throw bad('Confirme a ação no modal.',422);
  // Recalcula no servidor: só apaga o que AINDA é duplicado e não é o que fica (nunca confia na lista do navegador).
  const grupos=await duplicadosQueima(loja),ids=grupos.flatMap(g=>g.apagar.map(x=>x.id));
  const agora=new Date().toISOString();let apagados=0;
  for(let i=0;i<ids.length;i+=100){
   const r=await db('queima',{method:'PATCH',params:{id:`in.(${ids.slice(i,i+100).join(',')})`,loja_id:`eq.${loja}`,excluido_em:'is.null'},
     body:{excluido_em:agora,excluido_por:actor.id,atualizado_em:agora},prefer:'return=representation'});
   apagados+=r?.length||0;
  }
  await audit(actor,'apagar_duplicados_queima_v98',{grupos:grupos.length,apagados,
   itens:grupos.slice(0,300).map(g=>({fica:g.fica.id,apagados:g.apagar.map(x=>x.id)}))});
  return {sucesso:true,grupos:grupos.length,apagados};
 }
 throw bad('Método não permitido.',405);
}
// V96: aplica várias escolhas da conferência de uma vez (até 40 por chamada). Cada item usa a MESMA função
// vincular_queima_mapa_v76 (mesmas regras: abas protegidas nunca são arquivadas; nenhuma quantidade muda).
// Um item que falhar não interrompe os demais; as falhas voltam na resposta.
export const LIMITE_LOTE_CONFERENCIA=40;
async function conferirQueimaMapaLote(req,actor,body){
 admin(actor);const loja=actorLoja(actor,body.loja);
 if(req.method!=='POST')throw bad('Método não permitido.',405);
 if(body.confirmacao!==true)throw bad('Confirme a ação no modal.',422);
 const itens=body.itens;
 if(!Array.isArray(itens)||!itens.length||itens.length>LIMITE_LOTE_CONFERENCIA)throw bad(`Envie de 1 a ${LIMITE_LOTE_CONFERENCIA} escolhas por vez.`,422);
 const uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i,vistos=new Set();
 for(const it of itens){
  if(!it||!uid.test(norm(it.queima_id))||!uid.test(norm(it.mapa_id)))throw bad('Identificadores inválidos no lote.',422);
  if(vistos.has(it.queima_id))throw bad('O mesmo produto do Queima aparece duas vezes no lote.',422);
  vistos.add(it.queima_id);
 }
 let vinculados=0,arquivados=0;const falhas=[];
 for(const it of itens){
  try{
   const r=await db('rpc/vincular_queima_mapa_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_queima_id:it.queima_id,p_mapa_id:it.mapa_id,p_excluir_outros:it.excluir_outros===true}});
   vinculados++;arquivados+=Number(r?.outros_mapas_arquivados)||0;
  }catch(err){falhas.push({queima_id:it.queima_id,erro:err.message});}
 }
 await audit(actor,'vincular_queima_mapa_lote_v96',{total:itens.length,vinculados,arquivados,falhas:falhas.length,
  itens:itens.map(i=>({queima_id:i.queima_id,mapa_mantido:i.mapa_id,excluir_outros:i.excluir_outros===true}))});
 return {sucesso:true,resultado:{vinculados,arquivados,falhas}};
}
async function sinalizacoesQueimaMapa(req,actor){
 const loja=actorLoja(actor);
 const dados=await db('rpc/sinalizacoes_mapa_queima_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id}});
 return {sucesso:true,mapa_ids:Array.isArray(dados)?dados:[]};
}
async function recuperarConferenciaAntiga(req,actor,body){
 admin(actor); const loja=actorLoja(actor,body.loja);
 if(req.method==='GET'){
  const resultado=await db('rpc/recuperar_conferencia_antiga_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_auditoria_id:null,p_confirmar:false}});
  return {sucesso:true,resultado};
 }
 if(req.method==='POST'){
  if(!Number.isSafeInteger(body.auditoria_id)||body.auditoria_id<=0||body.confirmacao!==true)throw bad('Confirme o registro histórico antes de restaurar.',422);
  const resultado=await db('rpc/recuperar_conferencia_antiga_v76',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_auditoria_id:body.auditoria_id,p_confirmar:true}});
  return {sucesso:true,resultado};
 }
 throw bad('Método não permitido.',405);
}
async function importarXlsQueima(req,actor,body){
 admin(actor);const loja=actorLoja(actor,body.loja);
 const registro=validarRegistroQueima(body.registro);
 const itens=body.itens;
 if(!Array.isArray(itens)||itens.length<1||itens.length>3000)throw bad('Envie de 1 a 3000 produtos do relatório XLS.',422);
 const linhas=new Set();
 for(const r of itens){
   if(!r||typeof r!=='object'||Array.isArray(r))throw bad('Linha XLS inválida.',422);
   if(!Number.isInteger(r.linha)||r.linha<2||linhas.has(r.linha))throw bad('Linhas XLS inválidas ou repetidas.',422);
   linhas.add(r.linha);
   if(r.registro_queima!==undefined && norm(r.registro_queima)!==registro)throw bad(`Linha ${r.linha}: Registro da Queima difere do número do arquivo.`,422);
   if(!/^\d{1,20}$/.test(norm(r.codigo_interno))&&!eanValido(norm(r.ean)))throw bad(`Linha ${r.linha}: Código Interno/EAN inválido.`,422);
   if(!dataValida(r.validade))throw bad(`Linha ${r.linha}: validade inválida.`,422);
   if(!norm(r.lote)||norm(r.lote).length>100||!Number.isInteger(r.quantidade)||r.quantidade<=0||r.quantidade>999999||Number(r.motivo)!==4)
     throw bad(`Linha ${r.linha}: lote, quantidade ou motivo inválido.`,422);
 }
 // O SQL faz a comparação com o relógio do servidor e a gravação atômica.
 // Vencidos ou com menos de 7 dias nunca entram na Queima. SQL revalida cada linha.
 const resultado=await db('rpc/importar_queima_xls_v40',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_registro:registro,
  p_itens:itens.map(({linha,codigo_interno,ean,lote,validade,quantidade,motivo})=>({linha,codigo_interno:norm(codigo_interno),ean:norm(ean),lote:norm(lote),validade,quantidade,motivo}))}});
 await audit(actor,'importar_xls_queima',{registro,linhas:itens.length,importados:resultado?.importados,ignorados_vencidos:resultado?.ignorados_vencidos,ignorados_prazo_insuficiente:resultado?.ignorados_prazo_insuficiente});
 return {sucesso:true,resultado};
}
async function conciliarRelatorioQueima(req,actor,body){
 admin(actor);const loja=actorLoja(actor,body.loja);
 const itens=body.itens;
 if(!Array.isArray(itens)||itens.length<1||itens.length>10)
   throw bad('Envie lotes de 1 a 10 itens aprovados (S).',422);
 // A conferência nunca pode cadastrar produtos. A primeira importação usa a RPC antiga.
 const primeiro=body.primeira_carga===true,simular=body.simular!==false;
 if(body.corrigir_aprovados===true && primeiro)throw bad('Modos incompatíveis.',422);
 for(const item of itens){
   if(!item||item.aprovado!==true||!Number.isInteger(item.linha)||item.linha<4
     ||item.codigo_interno!=null&&!/^\d{1,20}$/.test(norm(item.codigo_interno))
     ||item.validade!=null&&!dataValida(item.validade)
     ||item.data_lancamento!=null&&!dataValida(item.data_lancamento)
     ||!Number.isSafeInteger(item.quantidade)||item.quantidade<0||item.quantidade>999999
     ||!Number.isSafeInteger(item.ocorrencia)||item.ocorrencia<1||item.ocorrencia>10000
     ||item.ocorrencia_validade!=null&&(!Number.isSafeInteger(item.ocorrencia_validade)||item.ocorrencia_validade<1||item.ocorrencia_validade>10000)
     ||item.data_recente!=null&&!dataValida(item.data_recente)
     ||item.ordem_data!=null&&(!Number.isSafeInteger(item.ordem_data)||item.ordem_data<1||item.ordem_data>50000)
     ||item.quantidades_recentes!=null&&(!Array.isArray(item.quantidades_recentes)||item.quantidades_recentes.length>1000||item.quantidades_recentes.some(q=>!Number.isSafeInteger(q)||q<0||q>999999))
     ||(item.produto_relatorio!=null&&(typeof item.produto_relatorio!=='string'||item.produto_relatorio.length>450))
     ||(item.descricao_original!=null&&(typeof item.descricao_original!=='string'||item.descricao_original.length>450)))
     throw bad('Linha S inválida no relatório; nenhum dado foi gravado.',422);
 }
 // V175: o relatório traz a validade do PRODUTO. Preço e validade da gôndola nunca saem dele.
 // A RPC valida a loja, o catálogo e a situação de cada item no banco.
 // Simulação (prévia) e confirmação usam o mesmo código transacional.
 const payload={p_loja_id:loja,p_usuario_id:actor.id,p_itens:itens.map(x=>({linha:x.linha,codigo_interno:x.codigo_interno,
    produto_relatorio:x.produto_relatorio,descricao_original:x.descricao_original,
    validade:x.validade,data_lancamento:x.data_lancamento,quantidade:x.quantidade,
    ocorrencia:x.ocorrencia,ocorrencia_validade:x.ocorrencia_validade??null,aprovado:true,
    // V177: a conferência aprova só a data mais atual; datas antigas viram "Verificar Cestão" (SQL 078).
    ...(primeiro?{}:{data_recente:x.data_recente??null,quantidades_recentes:x.quantidades_recentes??[],ordem_data:x.ordem_data??null})}))};
 // V97: conferência nova (SQL 046) — desempate, aprova sem preço, ignora relançados. Se o SQL 046 ainda
 // não foi instalado, usa a v80 para não parar a operação (com o comportamento antigo).
 let funcao='conferir_aprovacoes_queima_v97',result;
 if(primeiro)result=await db('rpc/conciliar_queima_relatorio_v43',{method:'POST',body:{...payload,p_primeira_carga:true,p_corrigir_aprovados:false,p_simular:simular}});
 else{
  const conferir=p_itens=>db('rpc/'+funcao,{method:'POST',body:{...payload,p_itens,p_simular:simular}});
  try{result=await conferir(payload.p_itens);}
  catch(err){
   if(!/PGRST202|conferir_aprovacoes_queima_v97|Could not find the function/i.test(String(err?.message)))throw err;
   else{
    funcao='conferir_aprovacoes_queima_v80';
    result=await db('rpc/'+funcao,{method:'POST',body:{...payload,p_itens:payload.p_itens.map(({ocorrencia_validade,...x})=>x),p_simular:simular}});
   }
  }
 }
 if(!simular)await audit(actor,primeiro?'primeira_importacao_queima_v80':funcao,
  {total:itens.length,contagem:result?.contagem});
 return {sucesso:true,resultado:{...result,primeira_carga:primeiro,...(!primeiro&&funcao==='conferir_aprovacoes_queima_v80'?{conferencia_antiga:true}:{})}};
}
async function relancarQueima(req,actor,body){
  admin(actor); const loja=actorLoja(actor,body.loja);
  if(!/^[0-9a-f-]{36}$/i.test(norm(body.id)))throw bad('Identificador inválido.');
  const result=await db('rpc/relancar_queima',{method:'POST',body:{p_loja_id:loja,p_usuario_id:actor.id,p_id:body.id}});
  await audit(actor,'relancar_queima',{id:body.id});return {sucesso:true,resultado:result};
}
async function retirarDanificado(req,actor,body){
  admin(actor);const loja=actorLoja(actor,body.loja);
  const registro=await one('vencidos',{id:`eq.${norm(body.id)}`,loja_id:`eq.${loja}`,motivo:'eq.danificado'});
  if(!registro)throw bad('Registro danificado não encontrado.',404);
  if(registro.retirado_em)return {sucesso:true,jaRetirado:true};
  await db('vencidos',{method:'PATCH',params:{id:`eq.${registro.id}`,loja_id:`eq.${loja}`},body:{retirado_em:new Date().toISOString(),retirado_por:actor.id}});
  await audit(actor,'retirar_danificado',{id:registro.id});return {sucesso:true};
}

// Mesma chave do SQL (resumo_organizacao_grupos / salvar_organizacao_grupos): lower(btrim(grupo)).
const chaveGrupoBanco=v=>String(v??'').trim().toLowerCase();
const resumo_grupos=resumo=>(resumo?.grupos||[]).filter(x=>x&&x.nome);
// Procura pelo nome/chave exatos do banco; sem acerto exato, aceita UMA correspondência sem acentos/espaços.
function localizarGrupo(grupos,nome){
 const k=chaveGrupoBanco(nome);
 const exato=grupos.find(x=>chaveGrupoBanco(x.nome)===k||chaveGrupoBanco(x.chave)===k);
 if(exato)return exato;
 const parecidos=grupos.filter(x=>chaveSecao(x.nome)===chaveSecao(nome));
 return parecidos.length===1?parecidos[0]:null;
}
// Organização visual das seções: nenhuma operação nesta rota altera registros de mapas.
async function organizarSecoes(req,actor,body){
 // A URL histórica é mantida, mas os cartões e responsáveis agora são por GRUPO.
 if(!['admin','gerente'].includes(actor.perfil)||!actor.loja_id)throw bad('Organização exclusiva da gestão da loja.',403);
 const loja=actor.loja_id;
 const carregar=()=>db('rpc/resumo_organizacao_grupos',{method:'POST',body:{p_loja:loja}});
 if(req.method==='GET'){
  const [resumo,atribuicoes,funcionarios]=await Promise.all([
   carregar(),
   rows('organizacao_grupos',{loja_id:`eq.${loja}`,select:'grupo_chave,grupo,responsavel_id,oculta_no_quadro,excluida_das_listas,atualizado_em',order:'grupo.asc'},250,5),
   rows('usuarios',{loja_id:`eq.${loja}`,perfil:'eq.funcionario',ativo:'eq.true',excluido_em:'is.null',select:'id,nome',order:'nome.asc'},250,5)
  ]);
  // Compatibilidade com o quadro existente: campos de apresentação são aliases, não seções reais.
  return {sucesso:true,loja,criterio:'grupo',secaoDisponiveis:resumo?.grupos||[],estatisticas:resumo?.estatisticas||[],semSecao:Number(resumo?.sem_grupo||0),semFuncionario:Number(resumo?.sem_funcionario||0),
   atribuicoes:atribuicoes.map(x=>({...x,secao_chave:x.grupo_chave,secao:x.grupo})),funcionarios};
 }
 if(req.method==='POST'){
   const alteracoes=body.alteracoes;
   if(!Array.isArray(alteracoes)||alteracoes.length<1||alteracoes.length>500)
     throw bad('Selecione de 1 a 500 grupos para salvar.',422);
   // V99: a chave é a MESMA do banco (lower(btrim(grupo))). Antes a API tirava acentos/espaços e recusava o lote
   // inteiro quando o catálogo tinha "ALIMENTÍCIO" e "ALIMENTICIO" (dois cartões na tela = "repetido"), e recusava
   // grupos chamados Default/Serviços/Brinde que o banco mostra (só as SEÇÕES com esses nomes são protegidas).
   const grupos=resumo_grupos(await carregar());
   const porChave=new Map(),ids=new Set(),itens=[];
   for(const item of alteracoes){
     const nome=String(item?.grupo??'').trim();
     const g=nome&&localizarGrupo(grupos,nome);
     if(!g)throw bad(`Grupo "${nome||'(vazio)'}" não existe mais no catálogo. Clique em Atualizar análise e salve de novo.`,422);
     const id=item.responsavel_id==null||item.responsavel_id===''?null:norm(item.responsavel_id);
     if(id&&!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(id))throw bad('Responsável inválido.',422);
     const chave=chaveGrupoBanco(g.nome);
     if(porChave.has(chave)){
       // O mesmo grupo duas vezes com o mesmo responsável (cartões duplicados na tela) é ignorado, não é erro.
       if(porChave.get(chave)!==id)throw bad(`Grupo "${g.nome}" aparece repetido com responsáveis diferentes. Atualize a análise e escolha um só.`,422);
       continue;
     }
     porChave.set(chave,id);
     if(id)ids.add(id);
     itens.push({grupo:g.nome,responsavel_id:id});
   }
   // Validação de TODOS os responsáveis antes de enviar uma única transação SQL.
   if(ids.size){
     const pessoas=await rows('usuarios',{loja_id:`eq.${loja}`,perfil:'eq.funcionario',ativo:'eq.true',excluido_em:'is.null',select:'id'},250,10);
     const permitidos=new Set(pessoas.map(x=>x.id));
     if([...ids].some(id=>!permitidos.has(id)))throw bad('Um responsável não pertence à loja ou está inativo.',403);
   }
   const resultado=await db('rpc/salvar_organizacao_grupos',{method:'POST',body:{p_loja:loja,p_usuario:actor.id,p_itens:itens}});
   try{await audit(actor,'salvar_organizacao_grupos',{quantidade:itens.length,grupos:itens.map(x=>x.grupo),sem_movimentar_lancamentos:true});}
   catch(error){console.error('Registro de auditoria da organização indisponível:',error.message);}
   return {sucesso:true,alterados:Number(resultado?.alterados??itens.length)};
 }
 const grupo=norm(body.grupo||body.secao);
 // Ocultar/Excluir/Restaurar continuam vedados para nomes padrão (Brinde, Default, Serviços), como antes.
 if(!grupo||grupo.length>120||secaoPadraoIgnorada(grupo))throw bad('Grupo protegido ou inválido.',422);
 const encontrado=localizarGrupo(resumo_grupos(await carregar()),grupo);
 if(!encontrado)throw bad('Grupo não localizado no catálogo.',404);
 // Grava com a chave que o banco usa para este grupo (antes juntava espaços e criava um cartão duplicado).
 const chave=String(encontrado.chave||chaveGrupoBanco(encontrado.nome));
 if(req.method==='PUT'){
   const responsavelId=body.responsavel_id===null||body.responsavel_id===''||body.responsavel_id===undefined?null:norm(body.responsavel_id);
   if(responsavelId){
    if(!/^[a-f0-9-]{36}$/i.test(responsavelId))throw bad('Responsável inválido.',422);
    const pessoa=await one('usuarios',{id:`eq.${responsavelId}`,loja_id:`eq.${loja}`,perfil:'eq.funcionario',ativo:'eq.true',excluido_em:'is.null',select:'id'});
    if(!pessoa)throw bad('Responsável inválido ou de outra loja.',403);
   }
   await db('organizacao_grupos',{method:'POST',params:{on_conflict:'loja_id,grupo_chave'},body:{loja_id:loja,grupo_chave:chave,grupo:encontrado.nome,responsavel_id:responsavelId,atualizado_por:actor.id,atualizado_em:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
   await audit(actor,'organizar_grupo',{grupo:encontrado.nome,responsavel_id:responsavelId,sem_movimentar_lancamentos:true});
   return {sucesso:true,grupo:encontrado.nome,responsavel_id:responsavelId};
 }
 if(req.method==='PATCH'){
   const acao=norm(body.acao);if(!['ocultar','excluir','restaurar'].includes(acao))throw bad('Ação inválida.',422);
   await db('organizacao_grupos',{method:'POST',params:{on_conflict:'loja_id,grupo_chave'},body:{loja_id:loja,grupo_chave:chave,grupo:encontrado.nome,oculta_no_quadro:acao==='ocultar',excluida_das_listas:acao==='excluir',atualizado_por:actor.id,atualizado_em:new Date().toISOString()},prefer:'resolution=merge-duplicates,return=minimal'});
   await audit(actor,'visibilidade_grupo',{grupo:encontrado.nome,acao,lancamentos_preservados:true});
   return {sucesso:true,grupo:encontrado.nome,acao};
 }
 throw bad('Método não permitido.',405);
}
async function handle(req){
  const origin=req.headers.origin,host=req.headers.host;
  if(origin){let same=false;try{same=new URL(origin).host===host;}catch{}if(!same)throw bad('Origem não autorizada.',403);}
  const url=new URL(req.url,`https://${host||'localhost'}`);
  const query=url.searchParams;
  const candidate=norm(query.get('route'));
  const pathname=candidate && /^[a-z/-]+$/i.test(candidate)?'/'+candidate:url.pathname.replace(/^\/api(?:\/index\.js)?/,'')||'/';
  if(req.method==='OPTIONS')return {sucesso:true};
  if(req.method!=='GET'&&Number(req.headers['content-length']||0)>2_000_000)throw bad('Solicitação muito grande.',413);
  const body=req.method==='GET'?{}:requestBody(req);
  if(pathname==='/health') {const configurado=!!(urlBase()&&secret());if(query.get('check')==='1'){if(!configurado)throw bad('Configuração Supabase ausente no Vercel.',503);await one('lojas',{select:'id'});return {sucesso:true,servico:'operacional',banco:'acessivel'};}return {sucesso:true,servico:'operacional',supabaseConfigurado:configurado};}
  if(pathname==='/login'&&req.method==='POST')return login(body,req);
  if(pathname.startsWith('/notificacoes/'))return tratarNotificacoes(req,{pathname,body,query,db,rows,one,authenticate,admin,actorLoja,audit});
  const {actor,sessao}=await authenticate(req);
  // Acompanhamento mensal: ciclo 20 -> 19, independente do mês de validade.
  // V96: o FUNCIONÁRIO sinaliza que terminou (pedido); o CONFERENTE aceita (= finaliza), recusa (pede revisão),
  // conclui direto ou retoma. A finalização aceita continua em mapa_fechamentos (V91/V94).
  if(['/mapa-ciclo','/mapa-ciclo/sinalizar','/mapa-ciclo/recusar'].includes(pathname) && ['GET','POST','DELETE'].includes(req.method)){
    if(!['admin','gerente','funcionario'].includes(actor.perfil))throw bad('Acesso não permitido.',403);
    const inicioAtual=inicioCicloMapa(hojeSaoPaulo());
    // Pedidos (SQL 043). Se a tabela ainda não existir, o resto do ciclo continua funcionando.
    const pedidosDoCiclo=async(periodo,usuario)=>{
      try{return await rows('mapa_finalizacao_pedidos',{loja_id:`eq.${actor.loja_id}`,ciclo_inicio:`eq.${periodo}`,...(usuario?{funcionario_id:`eq.${usuario}`}:{}),select:'funcionario_id,situacao,solicitado_em,respondido_em'},500,4);}
      catch(e){console.warn('Pedidos de finalização indisponíveis (aplique a SQL 043):',e.message);return [];}
    };
    if(req.method==='GET'){
      if(pathname!=='/mapa-ciclo')throw bad('Método não permitido.',405);
      const periodo=norm(query.get('ciclo'))||inicioAtual;
      if(!/^\d{4}-(0[1-9]|1[0-2])-20$/.test(periodo)||periodo>inicioAtual)
        throw bad('Ciclo inválido ou ainda não iniciado.',422);
      const filtro=actor.perfil==='funcionario'?actor.id:null;
      const [lista,pedidos]=await Promise.all([db('rpc/resumo_ciclo_mapa_v91',{method:'POST',body:{p_loja:actor.loja_id,p_inicio:periodo,p_usuario:filtro}}),pedidosDoCiclo(periodo,filtro)]);
      const porFuncionario=new Map(pedidos.map(p=>[p.funcionario_id,p]));
      return {sucesso:true,inicio:periodo,fim:fimCicloMapa(periodo),atual:periodo===inicioAtual,
        funcionarios:(lista||[]).map(u=>{const p=porFuncionario.get(u.usuario_id);return {...u,pedido_situacao:p?.situacao||null,pedido_em:p?.solicitado_em||null,pedido_respondido_em:p?.respondido_em||null};})};
    }
    if(pathname==='/mapa-ciclo/sinalizar'){
      if(req.method!=='POST')throw bad('Método não permitido.',405);
      if(actor.perfil!=='funcionario')throw bad('Somente o próprio funcionário sinaliza que terminou o mapa.',403);
      if(body.confirmar!==true)throw bad('Confirme que terminou o mapa do ciclo.',422);
      const ja=await one('mapa_fechamentos',{loja_id:`eq.${actor.loja_id}`,funcionario_id:`eq.${actor.id}`,ciclo_inicio:`eq.${inicioAtual}`,select:'finalizado_em'});
      if(ja)return {sucesso:true,jaFinalizado:true,finalizado_em:ja.finalizado_em};
      const agora=new Date().toISOString();
      // Upsert: sinalizar de novo depois de uma recusa volta o pedido para "pendente".
      const gravado=await db('mapa_finalizacao_pedidos',{method:'POST',body:{loja_id:actor.loja_id,funcionario_id:actor.id,ciclo_inicio:inicioAtual,situacao:'pendente',solicitado_em:agora,respondido_em:null,respondido_por:null},
        params:{on_conflict:'loja_id,funcionario_id,ciclo_inicio'},prefer:'resolution=merge-duplicates,return=representation'});
      await audit(actor,'sinalizar_finalizacao_mapa',{ciclo_inicio:inicioAtual});
      return {sucesso:true,pedido_situacao:'pendente',pedido_em:gravado?.[0]?.solicitado_em||agora};
    }
    // A partir daqui: CONFERENTE (administrador da loja), sempre para um funcionário da PRÓPRIA loja.
    if(actor.perfil!=='admin')throw bad('Somente o administrador da loja (conferente) finaliza o mapa do funcionário.',403);
    const funcionarioId=norm(body.funcionario_id);
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(funcionarioId))throw bad('Informe o funcionário.',422);
    const func=await one('usuarios',{id:`eq.${funcionarioId}`,loja_id:`eq.${actor.loja_id}`,perfil:'eq.funcionario',excluido_em:'is.null',select:'id,nome'});
    if(!func)throw bad('Funcionário não encontrado nesta loja.',404);
    const chaveCiclo={loja_id:`eq.${actor.loja_id}`,funcionario_id:`eq.${func.id}`,ciclo_inicio:`eq.${inicioAtual}`};
    const pedidoAtual=async()=>{try{return await one('mapa_finalizacao_pedidos',{...chaveCiclo,select:'situacao'});}catch{return null;}};
    const responderPedido=async situacao=>{
      try{await db('mapa_finalizacao_pedidos',{method:'PATCH',params:chaveCiclo,body:{situacao,respondido_em:new Date().toISOString(),respondido_por:actor.id}});}
      catch(e){console.warn('Pedido de finalização não atualizado (aplique a SQL 043):',e.message);}
    };
    if(pathname==='/mapa-ciclo/recusar'){
      if(req.method!=='POST')throw bad('Método não permitido.',405);
      const pedido=await pedidoAtual();
      if(pedido?.situacao!=='pendente')return {sucesso:true,semPedidoPendente:true};
      await responderPedido('recusado');
      await audit(actor,'recusar_finalizacao_mapa',{ciclo_inicio:inicioAtual,funcionario_id:func.id,funcionario_nome:func.nome});
      return {sucesso:true,recusado:true};
    }
    if(req.method==='DELETE'){
      // Retomar vale só para o ciclo ATUAL (correção de clique no funcionário errado). Limpa também o pedido.
      const removidos=await db('mapa_fechamentos',{method:'DELETE',params:chaveCiclo,prefer:'return=representation'});
      try{await db('mapa_finalizacao_pedidos',{method:'DELETE',params:chaveCiclo});}catch(e){console.warn('Pedido de finalização não removido (aplique a SQL 043):',e.message);}
      if(!removidos?.length)return {sucesso:true,jaEmAndamento:true};
      await audit(actor,'desfazer_finalizacao_mapa_mensal',{ciclo_inicio:inicioAtual,funcionario_id:func.id,funcionario_nome:func.nome});
      return {sucesso:true,desfeito:true};
    }
    if(body.confirmar!==true)throw bad('Confirme a finalização do mapa.',422);
    const ja=await one('mapa_fechamentos',{...chaveCiclo,select:'finalizado_em'});
    if(ja)return {sucesso:true,jaFinalizado:true,finalizado_em:ja.finalizado_em};
    const gravado=await db('mapa_fechamentos',{method:'POST',body:{loja_id:actor.loja_id,funcionario_id:func.id,ciclo_inicio:inicioAtual},params:{on_conflict:'loja_id,funcionario_id,ciclo_inicio'},prefer:'resolution=ignore-duplicates,return=representation'});
    const final=gravado?.[0]||await one('mapa_fechamentos',chaveCiclo);
    // "Aceitar" = concluir com um pedido pendente: o pedido passa a "aceito".
    const aceitouPedido=(await pedidoAtual())?.situacao==='pendente';
    if(aceitouPedido)await responderPedido('aceito');
    await audit(actor,'finalizar_mapa_mensal',{ciclo_inicio:inicioAtual,funcionario_id:func.id,funcionario_nome:func.nome,aceitou_pedido:aceitouPedido});
    return {sucesso:true,finalizado_em:final?.finalizado_em,aceitouPedido};
  }
  // Perfil próprio: disponível a qualquer usuário autenticado (antes do portão do gerente).
  if(pathname==='/conta/perfil'&&req.method==='PATCH')return editarMeuPerfil(actor,body);
  if(pathname==='/conta/senha'&&req.method==='POST')return alterarMinhaSenha(actor,sessao,body);
  if(actor.perfil==='gerente'){
    const permitidasLeitura=['/sessao','/abas/novidades','/mapas','/mapas/sinalizacoes-queima','/produtos','/produtos/secoes','/produtos/formulas','/organizacao-secoes','/vencidos','/queima','/sinalizacoes','/transferencias','/estoque','/pendencias'];
    const consulta=req.method==='GET'&&permitidasLeitura.some(v=>pathname===v||pathname.startsWith(v+'/'));
    const lancamento=req.method==='POST'&&pathname==='/mapas';
    const secoes=req.method==='POST'&&pathname==='/organizacao-secoes';
    const sair=pathname==='/logout'&&req.method==='POST';
    // V166/V172: o gerente usa as Retiradas e a Contagem GLP-1 por inteiro.
    const conferencia=pathname==='/romaneios'||pathname.startsWith('/romaneios/');
    if(!(consulta||lancamento||secoes||sair||conferencia))throw bad('A operação não faz parte das permissões de Gerente.',403);
  }
  // Indicadores pequenos: consultar apenas o lançamento mais recente por aba, sem carregar listas completas.
  // Reconhecimento assistido de mapas manuscritos. Apenas consulta: nunca grava lançamentos.
  if(pathname==='/mapas/foto-ocr'&&req.method==='POST'){
    if(!['admin','geral'].includes(actor.perfil))throw bad('Somente o conferente autorizado pode importar mapas por foto.',403);
    return reconhecerMapaOCRSpace({imagem:body.imagem,apikey:process.env.OCR_SPACE_API_KEY});
  }
  if(pathname==='/abas/novidades'&&req.method==='GET'){
    admin(actor);
    const loja=actorLoja(actor,query.get('loja'));
    const fontes={sinalizacoes:['sinalizacoes','loja_id',false],perdas:['vencidos','loja_id',true],queima:['queima','loja_id',true],transferencias:['transferencias','loja_destino',true]};
    const pares=await Promise.all(Object.entries(fontes).map(async ([aba,[tabela,coluna,excluir]])=>{
      const params={[coluna]:`eq.${loja}`,select:'criado_em',order:'criado_em.desc',limit:'1',...(excluir?{excluido_em:'is.null'}:{})};
      const resultado=await db(tabela,{params});
      return [aba,resultado?.[0]?.criado_em||null];
    }));
    return {sucesso:true,ultimos:Object.fromEntries(pares)};
  }
  if(pathname==='/sessao'&&req.method==='GET')return {sucesso:true,usuario:cleanUser(actor)};
  if(pathname==='/conta/modo'&&req.method==='POST')return alternarModo(actor,sessao,body);
  if(pathname==='/conta/pin'&&req.method==='POST')return alterarMeuPinGeral(actor,sessao,body);
  if(pathname==='/logout'&&req.method==='POST'){
    await db('sessoes',{method:'DELETE',params:{token_hash:`eq.${sessao.token_hash}`}});return {sucesso:true};
  }
  if(pathname==='/atribuicao-secoes')return atribuicaoPorSecao(req,actor,body,query);
  if(pathname==='/organizacao-secoes')return organizarSecoes(req,actor,body);
  if(pathname==='/romaneios'||pathname.startsWith('/romaneios/'))return romaneiosUsuario(req,actor,pathname,body,query);
  if(pathname.startsWith('/produtos'))return produtos(req,actor,pathname,body,query);
  if(pathname==='/geral'&&req.method==='GET')return painelGeral(actor);
  if(pathname==='/geral/lojas'&&req.method==='POST')return cadastrarLojaGeral(actor,body);
  if(pathname==='/geral/lojas/excluir'&&req.method==='POST')return excluirLojaGeral(actor,body);
  if(pathname==='/mapas/excluir-lote'&&req.method==='DELETE'){
    if(actor.perfil!=='admin')throw bad('Exclusão em lote exclusiva do administrador da loja.',403);
    const ids=body.ids,uid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
    if(!Array.isArray(ids)||!ids.length||ids.length>10000||ids.some(id=>typeof id!=='string'||!uid.test(id))||new Set(ids).size!==ids.length)
      throw bad('Selecione de 1 a 10000 lançamentos distintos.',422);
    return db('rpc/excluir_mapas_lote_v55',{method:'POST',body:{p_loja:actor.loja_id,p_admin:actor.id,p_ids:ids}});
  }
  if(pathname==='/mapas/encaminhar'&&req.method==='POST')return encaminharMapa(req,actor,body);
  if(pathname==='/queima/sugestoes'&&req.method==='GET')return sugestoesResponsavelQueima(req,actor,query);
  if(pathname==='/queima/cestao'&&req.method==='GET'){admin(actor);return buscarItemCestao(actorLoja(actor,query.get('loja')),query);}
  if(pathname==='/queima/duplicados'&&['GET','POST'].includes(req.method))return duplicadosQueimaRota(req,actor,body);
  if(pathname==='/queima/conferir-mapas/lote'&&req.method==='POST')return conferirQueimaMapaLote(req,actor,body);
  if(pathname==='/queima/conferir-mapas'&&['GET','POST'].includes(req.method))return conferirQueimaMapa(req,actor,body,query);
  if(pathname==='/mapas/sinalizacoes-queima'&&req.method==='GET')return sinalizacoesQueimaMapa(req,actor);
  if(pathname==='/queima/recuperar-conferencia-antiga'&&['GET','POST'].includes(req.method))return recuperarConferenciaAntiga(req,actor,body);
  if(pathname==='/queima/importar-xls'&&req.method==='POST')return importarXlsQueima(req,actor,body);
  if(pathname==='/queima/conciliar-relatorio'&&req.method==='POST')return conciliarRelatorioQueima(req,actor,body);
  if(pathname==='/queima/relancar'&&req.method==='POST')return relancarQueima(req,actor,body);
  if(pathname==='/vencidos/retirar'&&req.method==='POST')return retirarDanificado(req,actor,body);
  if(pathname.startsWith('/mapas'))return mapas(req,actor,pathname,body,query);
  if(pathname.startsWith('/visualizacao/'))return visualizacao(req,actor,pathname,body,query);
  if(pathname.startsWith('/estoque'))return stock(req,actor,pathname,body,query);
  if(pathname==='/usuarios/lancamentos'&&req.method==='GET')return listarLancamentosTitularidade(actor,query);
  if(pathname==='/usuarios/transferir'&&req.method==='POST')return transferirTitularidade(actor,body);
  if(pathname==='/usuarios/troca-mapas'&&req.method==='GET')return previaTrocaMapas(actor,query);
  if(pathname==='/usuarios/trocar-mapas'&&req.method==='POST')return trocarMapas(actor,body);
  if(pathname.startsWith('/usuarios'))return staff(req,actor,body,query);
  if(pathname==='/pendencias')return pendencias(req,actor,body,query);
  if(pathname==='/vencidos')return genericRecords(req,actor,body,query,'vencidos');
  if(pathname==='/queima')return genericRecords(req,actor,body,query,'queima',{patchAllowed:['estado','motivo']});
  if(pathname==='/sinalizacoes')return genericRecords(req,actor,body,query,'sinalizacoes',{usuarioCol:'atualizado_por'});
  if(pathname==='/transferencias')return genericRecords(req,actor,body,query,'transferencias',{lojaCol:'loja_destino',allowed:['ean','lote','validade','quantidade','romaneio','loja_origem']});
  if(pathname==='/auditoria'&&req.method==='GET'){
    admin(actor);const loja=actorLoja(actor,query.get('loja'));
    const pagina=Number(query.get('pagina')||1),tamanho=Number(query.get('limite')||25);
    if(!Number.isInteger(pagina)||pagina<1||pagina>100000||![15,25,50].includes(tamanho))throw bad('Paginação inválida.',422);
    const inicio=norm(query.get('inicio')),fim=norm(query.get('fim'));
    if((inicio&&!dataValida(inicio))||(fim&&!dataValida(fim))||(inicio&&fim&&inicio>fim))throw bad('Período inválido.',422);
    const parametros={loja_id:`eq.${loja}`,select:'id,acao,dados,criado_em,usuario_id,usuarios(nome)',order:'criado_em.desc',limit:String(tamanho+1),offset:String((pagina-1)*tamanho)};
    const tipo=norm(query.get('tipo'));if(tipo&&tipo!=='importacoes')throw bad('Filtro de operações inválido.',422);
    if(tipo==='importacoes')parametros.or='(acao.ilike.*import*,acao.ilike.*concili*,acao.ilike.*relatorio*)';
    if(inicio)parametros.criado_em=`gte.${inicio}T00:00:00-03:00`;
    if(fim)parametros.and=`(criado_em.lt.${new Date(Date.parse(fim+'T00:00:00-03:00')+86400000).toISOString()})`;
    const registros=await db('auditoria',{params:parametros});
    return {sucesso:true,registros:registros.slice(0,tamanho),pagina,temProxima:registros.length>tamanho};
  }
  throw bad('Rota não implementada.',404);
}
// V167: "impressão digital" (ETag) das respostas GET. Se o navegador manda a mesma em If-None-Match, a resposta
// é 304 sem corpo: a tela sabe que nada mudou e não baixa/redesenha.
export function etagDe(result){
  const texto=JSON.stringify(result);
  return `W/"${createHash('sha1').update(texto===undefined?'':texto).digest('base64url')}"`;
}
export const etagConfere=(cabecalho,etag)=>String(cabecalho||'').split(',').map(s=>s.trim()).includes(etag);
export default async function handler(req,res){
  try {const result=await handle(req);
    if(req.method==='GET'&&result!==undefined){
      const etag=etagDe(result);res.setHeader('ETag',etag);
      if(etagConfere(req.headers?.['if-none-match'],etag)){res.statusCode=304;res.setHeader('Cache-Control','no-store');res.end();return;}
    }
    json(res,200,result);}
  catch(e){
    const code=e.status&&e.status>=400&&e.status<600?e.status:500;
    const referencia=randomBytes(4).toString('hex').toUpperCase();
    if(code>=500){
      console.error(`[API ${referencia}] ${req.method} ${String(req.url).split('?')[0]} - ${e.name}: ${e.message}`);
    }
    const rota=String(req.url||'').includes('queima/conciliar-relatorio');
    const diagnosticoSql=rota&&typeof e.upstreamCode==='string'?e.upstreamCode:null;
    const causa={
      '57014':'A consulta ultrapassou o limite de tempo do banco. Tente diagnosticar uma amostra do relatório.',
      '42702':'A função SQL possui uma referência ambígua a coluna ou variável.',
      '42703':'A função SQL utiliza uma coluna inexistente no esquema atual.',
      '42883':'A função SQL chamada não corresponde à versão instalada no banco.',
      '23502':'A operação encontrou um campo obrigatório sem valor no banco.',
      '23505':'O banco detectou uma chave duplicada ao processar a conciliação.',
      'PGRST202':'A função de conciliação não foi encontrada no cache do Supabase.'
    };
    const mensagem=code===503?'Serviço indisponível: confira as variáveis de ambiente no Vercel.':
      rota&&code>=500?(diagnosticoSql&&causa[diagnosticoSql]
        ?`Erro Supabase (${diagnosticoSql}): ${causa[diagnosticoSql]}`
        :`Falha da conciliação no Supabase${diagnosticoSql?` (código ${diagnosticoSql})`:''}. Consulte os logs do Vercel usando a referência.`):
      code===504?'A conexão com o banco excedeu o tempo de execução.':
      code===502?'Falha na comunicação com o Supabase. Verifique a conexão e tente novamente.':
      code>=500?'Erro interno no servidor. Consulte os logs do Vercel com a referência informada.':e.message;
    json(res,code,{sucesso:false,mensagem,...(code>=500?{referencia}:{})});
  }
}
