import { exigirAdmin } from "@/lib/admin-guard";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { criarOperador, excluirOperador, salvarOperador } from "@/lib/operadores.functions";

export const Route = createFileRoute("/_authenticated/operadores")({
  beforeLoad: exigirAdmin,
  head: () => ({ meta: [
    { title: "Operadores — SisMatBel" },
    { name: "description", content: "Administração de operadores e perfis do SisMatBel." },
    { property: "og:title", content: "Operadores — SisMatBel" },
    { property: "og:description", content: "Administração de operadores e perfis do SisMatBel." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Operadores,
});

type Perfil = { id: string; nome: string; posto: string; rg: string; id_funcional: string; funcao: string };
const VAZIO = { nome: "", posto: "", rg: "", idFuncional: "", funcao: "Operador do CDAMB", senha: "" };

function Operadores() {
  const criar = useServerFn(criarOperador);
  const salvar = useServerFn(salvarOperador);
  const excluir = useServerFn(excluirOperador);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [meuId, setMeuId] = useState("");
  const [lista, setLista] = useState<Perfil[]>([]);
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setMeuId(u.user.id);
    const { data: ok } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
    setAdmin(Boolean(ok));
    const { data } = await supabase.from("profiles").select("id,nome,posto,rg,id_funcional,funcao").order("nome");
    setLista((data ?? []).filter((p) => p.nome));
  }
  useEffect(() => { void carregar(); }, []);

  async function salvarPerfil(p: Perfil, senha: string) {
    try {
      if (admin) {
        const r = await salvar({ data: { id: p.id, nome: p.nome, posto: p.posto, rg: p.rg, idFuncional: p.id_funcional, funcao: p.funcao, senha } });
        toast.success(`Cadastro salvo.${r.senhaAlterada ? " Senha alterada." : ""}${r.loginAlterado ? ` Novo login: ${p.rg.replace(/\D/g, "")}.` : ""}`);
      } else {
        const { error } = await supabase.from("profiles").update({ nome: p.nome, posto: p.posto, rg: p.rg, id_funcional: p.id_funcional, funcao: p.funcao }).eq("id", p.id);
        if (error) throw new Error("Não foi possível salvar.");
        toast.success("Dados salvos.");
      }
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
      return false;
    }
  }

  async function excluirPerfil(p: Perfil) {
    if (!window.confirm(`Excluir o operador ${p.nome}? Ele não poderá mais entrar no sistema.`)) return;
    try {
      await excluir({ data: { id: p.id } });
      toast.success("Operador excluído.");
      await carregar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível excluir.");
    }
  }

  async function novoOperador(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await criar({ data: f });
      toast.success(`Operador criado. Login: ${f.rg.replace(/\D/g, "")}`);
      setF(VAZIO);
      await carregar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao criar operador.");
    } finally { setSalvando(false); }
  }

  const campos = [["nome", "Nome completo"], ["posto", "Posto/graduação"], ["rg", "RG"], ["idFuncional", "ID funcional"], ["funcao", "Função no termo"]] as const;
  const visiveis = admin ? lista : lista.filter((p) => p.id === meuId);

  return (
    <AppShell titulo="Operadores" subtitulo="Quem assina o termo">
      <div className="max-w-4xl space-y-6">
        <p className="text-sm text-muted-foreground">
          O termo de munição sai com o operador que está logado em "Homologado por" (nome, posto, RG, ID e função).
        </p>
        {admin && (
          <form onSubmit={novoOperador} className="surface-panel space-y-4 p-6">
            <h2 className="font-display text-xl uppercase">Novo operador</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {campos.map(([k, rotulo]) => (
                <div key={k} className="space-y-2">
                  <Label htmlFor={`novo-${k}`}>{rotulo}</Label>
                  <Input id={`novo-${k}`} value={f[k]} required={k !== "idFuncional"} onChange={(e) => setF((a) => ({ ...a, [k]: e.target.value }))} />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor="novo-senha">Senha (mín. 6)</Label>
                <Input id="novo-senha" type="password" minLength={6} required value={f.senha} onChange={(e) => setF((a) => ({ ...a, senha: e.target.value }))} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">O operador entra com o RG (só números) e essa senha.</p>
            <Button type="submit" disabled={salvando}>{salvando ? "Criando..." : "Criar operador"}</Button>
          </form>
        )}
        {visiveis.map((p) => (
          <PerfilCard key={p.id} perfil={p} podeGerir={Boolean(admin)} proprio={p.id === meuId} onSalvar={salvarPerfil} onExcluir={excluirPerfil} />
        ))}
      </div>
    </AppShell>
  );
}

function PerfilCard({ perfil, podeGerir, proprio, onSalvar, onExcluir }: { perfil: Perfil; podeGerir: boolean; proprio: boolean; onSalvar: (p: Perfil, senha: string) => Promise<boolean>; onExcluir: (p: Perfil) => void }) {
  const [p, setP] = useState(perfil);
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campos = [["nome", "Nome completo"], ["posto", "Posto/graduação"], ["rg", "RG (também é o login)"], ["id_funcional", "ID funcional"], ["funcao", "Função no termo"]] as const;
  async function salvar() {
    setSalvando(true);
    if (await onSalvar(p, senha)) setSenha("");
    setSalvando(false);
  }
  return (
    <section className="surface-panel space-y-3 p-6">
      <div className="grid gap-3 md:grid-cols-3">
        {campos.map(([k, rotulo]) => (
          <div key={k} className="space-y-1">
            <Label htmlFor={`${perfil.id}-${k}`}>{rotulo}</Label>
            <Input id={`${perfil.id}-${k}`} value={p[k]} onChange={(e) => setP((a) => ({ ...a, [k]: e.target.value }))} />
          </div>
        ))}
        {podeGerir && (
          <div className="space-y-1">
            <Label htmlFor={`${perfil.id}-senha`}>Nova senha (deixe vazio para manter)</Label>
            <Input id={`${perfil.id}-senha`} type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={salvando || (senha.length > 0 && senha.length < 6)} onClick={salvar}>{salvando ? "Salvando..." : "Salvar"}</Button>
        {podeGerir && !proprio && (
          <Button variant="destructive" onClick={() => onExcluir(p)}>Excluir</Button>
        )}
      </div>
    </section>
  );
}
