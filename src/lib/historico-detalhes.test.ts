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
});import { consolidarHistorico } from "./historico-detalhes";
describe("Consolidado da turma", () => {
  it("une execuções por RG mantendo arma já cadastrada e ordem", () => {
    const a = resultadoMilitar(linha, 254, { arma: "concluido", colete: "erro: x" }, "", true);
    const b = resultadoMilitar(linha, 254, { arma: "erro: y", colete: "concluido" }, "");
    const outro = resultadoMilitar({ ...linha, rg: "111111" }, 3, { arma: "concluido" }, "");
    const r = consolidarHistorico([{ criado_em: "2026-10-27T10:00", detalhes: [b, outro] }, { criado_em: "2026-10-26T10:00", detalhes: [a] }]);
    assert.equal(r.length, 2); assert.equal(r[0]?.ordem, 3); assert.equal(r[1]?.status, "Completo");
  });
});
