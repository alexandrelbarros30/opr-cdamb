import { createFileRoute, Link } from "@tanstack/react-router";
import { exigirAdmin } from "@/lib/admin-guard";
import { PlugZap } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/integracao")({
  beforeLoad: exigirAdmin,
  head: () => ({
    meta: [
      { title: "Integração por API — SisMatBel" },
      {
        name: "description",
        content:
          "Endpoints para automatizar o cadastro de policiais, estoque, cautelas e devoluções do SisMatBel.",
      },
      { property: "og:title", content: "Integração por API — SisMatBel" },
      {
        property: "og:description",
        content: "Automatize cadastro, cautelas e devoluções de material bélico.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Pagina,
});

type Endpoint = {
  metodo: string;
  caminho: string;
  descricao: string;
  exemplo?: string;
};

const endpoints: Endpoint[] = [
  {
    metodo: "GET",
    caminho: "/api/public/v1/policiais?rg=112038",
    descricao:
      "Consulta o militar pelo RG e devolve cautelas ativas e autorizações livres. Sem o RG, lista todos.",
  },
  {
    metodo: "POST",
    caminho: "/api/public/v1/policiais",
    descricao: "Cadastra ou atualiza militares em lote (até 500 por chamada).",
    exemplo: `{
  "policiais": [
    { "rg": "112038", "nome": "WALLACE CARNEIRO DE ALMEIDA",
      "gh": "SD PM", "opm": "RECOM", "comportamento": "BOM",
      "condicao_avaliada": true }
  ]
}`,
  },
  {
    metodo: "GET",
    caminho: "/api/public/v1/estoque",
    descricao: "Situação de armas, coletes e lotes de munição, com resumo do que está disponível.",
  },
  {
    metodo: "POST",
    caminho: "/api/public/v1/estoque",
    descricao: "Importa armas, coletes, lotes de munição e autorizações em lote.",
    exemplo: `{
  "armas": [{ "numero": "AA090001X", "tipo": "PISTOLA", "calibre": ".40" }],
  "lotes": [{ "lote": "CBC23", "calibre": ".40", "quantidade_disponivel": 2000 }],
  "autorizacoes": [{ "numero": "199000123", "tipo": "ARMA",
                     "policial_rg": "112038", "validade": "2027-12-31" }]
}`,
  },
  {
    metodo: "POST",
    caminho: "/api/public/v1/cautelas",
    descricao:
      "Cria a cautela. Com automatico=true o sistema escolhe a autorização válida e os itens disponíveis, gera número e validade.",
    exemplo: `{
  "rg": "112038",
  "automatico": true,
  "arma": { "qnt_carregador": 2, "acessorios": ["Mabbleta", "Kit"] },
  "municao": { "quantidade": 50 }
}`,
  },
  {
    metodo: "GET",
    caminho: "/api/public/v1/cautelas?rg=112038&status=ATIVA",
    descricao: "Lista as cautelas, com filtro opcional por militar e por situação.",
  },
  {
    metodo: "POST",
    caminho: "/api/public/v1/devolucoes",
    descricao:
      "Encerra as cautelas informadas e devolve arma e colete ao estoque disponível.",
    exemplo: `{ "cautelas": ["2219/2026", "2220/2026"] }`,
  },
];

function Pagina() {
  return (
    <AppShell titulo="Integração" subtitulo="API de automação">
      <div className="space-y-6">
        <section className="surface-panel flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <h2 className="metal-title text-xl">SisMatBel oficial</h2>
            <p className="mt-1 text-sm text-muted-foreground">Execute arma, munição e colete no sistema oficial usando a extensão Chrome.</p>
          </div>
          <Button asChild className="gap-2"><Link to="/automacao-oficial"><PlugZap className="size-4" /> Abrir automação oficial</Link></Button>
        </section>
        <section className="surface-panel space-y-3 p-6">
          <h2 className="metal-title text-xl">Como autenticar</h2>
          <p className="text-sm text-muted-foreground">
            Toda chamada precisa do cabeçalho <code>x-api-key</code> com a chave de integração do
            sistema. Sem ela a resposta é 401.
          </p>
          <pre className="overflow-x-auto rounded-md bg-muted/40 p-4 text-xs leading-relaxed">
{`curl -X POST "$BASE/api/public/v1/cautelas" \\
  -H "x-api-key: SUA_CHAVE" \\
  -H "Content-Type: application/json" \\
  -d '{"rg":"112038","automatico":true,"arma":{},"municao":{"quantidade":50}}'`}
          </pre>
        </section>

        {endpoints.map((e) => (
          <section key={e.metodo + e.caminho} className="surface-panel space-y-3 p-6">
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded-md border border-primary/50 px-2 py-0.5 font-display text-xs uppercase text-primary">
                {e.metodo}
              </span>
              <code className="text-sm">{e.caminho}</code>
            </div>
            <p className="text-sm text-muted-foreground">{e.descricao}</p>
            {e.exemplo && (
              <pre className="overflow-x-auto rounded-md bg-muted/40 p-4 text-xs leading-relaxed">
                {e.exemplo}
              </pre>
            )}
          </section>
        ))}
      </div>
    </AppShell>
  );
}
