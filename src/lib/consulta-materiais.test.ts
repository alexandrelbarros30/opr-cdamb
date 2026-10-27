import { test } from "node:test";
import assert from "node:assert/strict";
import { classificarCautela } from "./consulta-materiais";

const cheio = { arma: "A1", quantidadeMunicao: "50", colete: "C1" };

test("completa com arma, munição e colete", () => assert.equal(classificarCautela(cheio).situacao, "Completa"));
test("parcial sem arma", () => assert.equal(classificarCautela({ ...cheio, arma: "" }).texto, "Parcial — falta: arma"));
test("parcial sem munição", () => assert.deepEqual(classificarCautela({ ...cheio, quantidadeMunicao: "" }).faltando, ["munição"]));
test("parcial sem colete", () => assert.deepEqual(classificarCautela({ ...cheio, colete: "" }).faltando, ["colete"]));
test("sem cautela", () => assert.equal(classificarCautela({ arma: "", quantidadeMunicao: "", colete: "" }).situacao, "Sem cautela"));
test("falha quando não há ficha", () => assert.equal(classificarCautela(null).situacao, "Falha"));

import { carregarObices } from "./consulta-materiais";
test("carrega só Parcial e Sem cautela para o cadastro", () => {
  const fila = [{ rg: "111.111", selecionada: true }, { rg: "222222", selecionada: false }, { rg: "333333", selecionada: true }];
  const r = carregarObices(fila, [
    { rg: "111111", situacao: "Parcial" },
    { rg: "222222", situacao: "Sem cautela" },
    { rg: "333333", situacao: "Completa" },
    { rg: "444444", situacao: "Sem cautela" },
  ]);
  assert.deepEqual(r.fila.map((l) => l.selecionada), [true, true, false]);
  assert.deepEqual(r.foraDaPlanilha, ["444444"]);
});
