import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Wand2 } from "lucide-react";
import { resumoPainel } from "@/lib/sismatbel.functions";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { BaixarExtensaoCard } from "@/components/BaixarExtensao";
import { ModoOperacaoCard } from "@/components/ModoOperacao";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Painel — SisMatBel" },
      { name: "description", content: "Material bélico em uso e disponível no SisMatBel." },
      { property: "og:title", content: "Painel — SisMatBel" },
      {
        property: "og:description",
        content: "Material bélico em uso e disponível no SisMatBel.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Painel,
});

function Painel() {
  const buscar = useServerFn(resumoPainel);
  const { data, isLoading } = useQuery({ queryKey: ["resumo"], queryFn: () => buscar({}) });

  const cards = [
    ...Object.entries(data?.porTipo ?? {}).map(([tipo, qtd]) => ({ label: tipo, valor: qtd })),
    { label: "Coletes disponíveis", valor: data?.coletesDisponiveis ?? 0 },
    { label: "Munição em estoque", valor: data?.municaoDisponivel ?? 0 },
    { label: "Cautelas ativas", valor: data?.cautelasAtivas ?? 0 },
  ];

  return (
    <AppShell titulo="Sistema de Material Bélico" subtitulo="Material Bélico em Uso">
      <ModoOperacaoCard />

      <div className="mb-6">
        <Button asChild size="lg" className="gap-2">
          <Link to="/cautela-guiada">
            <Wand2 className="size-4" /> Iniciar cadastro guiado
          </Link>
        </Button>
      </div>

      <BaixarExtensaoCard />

      {isLoading ? (
        <p className="text-muted-foreground">Carregando indicadores...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <div key={c.label} className="surface-panel p-5 text-center">
              <p className="font-display text-xs uppercase tracking-widest text-muted-foreground">
                {c.label}
              </p>
              <p className="mt-3 font-display text-4xl">{c.valor.toLocaleString("pt-BR")}</p>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
