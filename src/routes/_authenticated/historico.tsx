import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listarHistorico, type LinhaHistorico } from "@/lib/historico.functions";

export const Route = createFileRoute("/_authenticated/historico")({
  head: () => ({
    meta: [
      { title: "Histórico de automações — SisMatBel" },
      { name: "description", content: "Consulta das automações realizadas, com status e relatório completo de cada execução." },
      { property: "og:title", content: "Histórico de automações — SisMatBel" },
      { property: "og:description", content: "Relatório completo das automações SEI e SisMatBel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HistoricoPage,
});

const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR");
const sel = "h-9 w-full rounded-md border border-border bg-background px-3 text-sm";

function HistoricoPage() {
  const listar = useServerFn(listarHistorico);
  const [registros, setRegistros] = useState<LinhaHistorico[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [automacao, setAutomacao] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [loteId, setLoteId] = useState("");
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");

  async function buscar() {
    setCarregando(true);
    try {
      const r = await listar({ data: { tipo: "", automacao: "", de, ate, limite: 2000 } });
      setRegistros(r);
      setLoteId("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao buscar histórico.");
    } finally {
      setCarregando(false);
    }
  }
  useEffect(() => { void buscar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const automacoes = useMemo(() => [...new Set(registros.map((r) => r.automacao))].sort(), [registros]);
  const lotes = useMemo(() => registros.filter((r) => !automacao || r.automacao === automacao), [registros, automacao]);
  const lote = lotes.find((r) => r.id === loteId) ?? null;

  const linhas = useMemo(() => {
    if (!lote) return [];
    const q = busca.trim().toLowerCase();
    return lote.detalhes
      .map((d, i) => ({ ordem: i + 1, ...d }))
      .filter((d) => (status === "" ? true : status === "ok" ? d.ok : !d.ok))
      .filter((d) => !q || `${d.id} ${d.detalhe}`.toLowerCase().includes(q));
  }, [lote, status, busca]);

  function baixar(nome: string, conteudo: string, tipo: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome;
    a.click();
  }
  function exportar(formato: "csv" | "txt" | "pdf") {
    if (!lote) return;
    const cab = `${lote.automacao} — ${dataHora(lote.criado_em)} — ${lote.usuario}\n${lote.resumo}`;
    if (formato === "csv") {
      const rows = [["Ordem", "Processo/RG", "Status", "O que foi realizado/entregue"], ...linhas.map((l) => [l.ordem, l.id, l.ok ? "Concluído" : "Erro", l.detalhe])];
      baixar("historico-automacao.csv", "\ufeff" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n"), "text/csv");
    } else if (formato === "txt") {
      baixar("historico-automacao.txt", cab + "\n\n" + linhas.map((l) => `${l.ordem}\t${l.id}\t${l.ok ? "Concluído" : "Erro"}\t${l.detalhe}`).join("\n"), "text/plain");
    } else {
      const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
      const j = window.open("", "_blank");
      if (!j) return;
      j.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Histórico</title><style>body{font-family:Georgia,serif;padding:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px;font-size:12px;text-align:left}</style></head><body><h2>${esc(lote.automacao)}</h2><p>${esc(dataHora(lote.criado_em))} · ${esc(lote.usuario)}<br>${esc(lote.resumo)}</p><table><thead><tr><th>Ordem</th><th>Processo/RG</th><th>Status</th><th>O que foi realizado/entregue</th></tr></thead><tbody>${linhas.map((l) => `<tr><td>${l.ordem}</td><td>${esc(l.id)}</td><td>${l.ok ? "Concluído" : "Erro"}</td><td>${esc(l.detalhe)}</td></tr>`).join("")}</tbody></table><script>onload=()=>print()</script></body></html>`);
      j.document.close();
    }
  }

  return (
    <AppShell titulo="Histórico de automações" subtitulo="Relatório completo">
      <div className="space-y-6">
        <section className="surface-panel grid gap-4 p-5 md:grid-cols-5">
          <div className="space-y-2 md:col-span-2">
            <Label>Automação</Label>
            <select className={sel} value={automacao} onChange={(e) => { setAutomacao(e.target.value); setLoteId(""); }}>
              <option value="">Todas</option>
              {automacoes.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="space-y-2"><Label>De</Label><Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
          <div className="space-y-2"><Label>Até</Label><Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
          <div className="flex items-end">
            <Button className="w-full gap-2" onClick={() => void buscar()} disabled={carregando}>
              {carregando ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />} Buscar
            </Button>
          </div>
          <div className="space-y-2 md:col-span-5">
            <Label>Execução (data e hora)</Label>
            <select className={sel} value={loteId} onChange={(e) => setLoteId(e.target.value)}>
              <option value="">{lotes.length ? `Escolha uma das ${lotes.length} execução(ões)` : "Nenhum registro no período"}</option>
              {lotes.map((r) => (
                <option key={r.id} value={r.id}>{dataHora(r.criado_em)} — {r.automacao} — {r.acertos}/{r.total} concluído(s), {r.erros} erro(s)</option>
              ))}
            </select>
          </div>
        </section>

        {lote && (
          <section className="surface-panel space-y-4 p-5">
            <div>
              <h2 className="font-display text-2xl uppercase">{lote.automacao}</h2>
              <p className="text-sm text-muted-foreground">{dataHora(lote.criado_em)} · {lote.usuario} · {lote.resumo}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              {[["Total", lote.total], ["Concluídos", lote.acertos], ["Erros", lote.erros], ["Aproveitamento", lote.total ? `${Math.round((lote.acertos / lote.total) * 100)}%` : "—"]].map(([t, v]) => (
                <div key={t} className="rounded-md border border-border bg-muted/30 p-3"><p className="text-xs uppercase text-muted-foreground">{t}</p><p className="font-display text-2xl">{v}</p></div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos os status</option>
                <option value="ok">Concluídos</option>
                <option value="erro">Erros</option>
              </select>
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar processo, RG ou texto" className="h-9 max-w-xs" />
              <Button size="sm" variant="outline" onClick={() => exportar("csv")}><Download className="size-4" /> Excel</Button>
              <Button size="sm" variant="outline" onClick={() => exportar("pdf")}>PDF</Button>
              <Button size="sm" variant="outline" onClick={() => exportar("txt")}>TXT</Button>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs uppercase text-muted-foreground">
                  <tr><th className="p-2">Ordem</th><th className="p-2">Processo / RG</th><th className="p-2">Status</th><th className="p-2">O que foi realizado / entregue</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {linhas.map((l) => (
                    <tr key={l.ordem}>
                      <td className="p-2 text-muted-foreground">{l.ordem}</td>
                      <td className="whitespace-nowrap p-2">{l.id}</td>
                      <td className={`p-2 font-semibold ${l.ok ? "text-success" : "text-destructive"}`}>{l.ok ? "Concluído" : "Erro"}</td>
                      <td className="p-2">{l.detalhe}</td>
                    </tr>
                  ))}
                  {!linhas.length && <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">Nenhum item.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
