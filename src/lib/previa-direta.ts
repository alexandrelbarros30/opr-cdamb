/** Calcula, a partir da ficha lida direto do SisMatBel, o que o cadastro vai pular ou cadastrar. */
export type FichaPrevia = {
  armas: { numero: string }[];
  municoes: { lote: string; quantidade: string }[];
  coletes: { numero: string }[];
};
export type PlanoPrevia = { arma?: string; lote?: string; colete?: string };

const norm = (v: string | undefined) => (v ?? "").replace(/[^0-9a-z]/gi, "").toUpperCase();

export function resumirPrevia(ficha: FichaPrevia, plano: PlanoPrevia): string {
  const partes: string[] = [];
  const avaliar = (rotulo: string, alvo: string | undefined, existentes: string[], qtd: number) => {
    const n = norm(alvo);
    if (!n) partes.push(qtd ? `${rotulo}: já tem ${qtd}` : `${rotulo}: não informado`);
    else if (existentes.map(norm).includes(n)) partes.push(`${rotulo} ${alvo}: já cadastrado (pular)`);
    else partes.push(`${rotulo} ${alvo}: será cadastrado`);
  };
  avaliar("Arma", plano.arma, ficha.armas.map((a) => a.numero), ficha.armas.length);
  avaliar("Munição lote", plano.lote, ficha.municoes.map((m) => m.lote), ficha.municoes.length);
  avaliar("Colete", plano.colete, ficha.coletes.map((c) => c.numero), ficha.coletes.length);
  return partes.join(" | ");
}
