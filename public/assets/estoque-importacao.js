/* Leitura e validação do relatório "Estoque" exportado pelo Procfit.
 * Não transforma o EAN em número: zeros à esquerda são dados, não formatação.
 * Linhas sem EAN podem ser recuperadas no servidor por Código Interno, quando a
 * correspondência com o catálogo for única e verificável.
 */
export const CAMPOS_ESTOQUE = ['codigo_interno', 'ean', 'descricao', 'secao', 'quantidade'];
const limpar = v => String(v ?? '').trim();
const semZeros = v => limpar(v).replace(/^0+(?=\d)/,'');
/* V179: EANs e códigos que já têm saldo ou estão em mapas, para o parâmetro "conhecidos". */
export const produtosConhecidos = (...listas) => new Set(listas.flat().flatMap(x=>[limpar(x.ean),semZeros(x.codigo_interno??x.codigoInterno)]).filter(Boolean));
const coluna = v => limpar(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[\s.\-_]+/g,'_').replace(/^_+|_+$/g,'');
const aliases = {
  ean: ['ean', 'codigo_ean', 'codigo_de_barras', 'codigo_barras'],
  codigo_interno: ['codigo_interno', 'cod_interno', 'produto', 'codigo_produto', 'cod_produto', 'codigo'],
  descricao: ['descricao', 'nome_produto', 'produto_descricao', 'nome'],
  secao: ['secao', 'departamento'],
  quantidade: ['saldo', 'quantidade', 'saldo_total', 'estoque'],
  empresa: ['empresa'],
  centro: ['c_estoque', 'centro_estoque', 'cestoque'],
  situacao: ['status_compra']
};
// V179: ordem das colunas da consulta de estoque do Procfit, para quando o CTRL + C vem sem o cabeçalho.
export const COLUNAS_COPIA_PROCFIT = ['Empresa','C.Estoque','Produto','Descricao','EAN','Marca','Secao','Grupo','Grupo Compra','Descricao','Subgrupo','Comprador','Nome','Saldo','Preco Fabrica','Custo Medio','Preco Venda','Estoque P.F.','Estoque C.M.','Estoque P.V.','Picking','Reserva','Situacao Produto','Descricao','Status Compra','Venda (60 Dias)','Situacao E-commerce','Termolabil'];
/* V179: texto copiado do Procfit (colunas separadas por TAB). As aspas de uma descrição são texto comum:
 * aqui não valem como no CSV, senão uma medida em polegadas juntaria milhares de linhas em uma só. */
export function linhasDoTextoCopiado(texto) {
  const linhas=String(texto??'').replace(/^\uFEFF/,'').split(/\r\n|\n|\r/).filter(l=>l.trim()).map(l=>l.split('\t'));
  if(!linhas.length)throw new Error('Nada foi colado. Copie as linhas no Procfit e use CTRL + V.');
  try{identificarCabecalhoEstoque(linhas);return linhas;}catch{/* sem cabeçalho: confere se a ordem é a do Procfit */}
  const r=linhas[0];
  if(r.length>=14 && [0,1,2].every(i=>/^\d+$/.test(limpar(r[i]))) && /^\d*$/.test(limpar(r[4])) && numeroSaldoProcfit(r[13])!==null)
    return [COLUNAS_COPIA_PROCFIT,...linhas];
  throw new Error('Não reconheci as colunas. Copie da consulta de estoque do Procfit com o cabeçalho (é preciso ter EAN e Saldo).');
}
export function numeroSaldoProcfit(valor) {
  let s=limpar(valor).replace(/\s+/g,'').replace(/\u00a0/g,'');
  if(!s)return null;
  // V179: saldo negativo é aceito, também escrito como 3,00- ou (3,00).
  if(/^\d[\d.,]*-$/.test(s))s='-'+s.slice(0,-1);
  else if(/^\(\d[\d.,]*\)$/.test(s))s='-'+s.slice(1,-1);
  // Admite inteiros, casas decimais com vírgula e agrupamentos brasileiros.
  if(/^[-+]?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(s))s=s.replace(/\./g,'').replace(',','.');
  else if(/^[-+]?\d+(?:,\d+)?$/.test(s))s=s.replace(',','.');
  if(!/^[-+]?\d+(?:\.\d+)?$/.test(s))return null;
  const n=Number(s);
  return Number.isFinite(n) ? n : null;
}
export function identificarCabecalhoEstoque(linhas) {
  const limite=Math.min(linhas?.length||0,25);
  for(let n=0;n<limite;n++){
    const headers=(linhas[n]||[]).map(coluna);
    const indices={};
    for(const [campo,nomes] of Object.entries(aliases))indices[campo]=nomes.map(s=>headers.indexOf(s)).find(i=>i>=0)??-1;
    if(indices.ean>=0 && indices.quantidade>=0)return {linha:n,indices,headers};
  }
  throw new Error('Cabeçalho não encontrado: o arquivo precisa das colunas EAN e Saldo (ou Quantidade).');
}
const naoMostrarSecao = secao => new Set(['brinde','brindes','default','servico','servicos','servicoes'])
 .has(limpar(secao).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
export function prepararImportacaoEstoque(linhas,{loja='',conhecidos=null}={}) {
  const {linha,indices}=identificarCabecalhoEstoque(linhas);
  const get=(r,n)=>indices[n] < 0 ? '' : limpar(r[indices[n]]);
  const itens=[],inativos=[];
  const resumo={lidas:0,aptas:0,pendentesCodigo:0,semIdentificador:0,saldoInvalido:0,outraLoja:0,secaoIgnorada:0,vazias:0,negativos:0,zerados:0,inativosZerados:0,cabecalho:linha+1};
  const amostras=[];
  for(let i=linha+1;i<linhas.length;i++){
    const row=linhas[i]||[];
    if(!row.some(v=>limpar(v))){resumo.vazias++;continue;}
    // Não tratar linhas soltas de rodapé como produto.
    const ean=get(row,'ean').replace(/^\uFEFF/,'');
    const codigo_interno=get(row,'codigo_interno');
    const quantidade=numeroSaldoProcfit(get(row,'quantidade'));
    const secao=get(row,'secao');
    const empresa=get(row,'empresa'),centro=get(row,'centro');
    resumo.lidas++;
    const anotar=(motivo)=>{if(amostras.length<12)amostras.push({linha:i+1,codigo_interno,ean,motivo});};
    if(loja && ((empresa && empresa!==String(loja)) || (centro && centro!==String(loja)))){resumo.outraLoja++;anotar('Loja/centro diferente');continue;}
    if(naoMostrarSecao(secao)){resumo.secaoIgnorada++;continue;}
    if(quantidade===null){resumo.saldoInvalido++;anotar('Saldo inválido');continue;}
    if(!/^\d{8,14}$/.test(ean) && !/^\d+$/.test(codigo_interno)){
      resumo.semIdentificador++;anotar('Sem EAN válido e sem código interno numérico');continue;
    }
    const item={codigo_interno,ean,descricao:get(row,'descricao'),secao,quantidade};
    // V179: o Procfit copia o cadastro inteiro. Zerado e INATIVO só entra se o site já conhece o produto (para zerar o saldo antigo).
    if(conhecidos && quantidade===0 && get(row,'situacao').toUpperCase()==='INATIVO'){inativos.push(item);continue;}
    itens.push(item);
  }
  if(inativos.length){
    // O mesmo EAN em um cadastro ativo tem prioridade: o cadastro inativo não pode zerar o saldo dele.
    const ativos=new Set(itens.map(x=>x.ean));
    for(const x of inativos){
      if((conhecidos.has(x.ean)||conhecidos.has(semZeros(x.codigo_interno))) && !(x.ean&&ativos.has(x.ean)))itens.push(x);
      else resumo.inativosZerados++;
    }
  }
  for(const x of itens){
    if(!/^\d{8,14}$/.test(x.ean))resumo.pendentesCodigo++;
    if(x.quantidade<0)resumo.negativos++;else if(x.quantidade===0)resumo.zerados++;
  }
  resumo.aptas=itens.length;
  return {itens,resumo,amostras};
}
