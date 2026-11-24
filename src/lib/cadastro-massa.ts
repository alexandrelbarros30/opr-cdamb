export type LinhaArma = { rg: string; nome: string; gh: string; opm: string; data: string; numero: string; modelo: string; calibre: string };
export type LinhaColete = { rg: string; nome: string; gh: string; opm: string; data: string; numero: string; tamanho: string };
export type LinhaMunicao = { rg: string; nome: string; gh: string; opm: string; data: string; lote: string; calibre: string; quantidade: number };
export type Guia = {
  rg: string; nome: string; gh: string; opm: string; data: string;
  armas: LinhaArma[]; coletes: LinhaColete[]; municoes: LinhaMunicao[]; observacoes: string;
};

const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, "").toUpperCase().trim();
const txt = (v: unknown) => String(v ?? "").trim();

/** Aceita 24-11-2026, 24/11/2026, 2026-11-24 ou número de série do Excel; devolve AAAA-MM-DD. */
export function dataIso(v: unknown): string {
  if (typeof v === "number" && v > 20000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = txt(v);
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

function cabecalho(matriz: unknown[][], obrig: string[]) {
  for (let i = 0; i < Math.min(matriz.length, 15); i++) {
    const cab = (matriz[i] ?? []).map(norm);
    if (obrig.every((o) => cab.some((c) => c.startsWith(o)))) return { i, col: (n: string) => cab.findIndex((c) => c.startsWith(n)) };
  }
  throw new Error(`Cabeçalho não encontrado (esperado: ${obrig.join(", ")}).`);
}

const base = (l: unknown[], col: (n: string) => number) => ({
  rg: txt(l[col("RG")]).replace(/\D/g, ""), gh: txt(l[col("GH")]), nome: txt(l[col("NOME")]),
  opm: txt(l[col("OPM")] ?? l[col("UNIDADE DO POLICIAL")]), data: dataIso(l[col("DATA CAUTELA")]),
});

export function lerArmas(m: unknown[][]): LinhaArma[] {
  const { i, col } = cabecalho(m, ["N ARMA", "RG", "DATA CAUTELA"]);
  return m.slice(i + 1).map((l) => ({ ...base(l, col), numero: txt(l[col("N ARMA")]), modelo: txt(l[col("MODELO")]), calibre: txt(l[col("CALIBRE")]) })).filter((l) => l.rg && l.numero);
}
export function lerColetes(m: unknown[][]): LinhaColete[] {
  const { i, col } = cabecalho(m, ["COLETE", "RG", "DATA CAUTELA"]);
  return m.slice(i + 1).map((l) => ({ ...base(l, col), numero: txt(l[col("COLETE")]), tamanho: txt(l[col("TAM")]) })).filter((l) => l.rg && l.numero);
}
export function lerMunicoes(m: unknown[][]): LinhaMunicao[] {
  const { i, col } = cabecalho(m, ["LOTE", "QUANT", "RG", "DATA CAUTELA"]);
  return m.slice(i + 1).map((l) => {
    const b = base(l, col);
    return { ...b, opm: b.opm || txt(l[col("UNIDADE DO POLICIAL")]), lote: txt(l[col("LOTE")]), calibre: txt(l[col("CALIBRE")]), quantidade: Number(String(l[col("QUANT")]).replace(/\D/g, "")) || 0 };
  }).filter((l) => l.rg && l.lote && l.quantidade > 0);
}

/** Uma guia por policial, somente com itens cuja DATA CAUTELA é igual à data informada. */
export function montarGuias(data: string, armas: LinhaArma[], coletes: LinhaColete[], municoes: LinhaMunicao[]): Guia[] {
  const mapa = new Map<string, Guia>();
  const guia = (l: { rg: string; nome: string; gh: string; opm: string; data: string }) => {
    let g = mapa.get(l.rg);
    if (!g) mapa.set(l.rg, (g = { rg: l.rg, nome: l.nome, gh: l.gh, opm: l.opm, data: l.data, armas: [], coletes: [], municoes: [], observacoes: "" }));
    g.nome ||= l.nome; g.gh ||= l.gh; g.opm ||= l.opm;
    return g;
  };
  for (const a of armas) if (a.data === data) guia(a).armas.push(a);
  for (const c of coletes) if (c.data === data) guia(c).coletes.push(c);
  for (const m of municoes) if (m.data === data) guia(m).municoes.push(m);
  return [...mapa.values()];
}

/** Os relatórios ".xls" do SisMatBel são páginas HTML com uma tabela; lê as linhas direto do HTML. */
export function matrizHtml(bytes: Uint8Array): unknown[][] | null {
  let texto: string;
  try { texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { texto = new TextDecoder("windows-1252").decode(bytes); }
  if (!/<table/i.test(texto)) return null;
  const limpar = (c: string) => c.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
  return (texto.match(/<tr[^>]*>[\s\S]*?(?=<tr|<\/table)/gi) ?? [])
    .map((tr) => (tr.match(/<t[dh][^>]*>[\s\S]*?(?=<t[dh]|<\/tr|$)/gi) ?? []).map(limpar))
    .filter((l) => l.length > 1);
}
