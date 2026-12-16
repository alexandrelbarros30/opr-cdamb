import { z } from "zod";

export const dadosTrocaSchema = z.object({
  nome: z.string().trim().min(1).max(200), posto: z.string().trim().min(1).max(80),
  rg: z.string().transform((s) => s.replace(/\D/g, "")).pipe(z.string().min(1).max(12)),
  lotacao: z.string().trim().min(1).max(120),
  loteAntigo: z.string().trim().min(1).max(80), loteNovo: z.string().trim().min(1).max(80),
  quantidadeAntiga: z.number().int().min(1).max(999), quantidadeNova: z.number().int().min(1).max(999),
});
export type DadosTroca = z.infer<typeof dadosTrocaSchema>;
export function identidadeTroca(d: DadosTroca, dia: string) {
  const v = dadosTrocaSchema.parse(d);
  return JSON.stringify([dia, v.rg, v.nome.toUpperCase(), v.posto.toUpperCase(), v.lotacao.toUpperCase(), v.loteAntigo.toUpperCase(), v.quantidadeAntiga, v.loteNovo.toUpperCase(), v.quantidadeNova]);
}
export type LinhaRelatorio = {
  id: string; data: string; operador_id: string; operador: string; operador_rg: string;
  rg: string; nome: string; posto: string; lotacao: string;
  lote_antigo: string | null; quantidade_antiga: number | null;
  lote_novo: string | null; quantidade_nova: number | null;
  fonte: string; situacao: string; automacao: string; detalhe: string;
};
export type ResumoMunicao = {
  total: number; termos: number; militares: number; entregues: number; devolvidas: number | null; evidencias: number;
  primeiro: string | null; ultimo: string | null;
  meses: { mes: string; total: number }[];
  operadores: { operador_id: string; operador: string; operador_rg: string; termos: number; militares: number; entregues: number; devolvidas: number | null }[];
  opcoes: { operador_id: string; operador: string }[];
};
export const filtrosMunicaoSchema = z.object({
  de: z.string().default(""), ate: z.string().default(""), q: z.string().trim().max(200).default("").transform((q) => /^[\d.\s-]+$/.test(q) ? q.replace(/\D/g, "") : q.replace(/[\\%_",()]/g, " ").trim()),
  operador: z.string().default(""), fonte: z.enum(["", "termo", "historico", "monitor", "importacao"]).default(""),
  pagina: z.number().int().min(1).default(1),
  exportar: z.boolean().default(false),
}).superRefine((v, ctx) => {
  for (const k of ["de", "ate"] as const) {
    if (v[k] && (!/^\d{4}-\d{2}-\d{2}$/.test(v[k]) || Number.isNaN(Date.parse(`${v[k]}T00:00:00Z`)))) ctx.addIssue({ code: "custom", path: [k], message: "Data inválida." });
  }
  if (v.de && v.ate && v.de > v.ate) ctx.addIssue({ code: "custom", message: "A data inicial deve preceder a final." });
  if (v.operador && !z.string().uuid().safeParse(v.operador).success) ctx.addIssue({ code: "custom", message: "Operador inválido." });
});
export type FiltrosMunicao = z.infer<typeof filtrosMunicaoSchema>;
export function limitesPeriodo(de: string, ate: string) {
  return { de: de ? `${de}T00:00:00-03:00` : null, ate: ate ? new Date(Date.parse(`${ate}T00:00:00-03:00`) + 86400000).toISOString() : null };
}
export const dataRelatorio = (d: string, fonte?: string) => fonte === "importacao" ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
export const quantidadeRelatorio = (qtd: number | null) => qtd === null ? "" : qtd.toLocaleString("pt-BR");
export const fonteRelatorio = (fonte: string) => fonte === "importacao" ? "Lista retroativa" : fonte === "monitor" ? "Monitoramento" : fonte === "historico" ? "Histórico" : "Termo";
export const materialRelatorio = (lote: string | null, qtd: number | null) => lote || qtd !== null ? `${lote || "Lote não registrado"} · ${qtd === null ? "quantidade não registrada" : `${qtd} un.`}` : "";
export const criteriosRelatorio = "Totais de troca incluem termos gerados no SiGA e trocas da lista retroativa fornecida pelo administrador, identificadas separadamente. A lista conserva as datas originais, sem horário, e usa o operador indicado pelo administrador. Devoluções não informadas ficam em branco; os totais de devolução somam somente quantidades conhecidas. Esses registros não comprovam impressão física ou entrega presencial. Consultas, cadastros e impressões anteriores são evidências separadas e podem se repetir entre execuções. No monitoramento, a data é a última atualização do quadro disponível; quadros substituídos não são reconstruídos. Reimpressões idênticas no mesmo dia não somam novos termos. O período coberto começa no primeiro registro disponível, não necessariamente no primeiro dia de operação.";