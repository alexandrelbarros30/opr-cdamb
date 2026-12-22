import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dadosTrocaSchema, identidadeTroca, limitesPeriodo, materialRelatorio, filtrosMunicaoSchema, edicaoMunicaoSchema, registroMunicaoSchema, exigirAdministradorMunicao, numerarPoliciaisMunicao, ordemRelatorioMunicao } from "./relatorio-municao";
const d = { nome: "Militar Teste", posto: "SD PM", rg: "12.345", lotacao: "CDAMB", loteAntigo: "ANT01", quantidadeAntiga: 46, loteNovo: "NOV01", quantidadeNova: 50 };
describe("relatório de munição", () => {
  it("consulta as trocas mais antigas primeiro, com desempate estável antes da paginação", () => {
    assert.deepEqual(ordemRelatorioMunicao, [{ coluna: "data", ascending: true }, { coluna: "id", ascending: true }]);
  });
  it("numera os policiais a partir de 1 na ordem do relatório, incluindo a exportação completa", () => {
    assert.deepEqual(numerarPoliciaisMunicao(["Policial A", "Policial B"]), [{ linha: "Policial A", posicao: 1 }, { linha: "Policial B", posicao: 2 }]);
    assert.deepEqual(numerarPoliciaisMunicao(Array.from({ length: 52 }, (_, i) => i)).map((v) => v.posicao), Array.from({ length: 52 }, (_, i) => i + 1));
  });
  it("continua a posição na página seguinte e renumera a lista filtrada ou após exclusão", () => {
    assert.deepEqual(numerarPoliciaisMunicao(["Policial C", "Policial D"], 2).map((v) => v.posicao), [51, 52]);
    assert.deepEqual(numerarPoliciaisMunicao(["Policial D"]).map((v) => v.posicao), [1]);
    assert.deepEqual(numerarPoliciaisMunicao([]), []);
  });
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
  it("somente administrador confirmado pode editar ou excluir; falhas de verificação bloqueiam", () => {
    exigirAdministradorMunicao(true, null);
    for (const valor of [false, null, undefined, "true", 1]) assert.throws(() => exigirAdministradorMunicao(valor, null));
    assert.throws(() => exigirAdministradorMunicao(true, new Error("Falha de acesso")));
  });
  it("correções preservam dados desconhecidos e permitem quantidade zero informada explicitamente", () => {
    const v = edicaoMunicaoSchema.parse({ nome: " Policial corrigido ", rg: "69.610", posto: "SD PM", lotacao: "CDAMB", lote_antigo: "", quantidade_antiga: null, lote_novo: " NOV02 ", quantidade_nova: 50 });
    assert.equal(v.nome, "Policial corrigido"); assert.equal(v.rg, "69610");
    assert.equal(v.lote_antigo, null); assert.equal(v.quantidade_antiga, null); assert.equal(v.lote_novo, "NOV02");
    assert.equal(edicaoMunicaoSchema.parse({ ...v, quantidade_antiga: 0 }).quantidade_antiga, 0);
    for (const valor of [-1, 1.5, 1000]) assert.equal(edicaoMunicaoSchema.safeParse({ ...v, quantidade_nova: valor }).success, false);
  });
  it("correções e exclusões aceitam identificadores de todas as fontes, nunca um cadastro de policial", () => {
    for (const fonte of ["termo", "importacao", "historico", "monitor"]) assert.equal(registroMunicaoSchema.safeParse({ id: `${fonte}:registro:1` }).success, true);
    for (const id of ["", "policiais:123", "123"]) assert.equal(registroMunicaoSchema.safeParse({ id }).success, false);
  });
});