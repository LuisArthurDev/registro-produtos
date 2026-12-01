// Gera um .XLS (BIFF8 dentro de OLE/CFB) SINTÉTICO para testes — nada de dados reais.
// Baseado no gerador de XLS que o projeto usou até a V91 (conferencia-xls.js).
const FREE = 0xFFFFFFFF, END = 0xFFFFFFFE, FAT = 0xFFFFFFFD, SETOR = 512;

class Bin {
  constructor() { this.b = []; }
  u8(n) { this.b.push(n & 255); return this; }
  u16(n) { return this.u8(n).u8(n >> 8); }
  u32(n) { return this.u16(n & 0xffff).u16(n >>> 16); }
  f64(n) { const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, n, true); for (let i = 0; i < 8; i++) this.u8(v.getUint8(i)); return this; }
  bytes(a) { for (const x of a) this.u8(x); return this; }
  out() { return Uint8Array.from(this.b); }
}
const reg = (id, dados) => new Bin().u16(id).u16(dados.length).bytes(dados).out();
const bof = tipo => reg(0x0809, new Bin().u16(0x0600).u16(tipo).u16(0x0DBB).u16(0x07CC).u32(0x41).u32(6).out());
const texto = s => { const b = new Bin().u16(s.length).u8(0); for (const c of s) b.u8(c.charCodeAt(0)); return b.out(); };

function cfb(stream) {
  const real = Math.max(4096, stream.length), qLivro = Math.ceil(real / SETOR), qFat = 1;
  const primeiroDir = qLivro, primeiroFat = primeiroDir + 1, total = qLivro + 1 + qFat;
  const r = new Uint8Array((total + 1) * SETOR), v = new DataView(r.buffer);
  r.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], 0);
  v.setUint16(24, 0x3e, true); v.setUint16(26, 3, true); v.setUint16(28, 0xfffe, true); v.setUint16(30, 9, true); v.setUint16(32, 6, true);
  v.setUint32(44, qFat, true); v.setUint32(48, primeiroDir, true); v.setUint32(56, 4096, true); v.setUint32(60, END, true); v.setUint32(68, END, true);
  for (let i = 0; i < 109; i++) v.setUint32(76 + 4 * i, i < qFat ? primeiroFat + i : FREE, true);
  r.set(stream, SETOR);
  const ent = (nome, tipo, inicio, tam, filho = FREE) => { const b = new Uint8Array(128), d = new DataView(b.buffer);
    for (let i = 0; i < nome.length; i++) d.setUint16(i * 2, nome.charCodeAt(i), true);
    d.setUint16(64, (nome.length + 1) * 2, true); b[66] = tipo; b[67] = 1; d.setUint32(68, FREE, true); d.setUint32(72, FREE, true);
    d.setUint32(76, filho >>> 0, true); d.setUint32(116, inicio >>> 0, true); d.setUint32(120, tam >>> 0, true); return b; };
  r.set(ent('Root Entry', 5, END, 0, 1), (primeiroDir + 1) * SETOR);
  r.set(ent('Workbook', 2, 0, real), (primeiroDir + 1) * SETOR + 128);
  const fat = new Uint32Array(128).fill(FREE);
  for (let i = 0; i < qLivro; i++) fat[i] = i === qLivro - 1 ? END : i + 1;
  fat[primeiroDir] = END; fat[primeiroFat] = FAT;
  for (let i = 0; i < 128; i++) v.setUint32((primeiroFat + 1) * SETOR + i * 4, fat[i], true);
  return r;
}

/** linhas: array de arrays com string ou number (strings vão para a SST; números como NUMBER). */
export function gerarXls(linhas) {
  const textos = [], idx = new Map();
  for (const l of linhas) for (const c of l) if (typeof c === 'string' && !idx.has(c)) { idx.set(c, textos.length); textos.push(c); }
  const sst = new Bin().u32(textos.length).u32(textos.length); for (const s of textos) sst.bytes(texto(s));
  const nome = 'Plan1', bs = off => reg(0x85, new Bin().u32(off).u8(0).u8(0).u8(nome.length).u8(0).bytes([...nome].map(c => c.charCodeAt(0))).out());
  const globais = [bof(5), bs(0), reg(0xFC, sst.out()), reg(0x0A, [])];
  const offAba = globais.reduce((s, x) => s + x.length, 0); globais[1] = bs(offAba);
  const aba = [bof(0x10)];
  linhas.forEach((l, row) => l.forEach((c, col) => {
    if (c === '' || c === null || c === undefined) return;
    aba.push(typeof c === 'number' ? reg(0x203, new Bin().u16(row).u16(col).u16(0).f64(c).out()) : reg(0xFD, new Bin().u16(row).u16(col).u16(0).u32(idx.get(c)).out()));
  }));
  aba.push(reg(0x0A, []));
  const fluxo = new Bin(); for (const x of [...globais, ...aba]) fluxo.bytes(x);
  return cfb(fluxo.out());
}
