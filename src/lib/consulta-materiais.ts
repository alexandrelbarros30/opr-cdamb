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
