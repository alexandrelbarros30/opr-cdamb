import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { emailDoLogin, gerarTermoMunicao, localDataTermo, porExtenso, preencherModelo } from "./termo-municao";
import { htmlTermo } from "./imprimir-docx";

const d = { nome: "Gilberto da Silva Lima", posto: "1º SGT PM", rg: "81.631", lotacao: "BPChq", quantidadeAntiga: 50, loteAntigo: "cux34", quantidadeNova: 50, loteNovo: "EWK60" };

test("50 por extenso", () => assert.equal(porExtenso(50), "cinquenta"));
test("local fixo e data por extenso seguem a emissão no horário de Brasília", () => {
  assert.equal(localDataTermo(new Date("2026-12-22T22:12:00Z")), "Niterói, 22 de dezembro de 2026.");
  assert.equal(localDataTermo(new Date("2026-12-23T02:59:00Z")), "Niterói, 22 de dezembro de 2026.");
  assert.equal(localDataTermo(new Date("2026-12-23T03:00:00Z")), "Niterói, 23 de dezembro de 2026.");
});
test("impressão informa local e data antes da saudação e atualiza na próxima emissão", () => {
  const html = htmlTermo(d, undefined, new Date("2026-12-22T22:12:00Z"));
  assert.ok(html.indexOf("Niterói, 22 de dezembro de 2026.") < html.indexOf("Respeitosamente,"));
  assert.match(html, /Niterói, 22 de dezembro de 2026\./);
  assert.match(htmlTermo(d, undefined, new Date("2027-01-01T12:00:00Z")), /Niterói, 1 de janeiro de 2027\./);
});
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

test("RG 93410 insere a assinatura do Rafael no Word", async () => {
  const fetchOriginal = globalThis.fetch;
  let carregouAssinatura = false;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/modelos/termo-municao.docx") return new Response(readFileSync(new URL("../../public/modelos/termo-municao.docx", import.meta.url)));
    if (url.includes("assinatura-rafael.png")) {
      carregouAssinatura = true;
      return new Response(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    }
    throw new Error(`Endereço inesperado: ${url}`);
  };
  try {
    const blob = await gerarTermoMunicao(d, { nome: "Rafael Gomes de Miranda", posto: "3º SGT PM", rg: "93.410", idFuncional: "44194390", funcao: "Operador do CDAMB" }, new Date("2026-12-22T22:12:00Z"));
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const documento = await zip.file("word/document.xml")!.async("string");
    assert.equal(carregouAssinatura, true);
    assert.ok(zip.file("word/media/assinatura.png"));
    assert.match(documento, /Rafael Gomes de Miranda/);
    assert.equal(documento.split("Niterói, 22 de dezembro de 2026.").length - 1, 1);
    assert.ok(documento.indexOf("Niterói, 22 de dezembro de 2026.") < documento.indexOf("Respeitosamente,"));
    assert.match(documento, /rIdAssinatura/);
    assert.match(documento, /<wp:inline/);
    assert.doesNotMatch(documento, /<wp:anchor/);
    assert.match(documento, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
