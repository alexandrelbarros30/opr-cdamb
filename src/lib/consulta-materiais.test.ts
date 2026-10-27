import { describe, expect, it } from "vitest";
import { classificarCautela } from "./consulta-materiais";

const cheio = { arma: "A1", quantidadeMunicao: "50", colete: "C1" };

describe("classificarCautela", () => {
  it("completa com arma, munição e colete", () => expect(classificarCautela(cheio).situacao).toBe("Completa"));
  it("parcial sem arma", () => expect(classificarCautela({ ...cheio, arma: "" }).texto).toBe("Parcial — falta: arma"));
  it("parcial sem munição", () => expect(classificarCautela({ ...cheio, quantidadeMunicao: "" }).faltando).toEqual(["munição"]));
  it("parcial sem colete", () => expect(classificarCautela({ ...cheio, colete: "" }).faltando).toEqual(["colete"]));
  it("sem cautela", () => expect(classificarCautela({ arma: "", quantidadeMunicao: "", colete: "" }).situacao).toBe("Sem cautela"));
  it("falha quando não há ficha", () => expect(classificarCautela(null).situacao).toBe("Falha"));
});
