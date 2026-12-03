import { test } from "node:test";
import assert from "node:assert/strict";
import { emailDoLogin, porExtenso, preencherModelo } from "./termo-municao";

const d = { nome: "Gilberto da Silva Lima", posto: "1º SGT PM", rg: "81.631", lotacao: "BPChq", quantidadeAntiga: 50, loteAntigo: "cux34", quantidadeNova: 50, loteNovo: "EWK60" };

test("50 por extenso", () => assert.equal(porExtenso(50), "cinquenta"));
test("preenche RG sem ponto, lotes e quantidades", () => {
  const r = preencherModelo("{{NOME}}|{{RG}}|{{QTD_ANTIGA}}|{{QTD_NOVA}}|{{LOTE_ANTIGO}}", d);
  assert.equal(r, "GILBERTO DA SILVA LIMA|81631|50 (CINQUENTA)|50 (cinquenta)|CUX34");
});

test("rodapé usa o operador logado, não o Alexandre", () => {
  const op = { nome: "Jefferson Grain", posto: "3º Sgt PM", rg: "90.123", idFuncional: "5551234", funcao: "" };
  assert.equal(preencherModelo("{{OP_NOME}} – {{OP_POSTO}}|RG {{OP_RG}} ID {{OP_ID}}|{{OP_FUNCAO}}", d, op), "Jefferson Grain – 3º Sgt PM|RG 90.123 ID 5551234|Operador do CDAMB");
});
test("login por RG do operador e alias do admin", () => {
  assert.equal(emailDoLogin("90.123"), "90123@operador.sismatbel.local");
  assert.equal(emailDoLogin("88876"), "admin@sismatbel.com.br");
  assert.equal(emailDoLogin("a@b.com"), "a@b.com");
});
