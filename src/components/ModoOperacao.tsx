import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, CheckCircle2, CircleAlert, LoaderCircle, PackageCheck, Printer, PrinterX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  lerModoLocal,
  normalizarModoOperacao,
  rotuloModoOperacao,
  salvarModoLocal,
  sincronizarModoExtensao,
  type ModoOperacao,
} from "@/lib/modo-operacao";
import { VERSAO_EXTENSAO } from "@/components/BaixarExtensao";

type Sincronia = "sincronizando" | "ok" | "erro";

export function ModoOperacaoCard() {
  const [modo, setModo] = useState<ModoOperacao>("troca");
  const [sincronia, setSincronia] = useState<Sincronia>("sincronizando");
  const [versao, setVersao] = useState("");
  const [erro, setErro] = useState("");
  const sequencia = useRef(0);

  async function escolher(novoModo: ModoOperacao, avisar: boolean) {
    const atual = ++sequencia.current;
    setModo(novoModo);
    salvarModoLocal(novoModo);
    setSincronia("sincronizando");
    setErro("");
    try {
      const resposta = await sincronizarModoExtensao(novoModo);
      if (atual !== sequencia.current) return;
      const confirmado = normalizarModoOperacao(resposta.modo);
      setModo(confirmado);
      setVersao(resposta.version ?? "");
      setSincronia("ok");
      if (avisar) toast.success(`Modo ${rotuloModoOperacao(confirmado)} sincronizado com a extensão.`);
    } catch (error) {
      if (atual !== sequencia.current) return;
      const mensagem = error instanceof Error ? error.message : "Não foi possível sincronizar o modo.";
      setSincronia("erro");
      setErro(mensagem);
      if (avisar) toast.error(`${mensagem} O modo escolhido ainda não está ativo na extensão.`);
    }
  }

  useEffect(() => {
    void escolher(lerModoLocal(), false);
  }, []);

  const opcoes = [
    {
      id: "troca" as const,
      titulo: "Troca de Munição",
      descricao: "Espelha no Controle, baixa o Word e abre a impressão do termo em duas vias.",
      icone: ArrowLeftRight,
      acao: Printer,
    },
    {
      id: "individual" as const,
      titulo: "Acautelamento Individual",
      descricao: "Espelha no Controle exatamente da mesma forma, sem gerar nem imprimir o termo.",
      icone: PackageCheck,
      acao: PrinterX,
    },
  ];

  return (
    <section className="surface-panel mb-6 p-5" aria-labelledby="titulo-modo-operacao">
      <div className="mb-4">
        <h2 id="titulo-modo-operacao" className="font-display text-xl uppercase">Escolha o processo antes de operar</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nos dois processos, RG, arma, munição e colete continuam sendo espelhados do SisMatBel para o Controle.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {opcoes.map((opcao) => {
          const ativo = modo === opcao.id;
          const Icone = opcao.icone;
          const Acao = opcao.acao;
          return (
            <Button
              key={opcao.id}
              type="button"
              variant={ativo ? "default" : "outline"}
              aria-pressed={ativo}
              className="h-auto min-h-32 w-full items-start justify-start whitespace-normal p-4 text-left"
              onClick={() => void escolher(opcao.id, true)}
            >
              <Icone className="mt-1 size-6 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-display text-lg uppercase">
                  {opcao.titulo}
                  {ativo && <CheckCircle2 className="size-5" aria-label="Modo ativo no momento" />}
                </span>
                <span className="mt-2 block text-sm font-normal leading-relaxed opacity-90">{opcao.descricao}</span>
                <span className="mt-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
                  <Acao className="size-4" />
                  {opcao.id === "troca" ? "Com termo de munição" : "Sem termo de munição"}
                </span>
              </span>
            </Button>
          );
        })}
      </div>

      <div className="mt-4 border-t border-border pt-4" role="status" aria-live="polite">
        <p className="font-semibold">Modo escolhido: {rotuloModoOperacao(modo)}</p>
        {sincronia === "sincronizando" && (
          <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Sincronizando a escolha com a extensão...
          </p>
        )}
        {sincronia === "ok" && (
          <p className="mt-1 flex items-center gap-2 text-sm text-success">
            <CheckCircle2 className="size-4" /> Modo ativo na extensão{versao ? ` (versão ${versao})` : ""}. A escolha fica salva neste Chrome.
          </p>
        )}
        {sincronia === "erro" && (
          <div className="mt-2 rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive-foreground">
            <p className="flex items-start gap-2 font-semibold"><CircleAlert className="mt-0.5 size-4 shrink-0" /> Modo ainda NÃO sincronizado com a extensão.</p>
            <p className="mt-1">{erro}</p>
            <p className="mt-1">Instale ou atualize para a extensão {VERSAO_EXTENSAO}, recarregue esta página e clique novamente no processo desejado antes de operar.</p>
          </div>
        )}
      </div>
    </section>
  );
}
