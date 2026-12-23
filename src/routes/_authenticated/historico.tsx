import { exigirAdmin } from "@/lib/admin-guard";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { Download, LoaderCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listarHistorico, type LinhaHistorico } from "@/lib/historico.functions";
import { tabelaHistorico, consolidarHistorico } from "@/lib/historico-detalhes";
import { baixarArquivo } from "@/lib/baixar-arquivo";

const buscaHistoricoSchema = z.object({
  execucao: fallback(z.string(), "").default(""),
});

export const Route = createFileRoute("/_authenticated/historico")({
  validateSearch: zodValidator(buscaHistoricoSchema),
  beforeLoad: exigirAdmin,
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
  const { execucao } = Route.useSearch();
  const listar = useServerFn(listarHistorico);
  const [registros, setRegistros] = useState<LinhaHistorico[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [automacao, setAutomacao] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [loteId, setLoteId] = useState("");
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");

  async function buscar(execucaoId = "") {
    setCarregando(true);
    try {
      const r = await listar({ data: { tipo: "", automacao: "", de, ate, limite: 2000 } });
      const selecionada = execucaoId ? r.find((registro) => registro.id === execucaoId) : undefined;
      setRegistros(r);
      if (selecionada) setAutomacao(selecionada.automacao);
      setLoteId(selecionada?.id ?? "");
      if (execucaoId && !selecionada) toast.warning("Essa execução não foi encontrada. Ajuste as datas e clique em Buscar.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao buscar histórico.");
    } finally {
      setCarregando(false);
    }
  }
  useEffect(() => { void buscar(execucao); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const automacoes = useMemo(() => [...new Set(registros.map((r) => r.automacao))].sort(), [registros]);
  const lotes = useMemo(() => registros.filter((r) => !automacao || r.automacao === automacao), [registros, automacao]);
  const consolidado = useMemo<LinhaHistorico | null>(() => {
    const fontes = lotes.filter((r) => r.detalhes.some((d) => d.rg));
    if (!fontes.length) return null;
    const detalhes = consolidarHistorico(fontes);
    const acertos = detalhes.filter((d) => d.ok).length;
    return { id: "__consolidado__", criado_em: fontes[0]!.criado_em, tipo: "execucao", automacao: "Consolidado da turma — cadastro militar", usuario: `${fontes.length} execução(ões)`, total: detalhes.length, acertos, erros: detalhes.length - acertos, resumo: "Uma linha por militar; resultado mais recente de cada RG, mantendo materiais já cadastrados.", detalhes };
  }, [lotes]);
  const lote = loteId === "__consolidado__" ? consolidado : lotes.find((r) => r.id === loteId) ?? null;

  const linhas = useMemo(() => {
    if (!lote) return [];
    const q = busca.trim().toLowerCase();
    return lote.detalhes
      .map((d, i) => ({ ...d, ordem: d.ordem ?? i + 1 }))
       .filter((d) => (status === "" ? true : status === "ok" ? d.ok : status === "erro" ? !d.ok : d.status === status))
       .filter((d) => !q || JSON.stringify(d).toLowerCase().includes(q));
  }, [lote, status, busca]);
  const tabela = tabelaHistorico(linhas);

  function baixar(nome: string, conteudo: string, tipo: string) {
    baixarArquivo(conteudo, nome, tipo);
  }
  async function exportar(formato: "csv" | "txt" | "pdf") {
    if (!lote) return;
    const cab = `${lote.automacao} — ${dataHora(lote.criado_em)} — ${lote.usuario}\n${lote.resumo}`;
    if (formato === "csv") {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[lote.automacao], [dataHora(lote.criado_em), lote.usuario, lote.resumo], [], tabela.cabecalho, ...tabela.linhas]), "Relatório");
      XLSX.writeFile(wb, "historico-automacao.xlsx");
    } else if (formato === "txt") {
      baixar("historico-automacao.txt", cab + "\n\n" + [tabela.cabecalho, ...tabela.linhas].map((r) => r.join("\t")).join("\n"), "text/plain");
    } else {
      const esc = (s: string | number) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c);
      const j = window.open("", "_blank");
      if (!j) return;
      j.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Histórico</title><style>@page{size:A3 landscape}body{font-family:Georgia,serif;padding:16px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px;font-size:9px;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}</style></head><body><h2>${esc(lote.automacao)}</h2><p>${esc(dataHora(lote.criado_em))} · ${esc(lote.usuario)}<br>${esc(lote.resumo)}</p><table><thead><tr>${tabela.cabecalho.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${tabela.linhas.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table><script>onload=()=>print()</script></body></html>`);
      j.document.close();
    }
  }

  return (
    <AppShell titulo="Histórico de automações" subtitulo="Relatório completo">
      <div className="space-y-6">
        <section className="surface-panel grid gap-4 p-5 md:grid-cols-5">
          <div className="space-y-2 md:col-span-2">
            <Label>Automação</Label>
            <select aria-label="Automação" className={sel} value={automacao} onChange={(e) => { setAutomacao(e.target.value); setLoteId(""); }}>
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
            <select aria-label="Execução (data e hora)" className={sel} value={loteId} onChange={(e) => { setLoteId(e.target.value); setStatus(""); }}>
              <option value="">{lotes.length ? `Escolha uma das ${lotes.length} execução(ões)` : "Nenhum registro no período"}</option>
              {consolidado && <option value="__consolidado__">★ Consolidado da turma — {consolidado.total} militares ({consolidado.usuario})</option>}
              {lotes.map((r) => (
                <option key={r.id} value={r.id}>{dataHora(r.criado_em)} — {r.automacao} — {r.acertos}/{r.total} sem pendências</option>
              ))}
            </select>
          </div>
        </section>

        {lote && (
          <section className="surface-panel space-y-4 p-5">
            <div>
              <h2 className="font-display text-2xl">{lote.automacao}</h2>
              <p className="text-sm text-muted-foreground">{dataHora(lote.criado_em)} · {lote.usuario} · {lote.resumo}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              {[["Total", lote.total], ["Sem pendências", lote.acertos], ["Erros / pendentes", lote.erros], ["Aproveitamento", lote.total ? `${Math.round((lote.acertos / lote.total) * 100)}%` : "—"]].map(([t, v]) => (
                <div key={t} className="rounded-md border border-border bg-muted/30 p-3"><p className="text-xs uppercase text-muted-foreground">{t}</p><p className="font-display text-2xl">{v}</p></div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Status" className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Todos os status</option>
                <option value="ok">Concluídos</option>
                <option value="erro">Erros e pendências</option>
                <option value="Com pendências">Com pendências</option>
                <option value="Erro">Erro</option>
                <option value="Pendente">Ainda não processados</option>
              </select>
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar processo, RG ou texto" className="h-9 max-w-xs" />
              <Button size="sm" variant="outline" onClick={() => exportar("csv")}><Download className="size-4" /> Excel</Button>
              <Button size="sm" variant="outline" onClick={() => exportar("pdf")}>PDF</Button>
              <Button size="sm" variant="outline" onClick={() => exportar("txt")}>TXT</Button>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs uppercase text-muted-foreground">
                  <tr>{tabela.cabecalho.map((c) => <th key={c} className="whitespace-nowrap p-2">{c}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {tabela.linhas.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="min-w-24 p-2 align-top">{c}</td>)}</tr>)}
                  {!linhas.length && <tr><td colSpan={tabela.cabecalho.length} className="p-4 text-center text-muted-foreground">Nenhum item.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
