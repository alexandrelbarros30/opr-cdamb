import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const rgSchema = z.object({ rg: z.string().trim().min(3).max(20) });

/** Busca automática do policial pelo RG + situação atual de cautelas. */
export const buscarPolicial = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rgSchema.parse(d))
  .handler(async ({ data, context }) => {
    const rg = data.rg.replace(/\D/g, "");
    const { supabase } = context;

    const { data: policial, error } = await supabase
      .from("policiais")
      .select("*")
      .eq("rg", rg)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!policial) return { encontrado: false as const, rg };

    const [{ data: cautelas }, { data: autorizacoes }] = await Promise.all([
      supabase
        .from("cautelas")
        .select("*, armas(numero, tipo, calibre), coletes(numero), lotes_municao(lote, calibre)")
        .eq("policial_id", policial.id)
        .eq("status", "ATIVA")
        .order("created_at", { ascending: false }),
      supabase
        .from("autorizacoes")
        .select("*")
        .eq("policial_rg", rg)
        .eq("utilizada", false)
        .gte("validade", new Date().toISOString().slice(0, 10)),
    ]);

    return {
      encontrado: true as const,
      policial,
      cautelas: cautelas ?? [],
      autorizacoes: autorizacoes ?? [],
    };
  });

/** Itens disponíveis para cautela (armas, lotes de munição e coletes). */
export const listarDisponiveis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [armas, lotes, coletes] = await Promise.all([
      supabase.from("armas").select("*").eq("situacao", "DISPONIVEL").order("numero"),
      supabase.from("lotes_municao").select("*").gt("quantidade_disponivel", 0).order("lote"),
      supabase.from("coletes").select("*").eq("situacao", "DISPONIVEL").order("numero"),
    ]);
    return {
      armas: armas.data ?? [],
      lotes: lotes.data ?? [],
      coletes: coletes.data ?? [],
    };
  });

/** Números do painel inicial. */
export const resumoPainel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [armas, coletes, lotes, cautelas] = await Promise.all([
      supabase.from("armas").select("tipo, situacao"),
      supabase.from("coletes").select("situacao"),
      supabase.from("lotes_municao").select("quantidade_disponivel"),
      supabase.from("cautelas").select("id").eq("status", "ATIVA"),
    ]);
    const porTipo: Record<string, number> = {};
    for (const a of armas.data ?? []) porTipo[a.tipo] = (porTipo[a.tipo] ?? 0) + 1;
    return {
      porTipo,
      armasDisponiveis: (armas.data ?? []).filter((a) => a.situacao === "DISPONIVEL").length,
      coletesDisponiveis: (coletes.data ?? []).filter((c) => c.situacao === "DISPONIVEL").length,
      municaoDisponivel: (lotes.data ?? []).reduce((s, l) => s + l.quantidade_disponivel, 0),
      cautelasAtivas: (cautelas.data ?? []).length,
    };
  });

const criarSchema = z.object({
  rg: z.string().trim().min(3),
  arma: z
    .object({
      armaId: z.string().uuid(),
      autorizacao: z.string().trim().min(3).max(40),
      qntCarregador: z.number().int().min(0).max(20),
      acessorios: z.array(z.string().max(30)).max(10),
      observacoes: z.string().max(500).default(""),
    })
    .nullable(),
  municao: z
    .object({
      loteId: z.string().uuid(),
      quantidade: z.number().int().min(1).max(5000),
    })
    .nullable(),
  colete: z
    .object({
      coleteId: z.string().uuid(),
      autorizacao: z.string().trim().min(3).max(40),
      observacoes: z.string().max(500).default(""),
    })
    .nullable(),
});

/** Cria a(s) cautela(s) com numeração, datas e validações automáticas. */
export const criarCautela = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => criarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const rg = data.rg.replace(/\D/g, "");

    const { data: policial } = await supabase
      .from("policiais")
      .select("*")
      .eq("rg", rg)
      .maybeSingle();
    if (!policial) throw new Error("Policial não encontrado para o RG informado.");
    if (!policial.condicao_avaliada)
      throw new Error("Condição do policial ainda não avaliada. Cautela bloqueada.");
    if (!data.arma && !data.municao && !data.colete)
      throw new Error("Selecione ao menos um item para cautelar.");

    const hoje = new Date();
    const dataCautela = hoje.toISOString().slice(0, 10);
    const validade3a = new Date(hoje);
    validade3a.setFullYear(validade3a.getFullYear() + 3);
    const validade1a = new Date(hoje);
    validade1a.setFullYear(validade1a.getFullYear() + 1);

    const criadas: { numero: string; tipo: string; item: string }[] = [];

    const proximoNumero = async () => {
      const { data: n, error } = await supabase.rpc("proximo_numero_cautela");
      if (error || !n) throw new Error("Não foi possível gerar o número da cautela.");
      return n as string;
    };

    if (data.arma) {
      const { data: arma } = await supabase
        .from("armas")
        .select("*")
        .eq("id", data.arma.armaId)
        .maybeSingle();
      if (!arma) throw new Error("Arma não encontrada.");
      if (arma.situacao !== "DISPONIVEL")
        throw new Error(`A arma ${arma.numero} já está cautelada.`);

      const { data: aut } = await supabase
        .from("autorizacoes")
        .select("*")
        .eq("numero", data.arma.autorizacao)
        .maybeSingle();
      if (!aut) throw new Error("Nº de autorização inexistente.");
      if (aut.policial_rg !== rg) throw new Error("A autorização pertence a outro policial.");
      if (aut.utilizada) throw new Error("Esta autorização já foi utilizada.");
      if (aut.validade < dataCautela) throw new Error("Autorização vencida.");

      const numero = await proximoNumero();
      const { error } = await supabase.from("cautelas").insert({
        numero,
        policial_id: policial.id,
        tipo: "ARMA",
        data_cautela: dataCautela,
        validade: validade3a.toISOString().slice(0, 10),
        arma_id: arma.id,
        autorizacao_numero: aut.numero,
        qnt_carregador: data.arma.qntCarregador,
        acessorios: data.arma.acessorios,
        observacoes: data.arma.observacoes,
        created_by: userId,
      });
      if (error) throw new Error(error.message);
      await supabase.from("armas").update({ situacao: "CAUTELADA" }).eq("id", arma.id);
      await supabase.from("autorizacoes").update({ utilizada: true }).eq("id", aut.id);
      criadas.push({ numero, tipo: "ARMA", item: `${arma.tipo} ${arma.numero}` });
    }

    if (data.municao) {
      const { data: lote } = await supabase
        .from("lotes_municao")
        .select("*")
        .eq("id", data.municao.loteId)
        .maybeSingle();
      if (!lote) throw new Error("Lote de munição não encontrado.");
      if (lote.quantidade_disponivel < data.municao.quantidade)
        throw new Error(
          `Estoque insuficiente no lote ${lote.lote} (disponível: ${lote.quantidade_disponivel}).`,
        );

      const numero = await proximoNumero();
      const { error } = await supabase.from("cautelas").insert({
        numero,
        policial_id: policial.id,
        tipo: "MUNICAO",
        data_cautela: dataCautela,
        validade: validade1a.toISOString().slice(0, 10),
        lote_id: lote.id,
        quantidade: data.municao.quantidade,
        created_by: userId,
      });
      if (error) throw new Error(error.message);
      await supabase
        .from("lotes_municao")
        .update({ quantidade_disponivel: lote.quantidade_disponivel - data.municao.quantidade })
        .eq("id", lote.id);
      criadas.push({
        numero,
        tipo: "MUNIÇÃO",
        item: `${data.municao.quantidade} un. ${lote.calibre} — lote ${lote.lote}`,
      });
    }

    if (data.colete) {
      const { data: colete } = await supabase
        .from("coletes")
        .select("*")
        .eq("id", data.colete.coleteId)
        .maybeSingle();
      if (!colete) throw new Error("Colete não encontrado.");
      if (colete.situacao !== "DISPONIVEL")
        throw new Error(`O colete ${colete.numero} já está cautelado.`);

      const { data: aut } = await supabase
        .from("autorizacoes")
        .select("*")
        .eq("numero", data.colete.autorizacao)
        .maybeSingle();
      if (!aut) throw new Error("Nº de autorização do colete inexistente.");
      if (aut.policial_rg !== rg)
        throw new Error("A autorização do colete pertence a outro policial.");
      if (aut.utilizada) throw new Error("Autorização do colete já utilizada.");
      if (aut.validade < dataCautela) throw new Error("Autorização do colete vencida.");

      const numero = await proximoNumero();
      const { error } = await supabase.from("cautelas").insert({
        numero,
        policial_id: policial.id,
        tipo: "COLETE",
        data_cautela: dataCautela,
        validade: validade3a.toISOString().slice(0, 10),
        colete_id: colete.id,
        autorizacao_numero: aut.numero,
        observacoes: data.colete.observacoes,
        created_by: userId,
      });
      if (error) throw new Error(error.message);
      await supabase.from("coletes").update({ situacao: "CAUTELADO" }).eq("id", colete.id);
      await supabase.from("autorizacoes").update({ utilizada: true }).eq("id", aut.id);
      criadas.push({ numero, tipo: "COLETE", item: colete.numero });
    }

    return {
      policial,
      dataCautela,
      criadas,
    };
  });

/** Lista as cautelas mais recentes. */
export const listarCautelas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("cautelas")
      .select(
        "*, policiais(rg, nome, opm), armas(numero, tipo), coletes(numero), lotes_municao(lote, calibre)",
      )
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
