import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Lock, User, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { emailDoLogin } from "@/lib/termo-municao";

export function TelaLogin() {
  const navigate = useNavigate();
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [nome, setNome] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const login = email.trim();
    const emailReal = emailDoLogin(login);
    setCarregando(true);
    try {
      if (modo === "entrar") {
        const { error } = await supabase.auth.signInWithPassword({ email: emailReal, password: senha });
        if (error) throw error;
        navigate({ to: "/painel" });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: emailReal,
          password: senha,
          options: {
            emailRedirectTo: window.location.origin,
            data: { nome },
          },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/painel" });
        else toast.success("Cadastro criado. Confirme o e-mail para acessar.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl px-6 pt-12 md:px-12 md:pt-20">
        <h1 className="font-display text-4xl font-semibold tracking-tight md:text-6xl">SiGA</h1>
        <p className="mt-2 text-base text-muted-foreground">Sistema de Gestão e Automação</p>
      </div>

      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-2 md:px-12">
        <div className="space-y-4">
          <h2 className="font-display text-2xl md:text-3xl">
            Automação e gestão em um só lugar
          </h2>
          <p className="text-muted-foreground">
            O SiGA faz o trabalho repetitivo entre os sistemas da corporação: lê os dados em um,
            lança no outro e guarda o registro de tudo o que foi feito, com o operador
            acompanhando cada passo.
          </p>
          <ul className="space-y-3 text-sm text-muted-foreground">
            {[
              {
                titulo: "Material Bélico",
                texto:
                  "Cautelas de arma, munição e colete do SisMatBel espelhadas no Controle, com termo de entrega de munição pronto para imprimir.",
              },
              {
                titulo: "SEI-RJ em todos os módulos",
                texto:
                  "Pesquisa, reabertura, inclusão de documentos, anotações e conclusão de processos.",
              },
              {
                titulo: "Gestão e auditoria",
                texto:
                  "Histórico por militar, monitoramento ao vivo e relatórios do que foi lançado e do que ficou pendente.",
              },
              {
                titulo: "Próximos módulos",
                texto: "Portal PMERJ e SISPES.",
              },
            ].map((item) => (
              <li key={item.titulo} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>
                  <span className="font-medium text-foreground">{item.titulo}.</span> {item.texto}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <form onSubmit={enviar} className="surface-panel space-y-5 p-8">
          <div className="flex justify-center">
            <div className="grid size-14 place-items-center rounded-full bg-secondary">
              <User className="size-7 text-primary" />
            </div>
          </div>

          {modo === "criar" && (
            <div className="space-y-2">
              <Label htmlFor="nome">Nome de guerra</Label>
              <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="email" className="flex items-center gap-2">
              <User className="size-4" /> Login (e-mail ou RG)
            </Label>
            <Input
              id="email"
              type="text"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="senha" className="flex items-center gap-2">
              <Lock className="size-4" /> Senha
            </Label>
            <Input
              id="senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              minLength={6}
              required
            />
          </div>

          <Button type="submit" className="w-full" disabled={carregando}>
            {carregando ? "Aguarde..." : modo === "entrar" ? "Entrar" : "Criar acesso"}
          </Button>

          <button
            type="button"
            className="w-full text-sm text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}
          >
            {modo === "entrar" ? "Não tem acesso? Criar conta" : "Já tenho acesso"}
          </button>
        </form>
      </div>
    </div>
  );
}
