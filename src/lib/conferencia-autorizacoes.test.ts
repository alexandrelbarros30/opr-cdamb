import { describe, expect, it } from "vitest";
import { autorizacaoDaAnotacao, conferir } from "./conferencia-autorizacoes";

describe("conferência de autorizações", () => {
  it("lê 'Autorização 144779726'", () => {
    expect(autorizacaoDaAnotacao("Autorização 144779726 - RG 111.933")).toBe("144779726");
  });

  it("bloqueia autorização repetida em dois processos do bloco", () => {
    const r = conferir(
      [{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "" }, { ordem: 2, sei: "350007/000002/2026", rg: "2", autorizacao: "" }],
      [{ processo: "SEI-350007/000001/2026", autorizacao: "144000001", origem: "bloco" }, { processo: "350007/000002/2026", autorizacao: "144000001", origem: "bloco" }],
    );
    expect(r.map((x) => x.situacao)).toEqual(["repetida", "repetida"]);
  });

  it("valida autorização única casada com a ordem pelo SEI", () => {
    const r = conferir([{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "144000001" }], [{ processo: "350007/000001/2026", autorizacao: "144000001", origem: "bloco" }]);
    expect(r[0]!.situacao).toBe("valida");
  });

  it("marca divergência entre planilha e bloco", () => {
    const r = conferir([{ ordem: 1, sei: "350007/000001/2026", rg: "1", autorizacao: "144000009" }], [{ processo: "350007/000001/2026", autorizacao: "144000001", origem: "bloco" }]);
    expect(r[0]!.situacao).toBe("divergente");
  });
});
