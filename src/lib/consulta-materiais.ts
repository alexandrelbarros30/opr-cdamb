export type SituacaoCautela = "Completa" | "Parcial" | "Sem cautela" | "Falha";

/** Classifica a cautela de um RG pelo que foi encontrado na ficha do SisMatBel. */
export function classificarCautela(
  item: { arma: string; quantidadeMunicao: string; colete: string } | null,
): { situacao: SituacaoCautela; faltando: string[]; texto: string } {
  if (!item) return { situacao: "Falha", faltando: ["arma", "munição", "colete"], texto: "Não consultado / falha na leitura" };
  const faltando: string[] = [];
  if (!item.arma.trim()) faltando.push("arma");
  if (!(Number(item.quantidadeMunicao) > 0)) faltando.push("munição");
  if (!item.colete.trim()) faltando.push("colete");
  if (faltando.length === 0) return { situacao: "Completa", faltando, texto: "Completa" };
  if (faltando.length === 3) return { situacao: "Sem cautela", faltando, texto: "Sem cautela" };
  return { situacao: "Parcial", faltando, texto: `Parcial — falta: ${faltando.join(" / ")}` };
}

/** Marca na fila do cadastro só os RGs com cautela Parcial ou Sem cautela; os demais ficam desmarcados. */
export function carregarObices<T extends { rg: string; selecionada: boolean }>(
  fila: T[],
  consulta: { rg: string; situacao: SituacaoCautela }[],
): { fila: T[]; marcados: string[]; foraDaPlanilha: string[] } {
  const so = (r: string) => r.replace(/\D/g, "");
  const obices = new Set(consulta.filter((c) => c.situacao === "Parcial" || c.situacao === "Sem cautela").map((c) => so(c.rg)));
  const naFila = new Set(fila.map((l) => so(l.rg)));
  const nova = fila.map((l) => ({ ...l, selecionada: obices.has(so(l.rg)) }));
  return {
    fila: nova,
    marcados: [...obices].filter((r) => naFila.has(r)),
    foraDaPlanilha: [...obices].filter((r) => !naFila.has(r)),
  };
}
