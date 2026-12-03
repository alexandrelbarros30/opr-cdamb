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
      <div className="border-b border-border/60 px-6 py-10 md:px-12">
        <h1 className="metal-title font-display text-5xl font-bold uppercase md:text-7xl">
          SisMatBel
        </h1>
        <p className="mt-2 font-display text-sm uppercase tracking-[0.35em] text-muted-foreground">
          Sistema de Material Bélico
        </p>
      </div>

      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-2 md:px-12">
        <div className="space-y-4">
          <h2 className="font-display text-3xl uppercase">Cadastro guiado de cautelas</h2>
          <p className="text-muted-foreground">
            Um passo a passo que busca o policial pelo RG, preenche datas e numeração sozinho,
            bloqueia itens indisponíveis e entrega a carteirinha e o certificado prontos para
            impressão.
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {[
              "Busca automática por RG com dados do militar",
              "Numeração e validade geradas pelo sistema",
              "Bloqueio de arma cautelada, estoque baixo e autorização inválida",
              "Impressão de carteirinha e certificado ao final",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 text-primary" />
                {item}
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
