import { test } from "node:test";
import assert from "node:assert/strict";
import { exigirAdmin } from "./admin-guard";
import { itens } from "@/components/AppShell";
import { Route as RouteIntegracao } from "@/routes/_authenticated/integracao";
import { Route as RouteRelatorio } from "@/routes/_authenticated/relatorio-municao";

test("tela Integração (API) só aparece no menu para admin", () => {
  const item = itens.find((i) => i.to === "/integracao");
  assert.ok(item, "item do menu Integração deve existir");
  assert.equal(item.admin, true);
});

test("rota /integracao exige admin antes de carregar", () => {
  assert.equal(RouteIntegracao.options.beforeLoad, exigirAdmin);
});
test("relatório de munição exige admin no menu e antes da leitura", () => {
  const item = itens.find((i) => i.to === "/relatorio-municao");
  assert.ok(item);
  assert.equal(item.admin, true);
  assert.equal(RouteRelatorio.options.beforeLoad, exigirAdmin);
});
