import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { alterarMunicaoSchema, registroMunicaoSchema, exigirAdministradorMunicao, dadosEdicaoMunicao, dadosTrocaSchema, filtrosMunicaoSchema, identidadeTroca, limitesPeriodo, ordemRelatorioMunicao, type LinhaRelatorio, type ResumoMunicao } from "./relatorio-municao";

export const registrarTrocaMunicao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => dadosTrocaSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: op, error: opError } = await context.supabase.from("profiles").select("nome,posto,rg").eq("id", context.userId).single();
    if (opError || !op.nome || !op.posto || !op.rg) throw new Error("Complete seus dados de operador antes de gerar o termo.");
    const dia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identidadeTroca(data, dia)));
    const chave = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
    const { data: existente, error: leitura } = await context.supabase.from("trocas_municao").select("id").eq("created_by", context.userId).eq("chave", chave).maybeSingle();
    if (leitura) throw new Error("Não foi possível conferir o registro do termo. Tente novamente.");
    if (existente) return { id: existente.id, novo: false };
    const { data: registro, error } = await context.supabase.from("trocas_municao").insert({
      created_by: context.userId, chave, nome: data.nome, posto: data.posto, rg: data.rg, lotacao: data.lotacao,
      lote_antigo: data.loteAntigo, quantidade_antiga: data.quantidadeAntiga,
      lote_novo: data.loteNovo, quantidade_nova: data.quantidadeNova,
      operador_nome: op.nome, operador_posto: op.posto, operador_rg: op.rg,
    }).select("id").single();
    if (error?.code === "23505") {
      const { data: repetido, error: erroRepetido } = await context.supabase.from("trocas_municao").select("id").eq("created_by", context.userId).eq("chave", chave).single();
      if (erroRepetido || !repetido) throw new Error("Não foi possível confirmar o registro. Tente novamente.");
      return { id: repetido.id, novo: false };
    }
    if (error || !registro) throw new Error("O termo não foi registrado. Nenhum download foi iniciado; tente novamente.");
    return { id: registro.id, novo: true };
  });

export const consultarRelatorioMunicao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => filtrosMunicaoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !admin) throw new Error("Relatório restrito ao administrador.");
    const periodo = limitesPeriodo(data.de, data.ate);
    const { data: resumo, error: resumoError } = await context.supabase.rpc("resumo_relatorio_municao", {
      ...(periodo.de ? { p_de: periodo.de } : {}), ...(periodo.ate ? { p_ate: periodo.ate } : {}),
      p_q: data.q, p_operador: data.operador, p_fonte: data.fonte,
    });
    if (resumoError) throw new Error("Não foi possível calcular o relatório.");
    let q = context.supabase.from("relatorio_municao").select("*");
    for (const { coluna, ascending } of ordemRelatorioMunicao) q = q.order(coluna, { ascending });
    if (periodo.de) q = q.gte("data", periodo.de);
    if (periodo.ate) q = q.lt("data", periodo.ate);
    if (data.operador) q = q.eq("operador_id", data.operador);
    if (data.fonte) q = q.eq("fonte", data.fonte);
    if (data.q) {
      const busca = data.q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[",()]/g, " ");
      q = q.or(`rg.ilike.%${busca}%,nome.ilike.%${busca}%`);
    }
    const total = (resumo as unknown as ResumoMunicao).total;
    const tamanho = data.exportar ? 500 : 50;
    const inicio = (data.pagina - 1) * tamanho;
    const alvo = Math.min(tamanho, Math.max(0, total - inicio));
    const linhas: LinhaRelatorio[] = [];
    while (linhas.length < alvo) {
      const { data: parte, error } = await q.range(inicio + linhas.length, inicio + Math.min(alvo, linhas.length + tamanho) - 1);
      if (error) throw new Error("Não foi possível ler as linhas do relatório.");
      if (!parte?.length) break;
      linhas.push(...parte as unknown as LinhaRelatorio[]);
    }
    if (data.exportar && linhas.length !== alvo) throw new Error("Os registros mudaram durante a exportação. Atualize e tente novamente.");
    return { resumo: resumo as unknown as ResumoMunicao, linhas };
  });

export const alterarRegistroMunicao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => alterarMunicaoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    exigirAdministradorMunicao(admin, roleError);
    const { data: linha, error: leitura } = await context.supabase.from("relatorio_municao").select("id").eq("id", data.id).maybeSingle();
    if (leitura || !linha) throw new Error("O registro não está mais disponível. Atualize o relatório.");
    const { error } = await context.supabase.from("correcoes_relatorio_municao").upsert({
      registro_id: data.id, ...data.dados, excluido: false, alterado_por: context.userId, atualizado_em: new Date().toISOString(),
    }, { onConflict: "registro_id" });
    if (error) throw new Error("Não foi possível salvar a correção. Tente novamente.");
    return { ok: true };
  });

export const excluirRegistroMunicao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => registroMunicaoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    exigirAdministradorMunicao(admin, roleError);
    const { data: linha, error: leitura } = await context.supabase.from("relatorio_municao").select("*").eq("id", data.id).maybeSingle();
    if (leitura || !linha) throw new Error("O registro não está mais disponível. Atualize o relatório.");
    const { error } = await context.supabase.from("correcoes_relatorio_municao").upsert({
      registro_id: data.id, ...dadosEdicaoMunicao(linha as unknown as LinhaRelatorio), excluido: true,
      alterado_por: context.userId, atualizado_em: new Date().toISOString(),
    }, { onConflict: "registro_id" });
    if (error) throw new Error("Não foi possível excluir o registro. Tente novamente.");
    return { ok: true };
  });