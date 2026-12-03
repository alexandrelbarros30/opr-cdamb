import { test } from "node:test";
import assert from "node:assert/strict";
import { exigirAdmin } from "./admin-guard";
import { itens } from "@/components/AppShell";
import { Route as RouteIntegracao } from "@/routes/_authenticated/integracao";

test("tela Integração (API) só aparece no menu para admin", () => {
  const item = itens.find((i) => i.to === "/integracao");
  assert.ok(item, "item do menu Integração deve existir");
  assert.equal(item.admin, true);
});

test("rota /integracao exige admin antes de carregar", () => {
  assert.equal(RouteIntegracao.options.beforeLoad, exigirAdmin);
});
