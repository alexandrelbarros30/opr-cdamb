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
const quantidadeEditada = z.number().int().min(0).max(999).nullable();
const loteEditado = z.string().trim().max(80).nullable().transform((v) => v || null);
export const edicaoMunicaoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome do policial.").max(200),
  rg: dadosTrocaSchema.shape.rg,
  posto: z.string().trim().max(80), lotacao: z.string().trim().max(120),
  lote_antigo: loteEditado, quantidade_antiga: quantidadeEditada,
  lote_novo: loteEditado, quantidade_nova: quantidadeEditada,
});
export type EdicaoMunicao = z.infer<typeof edicaoMunicaoSchema>;
export const registroMunicaoSchema = z.object({ id: z.string().min(1).max(300).regex(/^(termo|importacao|historico|monitor):.+$/) });
export const alterarMunicaoSchema = registroMunicaoSchema.extend({ dados: edicaoMunicaoSchema });
export function exigirAdministradorMunicao(admin: unknown, erro: unknown) {
  if (erro || admin !== true) throw new Error("Somente administradores podem alterar ou excluir registros do relatório.");
}
export function dadosEdicaoMunicao(linha: LinhaRelatorio): EdicaoMunicao {
  return { nome: linha.nome, rg: linha.rg, posto: linha.posto, lotacao: linha.lotacao,
    lote_antigo: linha.lote_antigo, quantidade_antiga: linha.quantidade_antiga,
    lote_novo: linha.lote_novo, quantidade_nova: linha.quantidade_nova };
}
export type ResumoMunicao = {
  total: number; termos: number; militares: number; entregues: number; devolvidas: number; evidencias: number;
  primeiro: string | null; ultimo: string | null;
  meses: { mes: string; total: number }[];
  operadores: { operador_id: string; operador: string; operador_rg: string; termos: number; militares: number; entregues: number; devolvidas: number }[];
  opcoes: { operador_id: string; operador: string }[];
};
export const filtrosMunicaoSchema = z.object({
  de: z.string().default(""), ate: z.string().default(""), q: z.string().trim().max(200).default("").transform((q) => /^[\d.\s-]+$/.test(q) ? q.replace(/\D/g, "") : q.replace(/[\\%_",()]/g, " ").trim()),
  operador: z.string().default(""), fonte: z.enum(["", "termo", "historico", "monitor"]).default(""),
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
export const ordemRelatorioMunicao = ["data", "id"].map((coluna) => ({ coluna, ascending: true }));
export function numerarPoliciaisMunicao<T>(linhas: readonly T[], pagina = 1, tamanhoPagina = 50) {
  return linhas.map((linha, indice) => ({ linha, posicao: (pagina - 1) * tamanhoPagina + indice + 1 }));
}
export function limitesPeriodo(de: string, ate: string) {
  return { de: de ? `${de}T00:00:00-03:00` : null, ate: ate ? new Date(Date.parse(`${ate}T00:00:00-03:00`) + 86400000).toISOString() : null };
}
export const dataRelatorio = (d: string) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
export const materialRelatorio = (lote: string | null, qtd: number | null) => lote || qtd !== null ? `${lote || "Lote não registrado"} · ${qtd === null ? "quantidade não registrada" : `${qtd} un.`}` : "Não registrado";
export const criteriosRelatorio = "Totais de troca consideram apenas termos gerados no SiGA, não a impressão física ou entrega presencial. Consultas, cadastros e impressões anteriores são evidências separadas e podem se repetir entre execuções. No monitoramento, a data é a última atualização do quadro disponível; quadros substituídos não são reconstruídos. Reimpressões idênticas no mesmo dia não somam novos termos. O período coberto começa no primeiro registro disponível, não necessariamente no primeiro dia de operação.";