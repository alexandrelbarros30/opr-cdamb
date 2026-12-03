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
