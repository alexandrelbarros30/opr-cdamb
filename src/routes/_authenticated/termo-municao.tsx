import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { baixarArquivo } from "@/lib/baixar-arquivo";
import { supabase } from "@/integrations/supabase/client";
import { camposFaltando, gerarTermoMunicao, type DadosTermo, type OperadorTermo } from "@/lib/termo-municao";

export const Route = createFileRoute("/_authenticated/termo-municao")({
  head: () => ({ meta: [{ title: "Termo de entrega de munição — teste" }] }),
  component: TermoMunicao,
});

// Exemplo real da carteirinha enviada (mesmo policial em todos os campos).
const EXEMPLO: DadosTermo = {
  nome: "GILBERTO DA SILVA LIMA",
  posto: "1º SGT PM",
  rg: "81631",
  lotacao: "BPCHQ",
  quantidadeAntiga: 50,
  loteAntigo: "",
  quantidadeNova: 50,
  loteNovo: "EWK60",
};

const CAMPOS: { chave: keyof DadosTermo; rotulo: string; numero?: boolean }[] = [
  { chave: "nome", rotulo: "Nome completo" },
  { chave: "posto", rotulo: "Posto/graduação" },
  { chave: "rg", rotulo: "RG" },
  { chave: "lotacao", rotulo: "Lotação (OPM)" },
  { chave: "quantidadeAntiga", rotulo: "Quantidade devolvida", numero: true },
  { chave: "loteAntigo", rotulo: "Lote devolvido (antigo)" },
  { chave: "quantidadeNova", rotulo: "Quantidade nova", numero: true },
  { chave: "loteNovo", rotulo: "Lote novo (carteirinha)" },
];

function TermoMunicao() {
  const [d, setD] = useState<DadosTermo>(EXEMPLO);
  const [gerando, setGerando] = useState(false);
  const faltando = camposFaltando(d);
  const automatico = useRef(false);

  // Dados vindos da extensão (clique em "Imprimir Carteirinha" no SisMatBel).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (!p.get("rg")) return;
    const lido: DadosTermo = {
      nome: p.get("nome") ?? "",
      posto: p.get("posto") ?? "",
      rg: p.get("rg") ?? "",
      lotacao: p.get("lotacao") ?? "",
      loteAntigo: p.get("loteAntigo") ?? "",
      quantidadeAntiga: Number(p.get("quantidadeAntiga")) || 0,
      loteNovo: p.get("loteNovo") ?? "",
      quantidadeNova: Number(p.get("quantidadeNova")) || 50,
    };
    setD(lido);
    if (p.get("auto") === "1" && !automatico.current && camposFaltando(lido).length === 0) {
      automatico.current = true;
      void gerar(lido);
    }
  }, []);

  // Operador logado: assina "Homologado por" no rodapé do termo.
  async function operadorLogado(): Promise<OperadorTermo> {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) throw new Error("Entre novamente para gerar o termo.");
    const { data: p } = await supabase.from("profiles").select("nome,posto,rg,id_funcional,funcao").eq("id", u.user.id).maybeSingle();
    if (!p?.nome || !p.posto || !p.rg) throw new Error("Complete seu nome, posto e RG em Operadores antes de gerar o termo.");
    return { nome: p.nome, posto: p.posto, rg: p.rg, idFuncional: p.id_funcional, funcao: p.funcao };
  }

  async function gerar(dados: DadosTermo = d) {
    setGerando(true);
    try {
      const blob = await gerarTermoMunicao(dados, await operadorLogado());
      baixarArquivo(blob, `Termo_Entrega_Municao_RG_${dados.rg.replace(/\D/g, "")}.docx`, blob.type);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar o termo.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <AppShell titulo="Termo de Munição" subtitulo="Teste do documento Word">
      <section className="surface-panel max-w-3xl space-y-5 p-8">
        <p className="text-sm text-muted-foreground">
          Gera o termo no modelo original (brasão, fonte e parágrafos) trocando só os dados em negrito.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {CAMPOS.map(({ chave, rotulo, numero }) => (
            <div key={chave} className="space-y-2">
              <Label htmlFor={chave}>{rotulo}</Label>
              <Input
                id={chave}
                type={numero ? "number" : "text"}
                value={String(d[chave])}
                onChange={(e) =>
                  setD((a) => ({ ...a, [chave]: numero ? Number(e.target.value) : e.target.value }))
                }
              />
            </div>
          ))}
        </div>
        {faltando.length > 0 && (
          <p className="rounded-md border border-destructive/60 bg-destructive/10 p-3 text-sm text-destructive">
            Falta preencher: {faltando.join(", ")}.
          </p>
        )}
        <Button onClick={() => gerar()} disabled={gerando || faltando.length > 0} className="gap-2">
          <FileText className="size-4" /> {gerando ? "Gerando..." : "Gerar termo (.docx)"}
        </Button>
      </section>
    </AppShell>
  );
}
