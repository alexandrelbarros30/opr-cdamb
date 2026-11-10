/** A impressão é opcional e só deve ser chamada após confirmar o colete. */
export async function imprimirAposColete(
  desligarImpressao: boolean,
  imprimir: () => Promise<string>,
): Promise<string> {
  if (desligarImpressao) return "Impressão desligada pelo operador; nenhuma via gerada.";
  return imprimir();
}