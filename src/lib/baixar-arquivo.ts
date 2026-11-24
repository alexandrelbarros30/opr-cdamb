import { toast } from "sonner";

/** Salva um arquivo na pasta Downloads do navegador e avisa o nome na tela. */
export function baixarArquivo(conteudo: BlobPart, nome: string, tipo: string, avisar = true) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revogar cedo demais cancela o download em alguns navegadores.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  if (avisar) toast.success(`${nome} enviado para a pasta Downloads do navegador.`);
}
