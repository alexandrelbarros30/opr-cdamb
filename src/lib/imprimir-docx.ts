import brasao from "@/assets/brasao-rj.png.asset.json";
import assinaturaAlexandre from "@/assets/assinatura-alexandre.png.asset.json";
import assinaturaRafael from "@/assets/assinatura-rafael.png.asset.json";

/** Assinaturas por RG do operador (só dígitos), com tamanho e posição ajustados ao traço. */
const ASSINATURAS: Record<string, { url: string; altura: string; deslocamento: string }> = {
  "88876": { url: assinaturaAlexandre.url, altura: "2.6cm", deslocamento: "-62%" },
  "93410": { url: assinaturaRafael.url, altura: "1.5cm", deslocamento: "-55%" },
};
import { preencherModelo, type DadosTermo, type OperadorTermo } from "./termo-municao";

// Mesma diagramação do modelo Word (Times 12pt, recuos de 1531 twips ≈ 2,7cm, espaçamentos em pt).
const MODELO_HTML = `
<p class="c" style="margin-bottom:2pt"><img src="${brasao.url}" alt="Brasão do Estado do Rio de Janeiro"></p>
<p class="c">Governo do Estado do Rio de Janeiro</p>
<p class="c">Secretaria de Estado de Polícia Militar</p>
<p class="c">Centro de Distribuição e Acautelamento de Material Bélico</p>
<p class="c">&nbsp;</p>
<p class="c t" style="margin:12pt 0 14pt">TERMO DE ENTREGA DE MUNIÇÃO ACAUTELADA</p>
<p class="c" style="margin:12pt 0 14pt">&nbsp;</p>
<p class="j" style="margin-bottom:8pt">Eu,<b>&nbsp;&nbsp;{{NOME}}, {{POSTO}} RG</b> <b>{{RG}}</b>, lotado no (a) <b>{{LOTACAO}}</b>, declaro ter ciência do art. 21, §3º da Resolução SEPM nº 6.021, de 27 de junho de 2024, bem como que as munições serão conferidas quanto ao seu lote em momento posterior e, ratifico que todas as <b>{{QTD_ANTIGA}} </b>munições são do lote <b>{{LOTE_ANTIGO}}.</b></p>
<p class="j" style="margin-bottom:24pt">Diante do exposto, declaro para os devidos fins estar ciente das sanções previstas e que atendo as condições previstas nos artigos 3º e 4º da supracitada Resolução para manutenção da presente cautela, em razão disto solicito a troca da munição de cautela conforme previsto na publicação do BOL PM nº 161 de 25/11/2026, paginas 196/197, sendo entregue a mim neste momento <b>{{QTD_NOVA}}</b> munições novas do lote <b>{{LOTE_NOVO}}</b>.</p>
<p style="text-align:right;margin-bottom:12pt">{{LOCAL_DATA}}</p>
<p class="r" style="margin-bottom:6pt">Respeitosamente,</p>
<p class="r" style="margin-bottom:6pt">&nbsp;</p>
<p class="r" style="margin-bottom:6pt">&nbsp;</p>
<p class="c">&nbsp;</p>
<p class="c">{{NOME_ASSINATURA}} – {{POSTO_ASSINATURA}}</p>
<p class="c">RG {{RG}}</p>
<p class="c" style="margin-bottom:18pt">Detentor da cautela</p>
<p class="c" style="margin-bottom:18pt">&nbsp;</p>
<p class="r" style="margin-bottom:22pt">Homologado por,</p>
<p class="r" style="margin-bottom:22pt">&nbsp;</p>
{{ASSINATURA}}<p class="c">{{OP_NOME}} – {{OP_POSTO}}</p>
<p class="c">RG {{OP_RG}}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;ID {{OP_ID}}</p>
<p class="c">{{OP_FUNCAO}}</p>`;

/** HTML de impressão do termo, fiel ao layout do Word. */
export function htmlTermo(d: DadosTermo, op?: OperadorTermo, emissao: Date = new Date()): string {
  const assinatura = op ? ASSINATURAS[op.rg.replace(/\D/g, "")] : undefined;
  const ass = assinatura
    ? `<div class="ass"><img src="${assinatura.url}" alt="Assinatura do operador" style="height:${assinatura.altura};transform:translateX(${assinatura.deslocamento})"></div>`
    : "";
  return preencherModelo(MODELO_HTML.replace("{{ASSINATURA}}", ass), d, op, emissao);
}

/** Abre a caixa de impressão do navegador com o termo diagramado como no Word. */
export async function imprimirTermo(d: DadosTermo, op: OperadorTermo | undefined, titulo: string, emissao: Date = new Date()) {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><base href="${location.origin}/"><title>${titulo}</title><style>
@page{size:A4;margin:0}
body{margin:0}.via{box-sizing:border-box;padding:2.5cm 3cm 2cm 3cm;font-family:"Times New Roman",Times,serif;font-size:12pt;line-height:1.15;color:#000}
p{margin:0}.c{text-align:center}.j{text-align:justify;text-indent:2.7cm}.r{text-align:left;padding-left:2.7cm}
.t{font-weight:bold;font-size:14pt}img{width:62pt;height:73pt}.ass{position:relative;height:0}.ass img{position:absolute;left:50%;bottom:-6pt;transform:translateX(-62%);width:auto;height:2.6cm}
.via+.via{break-before:page;page-break-before:always}
</style></head><body><div class="via">${htmlTermo(d, op, emissao)}</div><div class="via">${htmlTermo(d, op, emissao)}</div></body></html>`);
  doc.close();
  await Promise.all(Array.from(doc.images).map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
  iframe.contentWindow!.focus();
  iframe.contentWindow!.print();
  window.setTimeout(() => iframe.remove(), 60_000);
}
