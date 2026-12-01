/* V96 — Leitor de planilha .XLS (Excel 97–2003: BIFF8 dentro de OLE/CFB) → linhas e colunas da 1ª aba.
 * Totalmente local, sem bibliotecas. Diferente do leitor antigo (queima-xls.js), trata textos que atravessam
 * registros CONTINUE — comum em relatórios grandes do Procfit — além de LABEL em BIFF5/BIFF8 e resultados de fórmula.
 * Retorna [{linha: número da linha (1 = primeira), colunas: [valores]}], mesmo formato do leitor de XLSX.
 */
export const ASSINATURA_XLS = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export const ehXls = bytes => bytes?.length >= 8 && ASSINATURA_XLS.every((v, i) => bytes[i] === v);

const leitor = b => { const t = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { u8: o => t.getUint8(o), u16: o => t.getUint16(o, true), u32: o => t.getUint32(o, true), f64: o => t.getFloat64(o, true) }; };
const FIM = 0xfffffffa;

/** Extrai o fluxo "Workbook" (ou "Book") do contêiner OLE/CFB. */
function fluxoWorkbook(bytes) {
  if (!ehXls(bytes)) throw Error('O arquivo não é um XLS (Excel 97–2003) válido.');
  if (bytes.length > 16 * 1024 * 1024) throw Error('Planilha XLS maior que 16 MB.');
  const r = leitor(bytes), tam = 2 ** r.u16(30);
  if (tam !== 512 && tam !== 4096) throw Error('Formato OLE da planilha não suportado.');
  const setor = id => { const at = (id + 1) * tam; if (at >= bytes.length) throw Error('Setor XLS inválido.'); return bytes.subarray(at, Math.min(at + tam, bytes.length)); };
  // Setores da FAT: 109 no cabeçalho + cadeia DIFAT para arquivos grandes.
  const idsFat = [], qtFat = r.u32(44);
  for (let i = 0; i < 109 && idsFat.length < qtFat; i++) { const n = r.u32(76 + 4 * i); if (n < FIM) idsFat.push(n); }
  let difat = r.u32(68), guarda = 0;
  while (difat < FIM && idsFat.length < qtFat) {
    if (++guarda > 10000) throw Error('DIFAT XLS inválida.');
    const s = leitor(setor(difat)), por = tam / 4 - 1;
    for (let i = 0; i < por && idsFat.length < qtFat; i++) { const n = s.u32(i * 4); if (n < FIM) idsFat.push(n); }
    difat = s.u32(por * 4);
  }
  const fat = [];
  for (const id of idsFat) { const s = leitor(setor(id)); for (let i = 0; i < tam / 4; i++) fat.push(s.u32(i * 4)); }
  const cadeia = (primeiro, limite) => {
    const partes = [], vistos = new Set(); let id = primeiro, total = 0;
    while (id < FIM && total < limite) {
      if (vistos.has(id) || id >= fat.length) throw Error('Cadeia de setores XLS inválida.');
      vistos.add(id); const s = setor(id); partes.push(s); total += s.length; id = fat[id];
    }
    const out = new Uint8Array(Math.min(total, limite)); let i = 0;
    for (const p of partes) { if (i >= out.length) break; out.set(p.subarray(0, out.length - i), i); i += p.length; }
    return out;
  };
  const dir = cadeia(r.u32(48), 4 * 1024 * 1024);
  for (let i = 0; i + 128 <= dir.length; i += 128) {
    const e = leitor(dir.subarray(i, i + 128)), n = e.u16(64);
    if (n < 2 || n > 64) continue;
    const nome = String.fromCharCode(...Array.from({ length: n / 2 - 1 }, (_, k) => e.u16(k * 2)));
    if (nome === 'Workbook' || nome === 'Book') {
      const tamanho = e.u32(120);
      if (tamanho < 4096) throw Error('Planilha XLS pequena demais para este leitor (fluxo em mini-setores).');
      return cadeia(e.u32(116), tamanho);
    }
  }
  throw Error('Fluxo Workbook não encontrado no XLS.');
}

/** Tabela de textos (SST) lida corretamente mesmo quando um texto continua no registro CONTINUE seguinte. */
export function lerSST(segmentos) {
  let seg = 0, pos = 0;
  const atual = () => segmentos[seg];
  const proximo = () => { seg++; pos = 0; if (seg >= segmentos.length) throw Error('Tabela de textos XLS incompleta.'); };
  const byte = () => { while (pos >= atual().length) proximo(); return atual()[pos++]; };
  const u16 = () => byte() | (byte() << 8);
  const u32 = () => (u16() | (u16() << 16)) >>> 0;
  const pular = n => { while (n > 0) { while (pos >= atual().length) proximo(); const k = Math.min(n, atual().length - pos); pos += k; n -= k; } };
  pular(4); const unicos = u32();
  if (unicos > 500000) throw Error('Quantidade de textos XLS excessiva.');
  const textos = new Array(unicos);
  for (let i = 0; i < unicos; i++) {
    const cch = u16(), flag = byte(); let alto = flag & 1;
    const runs = flag & 8 ? u16() : 0, ext = flag & 4 ? u32() : 0;
    let s = '', falta = cch;
    while (falta > 0) {
      if (pos >= atual().length) { proximo(); alto = atual()[pos++] & 1; } // texto continua: novo byte de opções
      const cabe = Math.floor((atual().length - pos) / (alto ? 2 : 1)), n = Math.min(falta, cabe);
      if (n <= 0) { proximo(); alto = atual()[pos++] & 1; continue; }
      for (let j = 0; j < n; j++) { s += String.fromCharCode(alto ? atual()[pos] | (atual()[pos + 1] << 8) : atual()[pos]); pos += alto ? 2 : 1; }
      falta -= n;
    }
    pular(runs * 4 + ext);
    textos[i] = s;
  }
  return textos;
}

function rk(x) {
  let n;
  if (x & 2) n = x >> 2;
  else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, (x & 0xfffffffc) >>> 0, true); n = b.getFloat64(0, true); }
  return x & 1 ? n / 100 : n;
}
const textoLabel = (bytes, at, fim) => {
  const v = leitor(bytes.subarray(at, fim)), len = v.u16(0);
  if (fim - at === 2 + len) return new TextDecoder('windows-1252').decode(bytes.subarray(at + 2, fim)); // BIFF5
  const alto = v.u8(2) & 1, ini = at + 3;
  let s = ''; for (let j = 0; j < len; j++) s += String.fromCharCode(alto ? bytes[ini + 2 * j] | (bytes[ini + 2 * j + 1] << 8) : bytes[ini + j]);
  return s;
};

/** Lê a 1ª aba do .xls e devolve as linhas com as colunas (índice 0 = coluna A). */
export function lerLinhasXls(entrada, { maxLinhas = 100000, maxColunas = 300 } = {}) {
  const a = fluxoWorkbook(entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada)), v = leitor(a), regs = [];
  for (let at = 0; at + 4 <= a.length;) {
    const id = v.u16(at), len = v.u16(at + 2);
    if (at + 4 + len > a.length) break;
    regs.push({ id, at: at + 4, len }); at += 4 + len;
  }
  const aba = regs.find(x => x.id === 0x85);
  if (!aba) throw Error('Aba da planilha XLS não encontrada.');
  const inicioAba = v.u32(aba.at), iSst = regs.findIndex(x => x.id === 0xfc);
  let textos = [];
  if (iSst >= 0) { // SST + registros CONTINUE imediatamente seguintes
    const segs = [regs[iSst]]; for (let i = iSst + 1; regs[i]?.id === 0x3c; i++) segs.push(regs[i]);
    textos = lerSST(segs.map(x => a.subarray(x.at, x.at + x.len)));
  }
  const linhas = new Map();
  const por = (row, col, valor) => {
    if (row >= maxLinhas || col >= maxColunas) return;
    if (!linhas.has(row)) linhas.set(row, []);
    linhas.get(row)[col] = valor;
  };
  let formulaPendente = null;
  for (const r of regs) {
    if (r.at <= inicioAba) continue;
    const d = leitor(a.subarray(r.at, r.at + r.len));
    if (r.id === 0x0a) break; // fim da 1ª aba
    if (r.id === 0xfd) por(d.u16(0), d.u16(2), textos[d.u32(6)] ?? '');
    else if (r.id === 0x203) por(d.u16(0), d.u16(2), d.f64(6));
    else if (r.id === 0x27e) por(d.u16(0), d.u16(2), rk(d.u32(6)));
    else if (r.id === 0xbd) { const row = d.u16(0), ini = d.u16(2), fim = d.u16(r.len - 2); for (let c = ini; c <= fim && c - ini < 500; c++) por(row, c, rk(d.u32(4 + 6 * (c - ini) + 2))); }
    else if (r.id === 0x204) por(d.u16(0), d.u16(2), textoLabel(a, r.at + 6, r.at + r.len));
    else if (r.id === 0x06) { // FORMULA: número em cache, ou texto no registro STRING seguinte
      const row = d.u16(0), col = d.u16(2);
      if (d.u16(12) !== 0xffff) por(row, col, d.f64(6)); else if (d.u8(6) === 0) formulaPendente = { row, col };
    } else if (r.id === 0x207 && formulaPendente) { por(formulaPendente.row, formulaPendente.col, textoLabel(a, r.at, r.at + r.len)); formulaPendente = null; }
  }
  return [...linhas.entries()].sort((x, y) => x[0] - y[0]).map(([row, colunas]) => ({ linha: row + 1, colunas: Array.from(colunas, x => x ?? '') }));
}
