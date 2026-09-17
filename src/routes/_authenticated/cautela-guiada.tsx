import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import {
  buscarPolicial,
  criarCautela,
  listarDisponiveis,
} from "@/lib/sismatbel.functions";
import { imprimirDocumento } from "@/lib/impressao";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/cautela-guiada")({
  head: () => ({
    meta: [
      { title: "Cadastro guiado de cautela — SisMatBel" },
      {
        name: "description",
        content:
          "Passo a passo para cautelar arma, munição e colete com preenchimento e validação automáticos.",
      },
      { property: "og:title", content: "Cadastro guiado de cautela — SisMatBel" },
      {
        property: "og:description",
        content:
          "Passo a passo para cautelar arma, munição e colete com preenchimento e validação automáticos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CautelaGuiada,
});

const ACESSORIOS = ["Mabbleta", "Municiador", "Back Strap", "Kit", "Coldre"];
const PASSOS = ["Policial", "Arma", "Munição", "Colete", "Revisão"];

type PolicialInfo = Awaited<ReturnType<typeof buscarPolicial>>;

function CautelaGuiada() {
  const queryClient = useQueryClient();
  const buscar = useServerFn(buscarPolicial);
  const disponiveis = useServerFn(listarDisponiveis);
  const criar = useServerFn(criarCautela);

  const [passo, setPasso] = useState(0);
  const [rg, setRg] = useState("");
  const [dados, setDados] = useState<Extract<PolicialInfo, { encontrado: true }> | null>(null);

  const [incluirArma, setIncluirArma] = useState(true);
  const [armaId, setArmaId] = useState("");
  const [autArma, setAutArma] = useState("");
  const [carregadores, setCarregadores] = useState("2");
  const [acessorios, setAcessorios] = useState<string[]>(["Mabbleta", "Kit"]);
  const [obsArma, setObsArma] = useState("");

  const [incluirMunicao, setIncluirMunicao] = useState(true);
  const [loteId, setLoteId] = useState("");
  const [quantidade, setQuantidade] = useState("50");

  const [incluirColete, setIncluirColete] = useState(false);
  const [coleteId, setColeteId] = useState("");
  const [autColete, setAutColete] = useState("");
  const [obsColete, setObsColete] = useState("");

  const [resultado, setResultado] = useState<Awaited<ReturnType<typeof criarCautela>> | null>(
    null,
  );

  const estoque = useQuery({
    queryKey: ["disponiveis"],
    queryFn: () => disponiveis({}),
    enabled: passo > 0,
  });

  // Pré-seleciona o primeiro item disponível de cada categoria assim que o
  // estoque chega, para que o operador só troque quando precisar.
  useEffect(() => {
    const dados = estoque.data;
    if (!dados) return;
    setArmaId((atual) => atual || dados.armas[0]?.id || "");
    setLoteId((atual) => atual || dados.lotes[0]?.id || "");
    setColeteId((atual) => atual || dados.coletes[0]?.id || "");
  }, [estoque.data]);

  const buscaMutation = useMutation({
    mutationFn: (valor: string) => buscar({ data: { rg: valor } }),
    onSuccess: (res) => {
      if (!res.encontrado) {
        toast.error(`Nenhum policial encontrado com o RG ${res.rg}.`);
        setDados(null);
        return;
      }
      setDados(res);
      const autArmaLivre = res.autorizacoes.find((a) => a.tipo === "ARMA");
      const autColeteLivre = res.autorizacoes.find((a) => a.tipo === "COLETE");
      if (autArmaLivre) setAutArma(autArmaLivre.numero);
      if (autColeteLivre) setAutColete(autColeteLivre.numero);
      setPasso(1);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const criarMutation = useMutation({
    mutationFn: () =>
      criar({
        data: {
          rg,
          arma: incluirArma
            ? {
                armaId,
                autorizacao: autArma,
                qntCarregador: Number(carregadores || 0),
                acessorios,
                observacoes: obsArma,
              }
            : null,
          municao: incluirMunicao
            ? { loteId, quantidade: Number(quantidade || 0) }
            : null,
          colete: incluirColete
            ? { coleteId, autorizacao: autColete, observacoes: obsColete }
            : null,
        },
      }),
    onSuccess: (res) => {
      setResultado(res);
      setPasso(5);
      queryClient.invalidateQueries();
      toast.success("Cautela registrada com sucesso.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const armaSelecionada = estoque.data?.armas.find((a) => a.id === armaId);
  const loteSelecionado = estoque.data?.lotes.find((l) => l.id === loteId);
  const coleteSelecionado = estoque.data?.coletes.find((c) => c.id === coleteId);

  const bloqueios: string[] = [];
  if (dados && !dados.policial.condicao_avaliada)
    bloqueios.push("Condição do policial a avaliar — cautela bloqueada.");
  if (incluirArma && (!armaId || !autArma)) bloqueios.push("Informe arma e nº de autorização.");
  if (incluirMunicao && (!loteId || Number(quantidade) <= 0))
    bloqueios.push("Informe lote e quantidade de munição.");
  if (
    incluirMunicao &&
    loteSelecionado &&
    Number(quantidade) > loteSelecionado.quantidade_disponivel
  )
    bloqueios.push(
      `Estoque insuficiente: lote ${loteSelecionado.lote} tem ${loteSelecionado.quantidade_disponivel} un.`,
    );
  if (incluirColete && (!coleteId || !autColete))
    bloqueios.push("Informe colete e nº de autorização.");
  if (!incluirArma && !incluirMunicao && !incluirColete)
    bloqueios.push("Selecione ao menos um item para cautelar.");

  return (
    <AppShell titulo="Cadastro Guiado" subtitulo="Nova Cautela">
      <ol className="mb-8 flex flex-wrap gap-3">
        {PASSOS.map((nome, i) => (
          <li
            key={nome}
            className={`flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm ${
              i === passo
                ? "border-primary bg-primary/15 text-primary"
                : i < passo
                  ? "border-success/60 text-success"
                  : "border-border text-muted-foreground"
            }`}
          >
            <span className="font-display">{i + 1}</span> {nome}
          </li>
        ))}
      </ol>

      {passo === 0 && (
        <section className="surface-panel max-w-xl space-y-4 p-8">
          <h2 className="font-display text-2xl uppercase">Digite o RG do policial militar</h2>
          <p className="text-sm text-muted-foreground">
            Digite o RG sem ponto. Os dados do militar são preenchidos automaticamente.
          </p>
          <div className="flex gap-2">
            <Input
              value={rg}
              onChange={(e) => setRg(e.target.value)}
              placeholder="112038"
              onKeyDown={(e) => e.key === "Enter" && rg && buscaMutation.mutate(rg)}
            />
            <Button
              onClick={() => buscaMutation.mutate(rg)}
              disabled={!rg || buscaMutation.isPending}
              className="gap-2"
            >
              <Search className="size-4" /> Buscar
            </Button>
          </div>
        </section>
      )}

      {dados && passo > 0 && (
        <div className="surface-panel mb-6 grid gap-3 p-6 sm:grid-cols-2 lg:grid-cols-4">
          <Campo rotulo="RG" valor={dados.policial.rg} />
          <Campo rotulo="Nome" valor={dados.policial.nome} />
          <Campo rotulo="GH" valor={dados.policial.gh} />
          <Campo rotulo="OPM" valor={dados.policial.opm} />
          <Campo rotulo="Comportamento" valor={dados.policial.comportamento} />
          <Campo rotulo="Sit. Sanitária" valor={dados.policial.sit_sanitaria || "—"} />
          <Campo rotulo="Cautelas ativas" valor={String(dados.cautelas.length)} />
          {!dados.policial.condicao_avaliada && (
            <span className="flex items-center gap-2 self-center rounded-md bg-destructive px-3 py-2 text-sm text-destructive-foreground">
              <AlertTriangle className="size-4" /> Condição a avaliar
            </span>
          )}
        </div>
      )}

      {passo === 1 && (
        <section className="surface-panel space-y-5 p-8">
          <Cabecalho
            titulo="Adicionar arma à cautela"
            marcado={incluirArma}
            aoAlternar={setIncluirArma}
          />
          {incluirArma && (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label>Nº Autorização</Label>
                  <Input value={autArma} onChange={(e) => setAutArma(e.target.value)} />
                  {dados?.autorizacoes.some((a) => a.numero === autArma) && (
                    <p className="text-xs text-success">Autorização válida e vinculada ao RG.</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label>Nº Arma</Label>
                  <Select value={armaId} onValueChange={setArmaId}>
                    <SelectTrigger>
                      <SelectValue placeholder="SELECIONE" />
                    </SelectTrigger>
                    <SelectContent>
                      {(estoque.data?.armas ?? []).map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.numero} — {a.tipo} {a.calibre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Qnt. Carregador</Label>
                  <Input
                    type="number"
                    min={0}
                    value={carregadores}
                    onChange={(e) => setCarregadores(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5">
                {ACESSORIOS.map((item) => (
                  <label key={item} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={acessorios.includes(item)}
                      onCheckedChange={(v) =>
                        setAcessorios((atual) =>
                          v ? [...atual, item] : atual.filter((a) => a !== item),
                        )
                      }
                    />
                    {item}
                  </label>
                ))}
              </div>

              <Textarea
                placeholder="Observações.."
                value={obsArma}
                onChange={(e) => setObsArma(e.target.value)}
              />
            </div>
          )}
          <Navegacao aoVoltar={() => setPasso(0)} aoAvancar={() => setPasso(2)} />
        </section>
      )}

      {passo === 2 && (
        <section className="surface-panel space-y-5 p-8">
          <Cabecalho
            titulo="Adicionar munições à cautela"
            marcado={incluirMunicao}
            aoAlternar={setIncluirMunicao}
          />
          {incluirMunicao && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Lote</Label>
                <Select value={loteId} onValueChange={setLoteId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Número do lote" />
                  </SelectTrigger>
                  <SelectContent>
                    {(estoque.data?.lotes ?? []).map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.lote} — {l.calibre} ({l.quantidade_disponivel} un.)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Quantidade</Label>
                <Input
                  type="number"
                  min={1}
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                />
                {loteSelecionado && (
                  <p className="text-xs text-muted-foreground">
                    Disponível: {loteSelecionado.quantidade_disponivel} un.
                  </p>
                )}
              </div>
            </div>
          )}
          <Navegacao aoVoltar={() => setPasso(1)} aoAvancar={() => setPasso(3)} />
        </section>
      )}

      {passo === 3 && (
        <section className="surface-panel space-y-5 p-8">
          <Cabecalho
            titulo="Adicionar colete"
            marcado={incluirColete}
            aoAlternar={setIncluirColete}
          />
          {incluirColete && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Nº Autorização (Ofício)</Label>
                  <Input value={autColete} onChange={(e) => setAutColete(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Nº do Colete</Label>
                  <Select value={coleteId} onValueChange={setColeteId}>
                    <SelectTrigger>
                      <SelectValue placeholder="SELECIONE" />
                    </SelectTrigger>
                    <SelectContent>
                      {(estoque.data?.coletes ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.numero}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Textarea
                placeholder="Observações.."
                value={obsColete}
                onChange={(e) => setObsColete(e.target.value)}
              />
            </div>
          )}
          <Navegacao aoVoltar={() => setPasso(2)} aoAvancar={() => setPasso(4)} />
        </section>
      )}

      {passo === 4 && (
        <section className="surface-panel space-y-5 p-8">
          <h2 className="font-display text-2xl uppercase">Revisão e confirmação</h2>
          <ul className="space-y-2 text-sm">
            {incluirArma && (
              <li>
                <strong>Arma:</strong> {armaSelecionada?.numero ?? "—"} • autorização {autArma} •{" "}
                {carregadores} carregador(es) • {acessorios.join(", ") || "sem acessórios"}
              </li>
            )}
            {incluirMunicao && (
              <li>
                <strong>Munição:</strong> {quantidade} un. do lote {loteSelecionado?.lote ?? "—"}
              </li>
            )}
            {incluirColete && (
              <li>
                <strong>Colete:</strong> {coleteSelecionado?.numero ?? "—"} • autorização{" "}
                {autColete}
              </li>
            )}
          </ul>
          <p className="text-sm text-muted-foreground">
            Número da cautela, data e validade (3 anos para arma e colete, 1 ano para munição) são
            gerados automaticamente ao confirmar.
          </p>

          {bloqueios.length > 0 && (
            <div className="rounded-md border border-destructive/60 bg-destructive/10 p-4 text-sm">
              {bloqueios.map((b) => (
                <p key={b} className="flex items-center gap-2 text-destructive-foreground">
                  <AlertTriangle className="size-4 text-destructive" /> {b}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-between">
            <Button variant="outline" onClick={() => setPasso(3)} className="gap-2">
              <ArrowLeft className="size-4" /> Voltar
            </Button>
            <Button
              onClick={() => criarMutation.mutate()}
              disabled={bloqueios.length > 0 || criarMutation.isPending}
              className="gap-2"
            >
              <Check className="size-4" />
              {criarMutation.isPending ? "Salvando..." : "Confirmar cautela"}
            </Button>
          </div>
        </section>
      )}

      {passo === 5 && resultado && (
        <section className="surface-panel space-y-5 p-8">
          <h2 className="font-display text-2xl uppercase text-success">Cautela registrada</h2>
          <ul className="space-y-1 text-sm">
            {resultado.criadas.map((c) => (
              <li key={c.numero}>
                <strong>{c.numero}</strong> — {c.tipo}: {c.item}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              className="gap-2"
              onClick={() =>
                imprimirDocumento({
                  titulo: "Carteirinha de Cautela",
                  policial: resultado.policial,
                  dataCautela: resultado.dataCautela,
                  criadas: resultado.criadas,
                })
              }
            >
              <Printer className="size-4" /> Imprimir carteirinha
            </Button>
            <Button
              variant="outline"
              className="gap-2"
              onClick={() =>
                imprimirDocumento({
                  titulo: "Certificado de Cautela",
                  policial: resultado.policial,
                  dataCautela: resultado.dataCautela,
                  criadas: resultado.criadas,
                })
              }
            >
              <Printer className="size-4" /> Imprimir certificado
            </Button>
            <Button asChild variant="ghost">
              <Link to="/cautelas">Ver todas as cautelas</Link>
            </Button>
            <Button
              onClick={() => {
                setPasso(0);
                setRg("");
                setDados(null);
                setResultado(null);
                setArmaId("");
                setLoteId("");
                setColeteId("");
              }}
            >
              Nova cautela
            </Button>
          </div>
        </section>
      )}
    </AppShell>
  );
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <p className="font-display text-xs uppercase tracking-widest text-muted-foreground">
        {rotulo}
      </p>
      <p className="text-base">{valor}</p>
    </div>
  );
}

function Cabecalho({
  titulo,
  marcado,
  aoAlternar,
}: {
  titulo: string;
  marcado: boolean;
  aoAlternar: (v: boolean) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl uppercase">{titulo}</h2>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={marcado} onCheckedChange={(v) => aoAlternar(Boolean(v))} />
        Incluir nesta cautela
      </label>
    </div>
  );
}

function Navegacao({ aoVoltar, aoAvancar }: { aoVoltar: () => void; aoAvancar: () => void }) {
  return (
    <div className="flex justify-between pt-2">
      <Button variant="outline" onClick={aoVoltar} className="gap-2">
        <ArrowLeft className="size-4" /> Voltar
      </Button>
      <Button onClick={aoAvancar} className="gap-2">
        Avançar <ArrowRight className="size-4" />
      </Button>
    </div>
  );
}
