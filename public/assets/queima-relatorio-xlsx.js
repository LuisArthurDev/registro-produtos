/* Relatório Procfit (.xlsx): conciliação de aprovação da Queima. Somente leitura local;
 * interpreta colunas pela posição e pelo cabeçalho da linha 3. Sem bibliotecas/CDNs.
 * NÃO contém LOTE ou REGISTRO. O sistema deve evitar correspondências ambíguas.
 */
import { ehXls, lerLinhasXls } from './xls-linhas.js';
const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const normalize=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const asString=x=>String(x??'').trim();
const isoDate=x=>{
 const s=asString(x);
 if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;
 if(/^\d{4}-\d{2}-\d{2}[T ]/.test(s))return s.slice(0,10);
 const d=/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T]+\d{1,2}:.*)?$/.exec(s);
 if(d)return `${d[3]}-${d[2].padStart(2,'0')}-${d[1].padStart(2,'0')}`;
 if(!/^\d+(?:\.\d+)?$/.test(s))return '';
 const serial=Number(s);
 if(!Number.isFinite(serial)||serial<1||serial>2958465)return '';
 const date=new Date((Math.floor(serial)-25569)*86400000);
 return Number.isNaN(date.getTime())?'':date.toISOString().slice(0,10);
};
const validIso=x=>{const s=isoDate(x),d=new Date(`${s}T12:00:00Z`);return !!s&&!Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s?s:'';};
async function getZipEntry(bytes,nome){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=(o)=>view.getUint16(o,true),u32=(o)=>view.getUint32(o,true),decoder=new TextDecoder();
 if(bytes.length<22||u32(0)!==0x04034b50)throw Error('O arquivo não é um XLSX/ZIP válido.');
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error('Diretório do XLSX não encontrado.');
 const entries=u16(end+10);if(entries>8000)throw Error('Planilha com arquivos internos demais.');
 let off=u32(end+16);
 for(let n=0;n<entries;n++){
  if(off+46>bytes.length||u32(off)!==0x02014b50)throw Error('Diretório do XLSX inválido.');
  const method=u16(off+10),compressed=u32(off+20),size=u32(off+24),len=u16(off+28),extra=u16(off+30),comment=u16(off+32),at=u32(off+42),name=decoder.decode(bytes.subarray(off+46,off+46+len));
  off+=46+len+extra+comment;
  if(name!==nome)continue;
  if(size>16*1024*1024||at+30>bytes.length||u32(at)!==0x04034b50)throw Error('Entrada XLSX muito grande/inválida.');
  const start=at+30+u16(at+26)+u16(at+28);if(start+compressed>bytes.length)throw Error('Entrada ZIP incompleta.');
  const data=bytes.slice(start,start+compressed);
  if(method===0)return data;
  if(method!==8)throw Error('Compressão XLSX não suportada.');
  if(typeof DecompressionStream!=='function')throw Error('Seu navegador não suporta a descompressão XLSX. Use Chrome ou Edge atualizados.');
  const ds=new DecompressionStream('deflate-raw');const output=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer());
  if(output.length!==size)throw Error('Tamanho descompactado do XLSX incorreto.');
  return output;
 }
 throw Error(`O arquivo não contém ${nome}.`);
}
function xml(bytes){
 const value=new TextDecoder().decode(bytes);
 if(/<!DOCTYPE|<!ENTITY/i.test(value))throw Error('XML com entidades não permitido.');
 const result=new DOMParser().parseFromString(value,'application/xml');
 if(result.getElementsByTagName('parsererror').length)throw Error('XML XLSX inválido.');
 return result;
}
const children=(parent,local)=>[...(parent?.children||[])].filter(c=>c.localName===local&&c.namespaceURI===NS);
const child=(parent,local)=>children(parent,local)[0];
function parseLines(sheet,strings){
 const out=[];const sheetData=sheet.getElementsByTagNameNS(NS,'sheetData')[0];if(!sheetData)throw Error('XLSX sem linhas.');
 let physical=0;
 for(const row of children(sheetData,'row')){
  physical=Number(row.getAttribute('r'))||physical+1;
  if(physical>50000)throw Error('Relatório XLSX com linhas demais (máximo 50.000).');
  const a=[];let nextCol=0;
  for(const cell of children(row,'c')){
   const ref=cell.getAttribute('r');let col=nextCol;
   if(ref){const m=/^([A-Z]+)\d+$/.exec(ref.toUpperCase());if(m)col=[...m[1]].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;}
   if(col>35)continue;
   const t=cell.getAttribute('t'),v=child(cell,'v')?.textContent??'',inline=child(cell,'is');
   a[col]=t==='s'?strings[Number(v)]??'':inline?inline.textContent:(t==='b'?v==='1':v);
   nextCol=col+1;
  }
  out.push({linha:physical,colunas:a});
 }
 return out;
}
/** V177: a coluna Data separa o que é da data mais atual do relatório (aprovar) do que é antigo (Verificar Cestão).
 * Cada linha leva o necessário para o banco decidir sozinho, mesmo com o relatório dividido em lotes. */
function separarPorData(items,resumo){
 const recente=items.reduce((m,x)=>x.data_lancamento>m?x.data_lancamento:m,'')||null,grupos=new Map();
 resumo.data_recente=recente;resumo.sem_data=items.filter(x=>!x.data_lancamento).length;
 resumo.datas_antigas=items.filter(x=>x.data_lancamento&&x.data_lancamento!==recente).length;
 for(const x of items){
  const chave=[x.codigo_interno?.replace(/^0+(?=\d)/,'')??x.produto_relatorio,x.validade].join('|');
  const g=grupos.get(chave)||{quantidades:[],antigas:0};grupos.set(chave,g);
  x.data_recente=recente;x.quantidades_recentes=g.quantidades;
  if(x.data_lancamento&&x.data_lancamento===recente)x.ordem_data=g.quantidades.push(x.quantidade);
  else x.ordem_data=x.data_lancamento?++g.antigas:1;
 }
}
export function interpretarRelatorioQueimaLinhas(linhas,{loja=''}={}){
 const cab=linhas.find(r=>normalize(r.colunas[1])==='produto'&&normalize(r.colunas[7])==='data de validade');
 if(!cab||normalize(cab.colunas[8])!=='aproado'&&normalize(cab.colunas[8])!=='aprovado')throw Error('Cabeçalho não encontrado. Esperadas: B Produto, H Data de Validade, I Aprovado, J Unidade, L Preço.');
 if(normalize(cab.colunas[9])!=='unidade'||normalize(cab.colunas[11])!=='preco')throw Error('Colunas Unidade/Preço não reconhecidas.');
 const colData=Math.max(0,cab.colunas.findIndex(c=>normalize(c)==='data'));
 const items=[],resumo={total:0,aprovados:0,nao_aprovados:0,invalidos:0,outras_lojas:0},repeticoes=new Map();
 for(const r of linhas.filter(r=>r.linha>cab.linha)){
  const c=r.colunas;if(!c.some(v=>asString(v)))continue;
  const estado=asString(c[8]).toUpperCase();if(!['S','N'].includes(estado))continue;
  resumo.total++;if(estado==='N'){resumo.nao_aprovados++;continue;}
  resumo.aprovados++;
  if(loja){const local=asString(c[3]),match=/\bV\s*0*(\d+)\b/i.exec(local);
   if(match&&String(Number(match[1]))!==String(Number(loja))){resumo.outras_lojas++;continue;}}
  const produto=asString(c[1]),codigo=/^(\d{1,20})(?:\s*-\s*(.*))?$/.exec(produto);
  const validade=validIso(c[7])||null,data_lancamento=validIso(c[colData])||null;
  const qtdTexto=asString(c[9]).replace(',','.'),qtd=Number(qtdTexto);
  // Se não há quantidade legível, a Queima admite zero com marca de pendência.
  // Nunca inventar unidade. A correção será feita manualmente depois.
  const quantidade=qtdTexto!==''&&Number.isSafeInteger(qtd)&&qtd>=0&&qtd<=999999?qtd:0;
  // V175: a coluna H é a validade do PRODUTO e o preço (coluna L) não é o da gôndola: os dados da gôndola são manuais.
  if(!validade)resumo.sem_validade=(resumo.sem_validade||0)+1;
  const codigo_interno=codigo?.[1]||null;
  const descricao_original=(codigo?(codigo[2]||''):produto).slice(0,450);
  // Identificador estável independentemente de preços, quantidade e catálogo.
  // Para produto sem Código Interno, preserva o valor original da coluna B.
  const identificador=codigo_interno?codigo_interno.replace(/^0+(?=\d)/,''):(produto?'texto:'+produto.toLowerCase():'linha:'+r.linha);
  const key=[identificador,validade||'',data_lancamento||''].join('|');
  const ocorrencia=(repeticoes.get(key)||0)+1;repeticoes.set(key,ocorrencia);
  // V97: n-ésima linha S do MESMO produto + validade no relatório inteiro (qualquer data). A conferência só aprova
  // a linha n se ainda houver menos de n aprovados no site: rodar o mesmo relatório de novo não aprova a mais.
  const chaveValidade='v|'+identificador+'|'+(validade||'');
  const ocorrencia_validade=(repeticoes.get(chaveValidade)||0)+1;repeticoes.set(chaveValidade,ocorrencia_validade);
  items.push({linha:r.linha,codigo_interno,produto_relatorio:produto.slice(0,450),descricao_original,
    validade,quantidade,quantidade_pendente:qtdTexto===''||quantidade===0,
    data_lancamento,ocorrencia,ocorrencia_validade,aprovado:true});
 }
 separarPorData(items,resumo);
 if(!resumo.total)throw Error('Nenhum produto com aprovação S/N encontrado neste relatório.');
 return {itens:items,resumo,colunas:{produto:'B',validade:'H',aprovado:'I',quantidade:'J'},sem_lote:true,sem_registro:true};
}
/** O .xlsx do Procfit tem 2 linhas de título e o cabeçalho na linha 3; o .xls começa direto no cabeçalho (linha 1).
 * A API e o banco exigem linha >= 4 para dados (padrão do .xlsx). Desloca a numeração do .xls para o cabeçalho
 * ficar na linha 3: o mesmo relatório gera os mesmos números nos dois formatos. Nenhum dado muda. */
export function alinharNumeracaoXls(linhas){
 const cab=linhas.find(r=>normalize(r.colunas[1])==='produto'&&normalize(r.colunas[7])==='data de validade');
 const desloca=cab?Math.max(0,3-cab.linha):0;
 return desloca?linhas.map(r=>({...r,linha:r.linha+desloca})):linhas;
}
export async function lerRelatorioQueimaXlsx(file,{loja=''}={}){
 // V96: aceita também o .xls (Excel 97–2003) exportado pelo Procfit. O tipo é reconhecido pelo CONTEÚDO;
 // as linhas vão para a MESMA interpretação do XLSX (colunas B, H, I, J e L).
 if(!/\.xlsx?$/i.test(String(file?.name)))throw Error('Selecione o relatório .xls ou .xlsx do Procfit.');
 if(file.size>16*1024*1024)throw Error('Relatório maior que 16 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(ehXls(bytes))return interpretarRelatorioQueimaLinhas(alinharNumeracaoXls(lerLinhasXls(bytes)),{loja});
 const sheet=xml(await getZipEntry(bytes,'xl/worksheets/sheet1.xml'));
 let strings=[];
 try{
  const shared=xml(await getZipEntry(bytes,'xl/sharedStrings.xml'));
  strings=[...shared.getElementsByTagNameNS(NS,'si')].map(si=>si.textContent);
 }catch(e){if(!e.message.includes('não contém'))throw e;}
 return interpretarRelatorioQueimaLinhas(parseLines(sheet,strings),{loja});
}
