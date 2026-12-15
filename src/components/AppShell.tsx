import { useEffect, useState, type ReactNode } from "react";
import { souAdmin } from "@/lib/admin-guard";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, History, Home, Layers, ListChecks, LogOut, Plug, PlugZap, Radio, Users, Wand2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import logoSiga from "@/assets/siga-logo.png.asset.json";

export const itens = [
  { to: "/painel", label: "Início", icon: Home, admin: false },
  { to: "/cautela-guiada", label: "Cadastro guiado", icon: Wand2, admin: false },
  { to: "/automacao-oficial", label: "Automação oficial", icon: PlugZap, admin: true },
  { to: "/monitoramento", label: "Monitoramento ao vivo", icon: Radio, admin: true },
  { to: "/cadastro-massa", label: "Cadastro em massa", icon: Layers, admin: true },
  { to: "/historico", label: "Histórico", icon: History, admin: true },
  { to: "/relatorio-municao", label: "Relatório de munição", icon: FileText, admin: true },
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
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="px-6 pb-4 pt-6">
          <img src={logoSiga.url} alt="SiGA" className="h-8 w-auto" />
          <p className="text-xs text-muted-foreground">Material Bélico · CDAMB</p>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {visiveis.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-secondary"
              activeProps={{ className: "bg-sidebar-accent font-medium text-primary hover:bg-sidebar-accent" }}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <Button variant="ghost" className="w-full justify-start gap-2 text-muted-foreground" onClick={sair}>
            <LogOut className="size-4" /> Sair
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="border-b border-border bg-card md:hidden">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <img src={logoSiga.url} alt="SiGA" className="h-6 w-auto shrink-0" />
              <p className="min-w-0 truncate text-sm text-muted-foreground">Material Bélico</p>
            </div>
            <Button variant="ghost" size="sm" className="shrink-0 gap-2 text-muted-foreground" onClick={sair}>
              <LogOut className="size-4" /> Sair
            </Button>
          </div>
          <nav aria-label="Menu" className="flex gap-1 overflow-x-auto px-3 pb-3">
            {visiveis.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-secondary px-3 py-1.5 text-sm text-secondary-foreground"
                activeProps={{ className: "bg-primary text-primary-foreground" }}
              >
                <Icon className="size-4 shrink-0" />
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <header className="px-4 pb-2 pt-6 md:px-8 md:pt-8">
          <h1 className="font-display text-2xl tracking-tight md:text-3xl">{titulo}</h1>
          {subtitulo && <p className="mt-1 text-sm text-muted-foreground">{subtitulo}</p>}
        </header>
        <div className="p-4 md:p-8 md:pt-4">{children}</div>
      </main>
    </div>
  );
}
