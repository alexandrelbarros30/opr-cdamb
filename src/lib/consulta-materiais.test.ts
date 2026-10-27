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
