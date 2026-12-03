import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

/** Consulta no servidor (função has_role) se o usuário logado é administrador. */
export async function souAdmin(): Promise<boolean> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return false;
  const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
  return data === true;
}

/** beforeLoad: operador comum é mandado ao termo antes da tela carregar. */
export async function exigirAdmin() {
  if (!(await souAdmin())) throw redirect({ to: "/termo-municao", replace: true });
}
