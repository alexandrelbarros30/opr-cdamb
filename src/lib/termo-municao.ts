import JSZip from "jszip";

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

/** Gera o .docx a partir do modelo original (brasão, fonte e parágrafos preservados). */
export async function gerarTermoMunicao(d: DadosTermo, op?: OperadorTermo): Promise<Blob> {
  const resp = await fetch("/modelos/termo-municao.docx");
  if (!resp.ok) throw new Error("Modelo do termo não encontrado.");
  const zip = await JSZip.loadAsync(await resp.arrayBuffer());
  const doc = await zip.file("word/document.xml")!.async("string");
  zip.file("word/document.xml", preencherModelo(doc, d, op));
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
