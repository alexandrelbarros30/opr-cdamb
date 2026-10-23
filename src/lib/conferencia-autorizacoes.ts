// Conferência do bloco interno: autorizações repetidas e casamento com a ordem da planilha.

export const chaveSei = (v: string) => String(v ?? "").replace(/\D/g, "");

/** Extrai o número de autorização (7 a 12 dígitos) de uma anotação do bloco. */
export function autorizacaoDaAnotacao(texto: string): string {
  const t = String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const m = t.match(/autoriza\S*\s*[:nº°]*\s*(\d[\d.]{6,14})/i) || t.match(/\b(\d{7,12})\b/);
  return m ? m[1]!.replace(/\D/g, "") : "";
}

export type FonteBloco = { processo: string; autorizacao: string; origem: "bloco" | "automacao" };
export type LinhaPlanilha = { ordem: number; sei?: string; nome?: string; rg: string; autorizacao: string };
export type SituacaoConferencia = "valida" | "repetida" | "divergente" | "sem_autorizacao" | "fora_do_bloco";
export type ResultadoConferencia = LinhaPlanilha & {
  autorizacaoBloco: string;
  situacao: SituacaoConferencia;
  motivo: string;
};

/** Junta o bloco (prioridade) e os registros da automação, um valor por processo. */
export function mapaDoBloco(fontes: FonteBloco[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const f of [...fontes].sort((a, b) => (a.origem === "bloco" ? -1 : 1) - (b.origem === "bloco" ? -1 : 1))) {
    const k = chaveSei(f.processo);
    if (k && f.autorizacao && !mapa.has(k)) mapa.set(k, f.autorizacao);
  }
  return mapa;
}

/** Autorizações que aparecem em mais de um processo do bloco. */
export function repetidasNoBloco(mapa: Map<string, string>): Map<string, string[]> {
  const por = new Map<string, string[]>();
  for (const [proc, aut] of mapa) por.set(aut, [...(por.get(aut) ?? []), proc]);
  return new Map([...por].filter(([, procs]) => procs.length > 1));
}

export function conferir(linhas: LinhaPlanilha[], fontes: FonteBloco[]): ResultadoConferencia[] {
  const mapa = mapaDoBloco(fontes);
  const repetidas = repetidasNoBloco(mapa);
  // autorizações repetidas também entre linhas da planilha
  const usoPlanilha = new Map<string, number[]>();
  const efetiva = linhas.map((l) => (l.sei && mapa.get(chaveSei(l.sei))) || l.autorizacao || "");
  efetiva.forEach((a, i) => { if (a) usoPlanilha.set(a, [...(usoPlanilha.get(a) ?? []), linhas[i]!.ordem]); });

  return linhas.map((l, i) => {
    const autBloco = l.sei ? mapa.get(chaveSei(l.sei)) ?? "" : "";
    const aut = efetiva[i]!;
    const base = { ...l, autorizacaoBloco: autBloco };
    if (!aut) return { ...base, situacao: "sem_autorizacao", motivo: "Sem autorização no bloco nem na planilha." };
    if (repetidas.has(aut)) return { ...base, situacao: "repetida", motivo: `Autorização ${aut} repetida no bloco: processos ${repetidas.get(aut)!.join(", ")}` };
    const ordens = usoPlanilha.get(aut)!;
    if (ordens.length > 1) return { ...base, situacao: "repetida", motivo: `Autorização ${aut} repetida na planilha: ordens ${ordens.join(", ")}` };
    if (l.sei && !autBloco) return { ...base, situacao: "fora_do_bloco", motivo: "Processo sem autorização anotada no bloco interno." };
    if (autBloco && l.autorizacao && l.autorizacao !== autBloco) return { ...base, situacao: "divergente", motivo: `Planilha ${l.autorizacao} ≠ bloco ${autBloco}` };
    return { ...base, situacao: "valida", motivo: "Autorização única e casada com a ordem." };
  });
}
