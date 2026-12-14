import { test } from "node:test";
import assert from "node:assert/strict";
import { autorizacaoDoCertificado, indexarNomesCertificados, rgDoNomeCertificado } from "./certificados-sei";

test("associa o certificado ao RG de seis dígitos do nome do PDF", () => {
  assert.equal(rgDoNomeCertificado("101540.pdf"), "101540");
  assert.equal(rgDoNomeCertificado("certificado_64651.pdf"), "64651");
});

test("não escolhe um RG quando o nome do arquivo é ambíguo", () => {
  assert.equal(rgDoNomeCertificado("101540_64651.pdf"), "");
  assert.equal(rgDoNomeCertificado("certificado.pdf"), "");
});

test("não substitui silenciosamente dois PDFs com o mesmo RG", () => {
  const resultado = indexarNomesCertificados(["101540.pdf", "101540 (1).pdf", "sem-rg.pdf"]);
  assert.equal(resultado.porRg.get("101540"), "101540.pdf");
  assert.deepEqual(resultado.duplicados, ["101540 (1).pdf"]);
  assert.deepEqual(resultado.invalidos, ["sem-rg.pdf"]);
});

test("usa primeiro a autorização da planilha", () => {
  assert.equal(autorizacaoDoCertificado("45.440.879", {
    coletes: [{ autorizacao: "11111111" }],
    armas: [{ autorizacao: "22222222" }],
  }), "45440879");
});

test("sem planilha usa a autorização do colete e, na falta dela, a da arma", () => {
  assert.equal(autorizacaoDoCertificado("", { coletes: [{ autorizacao: "11111111" }], armas: [{ autorizacao: "22222222" }] }), "11111111");
  assert.equal(autorizacaoDoCertificado("", { coletes: [], armas: [{ autorizacao: "22222222" }] }), "22222222");
  assert.equal(autorizacaoDoCertificado("", { coletes: [], armas: [] }), "");
});

import { autorizacaoDaArma } from "./certificados-sei";
test("inclusão de documento usa a autorização da arma, nunca a do colete", () => {
  assert.equal(autorizacaoDaArma({ armas: [{ autorizacao: "3046845" }], coletes: [{ autorizacao: "9999999" }] }), "3046845");
  assert.equal(autorizacaoDaArma({ coletes: [{ autorizacao: "9999999" }] }), "");
});
