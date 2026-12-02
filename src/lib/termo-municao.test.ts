import { test } from "node:test";
import assert from "node:assert/strict";
import { porExtenso, preencherModelo } from "./termo-municao";

const d = { nome: "Gilberto da Silva Lima", posto: "1º SGT PM", rg: "81.631", lotacao: "BPChq", quantidadeAntiga: 50, loteAntigo: "cux34", quantidadeNova: 50, loteNovo: "EWK60" };

test("50 por extenso", () => assert.equal(porExtenso(50), "cinquenta"));
test("preenche RG sem ponto, lotes e quantidades", () => {
  const r = preencherModelo("{{NOME}}|{{RG}}|{{QTD_ANTIGA}}|{{QTD_NOVA}}|{{LOTE_ANTIGO}}", d);
  assert.equal(r, "GILBERTO DA SILVA LIMA|81631|50 (CINQUENTA)|50 (cinquenta)|CUX34");
});
