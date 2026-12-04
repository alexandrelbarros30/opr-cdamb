import type { DadosTermo } from "./termo-municao";

export const chaveTermo = (dados: DadosTermo) => JSON.stringify([
  dados.nome, dados.posto, dados.rg, dados.lotacao,
  dados.quantidadeAntiga, dados.loteAntigo, dados.quantidadeNova, dados.loteNovo,
]);

/** Compartilha o bloqueio entre geração automática e manual nesta tela. */
export function criarGeracaoUnica() {
  let ocupado = false;
  let ultimaChave = "";
  return async (dados: DadosTermo, gerar: () => Promise<void>, forcar = false): Promise<boolean> => {
    const chave = chaveTermo(dados);
    if (ocupado || (!forcar && chave === ultimaChave)) return false;
    ocupado = true;
    try {
      await gerar();
      ultimaChave = chave;
      return true;
    } finally {
      ocupado = false;
    }
  };
}