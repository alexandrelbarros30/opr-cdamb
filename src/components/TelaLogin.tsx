import { useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Lock, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { emailDoLogin } from "@/lib/termo-municao";
import logoSiga from "@/assets/siga-logo.png.asset.json";

const PILARES = [
  {
    id: "rpa",
    titulo: "RPA assistido no navegador",
    texto:
      "A automação trabalha ao lado do operador: lê, confere e lança as informações entre sistemas em tempo real, com validações que evitam erros e lançamentos em duplicidade.",
  },
  {
    id: "documentos",
    titulo: "Confecção e emissão de documentos",
    texto:
      "Termos, certificados e registros oficiais são gerados a partir dos modelos padronizados, já preenchidos, com a assinatura do operador responsável e o número de vias correto.",
  },
  {
    id: "gestao",
    titulo: "Gestão e auditoria completa",
    texto:
      "Cada ação fica registrada por operador e por pessoa atendida, com histórico consolidado, acompanhamento ao vivo e relatórios do que foi concluído e do que ficou pendente.",
  },
  {
    id: "modular",
    titulo: "Arquitetura modular e escalável",
    texto:
      "A plataforma é organizada em módulos e está pronta para receber novos sistemas, bases de dados e fluxos de trabalho sem refazer o que já funciona.",
  },
] as const;

export function TelaLogin() {
  const navigate = useNavigate();
  const [pilarAberto, setPilarAberto] = useState<string | null>(null);
  // Mouse abre ao passar por cima; toque e teclado abrem e fecham ao acionar.
  const ultimoPonteiro = useRef<string>("");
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
        <h1>
          <img src={logoSiga.url} alt="SiGA" width={900} height={268} fetchPriority="high" className="h-16 w-auto md:h-24" />
        </h1>
        <p className="mt-2 text-base text-muted-foreground">Sistema de Gestão e Automação</p>
      </div>

      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-2 md:px-12">
        <div className="space-y-5">
          <h2 className="font-display text-2xl md:text-3xl">
            Automação assistida e gestão integrada
          </h2>
          <p className="text-muted-foreground">
            O SiGA une a automação robótica de processos (RPA) do tipo assistido a uma plataforma
            completa de gestão. Ele trabalha junto com o operador no dia a dia, elimina o
            retrabalho manual entre sistemas, gera documentos padronizados e mantém o controle de
            cada etapa.
          </p>
          <ul className="divide-y" onPointerLeave={(e) => e.pointerType === "mouse" && setPilarAberto(null)}>
            {PILARES.map((pilar) => {
              const aberto = pilarAberto === pilar.id;
              return (
                <li key={pilar.id}>
                  <button
                    type="button"
                    aria-expanded={aberto}
                    aria-controls={`pilar-${pilar.id}`}
                    onPointerEnter={(e) => e.pointerType === "mouse" && setPilarAberto(pilar.id)}
                    onPointerDown={(e) => {
                      ultimoPonteiro.current = e.pointerType;
                    }}
                    onClick={(e) => {
                      const comMouse = e.detail > 0 && ultimoPonteiro.current === "mouse";
                      setPilarAberto(comMouse || !aberto ? pilar.id : null);
                    }}
                    className={`block w-full cursor-pointer py-3 text-left text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${aberto ? "text-primary" : "text-foreground"}`}
                  >
                    {pilar.titulo}
                  </button>
                  <div
                    id={`pilar-${pilar.id}`}
                    aria-hidden={!aberto}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${aberto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                  >
                    <p className="min-h-0 overflow-hidden text-sm text-muted-foreground">
                      <span className="block pb-4">{pilar.texto}</span>
                    </p>
                  </div>
                </li>
              );
            })}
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
