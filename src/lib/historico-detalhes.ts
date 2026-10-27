import { z } from "zod";

export const detalheHistoricoSchema = z.object({
  id: z.string().max(200).default(""),
  ok: z.boolean().default(true),
  detalhe: z.string().max(20000).default(""),
  ordem: z.number().int().positive().optional(),
  rg: z.string().optional(), nome: z.string().optional(), sei: z.string().optional(),
  autorizacao: z.string().optional(), arma: z.string().optional(),
  carregadores: z.number().optional(), lote: z.string().optional(),
  quantidade: z.number().optional(), colete: z.string().optional(),
  status: z.enum(["Completo", "Com pendências", "Erro", "Pendente"]).optional(),
  registradoEm: z.string().optional(),
  passos: z.record(z.string()).optional(),
});
export type DetalheHistorico = z.infer<typeof detalheHistoricoSchema>;

export function resultadoMilitar(
  linha: { rg: string; nome?: string; sei?: string; autorizacao: string; arma: string; carregadores: number; lote: string; quantidade: number; colete: string },
  ordem: number, passos: Record<string, string>, detalhe: string, erro = false,
): DetalheHistorico {
  const valores = Object.values(passos);
  const pendencia = valores.some((p) => /^(erro:|nao_cadastrada|não cadastrado)/i.test(p));
  const entregou = valores.some((p) => p === "concluido" || p.startsWith("ignorado:"));
  const status = pendencia || erro ? (entregou ? "Com pendências" : "Erro") : "Completo";
  return { id: linha.rg, ...linha, ordem, passos, detalhe, ok: status === "Completo", status, registradoEm: new Date().toISOString() };
}

export function textoPasso(valor?: string) {
  if (!valor) return "Não registrado";
  if (valor === "concluido") return "Cadastrado";
  if (valor === "ignorado") return "Não solicitado";
  return valor.replace(/^ignorado:\s*/, "Já existente — ").replace(/^nao_cadastrada:\s*/, "Não cadastrado — ");
}

export function tabelaHistorico(detalhes: DetalheHistorico[]) {
  const militar = detalhes.some((d) => d.rg !== undefined);
  const cabecalho = militar
    ? ["Ordem", "SEI", "RG", "Nome", "Autorização informada", "Arma prevista", "Carregadores", "Lote previsto", "Qtd solicitada", "Colete previsto", "Status", "Resultado arma/autorização", "Resultado munição", "Resultado colete/autorização", "Data/hora registro", "Resultado / motivo"]
    : ["Ordem", "Processo/RG", "Status", "Resultado / motivo"];
  const linhas = detalhes.map((d, i) => militar
    ? [d.ordem ?? i + 1, d.sei ?? "", d.rg ?? d.id, d.nome ?? "", d.autorizacao ?? "", d.arma ?? "", d.carregadores ?? "", d.lote ?? "", d.quantidade ?? "", d.colete ?? "", d.status ?? (d.ok ? "Concluído" : "Erro"), textoPasso(d.passos?.["arma"]), textoPasso(d.passos?.["municao"]), textoPasso(d.passos?.["colete"]), d.registradoEm ? new Date(d.registradoEm).toLocaleString("pt-BR") : "", d.detalhe]
    : [d.ordem ?? i + 1, d.id, d.ok ? "Concluído" : "Erro", d.detalhe]);
  return { cabecalho, linhas };
}
const okPasso = (p?: string) => !!p && (p === "concluido" || p.startsWith("ignorado"));

/** Une todas as execuções de cadastro militar em uma linha por RG; resultado mais recente prevalece, sem perder material já cadastrado. */
export function consolidarHistorico(registros: { criado_em: string; detalhes: DetalheHistorico[] }[]): DetalheHistorico[] {
  const mapa = new Map<string, DetalheHistorico>();
  for (const r of [...registros].sort((a, b) => a.criado_em.localeCompare(b.criado_em))) {
    for (const d of r.detalhes) {
      if (!d.rg) continue;
      const ant = mapa.get(d.rg);
      const passos: Record<string, string> = { ...(ant?.passos ?? {}) };
      for (const [k, v] of Object.entries(d.passos ?? {})) if (!(okPasso(passos[k]) && !okPasso(v))) passos[k] = v;
      const vals = Object.values(passos);
      const pend = vals.some((p) => !okPasso(p) && p !== "ignorado");
      const entregou = vals.some(okPasso);
      const status = d.status === "Pendente" && !entregou ? "Pendente" : pend ? (entregou ? "Com pendências" : "Erro") : "Completo";
      mapa.set(d.rg, { ...ant, ...d, ordem: d.ordem ?? ant?.ordem, passos, status, ok: status === "Completo", registradoEm: d.registradoEm ?? r.criado_em });
    }
  }
  return [...mapa.values()].sort((a, b) => (a.ordem ?? 1e9) - (b.ordem ?? 1e9));
}
