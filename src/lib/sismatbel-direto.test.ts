import { test } from "node:test";
import assert from "node:assert/strict";
import { lerFichaDireta } from "./sismatbel-direto";

test("extrai arma, munição e colete do JSON do controller.php", () => {
  const f = lerFichaDireta({
    armas: "<tr><td title=''><b>35576/2026</b></td><td>SUF65718</td><td>2271738</td><td>25-11-2026</td></tr>",
    municao: "<tr><td>35577/2026</td><td>EOY13</td><td>.40</td><td>50</td><td>DCMUN</td><td>25-11-2026</td></tr>",
    colete: "<tr><td>35578/2026</td><td>OC00470580510</td><td>2271738</td><td>25-11-2026</td><td>DCMUN</td></tr>",
  });
  assert.equal(f.armas[0]?.numero, "SUF65718");
  assert.equal(f.armas[0]?.data, "2026-11-25");
  assert.equal(f.municoes[0]?.quantidade, "50");
  assert.equal(f.coletes[0]?.numero, "OC00470580510");
});
