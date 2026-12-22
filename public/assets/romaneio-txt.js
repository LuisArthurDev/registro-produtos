/* TXT do romaneio finalizado (V172): mesmo formato do TXT da Queima — ANSI (Windows-1252), TAB entre as colunas,
 * CRLF e a 1ª linha com os nomes — com as colunas EAN/Produto, Lote, Validade (dd/mm/aaaa) e Qtd. */
import { codificarCp1252 } from './procfit-txt.js';
import { dataProcfit } from './procfit.js';

export const COLUNAS_ROMANEIO_TXT = Object.freeze(['EAN/Produto', 'Lote', 'Validade', 'Qtd']);
const celula = v => String(v ?? '').replace(/[\t\r\n\u0000-\u001f\u007f]/g, ' ').trim();

/** Itens bipados → linhas do TXT. Mesmo código + lote + validade vira uma linha só, com as quantidades somadas.
 *  Etiqueta "L" antiga (modo F1) sai pelo código interno; sem ele, ou com caractere que o ANSI não tem, vai em `fora`. */
export function linhasRomaneioTxt(itens) {
  const linhas = new Map(), fora = [];
  for (const i of itens || []) {
    const codigo = celula(i.modo === 'F1' ? i.codigo_interno : i.codigo), lote = celula(i.lote), validade = dataProcfit(i.validade);
    const qtd = Number(i.quantidade);
    if (!codigo || !Number.isSafeInteger(qtd) || qtd < 1 || lote.includes('"') || codificarCp1252(lote) === null) { fora.push(i); continue; }
    const chave = [codigo, lote.toUpperCase(), validade].join('\t'), ja = linhas.get(chave);
    if (ja) ja[3] += qtd; else linhas.set(chave, [codigo, lote, validade, qtd]);
  }
  return { linhas: [...linhas.values()], fora };
}

/** @returns {{bytes:Uint8Array|null, nome:string, total:number, semLote:number, semValidade:number, fora:Array}} */
export function gerarTxtRomaneio(romaneio, itens) {
  const { linhas, fora } = linhasRomaneioTxt(itens), total = linhas.length;
  return {
    total, fora, semLote: linhas.filter(l => !l[1]).length, semValidade: linhas.filter(l => !l[2]).length,
    nome: `ROMANEIO_${String(romaneio).replace(/\D/g, '')}_${total}ITENS.txt`,
    bytes: total ? codificarCp1252([COLUNAS_ROMANEIO_TXT, ...linhas].map(l => l.join('\t')).join('\r\n') + '\r\n') : null
  };
}
