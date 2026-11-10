import { test } from "node:test";
import assert from "node:assert/strict";
import { imprimirAposColete } from "./colete-impressao";

test("desligar impressão habilitado não aciona impressão nem gera vias", async () => {
  let chamadas = 0;
  await imprimirAposColete(true, async () => {
    chamadas += 1;
    return "3 vias";
  });
  assert.equal(chamadas, 0);
});

test("desligar impressão desabilitado mantém a impressão do colete", async () => {
  let chamadas = 0;
  const resultado = await imprimirAposColete(false, async () => {
    chamadas += 1;
    return "3 vias";
  });
  assert.equal(chamadas, 1);
  assert.equal(resultado, "3 vias");
});