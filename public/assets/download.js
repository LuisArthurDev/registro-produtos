/** Download de arquivo gerado no navegador (TXT, ZIP, CSV...). */
export function baixarArquivoBinario(bytes, nome, doc = globalThis.document) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = doc.createElement('a'); a.href = url; a.download = nome; doc.body.append(a);
  try { a.click(); } finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
}
