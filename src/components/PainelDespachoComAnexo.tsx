import type { ChangeEvent } from "react";
import { ChevronDown, CircleAlert, LoaderCircle, ShieldCheck, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type ResultadoDespachoAnexo = { rg: string; autorizacao: string; arquivo: string; ok: boolean; detalhe: string };

type Props = {
  visivel: boolean;
  executando: boolean;
  automacaoAtiva: boolean;
  conectada: boolean | null;
  arquivos: Record<string, File>;
  rgs: string;
  autorizacaoArma: boolean;
  concluirProcesso: boolean;
  problemas: string[];
  resultados: ResultadoDespachoAnexo[];
  onCarregarArquivos: (event: ChangeEvent<HTMLInputElement>) => void;
  onRgsChange: (valor: string) => void;
  onAutorizacaoArmaChange: (valor: boolean) => void;
  onConcluirProcessoChange: (valor: boolean) => void;
  onExecutar: () => void;
  onLimpar: () => void;
};

export function PainelDespachoComAnexo({
  visivel,
  executando,
  automacaoAtiva,
  conectada,
  arquivos,
  rgs,
  autorizacaoArma,
  concluirProcesso,
  problemas,
  resultados,
  onCarregarArquivos,
  onRgsChange,
  onAutorizacaoArmaChange,
  onConcluirProcessoChange,
  onExecutar,
  onLimpar,
}: Props) {
  const totalArquivos = Object.keys(arquivos).length;

  return (
    <details open hidden={!visivel} className="surface-panel group">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
        <div>
          <h2 className="font-display text-2xl">Despacho com anexo</h2>
          <p className="mt-1 text-sm text-muted-foreground">Fluxo independente duplicado de Certificados SEI, pronto para as etapas de Despacho com anexo.</p>
        </div>
        <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <section className="space-y-5 border-t border-border p-6">
        <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="space-y-2">
            <Label>Anexos em PDF (selecione vários de uma vez)</Label>
            <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/20 p-4 text-center text-sm text-muted-foreground">
              <Upload className="size-5" />
              <span className="underline">Carregar anexos (PDFs)</span>
              <span className="text-xs">Exemplos: 101540.pdf, 64651.pdf — máximo de 20 MB por arquivo.</span>
              <input type="file" accept=".pdf,application/pdf" multiple className="hidden" onChange={onCarregarArquivos} disabled={executando} />
            </label>
          </div>
          <div className="space-y-2 lg:col-span-2">
            <Label>RGs para executar (um por linha, ou separados por espaço/vírgula)</Label>
            <Textarea value={rgs} onChange={(e) => onRgsChange(e.target.value)} placeholder={"101540\n113.301\n64651"} className="min-h-24 font-mono text-sm" disabled={executando} />
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Button type="button" size="sm" variant="outline" onClick={() => onRgsChange(Object.keys(arquivos).join("\n"))} disabled={executando || !totalArquivos}>Usar RGs dos PDFs carregados</Button>
              <span>Não depende da planilha: se faltar a autorização, ela é copiada do SisMatBel.</span>
            </div>
            <div className="flex flex-col gap-2 pt-1 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={autorizacaoArma} onChange={(e) => onAutorizacaoArmaChange(e.target.checked)} disabled={executando} /> Consultar o RG no SisMatBel e usar a autorização da <strong>arma</strong></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={concluirProcesso} onChange={(e) => onConcluirProcessoChange(e.target.checked)} disabled={executando} /> Concluir o processo depois de confirmar o anexo na árvore</label>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onExecutar} disabled={automacaoAtiva || conectada !== true || !totalArquivos || !rgs.trim()} className="gap-2">
              {executando ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
              Executar Despacho com anexo
            </Button>
            <Button variant="outline" onClick={onLimpar} disabled={executando}>Limpar</Button>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Usa somente os RGs digitados acima. Se faltar a autorização, abre a ficha no SisMatBel e copia a autorização do colete ou da arma.
          Atualmente segue a mesma base de Certificados SEI e será ajustado conforme as instruções do fluxo de Despacho com anexo.
        </p>
        <Alert>
          <CircleAlert className="size-4" />
          <AlertTitle>{totalArquivos} PDF(s) carregado(s)</AlertTitle>
          <AlertDescription>Os arquivos ficam somente nesta página e não são enviados ao banco. Se recarregar a página, carregue os PDFs novamente antes de continuar.</AlertDescription>
        </Alert>
        {problemas.length > 0 && (
          <Alert variant="destructive"><CircleAlert className="size-4" /><AlertTitle>Corrija os arquivos antes de executar</AlertTitle><AlertDescription><ul className="list-disc space-y-1 pl-5">{problemas.map((problema) => <li key={problema}>{problema}</li>)}</ul></AlertDescription></Alert>
        )}
        {totalArquivos > 0 && (
          <div className="max-h-44 overflow-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-left font-display"><tr><th className="px-3 py-2">RG</th><th className="px-3 py-2">Arquivo</th><th className="px-3 py-2">Tamanho</th></tr></thead>
              <tbody>{Object.entries(arquivos).map(([rgArquivo, arquivo]) => <tr key={rgArquivo} className="border-t border-border"><td className="px-3 py-2">{rgArquivo}</td><td className="px-3 py-2">{arquivo.name}</td><td className="px-3 py-2 text-muted-foreground">{Math.ceil(arquivo.size / 1024)} KB</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {resultados.length > 0 && (
          <div className="max-h-64 overflow-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted text-left font-display"><tr><th className="px-3 py-2">#</th><th className="px-3 py-2">RG</th><th className="px-3 py-2">Autorização</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Detalhe</th></tr></thead>
              <tbody>{resultados.map((resultado, indice) => <tr key={`${resultado.rg}-${indice}`} className="border-t border-border"><td className="px-3 py-2">{indice + 1}</td><td className="px-3 py-2">{resultado.rg}</td><td className="px-3 py-2">{resultado.autorizacao || "—"}</td><td className={`px-3 py-2 ${resultado.ok ? "text-success" : "text-destructive"}`}>{resultado.ok ? "Concluído" : "Erro"}</td><td className="px-3 py-2 text-muted-foreground">{resultado.detalhe}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </details>
  );
}