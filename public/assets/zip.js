/** ZIP sem compressão e sem dependências (método "stored"). Nomes em UTF-8. */
const encode = value => new TextEncoder().encode(value);
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** @param {{nome:string,bytes:Uint8Array}[]} arquivos */
export function zipArmazenado(arquivos) {
  const partes = [], central = [];
  let cursor = 0;
  const push = data => { partes.push(data); cursor += data.byteLength; };
  const mk = length => { const b = new Uint8Array(length); return { b, v: new DataView(b.buffer) }; };
  for (const { nome, bytes } of arquivos) {
    const filename = encode(nome);
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const checksum = crc32(data), offset = cursor;
    const loc = mk(30 + filename.length);
    loc.v.setUint32(0, 0x04034b50, true);
    loc.v.setUint16(4, 20, true);
    loc.v.setUint16(6, 0x0800, true);
    loc.v.setUint16(8, 0, true);
    loc.v.setUint32(14, checksum, true);
    loc.v.setUint32(18, data.length, true);
    loc.v.setUint32(22, data.length, true);
    loc.v.setUint16(26, filename.length, true);
    loc.b.set(filename, 30);
    push(loc.b); push(data);
    const dir = mk(46 + filename.length);
    dir.v.setUint32(0, 0x02014b50, true);
    dir.v.setUint16(4, 20, true); dir.v.setUint16(6, 20, true);
    dir.v.setUint16(8, 0x0800, true);
    dir.v.setUint32(16, checksum, true);
    dir.v.setUint32(20, data.length, true);
    dir.v.setUint32(24, data.length, true);
    dir.v.setUint16(28, filename.length, true);
    dir.v.setUint32(42, offset, true);
    dir.b.set(filename, 46);
    central.push(dir.b);
  }
  const centralOffset = cursor;
  for (const item of central) push(item);
  const centralSize = cursor - centralOffset;
  const end = mk(22);
  end.v.setUint32(0, 0x06054b50, true);
  end.v.setUint16(8, arquivos.length, true);
  end.v.setUint16(10, arquivos.length, true);
  end.v.setUint32(12, centralSize, true);
  end.v.setUint32(16, centralOffset, true);
  push(end.b);
  if (cursor >= 0xFFFFFFFF || arquivos.length > 65535) throw new Error('Limite técnico do ZIP excedido. Aplique filtros menores.');
  const out = new Uint8Array(cursor); let pos = 0;
  for (const item of partes) { out.set(item, pos); pos += item.byteLength; }
  return out;
}
