// Relatório apenas de leitura: compara saldos Procfit com quantidades ativas dos mapas de funcionários.
export function compararMapaSaldo(mapa=[],saldos=[]) {
 const soma=new Map(),estoque=new Map(),meta=new Map();
 for(const item of mapa){
  if(item.tipo_mapa!=='funcionario'||item.excluido_em||!(Number(item.quantidade)>0))continue;
  const ean=String(item.ean||'').trim();if(!/^\d{8,14}$/.test(ean))continue;
  soma.set(ean,(soma.get(ean)||0)+Number(item.quantidade));
  if(!meta.has(ean))meta.set(ean,{descricao:item.descricao||'',codigo_interno:item.codigoInterno||''});
 }
 for(const item of saldos){const ean=String(item.ean||'').trim();if(!/^\d{8,14}$/.test(ean))continue;
  const qtd=Number(item.quantidade);if(!Number.isFinite(qtd))continue;
  estoque.set(ean,qtd);meta.set(ean,{descricao:item.descricao||meta.get(ean)?.descricao||'',codigo_interno:item.codigo_interno||meta.get(ean)?.codigo_interno||''});
 }
 return [...new Set([...soma.keys(),...estoque.keys()])].sort().map(ean=>{
  const mapaQtd=soma.get(ean)||0,existe=estoque.has(ean),saldo=existe?estoque.get(ean):null;
  return {ean,...(meta.get(ean)||{}),quantidade_mapa:mapaQtd,saldo_procfit:saldo,diferenca:saldo===null?null:saldo-mapaQtd,
   situacao:!existe?'Sem saldo importado':mapaQtd===saldo?'Conferido':mapaQtd>saldo?'Mapa acima do saldo':'Saldo acima do mapa'};
 });
}
