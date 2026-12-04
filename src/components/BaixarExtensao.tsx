import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import manifesto from "../../extension/sismatbel-oficial/manifest.json";

export const VERSAO_EXTENSAO: string = manifesto.version;

export async function baixarExtensaoZip() {
  try {
    const response = await fetch(`/sismatbel-extensao-chrome.zip?v=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Download indisponível.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `sismatbel-extensao-${VERSAO_EXTENSAO}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "Não foi possível baixar a extensão.");
  }
}

export function BaixarExtensaoCard() {
  return (
    <section className="surface-panel mb-6 space-y-3 p-5">
      <h2 className="font-display text-lg uppercase">Extensão Chrome (versão {VERSAO_EXTENSAO})</h2>
      <p className="text-sm text-muted-foreground">
        Baixe sempre a versão mais recente. Extraia o arquivo, abra chrome://extensions, ative o Modo do
        desenvolvedor, remova a versão antiga e clique em "Carregar sem compactação" escolhendo a pasta extraída.
        Depois atualize as abas do SisMatBel e do Controle.
      </p>
      <Button type="button" variant="secondary" className="gap-2" onClick={() => void baixarExtensaoZip()}>
        <Download className="size-4" /> Baixar extensão (versão {VERSAO_EXTENSAO})
      </Button>
    </section>
  );
}
