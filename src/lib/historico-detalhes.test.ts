import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resultadoMilitar, tabelaHistorico, detalheHistoricoSchema } from "./historico-detalhes";
const linha = { rg: "113301", nome: "Militar", sei: "350007/026758/2026", autorizacao: "144779726", arma: "APX123", carregadores: 4, lote: "L1", quantidade: 50, colete: "C1" };
describe("Histórico por militar", () => {
  it("mantém ordem 254 e dados da planilha", () => {
    const r = resultadoMilitar(linha, 254, { arma: "concluido", municao: "concluido", colete: "concluido" }, "Finalizado");
    assert.equal(r.ordem, 254); assert.equal(r.autorizacao, "144779726"); assert.equal(r.quantidade, 50); assert.equal(r.status, "Completo");
    assert.equal(tabelaHistorico([r]).linhas[0]?.[0], 254);
  });
  it("não considera arma inexistente como cadastro completo", () => {
    const r = resultadoMilitar(linha, 1, { arma: "nao_cadastrada: inexistente", municao: "concluido", colete: "concluido" }, "Finalizado");
    assert.equal(r.ok, false); assert.equal(r.status, "Com pendências"); assert.match(r.passos?.["arma"] ?? "", /inexistente/);
  });
  it("preserva materiais concluídos quando outro falha", () => {
    const r = resultadoMilitar(linha, 1, { arma: "concluido", colete: "erro: sem autorização" }, "Falha", true);
    assert.equal(r.status, "Com pendências"); assert.equal(detalheHistoricoSchema.parse(r).passos?.["arma"], "concluido");
  });
});