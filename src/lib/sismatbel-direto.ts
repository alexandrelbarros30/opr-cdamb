/** Leitura direta da resposta de controller.php (tipo=listar) do SisMatBel, sem cliques na tela. */
export type FichaDireta = {
  armas: { cautela: string; numero: string; autorizacao: string; data: string; validade: string }[];
  municoes: { cautela: string; lote: string; calibre: string; quantidade: string; data: string; validade: string }[];
  coletes: { cautela: string; numero: string; autorizacao: string; data: string; validade: string }[];
};

const limpar = (s: string) =>
  s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();

/** Converte "25-11-2026" em "2026-11-25"; outros formatos ficam como vieram. */
const data = (s = "") => {
  const m = s.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
};

export function linhasHtml(html: unknown): string[][] {
  if (typeof html !== "string") return [];
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((tr) => [...tr[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((td) => limpar(td[1]!)))
    .filter((c) => c.length >= 3 && /\d/.test(c[0] ?? ""));
}

export function lerFichaDireta(json: unknown): FichaDireta {
  const j = (json ?? {}) as Record<string, unknown>;
  return {
    armas: linhasHtml(j["armas"]).map((c) => ({ cautela: c[0]!, numero: c[1] ?? "", autorizacao: c[2] ?? "", data: data(c[3]), validade: data(c[4]) })),
    municoes: linhasHtml(j["municao"]).map((c) => ({ cautela: c[0]!, lote: c[1] ?? "", calibre: c[2] ?? "", quantidade: c[3] ?? "", data: data(c.find((x) => /\d{2}-\d{2}-\d{4}/.test(x))), validade: "" })),
    coletes: linhasHtml(j["colete"]).map((c) => ({ cautela: c[0]!, numero: c[1] ?? "", autorizacao: c[2] ?? "", data: data(c[3]), validade: data(c[4]) })),
  };
}
