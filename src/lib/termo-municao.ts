import JSZip from "jszip";
import assinaturaAlexandre from "@/assets/assinatura-alexandre.png.asset.json";
import assinaturaRafael from "@/assets/assinatura-rafael.png.asset.json";

export type DadosTermo = {
  nome: string;
  posto: string;
  rg: string;
  lotacao: string;
  quantidadeAntiga: number;
  loteAntigo: string;
  quantidadeNova: number;
  loteNovo: string;
};

/** Operador logado que homologa o termo (rodapé "Homologado por"). */
export type OperadorTermo = { nome: string; posto: string; rg: string; idFuncional: string; funcao: string };

const UNID = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZ = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const CEM = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

/** Escreve 0–999 por extenso (ex.: 50 → "cinquenta"). */
export function porExtenso(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999) return String(n);
  if (n < 20) return UNID[n]!;
  if (n === 100) return "cem";
  if (n < 100) return DEZ[Math.floor(n / 10)]! + (n % 10 ? ` e ${UNID[n % 10]}` : "");
  return CEM[Math.floor(n / 100)]! + (n % 100 ? ` e ${porExtenso(n % 100)}` : "");
}

function xml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Substitui os campos do modelo; nada fica com {{...}} pendente. */
export function preencherModelo(documento: string, d: DadosTermo, op?: OperadorTermo): string {
  const valores: Record<string, string> = {
    NOME: d.nome.trim().toUpperCase(),
    POSTO: d.posto.trim().toUpperCase(),
    RG: d.rg.replace(/\D/g, ""),
    LOTACAO: d.lotacao.trim().toUpperCase(),
    QTD_ANTIGA: `${d.quantidadeAntiga} (${porExtenso(d.quantidadeAntiga).toUpperCase()})`,
    LOTE_ANTIGO: d.loteAntigo.trim().toUpperCase(),
    QTD_NOVA: `${d.quantidadeNova} (${porExtenso(d.quantidadeNova)})`,
    LOTE_NOVO: d.loteNovo.trim().toUpperCase(),
    NOME_ASSINATURA: d.nome.trim().toUpperCase(),
    POSTO_ASSINATURA: d.posto.trim().toUpperCase(),
    OP_NOME: op?.nome.trim() ?? "",
    OP_POSTO: op?.posto.trim() ?? "",
    OP_RG: op?.rg.trim() ?? "",
    OP_ID: op?.idFuncional.trim() ?? "",
    OP_FUNCAO: op?.funcao.trim() || "Operador do CDAMB",
  };
  return documento.replace(/\{\{([A-Z_]+)\}\}/g, (_, k: string) => xml(valores[k] ?? ""));
}

export function camposFaltando(d: DadosTermo): string[] {
  const f: string[] = [];
  if (!d.nome.trim()) f.push("Nome");
  if (!d.posto.trim()) f.push("Posto/graduação");
  if (!d.rg.replace(/\D/g, "")) f.push("RG");
  if (!d.lotacao.trim()) f.push("Lotação");
  if (!d.loteAntigo.trim()) f.push("Lote devolvido");
  if (!d.loteNovo.trim()) f.push("Lote novo");
  if (!(d.quantidadeAntiga > 0)) f.push("Quantidade devolvida");
  if (!(d.quantidadeNova > 0)) f.push("Quantidade nova");
  return f;
}

/** Assinaturas por RG do operador (só dígitos); mesma imagem da impressão. */
const ASSINATURAS_DOCX: Record<string, { url: string; cx: number; cy: number; deslocamentoVertical: number }> = {
  "88876": { url: assinaturaAlexandre.url, cx: 465180, cy: 720000, deslocamentoVertical: -620000 },
  "93410": { url: assinaturaRafael.url, cx: 1300000, cy: 573000, deslocamentoVertical: -390000 },
};

/** Põe a assinatura numa linha própria, logo acima do nome do operador em "Homologado por". */
function inserirAssinatura(documento: string, op: OperadorTermo, medidas: { cx: number; cy: number; deslocamentoVertical: number }): string {
  const nome = xml(op.nome.trim());
  const i = documento.lastIndexOf(nome);
  if (i < 0) return documento;
  const ini = Math.max(documento.lastIndexOf("<w:p>", i), documento.lastIndexOf("<w:p ", i));
  if (ini < 0) return documento;
  const { cx, cy, deslocamentoVertical } = medidas;
  // Flutuante, sem ocupar espaço: o termo continua em uma página e o traço cai sobre o nome.
  const run = `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${deslocamentoVertical}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="901" name="Assinatura"/><wp:cNvGraphicFramePr/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="901" name="assinatura.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdAssinatura" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`;
  // Entra no começo do parágrafo do nome, logo após suas propriedades.
  const fimPPr = documento.indexOf("</w:pPr>", ini);
  const pos = fimPPr >= 0 && fimPPr < i ? fimPPr + 8 : documento.indexOf(">", ini) + 1;
  return documento.slice(0, pos) + run + documento.slice(pos);
}

/** Gera o .docx a partir do modelo original (brasão, fonte e parágrafos preservados). */
export async function gerarTermoMunicao(d: DadosTermo, op?: OperadorTermo): Promise<Blob> {
  const resp = await fetch("/modelos/termo-municao.docx");
  if (!resp.ok) throw new Error("Modelo do termo não encontrado.");
  const zip = await JSZip.loadAsync(await resp.arrayBuffer());
  const doc = await zip.file("word/document.xml")!.async("string");
  let xmlDoc = preencherModelo(doc, d, op);
  // O modelo original não declara o tamanho da folha; fixa A4 para o rodapé não criar outra página.
  if (!xmlDoc.includes("<w:sectPr")) {
    xmlDoc = xmlDoc.replace("</w:body>", '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body>');
  }
  const assinatura = op ? ASSINATURAS_DOCX[op.rg.replace(/\D/g, "")] : undefined;
  if (assinatura) {
    const img = await fetch(assinatura.url);
    if (img.ok) {
      xmlDoc = inserirAssinatura(xmlDoc, op!, assinatura);
      zip.file("word/media/assinatura.png", await img.arrayBuffer());
      const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
      zip.file("word/_rels/document.xml.rels", rels.replace("</Relationships>", '<Relationship Id="rIdAssinatura" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/assinatura.png"/></Relationships>'));
      let tipos = await zip.file("[Content_Types].xml")!.async("string");
      if (!/Extension="png"/i.test(tipos)) tipos = tipos.replace("</Types>", '<Default Extension="png" ContentType="image/png"/></Types>');
      if (!tipos.includes('PartName="/word/document.xml"')) tipos = tipos.replace("</Types>", '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      zip.file("[Content_Types].xml", tipos);
    }
  }
  zip.file("word/document.xml", xmlDoc);
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

/** Login numérico (RG) de operador vira e-mail interno; 88876 é o administrador. */
export function emailDoLogin(login: string): string {
  const l = login.trim();
  if (l === "88876") return "admin@sismatbel.com.br";
  const rg = l.replace(/\D/g, "");
  return /^[\d.\-\s]+$/.test(l) && rg ? `${rg}@operador.sismatbel.local` : l;
}
