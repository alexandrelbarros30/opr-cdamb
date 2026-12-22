import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { baixarArquivo } from "@/lib/baixar-arquivo";
import { imprimirTermo } from "@/lib/imprimir-docx";
import { supabase } from "@/integrations/supabase/client";
import { camposFaltando, gerarTermoMunicao, type DadosTermo, type OperadorTermo } from "@/lib/termo-municao";
import { chaveTermo, criarGeracaoUnica } from "@/lib/termo-geracao";
import { registrarTrocaMunicao } from "@/lib/relatorio-municao.functions";

export const Route = createFileRoute("/_authenticated/termo-municao")({
  head: () => ({ meta: [
    { title: "Termo de entrega de munição — CDAMB" },
    { name: "description", content: "Emissão do termo de entrega e devolução de munição do CDAMB." },
    { property: "og:title", content: "Termo de entrega de munição — CDAMB" },
    { property: "og:description", content: "Emissão do termo de entrega e devolução de munição do CDAMB." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TermoMunicao,
});

// Não registrar dados de exemplo como atendimento real.
const EXEMPLO: DadosTermo = {
  nome: "",
  posto: "",
  rg: "",
  lotacao: "",
  quantidadeAntiga: 50,
  loteAntigo: "",
  quantidadeNova: 50,
  loteNovo: "",
};

// Campos que o operador confere/digita: devolução da munição.
const CAMPOS_DEVOLUCAO: { chave: keyof DadosTermo; rotulo: string; numero?: boolean }[] = [
  { chave: "quantidadeAntiga", rotulo: "Quantidade devolvida", numero: true },
  { chave: "loteAntigo", rotulo: "Lote devolvido" },
];

// Dados espelhados do SisMatBel: o operador não mexe neles.
const CAMPOS_ESPELHADOS: { chave: keyof DadosTermo; rotulo: string; numero?: boolean }[] = [
  { chave: "nome", rotulo: "Nome completo" },
  { chave: "posto", rotulo: "Posto/graduação" },
  { chave: "rg", rotulo: "RG" },
  { chave: "lotacao", rotulo: "Lotação (OPM)" },
  { chave: "quantidadeNova", rotulo: "Quantidade nova", numero: true },
  { chave: "loteNovo", rotulo: "Lote novo (carteirinha)" },
];

function TermoMunicao() {
  const registrar = useServerFn(registrarTrocaMunicao);
  const queryClient = useQueryClient();
  const registro = useMutation({ mutationFn: registrar, onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["relatorio-municao"] }); } });
  const [d, setD] = useState<DadosTermo>(EXEMPLO);
  const [gerando, setGerando] = useState(false);
  const [viaExtensao, setViaExtensao] = useState(false);
  // Só trava campos que a extensão realmente trouxe; os vazios ficam editáveis.
  const [travados, setTravados] = useState<Set<keyof DadosTermo>>(new Set());
  const faltando = camposFaltando(d);
  const automatico = useRef(false);
  const gerarUmaVez = useRef(criarGeracaoUnica());
  const [ultimaGeracao, setUltimaGeracao] = useState("");
  const jaGerado = ultimaGeracao === chaveTermo(d);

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
      quantidadeAntiga: Number(p.get("quantidadeAntiga")) || 50,
      loteNovo: p.get("loteNovo") ?? "",
      quantidadeNova: Number(p.get("quantidadeNova")) || 50,
    };
    setD(lido);
    setViaExtensao(true);
    setTravados(new Set(CAMPOS_ESPELHADOS.map((c) => c.chave).filter((k) => { const v = lido[k]; return typeof v === "number" ? v > 0 : v.trim() !== ""; })));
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

  async function gerar(dados: DadosTermo = d, forcar = false) {
    setGerando(true);
    try {
      await gerarUmaVez.current(dados, async () => {
        const op = await operadorLogado();
        const emissao = new Date();
        const blob = await gerarTermoMunicao(dados, op, emissao);
        await registro.mutateAsync({ data: dados });
        baixarArquivo(blob, `Termo_Entrega_Municao_RG_${dados.rg.replace(/\D/g, "")}.docx`, blob.type);
        setUltimaGeracao(chaveTermo(dados));
        void imprimirTermo(dados, op, "Termo de Entrega de Munição", emissao).catch(() => toast.error("Termo salvo em Downloads, mas a impressão não abriu."));
      }, forcar);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar o termo.");
    } finally {
      setGerando(false);
    }
  }

  return (
    <AppShell titulo="Termo de Munição" subtitulo="Documento Word do CDAMB">
      <section className="surface-panel max-w-3xl space-y-5 p-8">
        <p className="text-sm text-muted-foreground">
          Gera o termo no modelo original (brasão, fonte e parágrafos) trocando só os dados em negrito.
        </p>
        <p className="text-sm text-muted-foreground">O termo é registrado automaticamente no relatório antes do download. Reimprimir os mesmos dados no mesmo dia não aumenta o total.</p>

        <div className="rounded-lg border-2 border-primary/50 bg-primary/5 p-5">
          <p className="text-base font-bold uppercase tracking-wide text-primary">
            Conferência da devolução
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Preencha somente estes dois campos. O restante vem do SisMatBel.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {CAMPOS_DEVOLUCAO.map(({ chave, rotulo, numero }) => (
              <div key={chave} className="space-y-2">
                <Label htmlFor={chave} className="text-base font-semibold">
                  {rotulo}
                </Label>
                <Input
                  id={chave}
                  type="text"
                  value={numero && !d[chave] ? "" : String(d[chave])}
                  inputMode={numero ? "numeric" : undefined}
                  placeholder={numero ? "Ex.: 48" : "Ex.: EWK60"}
                  onChange={(e) =>
                    setD((a) => ({ ...a, [chave]: numero ? Number(e.target.value.replace(/\D/g, "")) || 0 : e.target.value }))
                  }
                  className={cn(
                    "h-14 border-primary/50 bg-background px-4 text-2xl font-bold tracking-wide",
                    numero && "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
                  )}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm uppercase tracking-wide text-muted-foreground">
            Dados espelhados do SisMatBel
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {CAMPOS_ESPELHADOS.map(({ chave, rotulo, numero }) => (
              <div key={chave} className="space-y-1">
                <Label htmlFor={chave} className="text-sm text-muted-foreground">
                  {rotulo}
                </Label>
                <Input
                  id={chave}
                  type={numero ? "number" : "text"}
                  value={String(d[chave])}
                  readOnly={travados.has(chave)}
                  aria-readonly={viaExtensao}
                  onChange={(e) =>
                    setD((a) => ({ ...a, [chave]: numero ? Number(e.target.value) : e.target.value }))
                  }
                  className={cn("text-sm", viaExtensao && "cursor-default opacity-90")}
                />
              </div>
            ))}
          </div>
          {viaExtensao && (
            <p className="text-sm text-muted-foreground">
              Estes campos são espelhados automaticamente e não devem ser alterados aqui.
            </p>
          )}
        </div>

        {faltando.length > 0 && (
          <p className="rounded-md border border-destructive/60 bg-destructive/10 p-3 text-sm text-destructive">
            Falta preencher: {faltando.join(", ")}.
          </p>
        )}
        <Button onClick={() => gerar(d, true)} disabled={gerando || faltando.length > 0} className="gap-2">
          <FileText className="size-4" /> {gerando ? "Gerando..." : jaGerado ? "Baixar e imprimir novamente" : "Gerar e imprimir termo"}
        </Button>
      </section>
    </AppShell>
  );
}
