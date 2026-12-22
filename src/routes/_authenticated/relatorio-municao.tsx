import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { queryOptions, useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { Download, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { exigirAdmin } from "@/lib/admin-guard";
import { consultarRelatorioMunicao, alterarRegistroMunicao, excluirRegistroMunicao } from "@/lib/relatorio-municao.functions";
import { criteriosRelatorio, dataRelatorio, materialRelatorio, numerarPoliciaisMunicao, dadosEdicaoMunicao, edicaoMunicaoSchema, type EdicaoMunicao, type FiltrosMunicao, type LinhaRelatorio } from "@/lib/relatorio-municao";
import { imprimirRelatorioMunicao } from "@/lib/relatorio-municao-impressao";
import { baixarArquivo } from "@/lib/baixar-arquivo";

const buscaSchema = z.object({ de: fallback(z.string(), "").default(""), ate: fallback(z.string(), "").default(""), q: fallback(z.string(), "").default(""), operador: fallback(z.string(), "").default(""), fonte: fallback(z.string(), "").default(""), pagina: fallback(z.number(), 1).default(1), aba: fallback(z.string(), "geral").default("geral") });
function filtros(s: z.infer<typeof buscaSchema>): FiltrosMunicao {
  return { de: s.de, ate: s.ate, q: s.q, operador: s.operador, fonte: s.fonte === "termo" || s.fonte === "historico" || s.fonte === "monitor" ? s.fonte : "", pagina: Math.max(1, Math.floor(s.pagina)), exportar: false };
}
const consultaOptions = (f: FiltrosMunicao) => queryOptions({ queryKey: ["relatorio-municao", f], queryFn: () => consultarRelatorioMunicao({ data: f }), staleTime: 15000 });
export const Route = createFileRoute("/_authenticated/relatorio-municao")({
  validateSearch: zodValidator(buscaSchema),
  loaderDeps: ({ search }) => filtros(search),
  beforeLoad: exigirAdmin,
  loader: async ({ context, deps }) => { await context.queryClient.ensureQueryData(consultaOptions(deps)); },
  pendingComponent: () => <p className="p-8 text-muted-foreground">Preparando relatório…</p>,
  errorComponent: ({ error, reset }) => {
    const router = useRouter();
    return <div className="p-8"><p>{error instanceof Error ? error.message : "Não foi possível consultar o relatório."}</p><Button onClick={() => { void router.invalidate().then(reset); }}>Tentar novamente</Button></div>;
  },
  notFoundComponent: () => <p className="p-8">Relatório não encontrado.</p>,
  head: () => ({ meta: [
    { title: "Relatório de trocas de munição — SiGA" }, { name: "description", content: "Termos documentados e evidências anteriores de munição, com apuração e relatório administrativo." },
    { property: "og:title", content: "Relatório de trocas de munição — SiGA" }, { property: "og:description", content: "Relatório administrativo de munição do CDAMB." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: RelatorioMunicao,
});
const sel = "h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";
function RelatorioMunicao() {
  const s = Route.useSearch(); const navigate = Route.useNavigate(); const f = filtros(s);
  const { data, refetch, isFetching } = useSuspenseQuery(consultaOptions(f));
  const consultar = useServerFn(consultarRelatorioMunicao);
  const queryClient = useQueryClient();
  const alterar = useServerFn(alterarRegistroMunicao);
  const excluir = useServerFn(excluirRegistroMunicao);
  const [edicao, setEdicao] = useState<{ linha: LinhaRelatorio; dados: EdicaoMunicao } | null>(null);
  const [exclusao, setExclusao] = useState<LinhaRelatorio | null>(null);
  const salvar = useMutation({ mutationFn: alterar, onSuccess: async () => {
    setEdicao(null); setDetalhe(null);
    await queryClient.invalidateQueries({ queryKey: ["relatorio-municao"] });
    toast.success("Dados do registro corrigidos.");
  }, onError: (e) => toast.error(e.message) });
  const remover = useMutation({ mutationFn: excluir, onSuccess: async () => {
    setExclusao(null); setDetalhe(null);
    await queryClient.invalidateQueries({ queryKey: ["relatorio-municao"] });
    if (data.linhas.length === 1 && f.pagina > 1) await navigate({ search: (prev) => ({ ...prev, pagina: f.pagina - 1 }) });
    toast.success("Registro excluído do relatório.");
  }, onError: (e) => toast.error(e.message) });
  const alterando = salvar.isPending || remover.isPending;
  const [exportando, setExportando] = useState(false);
  const [detalhe, setDetalhe] = useState<LinhaRelatorio | null>(null);
  const [form, setForm] = useState({ de: s.de, ate: s.ate, q: s.q, operador: s.operador, fonte: s.fonte });
  const r = data.resumo; const aba = ["geral", "detalhes", "operadores"].includes(s.aba) ? s.aba : "geral";
  async function exportar(tipo: "excel" | "imprimir") {
    const janela = tipo === "imprimir" ? window.open("", "_blank") : null;
    if (tipo === "imprimir" && !janela) { toast.error("Permita abrir a janela de impressão no navegador."); return; }
    if (janela) janela.document.body.textContent = "Preparando todas as linhas do relatório…";
    setExportando(true);
    try {
      const primeiro = await consultar({ data: { ...f, pagina: 1, exportar: true } });
      const linhas = [...primeiro.linhas];
      let pagina = 2;
      while (linhas.length < primeiro.resumo.total) {
        const prox = await consultar({ data: { ...f, pagina, exportar: true } });
        if (!prox.linhas.length || prox.resumo.total !== primeiro.resumo.total) throw new Error("Os registros mudaram durante a exportação. Atualize e tente novamente.");
        linhas.push(...prox.linhas); pagina++;
      }
      if (new Set(linhas.map((l) => l.id)).size !== primeiro.resumo.total) throw new Error("Não foi possível conferir todas as linhas. Atualize e tente novamente.");
      if (janela) await imprimirRelatorioMunicao(janela, linhas, primeiro.resumo, f);
      else {
        const XLSX = await import("xlsx"); const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
          ["SiGA — Relatório de trocas de munição"], ["Período", f.de || "Primeiro registro", f.ate || "Último registro"],
          ["Trocas documentadas", primeiro.resumo.termos], ["Militares com termo", primeiro.resumo.militares], ["Entregues (termos)", primeiro.resumo.entregues], ["Devolvidas (termos)", primeiro.resumo.devolvidas],
          ["Evidências anteriores", primeiro.resumo.evidencias], ["Critérios", criteriosRelatorio],
        ]), "Resumo");
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(numerarPoliciaisMunicao(linhas).map(({ linha: l, posicao }) => ({ "Posição": posicao, "Data e hora (Brasília)": dataRelatorio(l.data), RG: l.rg, Nome: l.nome, Graduação: l.posto, OPM: l.lotacao, Operador: l.operador, "RG operador": l.operador_rg, "Lote devolvido": l.lote_antigo ?? "Não registrado", "Qtd devolvida": l.quantidade_antiga ?? "Não registrado", "Lote entregue / observado": l.lote_novo ?? "Não registrado", "Qtd entregue / observada": l.quantidade_nova ?? "Não registrado", Fonte: l.fonte, Situação: l.situacao, Automação: l.automacao, Detalhe: l.detalhe }))), "Registros");
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(primeiro.resumo.operadores.map((o) => ({ Operador: o.operador, RG: o.operador_rg, Termos: o.termos, Militares: o.militares, Entregues: o.entregues, Devolvidas: o.devolvidas }))), "Operadores");
        baixarArquivo(XLSX.write(wb, { type: "array", bookType: "xlsx" }), "SiGA_Relatorio_Municao.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      }
    } catch (e) { janela?.close(); toast.error(e instanceof Error ? e.message : "Não foi possível exportar."); }
    finally { setExportando(false); }
  }
  return <AppShell titulo="Relatório de trocas de munição" subtitulo="CDAMB · Termos documentados e registros anteriores, sem estimativas.">
    <Dialog open={edicao !== null} onOpenChange={(open) => { if (!open && !alterando) setEdicao(null); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" onEscapeKeyDown={(e) => { if (alterando) e.preventDefault(); }} onPointerDownOutside={(e) => { if (alterando) e.preventDefault(); }}>
        <DialogHeader><DialogTitle>Editar registro de munição</DialogTitle><DialogDescription>Corrija os dados deste atendimento. Campos de munição em branco continuam não registrados. Não altera o SisMatBel nem documentos já baixados.</DialogDescription></DialogHeader>
        {edicao && <form className="space-y-5" onSubmit={(e) => {
          e.preventDefault(); const validado = edicaoMunicaoSchema.safeParse(edicao.dados);
          if (!validado.success) { toast.error("Informe nome e RG válidos; as quantidades devem ser inteiras entre 0 e 999 ou ficar em branco."); return; }
          salvar.mutate({ data: { id: edicao.linha.id, dados: validado.data } });
        }}>
          <fieldset disabled={alterando} className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-3 font-medium">Policial detentor</legend>
            {([["nome", "Nome do policial"], ["rg", "RG do policial"], ["posto", "Posto / graduação"], ["lotacao", "Lotação"]] as const).map(([campo, rotulo]) => <div className="space-y-2" key={campo}><Label htmlFor={`editar-${campo}`}>{rotulo}</Label><Input id={`editar-${campo}`} required={campo === "nome" || campo === "rg"} value={edicao.dados[campo]} onChange={(e) => setEdicao({ ...edicao, dados: { ...edicao.dados, [campo]: e.target.value } })} /></div>)}
          </fieldset>
          {([ ["antigo", "Munição devolvida", "lote_antigo", "quantidade_antiga"], ["novo", "Munição entregue / observada", "lote_novo", "quantidade_nova"] ] as const).map(([tipo, titulo, lote, quantidade]) => <fieldset disabled={alterando} className="grid gap-4 sm:grid-cols-2" key={tipo}><legend className="mb-3 font-medium">{titulo}</legend><div className="space-y-2"><Label htmlFor={`editar-${lote}`}>{tipo === "antigo" ? "Lote devolvido" : "Lote entregue"}</Label><Input id={`editar-${lote}`} maxLength={80} value={edicao.dados[lote] ?? ""} onChange={(e) => setEdicao({ ...edicao, dados: { ...edicao.dados, [lote]: e.target.value || null } })} /></div><div className="space-y-2"><Label htmlFor={`editar-${quantidade}`}>{tipo === "antigo" ? "Quantidade devolvida" : "Quantidade entregue"}</Label><Input id={`editar-${quantidade}`} type="number" min={0} max={999} step={1} value={edicao.dados[quantidade] ?? ""} onChange={(e) => setEdicao({ ...edicao, dados: { ...edicao.dados, [quantidade]: e.target.value === "" ? null : Number(e.target.value) } })} /></div></fieldset>)}
          <p className="text-xs text-muted-foreground">A correção vale somente para este registro. A origem e o operador são preservados.</p>
          <DialogFooter><Button type="button" variant="outline" disabled={alterando} onClick={() => setEdicao(null)}>Cancelar edição</Button><Button type="submit" disabled={alterando}>{salvar.isPending ? "Salvando…" : "Salvar alterações"}</Button></DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
    <AlertDialog open={exclusao !== null} onOpenChange={(open) => { if (!open && !alterando) setExclusao(null); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir registro do relatório?</AlertDialogTitle><AlertDialogDescription>Excluir o atendimento de {exclusao?.nome || "policial sem nome"}, RG {exclusao?.rg || "não registrado"}, em {exclusao ? dataRelatorio(exclusao.data) : ""}? Ele deixará de aparecer nas listas, totais, Excel e impressão. O cadastro do policial, os documentos baixados e o histórico original não serão apagados.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={alterando}>Cancelar exclusão</AlertDialogCancel><Button variant="destructive" disabled={alterando} onClick={() => { if (exclusao) remover.mutate({ data: { id: exclusao.id } }); }}>{remover.isPending ? "Excluindo…" : "Confirmar exclusão"}</Button></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
    <div className="space-y-5">
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={isFetching} onClick={() => void refetch()}><RefreshCw className="size-4" />Atualizar</Button><Button variant="outline" disabled={exportando || alterando || isFetching} onClick={() => void exportar("excel")}><Download className="size-4" />Exportar Excel</Button><Button disabled={exportando || alterando || isFetching} onClick={() => void exportar("imprimir")}><Printer className="size-4" />Imprimir / Salvar PDF</Button></div>
      <form className="surface-panel grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-5" onSubmit={(e) => { e.preventDefault(); setDetalhe(null); void navigate({ search: (prev) => ({ ...prev, ...form, pagina: 1 }) }); }}>
        <div className="space-y-2"><Label htmlFor="data-de">Data inicial</Label><Input id="data-de" type="date" value={form.de} onChange={(e) => setForm({ ...form, de: e.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="data-ate">Data final</Label><Input id="data-ate" type="date" value={form.ate} onChange={(e) => setForm({ ...form, ate: e.target.value })} /></div>
        <div className="space-y-2"><Label htmlFor="operador-rel">Operador</Label><select id="operador-rel" className={sel} value={form.operador} onChange={(e) => setForm({ ...form, operador: e.target.value })}><option value="">Todos</option>{r.opcoes.map((o) => <option key={o.operador_id} value={o.operador_id}>{o.operador}</option>)}</select></div>
        <div className="space-y-2"><Label htmlFor="fonte-rel">Fonte / situação</Label><select id="fonte-rel" className={sel} value={form.fonte} onChange={(e) => setForm({ ...form, fonte: e.target.value })}><option value="">Todas</option><option value="termo">Termos gerados</option><option value="historico">Histórico anterior</option><option value="monitor">Monitoramento anterior</option></select></div>
        <div className="space-y-2"><Label htmlFor="busca-rel">RG ou nome</Label><Input id="busca-rel" value={form.q} onChange={(e) => setForm({ ...form, q: e.target.value })} placeholder="Pesquisar militar" /></div>
        <div className="flex flex-wrap items-end justify-end gap-2 sm:col-span-2 xl:col-span-5"><Button type="submit" disabled={isFetching}>Aplicar filtros</Button><Button type="button" variant="ghost" onClick={() => { setForm({ de: "", ate: "", q: "", operador: "", fonte: "" }); void navigate({ search: { aba } }); }}>Limpar</Button></div>
      </form>
      <Tabs value={aba} onValueChange={(v) => { void navigate({ search: (prev) => ({ ...prev, aba: v }) }); }}>
        <TabsList><TabsTrigger value="geral">Visão geral</TabsTrigger><TabsTrigger value="detalhes">Trocas detalhadas</TabsTrigger><TabsTrigger value="operadores">Por operador</TabsTrigger></TabsList>
        <TabsContent value="geral" className="space-y-5 pt-3">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Trocas documentadas", r.termos, "Termos gerados"], ["Militares atendidos", r.militares, "Com termo registrado"], ["Munições entregues", r.entregues, "Conforme os termos"], ["Munições devolvidas", r.devolvidas, "Conforme os termos"]].map(([t, v, nota]) => <div key={t} className="surface-panel p-5"><p className="text-sm text-muted-foreground">{t}</p><p className="my-3 text-4xl font-semibold tracking-tight">{Number(v).toLocaleString("pt-BR")}</p><p className="text-xs text-muted-foreground">{nota}</p></div>)}</div>
          {!r.termos && <p className="rounded-xl border border-border bg-card p-5 text-sm">Ainda não há termos registrados neste filtro. Os dados anteriores foram preservados abaixo; não são apresentados como trocas confirmadas.</p>}
          <div className="grid gap-5 xl:grid-cols-2"><section className="surface-panel p-5"><h2 className="mb-5 font-semibold">Trocas documentadas por mês</h2>{r.meses.length ? <div className="space-y-3">{r.meses.map((m) => <div key={m.mes} className="grid grid-cols-[70px_minmax(0,1fr)_40px] items-center gap-3 text-sm"><span>{m.mes.split("-").reverse().join("/")}</span><div className="h-6 rounded bg-secondary"><div className="h-6 rounded bg-primary" style={{ width: `${m.total / Math.max(...r.meses.map((x) => x.total)) * 100}%` }} /></div><span>{m.total}</span></div>)}</div> : <p className="text-sm text-muted-foreground">O gráfico será preenchido com os novos termos.</p>}</section><section className="surface-panel p-5"><h2 className="font-semibold">Registros anteriores disponíveis</h2><p className="my-4 text-4xl font-semibold">{r.evidencias.toLocaleString("pt-BR")}</p><p className="text-sm text-muted-foreground">Evidências do histórico e dos quadros disponíveis do monitoramento. Consultas ou impressões não comprovam, sozinhas, uma troca.</p><Button className="mt-4" variant="outline" onClick={() => void navigate({ search: (prev) => ({ ...prev, aba: "detalhes" }) })}>Ver registros detalhados</Button></section></div>
        </TabsContent>
        <TabsContent value="detalhes" className="space-y-4 pt-3">
          <section className="surface-panel overflow-hidden"><div className="border-b border-border p-5"><h2 className="font-semibold">Registros detalhados</h2><p className="text-sm text-muted-foreground">{r.total.toLocaleString("pt-BR")} registros · até 50 por página. Confira a origem, edite os dados ou exclua um registro.</p></div><div className="overflow-auto"><table className="w-full text-left text-sm"><thead className="bg-muted/50 text-xs text-muted-foreground"><tr>{["Posição", "Data e hora", "Militar / RG", "Operador", "Devolvida", "Entregue / observada", "Situação", ""].map((c) => <th key={c} className="p-3">{c}</th>)}</tr></thead><tbody className="divide-y divide-border">{numerarPoliciaisMunicao(data.linhas, f.pagina).map(({ linha: l, posicao }) => <tr key={l.id}><td className="p-3 tabular-nums text-muted-foreground">{posicao}</td><td className="min-w-32 p-3">{dataRelatorio(l.data)}</td><td className="min-w-44 p-3"><p className="font-medium">{l.nome || "Nome não registrado"}</p><p className="text-xs text-muted-foreground">RG {l.rg || "não registrado"} · {l.posto} {l.lotacao}</p></td><td className="p-3">{l.operador}</td><td className="p-3">{materialRelatorio(l.lote_antigo, l.quantidade_antiga)}</td><td className="p-3">{materialRelatorio(l.lote_novo, l.quantidade_nova)}</td><td className="p-3"><span className="whitespace-nowrap rounded-full bg-secondary px-2 py-1 text-xs">{l.situacao}</span><p className="mt-2 text-xs text-muted-foreground">{l.fonte === "monitor" ? "Monitoramento" : l.fonte === "historico" ? "Histórico" : "Termo"}</p></td><td className="p-3"><div className="flex gap-1"><Button variant="ghost" size="sm" aria-label={`Detalhes do registro ${l.id}`} onClick={() => setDetalhe(l)}>Detalhes</Button><Button variant="outline" size="sm" disabled={alterando || exportando} aria-label={`Editar registro ${l.id}`} onClick={() => setEdicao({ linha: l, dados: dadosEdicaoMunicao(l) })}>Editar</Button><Button variant="ghost" size="sm" disabled={alterando || exportando} className="text-destructive" aria-label={`Excluir registro ${l.id}`} onClick={() => setExclusao(l)}>Excluir</Button></div></td></tr>)}{!data.linhas.length && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">Nenhum registro encontrado.</td></tr>}</tbody></table></div><div className="flex items-center justify-between border-t border-border p-4"><Button variant="outline" disabled={f.pagina === 1} onClick={() => void navigate({ search: (prev) => ({ ...prev, pagina: f.pagina - 1 }) })}>Anterior</Button><span className="text-sm">Página {f.pagina} de {Math.max(1, Math.ceil(r.total / 50))}</span><Button variant="outline" disabled={f.pagina * 50 >= r.total} onClick={() => void navigate({ search: (prev) => ({ ...prev, pagina: f.pagina + 1 }) })}>Próxima</Button></div></section>
          {detalhe && <section className="surface-panel space-y-2 p-5" aria-label="Detalhes do registro"><h2 className="font-semibold">RG {detalhe.rg} · {detalhe.automacao}</h2><p className="text-sm">{detalhe.detalhe || "Sem observações registradas."}</p><p className="text-xs text-muted-foreground">Origem: {detalhe.fonte} · Identificador: {detalhe.id}</p><Button variant="outline" onClick={() => setDetalhe(null)}>Fechar detalhes</Button></section>}
        </TabsContent>
        <TabsContent value="operadores" className="pt-3"><section className="surface-panel overflow-auto p-5"><h2 className="mb-4 font-semibold">Atendimentos por operador · somente termos</h2><table className="w-full text-left text-sm"><thead><tr>{["Operador / RG", "Termos", "Militares", "Entregues", "Devolvidas"].map((c) => <th className="p-3" key={c}>{c}</th>)}</tr></thead><tbody>{r.operadores.map((o) => <tr className="border-t border-border" key={o.operador_id}><td className="p-3">{o.operador} · {o.operador_rg}</td><td className="p-3">{o.termos}</td><td className="p-3">{o.militares}</td><td className="p-3">{o.entregues}</td><td className="p-3">{o.devolvidas}</td></tr>)}{!r.operadores.length && <tr><td colSpan={5} className="p-5 text-muted-foreground">Nenhum termo registrado neste período.</td></tr>}</tbody></table></section></TabsContent>
      </Tabs>
      <section className="rounded-xl border border-border p-5 text-xs leading-relaxed text-muted-foreground"><p className="mb-2 font-medium">Período disponível: {r.primeiro ? dataRelatorio(r.primeiro) : "Sem registros"} {r.ultimo ? `a ${dataRelatorio(r.ultimo)}` : ""}</p><p>{criteriosRelatorio}</p></section>
    </div>
  </AppShell>;
}