import { test } from "node:test";
import assert from "node:assert/strict";
import { resumirPrevia } from "./previa-direta";

test("marca para pular a arma já cadastrada e cadastrar o colete ausente", () => {
  const r = resumirPrevia({ armas: [{ numero: "ABC-123" }], municoes: [], coletes: [] }, { arma: "abc123", colete: "C9" });
  assert.ok(r.includes("Arma abc123: já cadastrado (pular)"));
  assert.ok(r.includes("Colete C9: será cadastrado"));
});
