/**
 * Histórico de conferências e execuções das automações.
 *
 * Cada execução de automação e cada conferência de lista grava um registro
 * com data/hora, contadores e o resultado de cada item, consultável depois.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { detalheHistoricoSchema, type DetalheHistorico } from "@/lib/historico-detalhes";

const entrada = z.object({
  registroId: z.string().uuid().optional(),
  tipo: z.enum(["execucao", "conferencia"]),
  automacao: z.string().trim().min(1).max(120),
  resumo: z.string().max(500).default(""),
  total: z.number().int().min(0).default(0),
  acertos: z.number().int().min(0).default(0),
  erros: z.number().int().min(0).default(0),
  detalhes: z.array(detalheHistoricoSchema).default([]),
});

export type EntradaHistorico = z.infer<typeof entrada>;
export type LinhaHistorico = {
  id: string;
  criado_em: string;
  tipo: string;
  automacao: string;
  usuario: string;
  total: number;
  acertos: number;
  erros: number;
  resumo: string;
  detalhes: DetalheHistorico[];
};

/** Grava um registro do histórico com o usuário logado. */
export const registrarHistorico = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((dados: EntradaHistorico) => entrada.parse(dados))
  .handler(async ({ data, context }) => {
    const { data: usuario } = await context.supabase.auth.getUser();
    const nome = usuario?.user?.email ?? context.userId ?? "";
    const { error } = await context.supabase.from("historico_automacoes").upsert({
      ...(data.registroId ? { id: data.registroId } : {}),
      created_by: context.userId,
      tipo: data.tipo,
      automacao: data.automacao,
      usuario: nome,
      total: data.total,
      acertos: data.acertos,
      erros: data.erros,
      resumo: data.resumo,
      detalhes: data.detalhes,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const consulta = z.object({
  tipo: z.string().max(20).default(""),
  automacao: z.string().max(120).default(""),
  de: z.string().max(10).default(""),
  ate: z.string().max(10).default(""),
  limite: z.number().int().min(1).max(2000).default(500),
});

/** Busca os registros do histórico, do mais recente para o mais antigo. */
export const listarHistorico = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((dados: z.infer<typeof consulta>) => consulta.parse(dados))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw new Error("Acesso restrito ao administrador.");
    let q = context.supabase
      .from("historico_automacoes")
      .select("id, criado_em, tipo, automacao, usuario, total, acertos, erros, resumo, detalhes")
      .order("criado_em", { ascending: false })
      .limit(data.limite);
    if (data.tipo) q = q.eq("tipo", data.tipo);
    if (data.automacao) q = q.ilike("automacao", `%${data.automacao}%`);
    if (data.de) q = q.gte("criado_em", `${data.de}T00:00:00`);
    if (data.ate) q = q.lte("criado_em", `${data.ate}T23:59:59`);
    const { data: linhas, error } = await q;
    if (error) throw new Error(error.message);
    return (linhas ?? []) as unknown as LinhaHistorico[];
  });
