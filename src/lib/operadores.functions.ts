import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const novo = z.object({
  nome: z.string().trim().min(3).max(120),
  posto: z.string().trim().min(2).max(40),
  rg: z.string().trim().min(3).max(20),
  idFuncional: z.string().trim().max(20).default(""),
  funcao: z.string().trim().max(60).default("Operador do CDAMB"),
  senha: z.string().min(6).max(72),
});

/** Só o administrador cadastra operadores; login = RG + senha. */
export const criarOperador = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof novo>) => novo.parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw new Error("Somente o administrador cadastra operadores.");
    const rgNum = data.rg.replace(/\D/g, "");
    if (!rgNum) throw new Error("RG inválido.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: criado, error } = await supabaseAdmin.auth.admin.createUser({
      email: `${rgNum}@operador.sismatbel.local`,
      password: data.senha,
      email_confirm: true,
      user_metadata: { nome: data.nome, posto: data.posto, rg: data.rg, id_funcional: data.idFuncional },
    });
    if (error || !criado.user) {
      console.error(error);
      throw new Error(/already/i.test(error?.message ?? "") ? "Já existe operador com esse RG." : "Não foi possível criar o operador.");
    }
    const { error: e2 } = await supabaseAdmin.from("profiles").upsert({
      id: criado.user.id, nome: data.nome, posto: data.posto, rg: data.rg, id_funcional: data.idFuncional, funcao: data.funcao || "Operador do CDAMB",
    });
    if (e2) { console.error(e2); throw new Error("Operador criado, mas o perfil não foi salvo."); }
    return { ok: true };
  });

async function garantirAdmin(context: { supabase: any; userId: string }) {
  const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!admin) throw new Error("Somente o administrador altera operadores.");
}

const edicao = z.object({
  id: z.string().uuid(),
  nome: z.string().trim().min(3).max(120),
  posto: z.string().trim().min(2).max(40),
  rg: z.string().trim().min(3).max(20),
  idFuncional: z.string().trim().max(20).default(""),
  funcao: z.string().trim().max(60).default("Operador do CDAMB"),
  senha: z.string().max(72).default(""),
});

/** Admin salva dados do operador; RG novo muda também o login; senha opcional. */
export const salvarOperador = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.input<typeof edicao>) => edicao.parse(d))
  .handler(async ({ data, context }) => {
    await garantirAdmin(context);
    if (data.senha && data.senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u } = await supabaseAdmin.auth.admin.getUserById(data.id);
    if (!u.user) throw new Error("Operador não encontrado.");
    const rgNum = data.rg.replace(/\D/g, "");
    const atualizar: { email?: string; password?: string } = {};
    if (u.user.email?.endsWith("@operador.sismatbel.local") && rgNum) atualizar.email = `${rgNum}@operador.sismatbel.local`;
    if (data.senha) atualizar.password = data.senha;
    if (atualizar.email === u.user.email) delete atualizar.email;
    if (Object.keys(atualizar).length) {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, { ...atualizar, email_confirm: true });
      if (error) { console.error(error); throw new Error(/already/i.test(error.message) ? "Já existe operador com esse RG." : "Não foi possível atualizar login/senha."); }
    }
    const { error: e2 } = await supabaseAdmin.from("profiles").update({
      nome: data.nome, posto: data.posto, rg: data.rg, id_funcional: data.idFuncional, funcao: data.funcao || "Operador do CDAMB",
    }).eq("id", data.id);
    if (e2) { console.error(e2); throw new Error("Não foi possível salvar o cadastro."); }
    return { ok: true, senhaAlterada: Boolean(data.senha), loginAlterado: Boolean(atualizar.email) };
  });

/** Admin exclui operador (nunca a si mesmo nem outro administrador). */
export const excluirOperador = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await garantirAdmin(context);
    if (data.id === context.userId) throw new Error("Você não pode excluir a própria conta.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: papel } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.id).eq("role", "admin").maybeSingle();
    if (papel) throw new Error("Não é possível excluir um administrador.");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) { console.error(error); throw new Error("Não foi possível excluir o operador."); }
    return { ok: true };
  });
