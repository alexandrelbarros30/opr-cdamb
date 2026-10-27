import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Radio, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/monitoramento")({
  head: () => ({
    meta: [
      { title: "Monitoramento ao vivo — SisMatBel" },
      { name: "description", content: "Acompanhe em tempo real as automações executadas em outras máquinas." },
      { property: "og:title", content: "Monitoramento ao vivo — SisMatBel" },
      { property: "og:description", content: "Quadro em tempo real das consultas, cadastros e ações no SEI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Monitoramento,
});

type Sessao = {
  id: string;
  usuario: string;
  maquina: string;
  automacao: string;
  ativa: boolean;
  progresso: string;
  total: number;
  feitos: number;
  linhas: Record<string, unknown>[];
  atualizado_em: string;
};

function Monitoramento() {
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [agora, setAgora] = useState(Date.now());

  useEffect(() => {
    let vivo = true;
    void supabase.from("monitor_sessoes").select("*").order("atualizado_em", { ascending: false }).then(({ data }) => {
      if (vivo && data) setSessoes(data as unknown as Sessao[]);
    });
    const canal = supabase
      .channel(`monitor-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "monitor_sessoes" }, (p) => {
        setSessoes((atual) => {
          if (p.eventType === "DELETE") return atual.filter((s) => s.id !== (p.old as Sessao).id);
          const nova = p.new as Sessao;
          return [nova, ...atual.filter((s) => s.id !== nova.id)];
        });
      })
      .subscribe();
    const relogio = window.setInterval(() => setAgora(Date.now()), 5000);
    return () => { vivo = false; void supabase.removeChannel(canal); window.clearInterval(relogio); };
  }, []);

  const atual = sessoes.find((s) => s.id === escolhida) ?? sessoes[0];
  const colunas = useMemo(() => Object.keys(atual?.linhas?.[0] ?? {}), [atual]);
  const linhas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return (atual?.linhas ?? []).filter((l) => !t || Object.values(l).some((v) => String(v ?? "").toLowerCase().includes(t)));
  }, [atual, busca]);

  const aoVivo = (s: Sessao) => s.ativa && agora - new Date(s.atualizado_em).getTime() < 120000;

  return (
    <AppShell titulo="Monitoramento ao vivo" subtitulo="Veja em tempo real o que está sendo feito nas outras máquinas.">
      {sessoes.length === 0 ? (
        <p className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">
          Nenhuma automação transmitida ainda. Assim que uma máquina iniciar uma automação, o quadro aparece aqui.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <div className="space-y-2">
            {sessoes.map((s) => (
              <button
                key={s.id}
                onClick={() => setEscolhida(s.id)}
                className={`w-full rounded-lg border p-3 text-left text-sm ${atual?.id === s.id ? "border-primary bg-accent" : "border-border bg-card"}`}
              >
                <div className="flex items-center gap-2 font-medium">
                  <Radio className={`size-4 ${aoVivo(s) ? "animate-pulse text-primary" : "text-muted-foreground"}`} />
                  {s.automacao}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{s.usuario} · máquina {s.maquina}</div>
                <div className="text-xs text-muted-foreground">
                  {aoVivo(s) ? "Ao vivo" : "Parada"} · {new Date(s.atualizado_em).toLocaleString("pt-BR")}
                </div>
              </button>
            ))}
          </div>
          {atual && (
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{atual.automacao}</h2>
                  <p className="text-sm text-muted-foreground">{atual.progresso}</p>
                </div>
                <div className="text-sm">{atual.feitos} / {atual.total}</div>
              </div>
              <div className="h-2 overflow-hidden rounded bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${atual.total ? (atual.feitos / atual.total) * 100 : 0}%` }} />
              </div>
              <div className="relative">
                <Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" />
                <Input className="pl-8" placeholder="Pesquisar RG, nome, processo..." value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div>
              <div className="max-h-[60vh] overflow-auto rounded border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="p-2 text-left">#</th>
                      {colunas.map((c) => <th key={c} className="p-2 text-left">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((l, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="p-2 text-muted-foreground">{i + 1}</td>
                        {colunas.map((c) => <td key={c} className="p-2">{String(l[c] ?? "")}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
