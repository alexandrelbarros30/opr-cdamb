import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dataIso, lerArmas, lerMunicoes, montarGuias } from "./cadastro-massa";

describe("cadastro em massa", () => {
  it("converte 24/11/2026 e 24-11-2026 para a mesma data", () => {
    assert.equal(dataIso("24/11/2026"), "2026-11-24");
    assert.equal(dataIso("24-11-2026"), "2026-11-24");
  });
  it("só inclui itens da data de acautelamento informada", () => {
    const armas = lerArmas([["Armas"], ["Nº ARMA", "MODELO", "CALIBRE", "RG", "GH", "NOME", "OPM", "DATA CAUTELA"],
      ["AA1", "APX", "9mm", "113712", "CB PM", "DANIEL", "HCPM", "24-11-2026"],
      ["AA2", "APX", "9mm", "79075", "SGT", "NOBRE", "CPOSP", "23-11-2026"]]);
    const mun = lerMunicoes([["UNIDADE", "LOTE", "CALIBRE", "QUANT", "RG", "GH", "NOME", "UNIDADE DO POLICIAL", "DATA CAUTELA"],
      ["DCMUN", "ENH42", "9mm", "50", "113712", "CB PM", "DANIEL", "HCPM", "24-11-2026"]]);
    const guias = montarGuias("2026-11-24", armas, [], mun);
    assert.deepEqual(guias.map((g) => g.rg), ["113712"]);
    assert.equal(guias[0]!.municoes[0]!.quantidade, 50);
  });
});
