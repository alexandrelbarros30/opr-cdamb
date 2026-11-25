import { describe, expect, it } from "vitest";
import { lerFichaDireta } from "./sismatbel-direto";

describe("lerFichaDireta", () => {
  it("extrai arma, munição e colete do JSON do controller.php", () => {
    const f = lerFichaDireta({
      armas: "<tr><td title=''><b>35576/2026</b></td><td>SUF65718</td><td>2271738</td><td>25-11-2026</td></tr>",
      municao: "<tr><td>35577/2026</td><td>EOY13</td><td>.40</td><td>50</td><td>DCMUN</td><td>25-11-2026</td></tr>",
      colete: "<tr><td>35578/2026</td><td>OC00470580510</td><td>2271738</td><td>25-11-2026</td><td>DCMUN</td></tr>",
    });
    expect(f.armas[0]).toMatchObject({ cautela: "35576/2026", numero: "SUF65718", autorizacao: "2271738", data: "2026-11-25" });
    expect(f.municoes[0]).toMatchObject({ cautela: "35577/2026", lote: "EOY13", calibre: ".40", quantidade: "50" });
    expect(f.coletes[0]).toMatchObject({ cautela: "35578/2026", numero: "OC00470580510", autorizacao: "2271738" });
  });
  it("ignora vazio", () => {
    expect(lerFichaDireta({ armas: "", municao: null }).armas).toEqual([]);
  });
});
