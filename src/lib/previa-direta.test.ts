import { describe, expect, it } from "vitest";
import { resumirPrevia } from "./previa-direta";

describe("resumirPrevia", () => {
  it("marca para pular a arma já cadastrada e cadastrar o colete ausente", () => {
    const r = resumirPrevia({ armas: [{ numero: "ABC-123" }], municoes: [], coletes: [] }, { arma: "abc123", colete: "C9" });
    expect(r).toContain("Arma abc123: já cadastrado (pular)");
    expect(r).toContain("Colete C9: será cadastrado");
  });
});
