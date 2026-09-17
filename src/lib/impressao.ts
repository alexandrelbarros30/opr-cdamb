type ItemCautela = { numero: string; tipo: string; item: string };

type DadosImpressao = {
  titulo: string;
  policial: { rg: string; nome: string; gh: string; opm: string };
  dataCautela: string;
  criadas: ItemCautela[];
};

function formatar(data: string) {
  return new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR");
}

export function imprimirDocumento({ titulo, policial, dataCautela, criadas }: DadosImpressao) {
  const linhas = criadas
    .map(
      (c) =>
        `<tr><td>${c.numero}</td><td>${c.tipo}</td><td>${c.item}</td></tr>`,
    )
    .join("");

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" />
<title>${titulo}</title>
<style>
  body { font-family: Georgia, serif; color: #111; padding: 40px; }
  h1 { font-size: 20px; text-transform: uppercase; letter-spacing: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 18px; }
  th, td { border: 1px solid #999; padding: 8px; font-size: 13px; text-align: left; }
  .dados p { margin: 4px 0; font-size: 14px; }
  .assinatura { margin-top: 70px; border-top: 1px solid #333; width: 300px; text-align: center; padding-top: 6px; font-size: 12px; }
</style></head><body>
<h1>${titulo}</h1>
<div class="dados">
  <p><strong>RG:</strong> ${policial.rg}</p>
  <p><strong>Nome:</strong> ${policial.nome}</p>
  <p><strong>Graduação:</strong> ${policial.gh} &nbsp;&nbsp; <strong>OPM:</strong> ${policial.opm}</p>
  <p><strong>Data da cautela:</strong> ${formatar(dataCautela)}</p>
</div>
<table><thead><tr><th>Cautela</th><th>Tipo</th><th>Item</th></tr></thead><tbody>${linhas}</tbody></table>
<div class="assinatura">Assinatura do responsável</div>
<script>window.onload = () => window.print();</script>
</body></html>`;

  const janela = window.open("", "_blank", "width=900,height=700");
  if (!janela) return false;
  janela.document.write(html);
  janela.document.close();
  return true;
}
