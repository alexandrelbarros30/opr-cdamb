import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dadosTrocaSchema, identidadeTroca, limitesPeriodo, materialRelatorio, filtrosMunicaoSchema } from "./relatorio-municao";
const d = { nome: "Militar Teste", posto: "SD PM", rg: "12.345", lotacao: "CDAMB", loteAntigo: "ANT01", quantidadeAntiga: 46, loteNovo: "NOV01", quantidadeNova: 50 };
describe("relatório de munição", () => {
  it("reimpressão idêntica no dia mantém a identidade, sem duplicação por formatação", () => {
    assert.equal(identidadeTroca(d, "2026-12-15"), identidadeTroca({ ...d, rg: "12345", nome: " MILITAR TESTE " }, "2026-12-15"));
  });
  it("correção de lote, quantidade ou outro dia gera identidade distinta", () => {
    for (const alterado of [{ ...d, loteNovo: "NOV02" }, { ...d, quantidadeAntiga: 48 }]) assert.notEqual(identidadeTroca(alterado, "2026-12-15"), identidadeTroca(d, "2026-12-15"));
    assert.notEqual(identidadeTroca(d, "2026-12-16"), identidadeTroca(d, "2026-12-15"));
  });
  it("não permite registrar termo sem dados de devolução", () => {
    assert.equal(dadosTrocaSchema.safeParse({ ...d, loteAntigo: "" }).success, false);
    assert.equal(dadosTrocaSchema.safeParse({ ...d, quantidadeAntiga: 0 }).success, false);
  });
  it("campos antigos ausentes nunca se transformam em 50 munições", () => {
    assert.equal(materialRelatorio(null, null), "Não registrado");
    assert.equal(materialRelatorio("ANT01", null), "ANT01 · quantidade não registrada");
    assert.equal(materialRelatorio("NOV01", 46), "NOV01 · 46 un.");
  });
  it("inclui todo o último dia pelo horário de Brasília", () => {
    assert.deepEqual(limitesPeriodo("2026-12-15", "2026-12-15"), { de: "2026-12-15T00:00:00-03:00", ate: "2026-12-16T03:00:00.000Z" });
    assert.equal(filtrosMunicaoSchema.safeParse({ de: "2026-12-16", ate: "2026-12-15" }).success, false);
  });
  it("pesquisa por RG pontuado corresponde ao RG normalizado", () => {
    assert.equal(filtrosMunicaoSchema.parse({ q: "76.896" }).q, "76896");
  });
});