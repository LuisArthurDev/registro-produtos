/* TXT para o "Assistente de importação" do Procfit (Queima de Estoque → F1-Produtos →
 * botão direito → Importação de dados de outra fonte). Formato validado em 01/12/2026:
 *  - Text file, ANSI (Windows-1252), delimitado por TAB, registros com CRLF, sem BOM;
 *  - 1ª linha = nomes dos campos do Procfit (ligação automática no assistente;
 *    usar "Primeira Linha = 2" e "Mostrar cabeçalho do arquivo");
 *  - Validade dd/mm/aaaa (DMY, 4 dígitos, zeros, '/');
 *  - CURVA, PRECO_VENDA, ESTOQUE etc. NÃO vão no arquivo: o Procfit preenche.
 * A importação falha com frequência acima de ~100 itens: dividimos em partes.
 * A seleção de itens/quantidades é a MESMA da cópia para o Conector (montarListaProcfit).
 */
import { montarListaProcfit } from './procfit.js';
import { mapaElegivelParaConferencia } from './filtro-conferencia-procfit.js';
import { zipArmazenado } from './zip.js';

export const CAMPOS_PROCFIT_TXT = Object.freeze(['EAN', 'PRODUTO', 'QUEIMA_ESTOQUE_MOTIVO', 'LOTE', 'VALIDADE', 'QUANTIDADE']);
export const MOTIVO_QUEIMA_PADRAO = '4';
export const ITENS_POR_PARTE_PADRAO = 80;

const CP1252_EXTRA = new Map([
  ['€', 0x80], ['‚', 0x82], ['ƒ', 0x83], ['„', 0x84], ['…', 0x85], ['†', 0x86], ['‡', 0x87], ['ˆ', 0x88],
  ['‰', 0x89], ['Š', 0x8A], ['‹', 0x8B], ['Œ', 0x8C], ['Ž', 0x8E], ['‘', 0x91], ['’', 0x92], ['“', 0x93],
  ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97], ['˜', 0x98], ['™', 0x99], ['š', 0x9A], ['›', 0x9B],
  ['œ', 0x9C], ['ž', 0x9E], ['Ÿ', 0x9F]
]);

/** Codifica em Windows-1252; devolve null se algum caractere não existir no ANSI. */
export function codificarCp1252(texto) {
  const s = String(texto), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], c = s.charCodeAt(i);
    if (c < 0x80 || (c >= 0xA0 && c <= 0xFF)) out[i] = c;
    else if (CP1252_EXTRA.has(ch)) out[i] = CP1252_EXTRA.get(ch);
    else return null;
  }
  return out;
}

/** Último dia do 6º mês civil seguinte, inclusive (mesma regra do Conector v7.33).
 *  Ex.: 17/11/2026 → 31/05/2027. */
export function limiteValidadeQueima(hoje = new Date()) {
  const ano = hoje.getFullYear(), mes = hoje.getMonth() + 6;
  return new Date(ano, mes + 1, 0);
}

const paraData = ddmmaaaa => { const [d, m, a] = ddmmaaaa.split('/').map(Number); return new Date(a, m - 1, d); };
const fmt = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

/**
 * @param {Array} registros mesmos objetos usados na cópia para o Procfit
 * @param {{corrigido?:boolean, itensPorParte?:number, motivo?:string, hoje?:Date, filtrarSeisMeses?:boolean}} op
 */
export function prepararItensProcfitTxt(registros, { corrigido = false, motivo = MOTIVO_QUEIMA_PADRAO, hoje = new Date(), filtrarSeisMeses = true } = {}) {
  // Somente mapas de funcionários e a aba especial Estoque (mesma regra da Conferência).
  // Termolábil, Psicotrópicos e Antibióticos NUNCA entram no TXT, em nenhum botão.
  const elegiveis = (registros || []).filter(mapaElegivelParaConferencia);
  const abasEspeciais = (registros || []).length - elegiveis.length;
  // Fórmulas Especiais (formulaEspecial / formula_especial) são excluídas em montarListaProcfit.
  const base = montarListaProcfit(elegiveis, { corrigido });
  const limite = limiteValidadeQueima(hoje);
  const itens = [], foraDoPrazo = [], caracteres = [];
  for (const linha of base.texto.split('\r\n').slice(1)) {
    if (!linha) continue;
    const [codigo, ean, lote, validade, quantidade] = linha.split('\t');
    if (filtrarSeisMeses && paraData(validade) > limite) { foraDoPrazo.push({ codigo, ean, lote, validade }); continue; }
    const campos = [ean, codigo, motivo, lote, validade, quantidade];
    // Aspas quebram o qualificador de texto do assistente; caracteres fora do ANSI viram '?'.
    if (campos.some(c => c.includes('"') || codificarCp1252(c) === null)) { caracteres.push({ codigo, ean, lote }); continue; }
    itens.push(campos);
  }
  return { itens, limite: fmt(limite), ignorados: { ...base.ignorados, abasEspeciais, foraDoPrazo: foraDoPrazo.length, caracteres: caracteres.length }, foraDoPrazo, caracteres, duplicados: base.duplicados };
}

export function montarTxtProcfit(itens) {
  const texto = [CAMPOS_PROCFIT_TXT, ...itens].map(l => l.join('\t')).join('\r\n') + '\r\n';
  const bytes = codificarCp1252(texto);
  if (!bytes) throw new Error('Há caracteres que não existem no formato ANSI do Procfit.');
  return bytes;
}

/** Gera um .txt (até `itensPorParte` itens) ou um .zip com partes numeradas + índice.
 *  `arquivoUnico: true` gera UM .txt com todos os itens, sem dividir. */
export function gerarTxtProcfit(registros, { loja = '151', data = '', itensPorParte = ITENS_POR_PARTE_PADRAO, arquivoUnico = false, ...op } = {}) {
  if (!arquivoUnico && (!Number.isSafeInteger(itensPorParte) || itensPorParte < 1 || itensPorParte > 500)) throw new Error('Itens por arquivo deve ficar entre 1 e 500.');
  const prep = prepararItensProcfitTxt(registros, op);
  const total = prep.itens.length;
  if (arquivoUnico) itensPorParte = Math.max(total, 1);
  const resultado = { ...prep, total, totalPartes: 0, bytes: null, nome: '', compactado: false };
  if (!total) return resultado;
  const safe = v => String(v).replace(/[^a-zA-Z0-9_-]/g, '');
  const prefixo = `PROCFIT_QUEIMA_LOJA${safe(loja) || 'LOJA'}_${safe(data) || 'DATA'}`;
  const totalPartes = Math.ceil(total / itensPorParte), pad = n => String(n).padStart(2, '0');
  const arquivos = [], indice = ['PARTE;ITENS;TOTAL_NA_GRADE_APOS_IMPORTAR;ARQUIVO'];
  let acumulado = 0;
  for (let p = 0; p < totalPartes; p++) {
    const parte = prep.itens.slice(p * itensPorParte, (p + 1) * itensPorParte);
    acumulado += parte.length;
    const nome = `${prefixo}_PARTE_${pad(p + 1)}_DE_${pad(totalPartes)}_${parte.length}ITENS.txt`;
    arquivos.push({ nome, bytes: montarTxtProcfit(parte) });
    indice.push(`${p + 1};${parte.length};${acumulado};${nome}`);
  }
  resultado.totalPartes = totalPartes;
  if (totalPartes === 1) {
    const nome = arquivoUnico ? `${prefixo}_COMPLETO_${total}ITENS.txt` : arquivos[0].nome;
    Object.assign(resultado, { bytes: arquivos[0].bytes, nome });
  } else {
    const leia = [
      'IMPORTAR NO PROCFIT — UMA PARTE POR VEZ, NA ORDEM',
      'Queima de Estoque > F1-Produtos > botao direito > Importacao de dados de outra fonte',
      'Especificacoes... > carregar a especificacao salva > trocar o arquivo > Proxima ate o fim.',
      'Depois de cada parte, confira se a grade tem o total indicado no INDICE (se comecou vazia).',
      'Se uma parte der erro, NAO reimporte sem conferir a grade, para nao duplicar.'
    ].join('\r\n') + '\r\n';
    arquivos.push({ nome: 'INDICE_DAS_PARTES.csv', bytes: new TextEncoder().encode('﻿' + indice.join('\r\n') + '\r\n') });
    arquivos.push({ nome: 'LEIA-ME.txt', bytes: codificarCp1252(leia) });
    Object.assign(resultado, { bytes: zipArmazenado(arquivos), nome: `${prefixo}_${totalPartes}_PARTES.zip`, compactado: true });
  }
  return resultado;
}
