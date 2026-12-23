export type FichaAutorizacaoCertificado = {
  armas?: { autorizacao?: string }[];
  coletes?: { autorizacao?: string }[];
};

export const GRUPOS_CERTIFICADOS_SEI = [
  { id: "colete", titulo: "Acautelamento de colete", sufixo: "Colete" },
  { id: "municoes", titulo: "Troca de munições", sufixo: "Troca de Munições" },
  { id: "arma", titulo: "Acautelamento de arma", sufixo: "Acautelamento de Arma" },
] as const;

export type GrupoCertificadoSei = (typeof GRUPOS_CERTIFICADOS_SEI)[number]["id"];
export type CertificadosPorGrupo = Record<GrupoCertificadoSei, Record<string, File>>;

export function certificadosPorGrupoVazios(): CertificadosPorGrupo {
  return { colete: {}, municoes: {}, arma: {} };
}

export function grupoCertificadoSei(grupo: string) {
  return GRUPOS_CERTIFICADOS_SEI.find((item) => item.id === grupo);
}

export function nomeBaseCertificadoSei(rg: string, grupo: GrupoCertificadoSei): string {
  const configuracao = grupoCertificadoSei(grupo);
  if (!configuracao) throw new Error("Grupo de certificado inválido.");
  return `${rg.replace(/\D/g, "")} ${configuracao.sufixo}`;
}

export function idCertificadoSei(grupo: GrupoCertificadoSei, rg: string): string {
  return `${grupo}:${rg.replace(/\D/g, "")}`;
}

export function lerIdCertificadoSei(id: string): { grupo: GrupoCertificadoSei; rg: string } | null {
  const [grupo = "", rg = "", extra] = id.split(":");
  if (extra !== undefined || !grupoCertificadoSei(grupo) || !/^\d{5,6}$/.test(rg)) return null;
  return { grupo: grupo as GrupoCertificadoSei, rg };
}

/** O PDF deve trazer um único RG de 5 ou 6 dígitos no nome. */
export function rgDoNomeCertificado(nome: string): string {
  const base = nome.split(/[\\/]/).pop()?.replace(/\.pdf$/i, "").trim() ?? "";
  const numeros = base.match(/(?<!\d)\d{5,6}(?!\d)/g) ?? [];
  const unicos = [...new Set(numeros)];
  return unicos.length === 1 ? unicos[0]! : "";
}

export function indexarNomesCertificados(nomes: string[]) {
  const porRg = new Map<string, string>();
  const duplicados: string[] = [];
  const invalidos: string[] = [];
  for (const nome of nomes) {
    const rg = rgDoNomeCertificado(nome);
    if (!rg || !/\.pdf$/i.test(nome)) {
      invalidos.push(nome);
      continue;
    }
    if (porRg.has(rg)) duplicados.push(nome);
    else porRg.set(rg, nome);
  }
  return { porRg, duplicados, invalidos };
}

/** Prioridade: planilha; depois colete já acautelado; por fim a arma, como no fluxo manual. */
export function autorizacaoDoCertificado(
  autorizacaoPlanilha: string,
  ficha?: FichaAutorizacaoCertificado | null,
): string {
  const daPlanilha = autorizacaoPlanilha.replace(/\D/g, "");
  if (daPlanilha) return daPlanilha;
  const doColete = ficha?.coletes?.map((item) => String(item.autorizacao ?? "").replace(/\D/g, "")).find(Boolean);
  if (doColete) return doColete;
  return ficha?.armas?.map((item) => String(item.autorizacao ?? "").replace(/\D/g, "")).find(Boolean) ?? "";
}

/** Inclusão de documento: usa sempre a autorização da ARMA do SisMatBel; sem arma, não usa a do colete. */
export function autorizacaoDaArma(ficha?: FichaAutorizacaoCertificado | null): string {
  return ficha?.armas?.map((item) => String(item.autorizacao ?? "").replace(/\D/g, "")).find(Boolean) ?? "";
}

/** Converte um PDF por vez para transporte à extensão; o arquivo não é salvo no servidor. */
export async function certificadoEmBase64(arquivo: Blob): Promise<string> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let binario = "";
  for (let inicio = 0; inicio < bytes.length; inicio += 0x8000) {
    binario += String.fromCharCode(...bytes.subarray(inicio, inicio + 0x8000));
  }
  return btoa(binario);
}
