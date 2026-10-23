import { test } from "node:test";
import assert from "node:assert/strict";
import { autorizacaoDaAnotacao, conferir } from "./conferencia-autorizacoes";

test("lê 'Autorização 144779726'", () => {
  assert.equal(autorizacaoDaAnotacao("Autorização 144779726 - RG 111.933"), "144779726");
});

test("bloqueia autorização repetida em dois processos do bloco", () => {
  const r = conferir(
    [{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "" }, { ordem: 2, sei: "350007/000002/2026", rg: "2", autorizacao: "" }],
    [{ processo: "SEI-350007/000001/2026", autorizacao: "144000001", origem: "bloco" }, { processo: "350007/000002/2026", autorizacao: "144000001", origem: "bloco" }],
  );
  assert.deepEqual(r.map((x) => x.situacao), ["repetida", "repetida"]);
});

test("valida autorização única casada com a ordem pelo SEI", () => {
  const r = conferir([{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "144000001" }], [{ processo: "350007/000001/2026", autorizacao: "144000001", origem: "bloco" }]);
  assert.equal(r[0]!.situacao, "valida");
});

test("marca divergência entre planilha e bloco", () => {
  const r = conferir([{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "144000009" }], [{ processo: "350007/000001/2026", autorizacao: "144000001", origem: "bloco" }]);
  assert.equal(r[0]!.situacao, "divergente");
});
