import { describe, it, expect } from "vitest";
import { resultadoMilitar, tabelaHistorico, detalheHistoricoSchema } from "./historico-detalhes";
const linha = { rg: "113301", nome: "Militar", sei: "350007/026758/2026", autorizacao: "144779726", arma: "APX123", carregadores: 4, lote: "L1", quantidade: 50, colete: "C1" };
describe("Histórico por militar", () => {
  it("mantém ordem 254 e dados da planilha", () => {
    const r = resultadoMilitar(linha, 254, { arma: "concluido", municao: "concluido", colete: "concluido" }, "Finalizado");
    expect(r.ordem).toBe(254); expect(r.autorizacao).toBe("144779726"); expect(r.quantidade).toBe(50); expect(r.status).toBe("Completo");
    expect(tabelaHistorico([r]).linhas[0][0]).toBe(254);
  });
  it("não considera arma inexistente como cadastro completo", () => {
    const r = resultadoMilitar(linha, 1, { arma: "nao_cadastrada: inexistente", municao: "concluido", colete: "concluido" }, "Finalizado");
    expect(r.ok).toBe(false); expect(r.status).toBe("Com pendências"); expect(r.passos?.arma).toContain("inexistente");
  });
  it("preserva materiais concluídos quando outro falha", () => {
    const r = resultadoMilitar(linha, 1, { arma: "concluido", colete: "erro: sem autorização" }, "Falha", true);
    expect(r.status).toBe("Com pendências"); expect(detalheHistoricoSchema.parse(r).passos?.arma).toBe("concluido");
  });
});