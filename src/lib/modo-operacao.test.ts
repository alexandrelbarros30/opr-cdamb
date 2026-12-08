import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarModoOperacao, rotuloModoOperacao } from "./modo-operacao";

test("sem escolha anterior, o processo padrão continua sendo Troca de Munição", () => {
  assert.equal(normalizarModoOperacao(undefined), "troca");
  assert.equal(normalizarModoOperacao(null), "troca");
  assert.equal(normalizarModoOperacao("valor-antigo"), "troca");
});

test("Acautelamento Individual é uma escolha explícita e tem rótulo próprio", () => {
  assert.equal(normalizarModoOperacao("individual"), "individual");
  assert.equal(rotuloModoOperacao("individual"), "Acautelamento Individual");
  assert.equal(rotuloModoOperacao("troca"), "Troca de Munição");
});
