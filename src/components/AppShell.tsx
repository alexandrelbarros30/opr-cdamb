import { useEffect, useState, type ReactNode } from "react";
import { souAdmin } from "@/lib/admin-guard";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, History, Home, Layers, ListChecks, LogOut, Plug, PlugZap, Radio, Users, Wand2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const itens = [
  { to: "/painel", label: "Início", icon: Home, admin: false },
  { to: "/cautela-guiada", label: "Cadastro guiado", icon: Wand2, admin: false },
  { to: "/automacao-oficial", label: "Automação oficial", icon: PlugZap, admin: true },
  { to: "/monitoramento", label: "Monitoramento ao vivo", icon: Radio, admin: true },
  { to: "/cadastro-massa", label: "Cadastro em massa", icon: Layers, admin: true },
  { to: "/historico", label: "Histórico", icon: History, admin: true },
  { to: "/cautelas", label: "Cautelas", icon: ListChecks, admin: false },
  { to: "/termo-municao", label: "Termo de munição", icon: FileText, admin: false },
  { to: "/operadores", label: "Operadores", icon: Users, admin: true },
  { to: "/integracao", label: "Integração (API)", icon: Plug, admin: true },
] as const;

export function AppShell({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [admin, setAdmin] = useState(false);
  useEffect(() => { souAdmin().then(setAdmin); }, []);
  const visiveis = itens.filter((i) => admin || !i.admin);

  async function sair() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="border-b border-sidebar-border px-5 py-4">
          <p className="font-display text-lg uppercase tracking-wide text-sidebar-foreground">
            Material Bélico
          </p>
          <p className="text-xs text-muted-foreground">SisMatBel</p>
        </div>
        <nav className="flex-1 py-3">
          {visiveis.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 px-5 py-3 text-sm text-sidebar-foreground/85 transition-colors hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-accent text-primary" }}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="p-4">
          <Button variant="ghost" className="w-full justify-start gap-2" onClick={sair}>
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-4">
          <h1 className="font-display text-2xl uppercase md:text-3xl">{titulo}</h1>
          {subtitulo && (
            <span className="font-display text-lg uppercase text-muted-foreground">
              {subtitulo}
            </span>
          )}
          <div className="ml-auto flex gap-2 md:hidden">
            {visiveis.map(({ to, label }) => (
              <Link key={to} to={to} className="text-xs text-muted-foreground underline">
                {label}
              </Link>
            ))}
          </div>
        </header>
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
