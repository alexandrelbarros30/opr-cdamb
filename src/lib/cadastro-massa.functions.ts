import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const s = z.string().max(120);
const guiaSchema = z.object({
  rg: z.string().regex(/^\d{3,8}$/), nome: s, gh: s, opm: s, data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observacoes: z.string().max(500),
  armas: z.array(z.object({ numero: s.min(1), modelo: s, calibre: s })).max(10),
  coletes: z.array(z.object({ numero: s.min(1), tamanho: s })).max(10),
  municoes: z.array(z.object({ lote: s.min(1), calibre: s, quantidade: z.number().int().min(1).max(5000) })).max(10),
});

async function exigirAcesso(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Acesso restrito ao usuário autorizado (RG 88876).");
}

export const verificarAcessoMassa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    return { autorizado: !!data };
  });

/** Grava as guias: policial, materiais e cautelas; nunca duplica cautela ativa do mesmo item. */
export const cadastrarGuiasMassa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ guias: z.array(guiaSchema).min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await exigirAcesso(supabase, userId);
    const resultados: { rg: string; ok: boolean; detalhe: string }[] = [];
    const add = (y: Date, anos: number) => { const d = new Date(y); d.setFullYear(d.getFullYear() + anos); return d.toISOString().slice(0, 10); };

    for (const g of data.guias) {
      try {
        const { data: pol, error } = await supabase.from("policiais")
          .upsert({ rg: g.rg, nome: g.nome || g.rg, gh: g.gh, opm: g.opm }, { onConflict: "rg" }).select("id").single();
        if (error || !pol) throw new Error(error?.message ?? "Policial não gravado.");
        const { data: ativas } = await supabase.from("cautelas").select("arma_id, colete_id, lote_id").eq("policial_id", pol.id).eq("status", "ATIVA");
        const dia = new Date(`${g.data}T12:00:00`);
        const feitos: string[] = []; const pulados: string[] = [];
        const numero = async () => { const { data: n } = await supabase.rpc("proximo_numero_cautela"); if (!n) throw new Error("Sem número de cautela."); return n as string; };
        const base = { policial_id: pol.id, data_cautela: g.data, observacoes: g.observacoes, created_by: userId };

        for (const a of g.armas) {
          const { data: arma, error: e } = await supabase.from("armas").upsert({ numero: a.numero, tipo: a.modelo || "ARMA", calibre: a.calibre || "-", situacao: "CAUTELADA" }, { onConflict: "numero" }).select("id").single();
          if (e || !arma) throw new Error(e?.message);
          if (ativas?.some((c) => c.arma_id === arma.id)) { pulados.push(`arma ${a.numero}`); continue; }
          const { error: ce } = await supabase.from("cautelas").insert({ ...base, numero: await numero(), tipo: "ARMA", validade: add(dia, 3), arma_id: arma.id });
          if (ce) throw new Error(ce.message); feitos.push(`arma ${a.numero}`);
        }
        for (const c of g.coletes) {
          const { data: col, error: e } = await supabase.from("coletes").upsert({ numero: c.numero, situacao: "CAUTELADO" }, { onConflict: "numero" }).select("id").single();
          if (e || !col) throw new Error(e?.message);
          if (ativas?.some((x) => x.colete_id === col.id)) { pulados.push(`colete ${c.numero}`); continue; }
          const { error: ce } = await supabase.from("cautelas").insert({ ...base, numero: await numero(), tipo: "COLETE", validade: add(dia, 3), colete_id: col.id });
          if (ce) throw new Error(ce.message); feitos.push(`colete ${c.numero}`);
        }
        for (const m of g.municoes) {
          let { data: lote } = await supabase.from("lotes_municao").select("id").eq("lote", m.lote).maybeSingle();
          if (!lote) { const r = await supabase.from("lotes_municao").insert({ lote: m.lote, calibre: m.calibre || "-" }).select("id").single(); if (r.error) throw new Error(r.error.message); lote = r.data; }
          if (ativas?.some((x) => x.lote_id === lote!.id)) { pulados.push(`munição ${m.lote}`); continue; }
          const { error: ce } = await supabase.from("cautelas").insert({ ...base, numero: await numero(), tipo: "MUNICAO", validade: add(dia, 1), lote_id: lote!.id, quantidade: m.quantidade });
          if (ce) throw new Error(ce.message); feitos.push(`${m.quantidade} mun. ${m.lote}`);
        }
        resultados.push({ rg: g.rg, ok: true, detalhe: [feitos.length ? `Cadastrado: ${feitos.join(", ")}` : "", pulados.length ? `Já existia: ${pulados.join(", ")}` : ""].filter(Boolean).join(" · ") || "Sem itens." });
      } catch (e) {
        resultados.push({ rg: g.rg, ok: false, detalhe: e instanceof Error ? e.message : "Falha." });
      }
    }
    return resultados;
  });
