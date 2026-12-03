// Relatório apenas de leitura: compara saldos Procfit com quantidades ativas dos mapas de funcionários.
// V127: agrupa pelo Código Interno (sem zeros à esquerda) quando houver, porque o mesmo código pode ter
// vários EANs; o saldo do Procfit é do produto, não do EAN. Sem código, agrupa pelo EAN.
const semZeros=v=>String(v??'').trim().replace(/^0+(?=\d)/,'');
export function compararMapaSaldo(mapa=[],saldos=[]) {
 const soma=new Map(),estoque=new Map(),meta=new Map(),eansDe=new Map();
 const chave=(ean,codigo)=>semZeros(codigo)?'cod:'+semZeros(codigo):'ean:'+ean;
 const anotarEan=(k,ean)=>{if(!eansDe.has(k))eansDe.set(k,new Set());eansDe.get(k).add(ean);};
 for(const item of mapa){
  if(item.tipo_mapa!=='funcionario'||item.excluido_em||!(Number(item.quantidade)>0))continue;
  const ean=String(item.ean||'').trim();if(!/^\d{8,14}$/.test(ean))continue;
  const k=chave(ean,item.codigoInterno??item.codigo_interno);anotarEan(k,ean);
  soma.set(k,(soma.get(k)||0)+Number(item.quantidade));
  if(!meta.has(k))meta.set(k,{descricao:item.descricao||'',codigo_interno:item.codigoInterno||item.codigo_interno||''});
 }
 for(const item of saldos){const ean=String(item.ean||'').trim();if(!/^\d{8,14}$/.test(ean))continue;
  const qtd=Number(item.quantidade);if(!Number.isFinite(qtd))continue;
  const k=chave(ean,item.codigo_interno??item.codigoInterno);anotarEan(k,ean);
  // Mesmo código com saldo em mais de um EAN: o Procfit repete o saldo do produto; não soma.
  estoque.set(k,estoque.has(k)?Math.max(estoque.get(k),qtd):qtd);
  meta.set(k,{descricao:item.descricao||meta.get(k)?.descricao||'',codigo_interno:item.codigo_interno||meta.get(k)?.codigo_interno||''});
 }
 return [...new Set([...soma.keys(),...estoque.keys()])].map(k=>{
  const mapaQtd=soma.get(k)||0,existe=estoque.has(k),saldo=existe?estoque.get(k):null;
  return {ean:[...eansDe.get(k)].sort().join(', '),...(meta.get(k)||{}),quantidade_mapa:mapaQtd,saldo_procfit:saldo,diferenca:saldo===null?null:saldo-mapaQtd,
   situacao:!existe?'Sem saldo importado':mapaQtd===saldo?'Conferido':mapaQtd>saldo?'Mapa acima do saldo':'Saldo acima do mapa'};
 }).sort((a,b)=>a.ean.localeCompare(b.ean));
}
