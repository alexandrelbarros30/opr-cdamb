/** Abre a caixa de impressão do navegador com o conteúdo do .docx (brasão e negritos preservados). */
export async function imprimirDocx(blob: Blob, titulo: string) {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo}</title><style>
@page{size:A4;margin:2cm}body{font-family:Arial,sans-serif;font-size:12pt;line-height:1.5;color:#000;text-align:justify}
img{display:block;margin:0 auto 8px;max-width:90px;height:auto}p{margin:0 0 10px}table{width:100%;border-collapse:collapse}
</style></head><body>${value}</body></html>`);
  doc.close();
  await Promise.all(Array.from(doc.images).map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  iframe.contentWindow!.focus();
  iframe.contentWindow!.print();
  window.setTimeout(() => iframe.remove(), 60_000);
}
