export type EstadoMonitor = "Aguardando" | "Executando" | "Concluído" | "Erro";

export function montarQuadroMonitor(
  alvos: string[],
  fontes: { id: string; dados: Record<string, unknown> }[],
  estados: Record<string, EstadoMonitor>,
  atual?: string,
) {
  const porId = new Map(fontes.map((f) => [f.id, f.dados]));
  const linhas: Record<string, unknown>[] = [...new Set(alvos)].map((id, i) => ({
    ...porId.get(id),
    Ordem: i + 1,
    Status: id === atual ? "Executando" : estados[id] ?? "Aguardando",
  }));
  return { linhas, ...contarQuadroMonitor(linhas) };
}

export function contarQuadroMonitor(linhas: Record<string, unknown>[]) {
  const contar = (estado: EstadoMonitor) => linhas.filter((l) => l['Status'] === estado).length;
  const concluidos = contar("Concluído");
  const erros = contar("Erro");
  const total = linhas.length;
  const feitos = concluidos + erros;
  return { total, feitos, concluidos, erros, executando: contar("Executando"), aguardando: contar("Aguardando"), percentual: total ? (feitos / total) * 100 : 0 };
}