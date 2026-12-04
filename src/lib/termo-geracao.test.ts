import { test } from "node:test";
import assert from "node:assert/strict";
import { criarGeracaoUnica } from "./termo-geracao";

const dados = { nome: "POLICIAL TESTE", posto: "SD PM", rg: "81631", lotacao: "BPCHQ", quantidadeAntiga: 48, loteAntigo: "ANT01", quantidadeNova: 50, loteNovo: "NOV02" };

test("automático seguido de manual gera apenas um termo com os mesmos dados", async () => {
  const gerar = criarGeracaoUnica();
  let downloads = 0;
  const baixar = async () => { downloads++; };
  assert.equal(await gerar(dados, baixar), true);
  assert.equal(await gerar({ ...dados }, baixar), false);
  assert.equal(downloads, 1);
});

test("cliques concorrentes não duplicam o termo", async () => {
  const gerar = criarGeracaoUnica();
  let downloads = 0;
  const baixar = async () => { downloads++; await Promise.resolve(); };
  const resultados = await Promise.all([gerar(dados, baixar), gerar(dados, baixar)]);
  assert.deepEqual(resultados, [true, false]);
  assert.equal(downloads, 1);
});

test("corrigir a devolução permite gerar o termo atualizado", async () => {
  const gerar = criarGeracaoUnica();
  let downloads = 0;
  const baixar = async () => { downloads++; };
  await gerar(dados, baixar);
  assert.equal(await gerar({ ...dados, quantidadeAntiga: 46, loteAntigo: "COR02" }, baixar), true);
  assert.equal(downloads, 2);
});

test("falha não impede uma nova tentativa com os mesmos dados", async () => {
  const gerar = criarGeracaoUnica();
  await assert.rejects(gerar(dados, async () => { throw new Error("Falha de download"); }));
  let downloads = 0;
  assert.equal(await gerar(dados, async () => { downloads++; }), true);
  assert.equal(downloads, 1);
});