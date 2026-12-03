import { exigirAdmin } from "@/lib/admin-guard";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import * as XLSX from "xlsx";
import { LoaderCircle, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { matrizHtml, lerArmas, lerColetes, lerMunicoes, montarGuias, type Guia, type LinhaArma, type LinhaColete, type LinhaMunicao } from "@/lib/cadastro-massa";
import { cadastrarGuiasMassa, verificarAcessoMassa } from "@/lib/cadastro-massa.functions";

export const Route = createFileRoute("/_authenticated/cadastro-massa")({
  beforeLoad: exigirAdmin,
  head: () => ({
    meta: [
      { title: "Cadastro em massa — Material Bélico" },
      { name: "description", content: "Upload das planilhas de armas, coletes e munição para cadastro em massa por data de acautelamento." },
      { property: "og:title", content: "Cadastro em massa — Material Bélico" },
      { property: "og:description", content: "Guias de cautela individual geradas a partir das planilhas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CadastroMassa,
});

async function matriz(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const html = matrizHtml(bytes);
  if (html) return html;
  const wb = XLSX.read(bytes, { raw: true });
  return XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, defval: "", raw: false });
}
const hojeIso = () => new Date().toISOString().slice(0, 10);

function CadastroMassa() {
  const verificar = useServerFn(verificarAcessoMassa);
  const cadastrar = useServerFn(cadastrarGuiasMassa);
  const [acesso, setAcesso] = useState<boolean | null>(null);
  const [armas, setArmas] = useState<LinhaArma[]>([]);
  const [coletes, setColetes] = useState<LinhaColete[]>([]);
  const [municoes, setMunicoes] = useState<LinhaMunicao[]>([]);
  const [data, setData] = useState(hojeIso());
  const [busca, setBusca] = useState("");
  const [obs, setObs] = useState<Record<string, string>>({});
  const [obsGeral, setObsGeral] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultados, setResultados] = useState<Record<string, { ok: boolean; detalhe: string }>>({});

  useEffect(() => { verificar().then((r) => setAcesso(r.autorizado)).catch(() => setAcesso(false)); }, [verificar]);

  const guias = useMemo(() => montarGuias(data, armas, coletes, municoes), [data, armas, coletes, municoes]);
  const filtradas = guias.filter((g) => !busca || `${g.rg} ${g.nome} ${g.opm}`.toUpperCase().includes(busca.toUpperCase()));

  async function carregar(tipo: "arma" | "colete" | "municao", f?: File) {
    if (!f) return;
    try {
      const m = await matriz(f);
      if (tipo === "arma") setArmas(lerArmas(m)); else if (tipo === "colete") setColetes(lerColetes(m)); else setMunicoes(lerMunicoes(m));
      toast.success(`${f.name} carregada.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Planilha inválida."); }
  }

  async function enviar() {
    if (!guias.length || !confirm(`Cadastrar ${guias.length} guia(s) com data ${data.split("-").reverse().join("/")}?`)) return;
    setEnviando(true);
    try {
      for (let i = 0; i < guias.length; i += 50) {
        const parte = guias.slice(i, i + 50).map((g: Guia) => ({
          rg: g.rg, nome: g.nome, gh: g.gh, opm: g.opm, data: g.data, observacoes: (obs[g.rg] ?? obsGeral).slice(0, 500),
          armas: g.armas.map(({ numero, modelo, calibre }) => ({ numero, modelo, calibre })),
          coletes: g.coletes.map(({ numero, tamanho }) => ({ numero, tamanho })),
          municoes: g.municoes.map(({ lote, calibre, quantidade }) => ({ lote, calibre, quantidade })),
        }));
        const r = await cadastrar({ data: { guias: parte } });
        setResultados((a) => ({ ...a, ...Object.fromEntries(r.map((x) => [x.rg, x])) }));
      }
      toast.success("Cadastro concluído. Veja a situação em cada guia.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha no cadastro."); }
    finally { setEnviando(false); }
  }

  if (acesso === null) return <AppShell titulo="Cadastro em massa"><LoaderCircle className="size-6 animate-spin" /></AppShell>;
  if (!acesso) return <AppShell titulo="Cadastro em massa"><p className="text-muted-foreground">Tela restrita ao usuário RG 88876.</p></AppShell>;

  const upload = (rotulo: string, qtd: number, tipo: "arma" | "colete" | "municao") => (
    <label className="surface-panel flex cursor-pointer flex-col items-center gap-2 p-5 text-center">
      <Upload className="size-5 text-primary" />
      <span className="font-display uppercase">{rotulo}</span>
      <span className="text-xs text-muted-foreground">{qtd ? `${qtd} linha(s) lidas` : "Selecionar .xls/.xlsx"}</span>
      <input type="file" accept=".xls,.xlsx,.csv" className="hidden" onChange={(e) => carregar(tipo, e.target.files?.[0])} />
    </label>
  );

  return (
    <AppShell titulo="Cadastro em massa" subtitulo="Material bélico">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-3">
          {upload("Planilha de armas", armas.length, "arma")}
          {upload("Planilha de coletes", coletes.length, "colete")}
          {upload("Planilha de munição", municoes.length, "municao")}
        </div>
        <div className="surface-panel grid gap-4 p-5 md:grid-cols-[200px_1fr_1fr_auto] md:items-end">
          <div className="space-y-2"><Label>Data de acautelamento</Label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
          <div className="space-y-2"><Label>Pesquisar RG / nome / OPM</Label><div className="relative"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" value={busca} onChange={(e) => setBusca(e.target.value)} /></div></div>
          <div className="space-y-2"><Label>Observações (padrão para todas)</Label><Input value={obsGeral} maxLength={500} onChange={(e) => setObsGeral(e.target.value)} /></div>
          <Button onClick={enviar} disabled={enviando || !guias.length} className="gap-2">{enviando && <LoaderCircle className="size-4 animate-spin" />}Cadastrar {guias.length} guia(s)</Button>
        </div>
        <p className="text-sm text-muted-foreground">{guias.length} policial(is) com itens em {data.split("-").reverse().join("/")} · {guias.reduce((s, g) => s + g.armas.length, 0)} armas · {guias.reduce((s, g) => s + g.coletes.length, 0)} coletes · {guias.reduce((s, g) => s + g.municoes.reduce((t, m) => t + m.quantidade, 0), 0)} munições</p>
        <div className="max-h-[70vh] space-y-3 overflow-auto">
          {filtradas.slice(0, 300).map((g, i) => {
            const r = resultados[g.rg];
            return (
              <div key={g.rg} className="surface-panel grid gap-3 p-4 text-sm lg:grid-cols-5">
                <div><p className="font-display uppercase text-muted-foreground">#{i + 1} Policial</p><p className="font-semibold">{g.gh} {g.nome}</p><p>RG {g.rg} · {g.opm}</p></div>
                <div><p className="font-display uppercase text-muted-foreground">Armamento</p>{g.armas.length ? g.armas.map((a) => <p key={a.numero}>{a.modelo} {a.calibre} — {a.numero}</p>) : <p className="text-muted-foreground">—</p>}</div>
                <div><p className="font-display uppercase text-muted-foreground">Munição</p>{g.municoes.length ? g.municoes.map((m) => <p key={m.lote}>{m.quantidade} un. {m.calibre} — lote {m.lote}</p>) : <p className="text-muted-foreground">—</p>}</div>
                <div><p className="font-display uppercase text-muted-foreground">Colete</p>{g.coletes.length ? g.coletes.map((c) => <p key={c.numero}>{c.numero} ({c.tamanho})</p>) : <p className="text-muted-foreground">—</p>}</div>
                <div className="space-y-1"><p className="font-display uppercase text-muted-foreground">Observações</p>
                  <Textarea rows={2} maxLength={500} value={obs[g.rg] ?? obsGeral} onChange={(e) => setObs((o) => ({ ...o, [g.rg]: e.target.value }))} />
                  {r && <p className={r.ok ? "text-success" : "text-destructive"}>{r.detalhe}</p>}
                </div>
              </div>
            );
          })}
          {filtradas.length > 300 && <p className="text-sm text-muted-foreground">Mostrando 300 de {filtradas.length}; use a pesquisa. Todas serão cadastradas.</p>}
        </div>
      </div>
    </AppShell>
  );
}
