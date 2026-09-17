/**
 * Núcleo da API de integração do SisMatBel.
 *
 * Usado apenas pelas rotas HTTP em src/routes/api/public/v1/*.
 * Autenticação por chave (header `x-api-key`) e acesso privilegiado ao banco,
 * já que quem chama é outro sistema e não um usuário logado.
 */
import { z } from "zod";

export type Json = Record<string, unknown>;

export function respostaJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export function erro(mensagem: string, status = 400, extra?: Json) {
  return respostaJson({ ok: false, erro: mensagem, ...extra }, status);
}

/** Valida a chave de integração. Retorna uma Response quando o acesso é negado. */
export function checarChave(request: Request): Response | null {
  const esperado = process.env["SISMATBEL_API_KEY"];
  if (!esperado) {
    return erro(
      "A chave de integração ainda não foi configurada no sistema. Configure SISMATBEL_API_KEY.",
      503,
    );
  }
  const enviado =
    request.headers.get("x-api-key") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    "";
  if (enviado.length !== esperado.length || enviado !== esperado) {
    return erro("Chave de integração inválida.", 401);
  }
  return null;
}

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const soDigitos = (v: string) => v.replace(/\D/g, "");

export const hoje = () => new Date().toISOString().slice(0, 10);

export function emAnos(anos: number) {
  const d = new Date();
  d.setFullYear(d.getFullYear() + anos);
  return d.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Schemas                                                             */
/* ------------------------------------------------------------------ */

export const policialSchema = z.object({
  rg: z.string().trim().min(3).max(20),
  nome: z.string().trim().min(3).max(120),
  gh: z.string().trim().max(40).default(""),
  opm: z.string().trim().max(60).default(""),
  comportamento: z.string().trim().max(20).default("BOM"),
  sit_sanitaria: z.string().trim().max(20).default("APTO"),
  condicao_avaliada: z.boolean().default(true),
});

export const estoqueSchema = z.object({
  armas: z
    .array(
      z.object({
        numero: z.string().trim().min(2).max(40),
        tipo: z.string().trim().min(2).max(30),
        calibre: z.string().trim().max(20).default(""),
      }),
    )
    .default([]),
  coletes: z
    .array(
      z.object({
        numero: z.string().trim().min(2).max(40),
        unidade: z.string().trim().max(40).default("DCMUN"),
      }),
    )
    .default([]),
  lotes: z
    .array(
      z.object({
        lote: z.string().trim().min(2).max(40),
        calibre: z.string().trim().max(20).default(""),
        unidade: z.string().trim().max(40).default("DCMUN"),
        quantidade_disponivel: z.number().int().min(0).max(1_000_000),
      }),
    )
    .default([]),
  autorizacoes: z
    .array(
      z.object({
        numero: z.string().trim().min(3).max(40),
        tipo: z.enum(["ARMA", "COLETE"]),
        policial_rg: z.string().trim().min(3).max(20),
        validade: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        observacoes: z.string().max(300).default(""),
      }),
    )
    .default([]),
});

export const cautelaApiSchema = z.object({
  rg: z.string().trim().min(3).max(20),
  /** Quando true, o sistema escolhe sozinho autorização e itens disponíveis. */
  automatico: z.boolean().default(false),
  arma: z
    .object({
      numero: z.string().trim().max(40).optional(),
      autorizacao: z.string().trim().max(40).optional(),
      qnt_carregador: z.number().int().min(0).max(20).default(2),
      acessorios: z.array(z.string().max(30)).max(10).default([]),
      observacoes: z.string().max(500).default(""),
    })
    .optional(),
  municao: z
    .object({
      lote: z.string().trim().max(40).optional(),
      quantidade: z.number().int().min(1).max(5000),
    })
    .optional(),
  colete: z
    .object({
      numero: z.string().trim().max(40).optional(),
      autorizacao: z.string().trim().max(40).optional(),
      observacoes: z.string().max(500).default(""),
    })
    .optional(),
});

export const devolucaoSchema = z.object({
  /** Números de cautela a devolver, ex.: ["2219/2026"]. */
  cautelas: z.array(z.string().trim().min(3).max(20)).min(1).max(50),
});

/* ------------------------------------------------------------------ */
/* Operações                                                           */
/* ------------------------------------------------------------------ */

type Cliente = Awaited<ReturnType<typeof admin>>;

async function proximoNumero(db: Cliente) {
  const { data, error } = await db.rpc("proximo_numero_cautela");
  if (error || !data) throw new Error("Não foi possível gerar o número da cautela.");
  return data as string;
}

/** Cria a cautela com numeração, validade e validações automáticas. */
export async function criarCautelaApi(db: Cliente, entrada: z.infer<typeof cautelaApiSchema>) {
  const rg = soDigitos(entrada.rg);
  const { data: policial } = await db.from("policiais").select("*").eq("rg", rg).maybeSingle();
  if (!policial) throw new Error(`Policial não encontrado para o RG ${rg}.`);
  if (!policial.condicao_avaliada)
    throw new Error("Condição do policial ainda não avaliada. Cautela bloqueada.");
  if (!entrada.arma && !entrada.municao && !entrada.colete)
    throw new Error("Informe ao menos um item (arma, munição ou colete).");

  const data_cautela = hoje();
  const criadas: { numero: string; tipo: string; item: string; validade: string }[] = [];

  const acharAutorizacao = async (tipo: "ARMA" | "COLETE", numero?: string) => {
    const consulta = db
      .from("autorizacoes")
      .select("*")
      .eq("policial_rg", rg)
      .eq("tipo", tipo)
      .eq("utilizada", false)
      .gte("validade", data_cautela);
    if (numero) {
      const { data } = await consulta.eq("numero", numero).maybeSingle();
      if (!data)
        throw new Error(
          `Autorização ${numero} inválida: inexistente, de outro policial, já utilizada ou vencida.`,
        );
      return data;
    }
    if (!entrada.automatico)
      throw new Error(`Informe o nº de autorização de ${tipo.toLowerCase()} ou use automatico=true.`);
    const { data } = await consulta.order("validade").limit(1).maybeSingle();
    if (!data) throw new Error(`Nenhuma autorização de ${tipo.toLowerCase()} disponível para o RG ${rg}.`);
    return data;
  };

  if (entrada.arma) {
    const aut = await acharAutorizacao("ARMA", entrada.arma.autorizacao);
    const base = db.from("armas").select("*").eq("situacao", "DISPONIVEL");
    const { data: arma } = entrada.arma.numero
      ? await base.eq("numero", entrada.arma.numero).maybeSingle()
      : await base.order("numero").limit(1).maybeSingle();
    if (!arma)
      throw new Error(
        entrada.arma.numero
          ? `Arma ${entrada.arma.numero} inexistente ou já cautelada.`
          : "Nenhuma arma disponível em estoque.",
      );

    const numero = await proximoNumero(db);
    const validade = emAnos(3);
    const { error } = await db.from("cautelas").insert({
      numero,
      policial_id: policial.id,
      tipo: "ARMA",
      data_cautela,
      validade,
      arma_id: arma.id,
      autorizacao_numero: aut.numero,
      qnt_carregador: entrada.arma.qnt_carregador,
      acessorios: entrada.arma.acessorios,
      observacoes: entrada.arma.observacoes,
    });
    if (error) throw new Error(error.message);
    await db.from("armas").update({ situacao: "CAUTELADA" }).eq("id", arma.id);
    await db.from("autorizacoes").update({ utilizada: true }).eq("id", aut.id);
    criadas.push({ numero, tipo: "ARMA", item: `${arma.tipo} ${arma.numero}`, validade });
  }

  if (entrada.municao) {
    const base = db.from("lotes_municao").select("*").gte("quantidade_disponivel", entrada.municao.quantidade);
    const { data: lote } = entrada.municao.lote
      ? await base.eq("lote", entrada.municao.lote).maybeSingle()
      : await base.order("lote").limit(1).maybeSingle();
    if (!lote)
      throw new Error(
        entrada.municao.lote
          ? `Lote ${entrada.municao.lote} inexistente ou sem estoque suficiente.`
          : "Nenhum lote com estoque suficiente.",
      );

    const numero = await proximoNumero(db);
    const validade = emAnos(1);
    const { error } = await db.from("cautelas").insert({
      numero,
      policial_id: policial.id,
      tipo: "MUNICAO",
      data_cautela,
      validade,
      lote_id: lote.id,
      quantidade: entrada.municao.quantidade,
    });
    if (error) throw new Error(error.message);
    await db
      .from("lotes_municao")
      .update({ quantidade_disponivel: lote.quantidade_disponivel - entrada.municao.quantidade })
      .eq("id", lote.id);
    criadas.push({
      numero,
      tipo: "MUNICAO",
      item: `${entrada.municao.quantidade} un. ${lote.calibre} — lote ${lote.lote}`,
      validade,
    });
  }

  if (entrada.colete) {
    const aut = await acharAutorizacao("COLETE", entrada.colete.autorizacao);
    const base = db.from("coletes").select("*").eq("situacao", "DISPONIVEL");
    const { data: colete } = entrada.colete.numero
      ? await base.eq("numero", entrada.colete.numero).maybeSingle()
      : await base.order("numero").limit(1).maybeSingle();
    if (!colete)
      throw new Error(
        entrada.colete.numero
          ? `Colete ${entrada.colete.numero} inexistente ou já cautelado.`
          : "Nenhum colete disponível em estoque.",
      );

    const numero = await proximoNumero(db);
    const validade = emAnos(3);
    const { error } = await db.from("cautelas").insert({
      numero,
      policial_id: policial.id,
      tipo: "COLETE",
      data_cautela,
      validade,
      colete_id: colete.id,
      autorizacao_numero: aut.numero,
      observacoes: entrada.colete.observacoes,
    });
    if (error) throw new Error(error.message);
    await db.from("coletes").update({ situacao: "CAUTELADO" }).eq("id", colete.id);
    await db.from("autorizacoes").update({ utilizada: true }).eq("id", aut.id);
    criadas.push({ numero, tipo: "COLETE", item: colete.numero, validade });
  }

  return {
    policial: { rg: policial.rg, nome: policial.nome, opm: policial.opm },
    data_cautela,
    criadas,
  };
}

/** Devolve itens: encerra as cautelas e recoloca arma/colete em estoque. */
export async function devolverApi(db: Cliente, numeros: string[]) {
  const devolvidas: string[] = [];
  const falhas: { numero: string; motivo: string }[] = [];

  for (const numero of numeros) {
    const { data: cautela } = await db
      .from("cautelas")
      .select("*")
      .eq("numero", numero)
      .eq("status", "ATIVA")
      .maybeSingle();
    if (!cautela) {
      falhas.push({ numero, motivo: "Cautela não encontrada ou já devolvida." });
      continue;
    }
    await db.from("cautelas").update({ status: "DEVOLVIDA" }).eq("id", cautela.id);
    if (cautela.arma_id)
      await db.from("armas").update({ situacao: "DISPONIVEL" }).eq("id", cautela.arma_id);
    if (cautela.colete_id)
      await db.from("coletes").update({ situacao: "DISPONIVEL" }).eq("id", cautela.colete_id);
    devolvidas.push(numero);
  }

  return { devolvidas, falhas };
}
