import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listarCautelas } from "@/lib/sismatbel.functions";
import { AppShell } from "@/components/AppShell";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/cautelas")({
  head: () => ({
    meta: [
      { title: "Cautelas emitidas — SisMatBel" },
      { name: "description", content: "Relação das cautelas emitidas no SisMatBel." },
      { property: "og:title", content: "Cautelas emitidas — SisMatBel" },
      { property: "og:description", content: "Relação das cautelas emitidas no SisMatBel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Cautelas,
});

function formatar(data: string) {
  return new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR");
}

function Cautelas() {
  const listar = useServerFn(listarCautelas);
  const { data, isLoading } = useQuery({ queryKey: ["cautelas"], queryFn: () => listar({}) });

  return (
    <AppShell titulo="Sistema de Material Bélico" subtitulo="Cautelas Emitidas">
      <div className="surface-panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cautela</TableHead>
              <TableHead>RG</TableHead>
              <TableHead>Policial</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Data</TableHead>
              <TableHead>Validade</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7}>Carregando...</TableCell>
              </TableRow>
            )}
            {!isLoading && (data ?? []).length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  Nenhuma cautela emitida ainda.
                </TableCell>
              </TableRow>
            )}
            {(data ?? []).map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-semibold">{c.numero}</TableCell>
                <TableCell>{c.policiais?.rg}</TableCell>
                <TableCell>{c.policiais?.nome}</TableCell>
                <TableCell>{c.tipo}</TableCell>
                <TableCell>
                  {c.armas?.numero ??
                    c.coletes?.numero ??
                    (c.lotes_municao
                      ? `${c.quantidade} un. ${c.lotes_municao.calibre} (lote ${c.lotes_municao.lote})`
                      : "—")}
                </TableCell>
                <TableCell>{formatar(c.data_cautela)}</TableCell>
                <TableCell>{formatar(c.validade)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </AppShell>
  );
}
