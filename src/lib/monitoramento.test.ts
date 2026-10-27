import { test } from "node:test";
import assert from "node:assert/strict";
import { montarQuadroMonitor } from "./monitoramento";

test("lote de 29 não inclui dois militares de uma execução anterior", () => {
  const alvos = Array.from({ length: 29 }, (_, i) => String(i + 3));
  const fontes = Array.from({ length: 31 }, (_, i) => ({ id: String(i + 1), dados: { RG: String(i + 1) } }));
  const quadro = montarQuadroMonitor(alvos, fontes, {}, "3");
  assert.equal(quadro.total, 29);
  assert.deepEqual(quadro.linhas.map((l) => l['RG']), alvos);
  assert.equal(quadro.executando, 1);
  assert.equal(quadro.aguardando, 28);
});

test("concluídos e erros contam como processados e atingem 100%", () => {
  const q = montarQuadroMonitor(["a", "b", "c"], [], { a: "Concluído", b: "Erro", c: "Concluído" });
  assert.equal(q.feitos, 3);
  assert.equal(q.concluidos, 2);
  assert.equal(q.erros, 1);
  assert.equal(q.percentual, 100);
});

test("retomada mantém ordem e não conta o item em tentativa como concluído", () => {
  const q = montarQuadroMonitor(["b", "a", "c", "b"], [], { b: "Concluído", a: "Erro" }, "a");
  assert.deepEqual(q.linhas.map((l) => l['Ordem']), [1, 2, 3]);
  assert.equal(q.feitos, 1);
  assert.equal(q.executando, 1);
  assert.equal(q.aguardando, 1);
});

test("RG sem ficha e processo SEI sem resultado permanecem na tabela", () => {
  const q = montarQuadroMonitor(["111111", "222222"], [{ id: "111111", dados: { RG: "111111" } }], { "111111": "Concluído", "222222": "Erro" });
  assert.equal(q.total, 2);
  assert.equal(q.erros, 1);
  assert.equal(q.linhas[1]?.['Status'], "Erro");
});