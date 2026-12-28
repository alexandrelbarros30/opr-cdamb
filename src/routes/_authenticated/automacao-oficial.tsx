import { exigirAdmin } from "@/lib/admin-guard";
import { lerFichaDireta } from "@/lib/sismatbel-direto";
import { Switch } from "@/components/ui/switch";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ChevronDown, CircleAlert, CircleStop, Download, FileSpreadsheet, History, LoaderCircle, PlugZap, Printer, Search, ShieldCheck, Trash2, Upload } from "lucide-react";
import { listarHistorico, registrarHistorico, type LinhaHistorico } from "@/lib/historico.functions";
import { resultadoMilitar, type DetalheHistorico } from "@/lib/historico-detalhes";
import { imprimirAposColete } from "@/lib/colete-impressao";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { baixarArquivo } from "@/lib/baixar-arquivo";
import { AppShell } from "@/components/AppShell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { montarQuadroMonitor, type EstadoMonitor } from "@/lib/monitoramento";
import { lerArmas, lerColetes, lerMunicoes, matrizHtml, montarGuias } from "@/lib/cadastro-massa";
import { carregarObices, classificarCautela, type SituacaoCautela } from "@/lib/consulta-materiais";
import { autorizacaoDaAnotacao, conferir, type FonteBloco, type ResultadoConferencia } from "@/lib/conferencia-autorizacoes";
import {
  autorizacaoDaArma,
  autorizacaoDoCertificado,
  certificadoEmBase64,
  certificadosPorGrupoVazios,
  GRUPOS_CERTIFICADOS_SEI,
  grupoCertificadoSei,
  idCertificadoSei,
  indexarNomesCertificados,
  lerIdCertificadoSei,
  nomeBaseCertificadoSei,
  rgDoNomeCertificado,
  type CertificadosPorGrupo,
  type GrupoCertificadoSei,
} from "@/lib/certificados-sei";
import { PainelDespachoComAnexo } from "@/components/PainelDespachoComAnexo";

export const Route = createFileRoute("/_authenticated/automacao-oficial")({
  beforeLoad: exigirAdmin,
  head: () => ({
    meta: [
      { title: "Automação do SisMatBel oficial" },
      { name: "description", content: "Cadastre arma, munição e colete no SisMatBel oficial em uma única execução." },
      { property: "og:title", content: "Automação do SisMatBel oficial" },
      { property: "og:description", content: "Execução assistida de cautelas no SisMatBel oficial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AutomacaoOficial,
});

const EXTENSION_ID = "ojkbflogmbajhhgamjongpmlbpicioie";
const EXTENSAO_VERSAO = "3.10.35";

type ExtensionResponse = {
  jaIncluido?: boolean;
  nomeArvore?: string;
  nomeArquivo?: string;
  grupo?: string;
  despachoCriado?: boolean;
  despachoJaExistia?: boolean;
  editorAberto?: boolean;
  modelo?: string;
  motivoConclusao?: string;
  concluido?: boolean;
  ok: boolean;
  version?: string;
  operationId?: string;
  error?: string;
  status?: OperationStatus | null;
  numero?: string;
  rg?: string;
  texto?: string;
  despachos?: { texto: string; numero: string }[];
  processos?: { numero: string; sequencia: string; anotacao?: string }[];
  aberto?: string;
  processo?: string;
  frames?: unknown[];
  log?: string[];
};
type Ficha = {
  rg: string;
  nome: string;
  gh: string;
  opm: string;
  comportamento?: string;
  sitSanitaria?: string;
  armas: { cautela: string; numero: string; autorizacao: string; data: string; validade: string; especie?: string; marca?: string; modelo?: string; calibre?: string }[];
  municoes: { cautela: string; lote: string; calibre: string; quantidade: string; data: string; validade: string }[];
  coletes: { cautela: string; numero: string; autorizacao: string; data: string; validade: string }[];
};

type LinhaConsulta = {
  rg: string;
  nome: string;
  gh: string;
  arma: string;
  calibreArma: string;
  especieArma: string;
  marcaArma: string;
  modeloArma: string;
  autorizacaoArma: string;
  cautelaArma: string;
  dataArma: string;
  loteMunicao: string;
  calibreMunicao: string;
  quantidadeMunicao: string;
  colete: string;
  autorizacaoColete: string;
  cautelaColete: string;
  dataColete: string;
};

/** Converte "21-09-2026" ou "21/09/2026" em "2026-09-21" para comparar datas. */
function dataIso(valor: string) {
  const partes = String(valor || "").match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  return partes ? `${partes[3]}-${partes[2]}-${partes[1]}` : "";
}

const MARCAS = ["BERETTA", "TAURUS", "GLOCK", "IMBEL", "CBC", "SIG SAUER", "S&W", "COLT", "FN", "HK"];
/** Espécie, marca, modelo e calibre: usa colunas próprias da ficha ou decompõe "Pistola Beretta APX". */
export function descreverArma(a?: { especie?: string; marca?: string; modelo?: string; calibre?: string }) {
  const texto = (a?.modelo ?? "").trim();
  const palavras = texto.split(/\s+/).filter(Boolean);
  const especie = a?.especie?.trim() || (/^(PISTOLA|REVOLVER|REVÓLVER|FUZIL|CARABINA|ESPINGARDA|SUBMETRALHADORA)$/i.test(palavras[0] ?? "") ? palavras[0]! : "");
  const resto = especie && !a?.especie ? palavras.slice(1).join(" ") : texto;
  const marca = a?.marca?.trim() || MARCAS.find((m) => resto.toUpperCase().includes(m)) || "";
  const modelo = marca && !a?.marca ? resto.replace(new RegExp(marca.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "").trim() : resto;
  return { especieArma: especie, marcaArma: marca, modeloArma: modelo, calibreArma: a?.calibre?.trim() ?? "" };
}

/** Uma linha por policial: arma + munição + colete lado a lado. */
function linhaDaFicha(ficha: Ficha): LinhaConsulta {
  const arma = (ficha.armas ?? [])[0];
  const colete = (ficha.coletes ?? [])[0];
  const municoes = ficha.municoes ?? [];
  const quantidadeTotal = municoes.reduce((soma, m) => {
    const numero = Number(String(m.quantidade).replace(/[^0-9,.-]/g, "").replace(",", "."));
    return soma + (Number.isFinite(numero) ? numero : 0);
  }, 0);
  return {
    rg: ficha.rg,
    nome: ficha.nome,
    gh: ficha.gh,
    arma: arma?.numero ?? "",
    ...descreverArma(arma),
    autorizacaoArma: arma?.autorizacao ?? "",
    cautelaArma: arma?.cautela ?? "",
    dataArma: arma?.data ?? "",
    loteMunicao: municoes.map((m) => m.lote).filter(Boolean).join(" | "),
    calibreMunicao: municoes.map((m) => m.calibre).filter(Boolean).join(" | "),
    quantidadeMunicao: municoes.length ? String(quantidadeTotal) : "",
    colete: colete?.numero ?? "",
    autorizacaoColete: colete?.autorizacao ?? "",
    cautelaColete: colete?.cautela ?? "",
    dataColete: colete?.data ?? "",
  };
}

type OperationStatus = {
  state: "preparando" | "executando" | "concluido" | "erro";
  message: string;
  steps: Record<"arma" | "municao" | "colete", string>;
  error?: string;
  ficha?: Ficha;
};


type ChromeRuntime = {
  runtime?: {
    sendMessage: (
      extensionId: string,
      message: unknown,
      callback: (response?: ExtensionResponse) => void,
    ) => void;
    lastError?: { message?: string };
  };
};

function enviar(message: unknown): Promise<ExtensionResponse> {
  return new Promise((resolve, reject) => {
    const runtime = (window as Window & { chrome?: ChromeRuntime }).chrome?.runtime;
    if (!runtime?.sendMessage) {
      reject(new Error("A extensão não está instalada ou ativa neste navegador."));
      return;
    }
    runtime.sendMessage(EXTENSION_ID, message, (response) => {
      if (runtime.lastError) {
        reject(new Error("A extensão não respondeu. Recarregue esta página após instalá-la."));
        return;
      }
      if (!response?.ok) {
        const erro = new Error(response?.error || "A extensão não respondeu.") as Error & { log?: string[] };
        if (response?.log) erro.log = response.log;
        reject(erro);
        return;
      }
      resolve(response);
    });
  });
}

/** Rejeita se a promessa não terminar no prazo, para a tela nunca ficar parada sem aviso. */
function comPrazo<T>(promessa: Promise<T>, ms: number, mensagem: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(new Error(mensagem)), ms);
    promessa.then((v) => { window.clearTimeout(t); resolve(v); }, (e) => { window.clearTimeout(t); reject(e); });
  });
}

/** Salva um CSV (separador ;) na pasta Downloads do navegador. */
function salvarCsv(tabela: (string | number)[][], nome: string, avisar = false) {
  const csv = tabela.map((linha) => linha.map((valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  baixarArquivo(`\ufeff${csv}`, nome, "text/csv;charset=utf-8", avisar);
}

type Payload = {
  rg: string;
  arma: { autorizacao: string; numero: string; carregadores: number } | null;
  municao: { lote: string; quantidade: number } | null;
  colete: { autorizacao: string; numero: string } | null;
  somenteConsulta?: boolean;
  detalhes?: boolean;

};

type Linha = {
  rg: string;
  sei?: string;
  nome?: string;
  autorizacao: string;
  arma: string;
  carregadores: number;
  lote: string;
  quantidade: number;
  colete: string;
  selecionada: boolean;
  situacao: "aguardando" | "executando" | "concluido" | "erro";
  detalhe: string;
  historicoDetalhe?: DetalheHistorico;
};

type Itens = { arma: boolean; municao: boolean; colete: boolean };

type TipoSessao = "gerar" | "anotar" | "apagar" | "assinatura" | "fila" | "materiais" | "interno" | "carteirinha" | "certificados" | "despachoAnexo";
type Sessao = { tipo: TipoSessao; alvos: string[]; feitos: string[]; inicio: string; atualizado: string };
type SessaoMonitor = Sessao & { estados: Record<string, EstadoMonitor>; atual?: string | undefined };
const CHAVE_ESTADO = "sismatbel-automacao-estado-v1";
const NOMES_SESSAO: Record<TipoSessao, string> = {
  gerar: "Gerar Despacho no SEI",
  anotar: "Anotar no bloco interno",
  apagar: "Apagar anotações do bloco interno",
  assinatura: "Incluir no bloco de assinatura",
  fila: "Cadastro completo no SisMatBel",
  materiais: "Consulta de materiais por RG",
  interno: "Incluir processos no bloco interno",
  carteirinha: "Impressão de carteirinhas (2 vias)",
  certificados: "Anexo de certificados no SEI",
  despachoAnexo: "Despacho com anexo no SEI",
};

type ResultadoCertificado = {
  rg: string;
  autorizacao: string;
  arquivo: string;
  ok: boolean;
  detalhe: string;
  id?: string;
  grupo?: GrupoCertificadoSei;
  nomeArvore?: string;
};

const semAcento = (valor: unknown) =>
  String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

function achar(linha: Record<string, unknown>, ...termos: string[]) {
  const chave = Object.keys(linha).find((k) => termos.some((t) => semAcento(k).includes(t)));
  return chave ? String(linha[chave] ?? "").trim() : "";
}

/** Lê "Autorização 141994968 - RG 112983" e devolve { rg, autorizacao }. */
function lerAnotacao(texto: string) {
  const bruto = String(texto ?? "");
  const completo = bruto.match(/autoriza\S*\s*[:nº°]*\s*([\d.\-/]+)\s*[-–—]\s*rg\s*[:nº°]*\s*([\d.]+)/i);
  if (completo) {
    return { autorizacao: (completo[1] ?? "").replace(/\D/g, ""), rg: (completo[2] ?? "").replace(/\D/g, "") };
  }
  // formato curto usado no bloco: "141971733 - 112994" (com ou sem prefixo)
  const curto = bruto.match(/(\d{6,12})\s*[-–—]\s*(\d{3}\.?\d{3})\b/);
  if (curto) {
    return { autorizacao: (curto[1] ?? "").replace(/\D/g, ""), rg: (curto[2] ?? "").replace(/\D/g, "") };
  }
  return null;
}


function imprimirPendencias(lista: { rg: string; motivos: string[] }[]) {
  const esc = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const linhas = lista.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.rg)}</td><td>${esc(p.motivos.join(" | "))}</td></tr>`).join("");
  const janela = window.open("", "_blank", "width=900,height=700");
  if (!janela) return;
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Materiais não cadastrados</title>
<style>body{font-family:Georgia,serif;padding:32px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;font-size:13px;text-align:left}</style></head>
<body><h2>SisMatBel — Materiais não cadastrados</h2><p>Emitido em ${new Date().toLocaleString("pt-BR")}</p>
<table><thead><tr><th>#</th><th>RG</th><th>Motivo</th></tr></thead><tbody>${linhas}</tbody></table>
<script>window.onload=()=>window.print()</script></body></html>`);
  janela.document.close();
}

type ResultadoSei = { processo: string; numero: string; rg: string; erro: string; anotacao?: string };

/** Posição do SEI na lista original (1º da lista = 1, 254º = 254). */
function posicaoSei(processo: string, lista: { numero: string }[], resultados: ResultadoSei[]) {
  const i = lista.findIndex((p) => p.numero === processo);
  return i >= 0 ? i + 1 : resultados.findIndex((r) => r.processo === processo) + 1;
}

const chaveSei = (v: string) => v.replace(/\D/g, "");

/** Extrai SEIs colados (um por linha), sem duplicados, na ordem colada. */
function seisColados(texto: string) {
  const achados = texto.toUpperCase().match(/(?:SEI-?)?\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/g) ?? [];
  const vistos = new Set<string>();
  return achados.map((n) => "SEI-" + n.replace(/^SEI-?/, "")).filter((n) => !vistos.has(chaveSei(n)) && vistos.add(chaveSei(n)));
}

type LinhaRelatorioSei = ResultadoSei & { posicao: number; situacao: "Acerto" | "Erro" | "Pendente" };

function linhasRelatorioSei(resultados: ResultadoSei[], lista: { numero: string }[], conferencia: string[] = []): LinhaRelatorioSei[] {
  if (conferencia.length) {
    const mapa = new Map(resultados.map((r) => [chaveSei(r.processo), r]));
    return conferencia.map((proc, i) => {
      const r = mapa.get(chaveSei(proc));
      if (!r) return { processo: proc, numero: "", rg: "", erro: "", anotacao: "Não processado pela automação", posicao: i + 1, situacao: "Pendente" as const };
      return { ...r, posicao: i + 1, situacao: r.erro ? ("Erro" as const) : ("Acerto" as const) };
    });
  }
  return resultados
    .map((r) => ({ ...r, posicao: posicaoSei(r.processo, lista, resultados), situacao: r.erro ? ("Erro" as const) : ("Acerto" as const) }))
    .sort((a, b) => a.posicao - b.posicao);
}

function exportarRelatorioSei(linhas: ReturnType<typeof linhasRelatorioSei>) {
  const tabela = [
    ["Nº", "Processo SEI", "Nº da Autorização", "RG", "Situação", "Detalhe"],
    ...linhas.map((l) => [l.posicao, l.processo, l.numero, l.rg, l.situacao, l.erro || l.anotacao || ""]),
  ];
  const csv = tabela.map((linha) => linha.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  baixarArquivo(`\ufeff${csv}`, "relatorio-sei-autorizacoes.csv", "text/csv;charset=utf-8");
}

function imprimirRelatorioSei(linhas: ReturnType<typeof linhasRelatorioSei>) {
  const esc = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const acertos = linhas.filter((l) => l.situacao === "Acerto").length;
  const erros = linhas.filter((l) => l.situacao === "Erro").length;
  const corpo = linhas.map((l) => `<tr><td>${l.posicao}</td><td>${esc(l.processo)}</td><td>${esc(l.numero)}</td><td>${esc(l.rg)}</td><td>${l.situacao}</td><td>${esc(l.erro || l.anotacao || "")}</td></tr>`).join("");
  const janela = window.open("", "_blank", "width=1000,height=700");
  if (!janela) return;
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório SEI — Despachos (Autorização)</title>
<style>body{font-family:Georgia,serif;padding:32px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;font-size:12px;text-align:left}</style></head>
<body><h2>Relatório SEI — Despachos (Autorização)</h2><p>Emitido em ${new Date().toLocaleString("pt-BR")} · Total ${linhas.length} · Acertos ${acertos} · Erros ${erros} · Pendentes ${linhas.length - acertos - erros}</p>
<table><thead><tr><th>Nº</th><th>Processo SEI</th><th>Nº da Autorização</th><th>RG</th><th>Situação</th><th>Detalhe</th></tr></thead><tbody>${corpo}</tbody></table>
<script>window.onload=()=>window.print()</script></body></html>`);
  janela.document.close();
}

function montarPayload(linha: Linha, itens: Itens, autorizacoes: Record<string, string> = {}): Payload {
  const rg = linha.rg.replace(/\D/g, "");
  const autorizacao = linha.autorizacao?.trim() || autorizacoes[rg] || "";
  return {
    rg,
    arma: itens.arma ? { autorizacao, numero: linha.arma.trim(), carregadores: linha.carregadores } : null,
    municao: itens.municao && linha.lote ? { lote: linha.lote, quantidade: Math.min(50, linha.quantidade) } : null,
    colete: itens.colete && linha.colete ? { autorizacao, numero: linha.colete } : null,
  };
}


type Aba = "cadastro" | "consulta" | "certificados" | "despachoAnexo" | "sei" | "historico" | "extensao";
const ABAS: [Aba, string][] = [
  ["cadastro", "Cadastro"],
  ["consulta", "Consulta por RG"],
  ["certificados", "Certificados SEI"],
  ["despachoAnexo", "Despacho com anexo"],
  ["sei", "Número do SEI"],
  ["historico", "Histórico"],
  ["extensao", "Extensão"],
];

function AutomacaoOficial() {
  const [aba, setAba] = useState<Aba>("cadastro");
  const [conectada, setConectada] = useState<boolean | null>(null);
  const [versaoInstalada, setVersaoInstalada] = useState<string | null>(null);
  const versaoDesatualizada = conectada === true && versaoInstalada !== null && versaoInstalada !== EXTENSAO_VERSAO;
  const [executando, setExecutando] = useState(false);
  const [status, setStatus] = useState<OperationStatus | null>(null);
  const polling = useRef<number | null>(null);
  const [rg, setRg] = useState("");
  const [autorizacao, setAutorizacao] = useState("");
  const [buscandoSei, setBuscandoSei] = useState(false);
  const [gerandoSei, setGerandoSei] = useState(false);
  const [modelo, setModelo] = useState("131735462");
  const [despachosSei, setDespachosSei] = useState<{ texto: string; numero: string }[]>([]);
  const [listandoSei, setListandoSei] = useState(false);
  const [processo, setProcesso] = useState("");
  const [bloco, setBloco] = useState("");

  const [processosSei, setProcessosSei] = useState<{ numero: string; sequencia: string; anotacao?: string }[]>([]);
  const [fichas, setFichas] = useState<Ficha[]>([]);
  const [rgsConsulta, setRgsConsulta] = useState("");
  const [consultandoMateriais, setConsultandoMateriais] = useState(false);
  const [imprimindoCarteirinhas, setImprimindoCarteirinhas] = useState(false);
  const [acautelandoColete, setAcautelandoColete] = useState(false);
  const [anexandoCertificados, setAnexandoCertificados] = useState(false);
  const [certificados, setCertificados] = useState<CertificadosPorGrupo>(certificadosPorGrupoVazios);
  const totalCertificados = GRUPOS_CERTIFICADOS_SEI.reduce((total, grupo) => total + Object.keys(certificados[grupo.id]).length, 0);
  const [rgsCertificados, setRgsCertificados] = useState("");
  const [autorizacaoArmaSei, setAutorizacaoArmaSei] = useState(true);
  const [concluirProcessoSei, setConcluirProcessoSei] = useState(true);
  const [problemasCertificados, setProblemasCertificados] = useState<string[]>([]);
  const [resultadosCertificados, setResultadosCertificados] = useState<ResultadoCertificado[]>([]);
  const [executandoDespachoAnexo, setExecutandoDespachoAnexo] = useState(false);
  const [arquivosDespachoAnexo, setArquivosDespachoAnexo] = useState<Record<string, File>>({});
  const [rgsDespachoAnexo, setRgsDespachoAnexo] = useState("");
  const [autorizacaoArmaDespachoAnexo, setAutorizacaoArmaDespachoAnexo] = useState(true);
  const [problemasDespachoAnexo, setProblemasDespachoAnexo] = useState<string[]>([]);
  const [resultadosDespachoAnexo, setResultadosDespachoAnexo] = useState<ResultadoCertificado[]>([]);
  const [resultadosCarteirinha, setResultadosCarteirinha] = useState<{ rg: string; ok: boolean; detalhe: string }[]>([]);
  const [progressoConsulta, setProgressoConsulta] = useState("");
  const [filtroRg, setFiltroRg] = useState("");
  const [filtroGh, setFiltroGh] = useState("");
  const [rgsConsultados, setRgsConsultados] = useState<string[]>([]);
  const [falhasConsulta, setFalhasConsulta] = useState<Record<string, string>>({});
  const [filtroSituacao2, setFiltroSituacao2] = useState<"Todos" | SituacaoCautela>("Todos");
  const [filtroDe, setFiltroDe] = useState("");
  const [filtroAte, setFiltroAte] = useState("");
  const [dataDia, setDataDia] = useState("");
  /** Lê os relatórios exportados do SisMatBel (armas, coletes, munição) e lista os RGs acautelados no dia. */
  const [baixandoRelatorios, setBaixandoRelatorios] = useState(false);
  const [etapaDia, setEtapaDia] = useState<{ texto: string; tipo: "info" | "ok" | "erro" } | null>(null);
  const [relatorioDia, setRelatorioDia] = useState<{ nome: string; tabela: (string | number)[][] } | null>(null);
  function avisoDia(texto: string, tipo: "info" | "ok" | "erro" = "info") {
    setEtapaDia({ texto, tipo });
    if (tipo === "erro") toast.error(texto);
    else if (tipo === "ok") toast.success(texto);
  }
  async function baixarRelatoriosDoDia() {
    if (!dataDia) { avisoDia("Informe primeiro a data de acautelamento.", "erro"); return; }
    setBaixandoRelatorios(true);
    setRelatorioDia(null);
    avisoDia("1/3 — Pedindo à extensão os relatórios de Armas, Munições e Coletes do SisMatBel...");
    try {
      const r = (await comPrazo(enviar({ type: "SISMATBEL_RELATORIOS" }), 120_000, "A extensão não devolveu os relatórios em 2 minutos. Confira se o SisMatBel está aberto e logado em outra aba do Chrome.")) as unknown as { relatorios?: { nome: string; base64: string }[] };
      const arquivos = (r.relatorios ?? []).map(({ nome, base64 }) => {
        const bin = atob(base64); const b = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        return new File([b], nome);
      });
      if (!arquivos.length) throw new Error("A extensão não devolveu nenhum relatório. Confira se o SisMatBel está aberto e logado.");
      await carregarAcauteladosDoDia(arquivos);
    } catch (e) { avisoDia(e instanceof Error ? e.message : "Falha ao baixar os relatórios.", "erro"); }
    finally { setBaixandoRelatorios(false); }
  }
  async function carregarAcauteladosDoDia(arquivos: File[]) {
    if (!dataDia) { avisoDia("Informe primeiro a data de acautelamento.", "erro"); return; }
    const dataBr = dataDia.split("-").reverse().join("/");
    avisoDia(`2/3 — Lendo ${arquivos.length} relatório(s) e filtrando ${dataBr}...`);
    const XLSX = await import("xlsx");
    const armas: ReturnType<typeof lerArmas> = [], coletes: ReturnType<typeof lerColetes> = [], municoes: ReturnType<typeof lerMunicoes> = [];
    const naoReconhecidos: string[] = [];
    for (const f of arquivos) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let m: unknown[][];
      try {
        const wb = XLSX.read(bytes, { raw: true });
        m = matrizHtml(bytes) ?? XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, defval: "", raw: false });
      } catch { naoReconhecidos.push(f.name); continue; }
      try { armas.push(...lerArmas(m)); continue; } catch { /* não é de armas */ }
      try { municoes.push(...lerMunicoes(m)); continue; } catch { /* não é de munição */ }
      try { coletes.push(...lerColetes(m)); } catch { naoReconhecidos.push(f.name); }
    }
    const lidos = `Lidos: ${armas.length} arma(s), ${municoes.length} munição(ões), ${coletes.length} colete(s).`;
    if (!armas.length && !municoes.length && !coletes.length) {
      avisoDia(`Os relatórios vieram vazios ou não foram reconhecidos (${naoReconhecidos.join(", ") || "sem linhas"}). O SisMatBel pode ter pedido login de novo — entre no SisMatBel e tente outra vez.`, "erro");
      return;
    }
    const guias = montarGuias(dataDia, armas, coletes, municoes);
    if (!guias.length) {
      const datas = [...new Set([...armas, ...coletes, ...municoes].map((l) => l.data).filter(Boolean))].sort().reverse().slice(0, 5).map((d) => d.split("-").reverse().join("/"));
      avisoDia(`Nenhum acautelamento em ${dataBr}. ${lidos}${datas.length ? ` Datas mais recentes nos relatórios: ${datas.join(", ")}.` : ""}`, "erro");
      return;
    }
    const rgs = guias.map((g) => g.rg);
    setRgsConsulta(rgs.join("\n"));
    setFiltroDe(dataDia); setFiltroAte(dataDia);
    avisoDia(`3/3 — ${guias.length} RG(s) acautelados em ${dataBr}. ${lidos} Consultando cada cautela no SisMatBel...`);
    const porRg = new Map<string, Ficha>();
    let resultado: Awaited<ReturnType<typeof consultarMateriais>> | undefined;
    try {
      const r = (await comPrazo(enviar({ type: "SISMATBEL_FICHAS_DIRETAS", rgs }), 300_000, "A consulta direta passou de 5 minutos.")) as unknown as { fichas?: Record<string, { ok: boolean; json?: unknown }> };
      for (const g of guias) {
        const d = r.fichas?.[g.rg];
        if (d?.ok) porRg.set(g.rg, { rg: g.rg, nome: g.nome, gh: g.gh, opm: "", ...lerFichaDireta(d.json) });
      }
    } catch { /* extensão antiga: cai na leitura pela tela */ }
    const faltam = rgs.filter((rg) => !porRg.has(rg));
    if (faltam.length) {
      avisoDia(`3/3 — ${porRg.size} ficha(s) lidas direto; consultando ${faltam.length} pela tela...`);
      resultado = await consultarMateriais(faltam);
      for (const f of resultado?.coletadas ?? []) porRg.set(f.rg.replace(/\D/g, ""), f);
    }
    const linhas = guias.map((g, i) => {
      const ficha = porRg.get(g.rg);
      const base = linhaDaFicha(ficha ?? ({ rg: g.rg, nome: g.nome, gh: g.gh } as Ficha));
      const c = classificarCautela(ficha ? base : null);
      const falha = resultado?.falhas[g.rg];
      const a = g.armas[0], m = g.municoes[0], k = g.coletes[0];
      const d = a ? descreverArma({ modelo: a.modelo, calibre: a.calibre }) : null;
      return {
        ...base,
        rg: g.rg, ordem: i + 1,
        nome: base.nome || g.nome, gh: base.gh || g.gh,
        arma: base.arma || a?.numero || "", especieArma: base.especieArma || d?.especieArma || "", marcaArma: base.marcaArma || d?.marcaArma || "",
        modeloArma: base.modeloArma || d?.modeloArma || "", calibreArma: base.calibreArma || d?.calibreArma || "",
        loteMunicao: base.loteMunicao || m?.lote || "", quantidadeMunicao: base.quantidadeMunicao || (m ? String(m.quantidade) : ""), calibreMunicao: base.calibreMunicao || m?.calibre || "",
        colete: base.colete || k?.numero || "",
        dataArma: base.dataArma || (a ? dataBr : ""), dataColete: base.dataColete || (k ? dataBr : ""),
        situacao: c.situacao,
        situacaoTexto: !ficha && falha ? `${c.texto} (${falha})` : c.texto,
      };
    });
    const nome = `acautelados-${dataDia}.csv`;
    const tabela = tabelaConsulta(linhas);
    setRelatorioDia({ nome, tabela });
    salvarCsv(tabela, nome);
    avisoDia(`Relatório pronto: ${nome} com ${linhas.length} militar(es) (${porRg.size} ficha(s) lida(s) no SisMatBel). Se não aparecer em Downloads, clique em "Baixar relatório do dia".`, "ok");
  }
  const [buscaFila, setBuscaFila] = useState("");
  const [buscaProcessos, setBuscaProcessos] = useState("");
  const [listaColada, setListaColada] = useState("");
  const [buscaResultados, setBuscaResultados] = useState("");
  const [textoConferencia, setTextoConferencia] = useState("");
  const [conferenciaSei, setConferenciaSei] = useState<string[]>([]);
  const [filtroSituacao, setFiltroSituacao] = useState<"Todos" | "Acerto" | "Erro" | "Pendente">("Todos");

  const [selecionadosSei, setSelecionadosSei] = useState<string[]>([]);
  const [faixaDe, setFaixaDe] = useState("");
  const [faixaAte, setFaixaAte] = useState("");
  const [gerandoBloco, setGerandoBloco] = useState(false);
  const [logSei, setLogSei] = useState<string[]>([]);
  const [anotandoBloco, setAnotandoBloco] = useState(false);
  const [apagandoAnotacoes, setApagandoAnotacoes] = useState(false);
  const [incluindoAssinatura, setIncluindoAssinatura] = useState(false);
  const [blocoAssinatura, setBlocoAssinatura] = useState("1425301");
  const [blocoDestino, setBlocoDestino] = useState("1444034");
  const [incluindoInterno, setIncluindoInterno] = useState(false);
  const [resultadosSei, setResultadosSei] = useState<{ processo: string; numero: string; rg: string; erro: string; anotacao?: string }[]>([]);
  const [incluirArma, setIncluirArma] = useState(true);
  const [arma, setArma] = useState("");
  const [carregadores, setCarregadores] = useState("4");
  const [incluirMunicao, setIncluirMunicao] = useState(true);
  const [lote, setLote] = useState("");
  const [quantidade, setQuantidade] = useState("50");
  const [incluirColete, setIncluirColete] = useState(true);
  const [colete, setColete] = useState("");
  const [fila, setFila] = useState<Linha[]>([]);
  const [eAdmin, setEAdmin] = useState(false);
  useEffect(() => {
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      setEAdmin(Boolean(data));
    })();
  }, []);
  const [conferencia, setConferencia] = useState<ResultadoConferencia[]>([]);
  const [varrendo, setVarrendo] = useState(false);
  const [filtroConf, setFiltroConf] = useState<"todas" | "problemas">("problemas");
  const [historico, setHistorico] = useState<LinhaHistorico[]>([]);
  const [buscandoHistorico, setBuscandoHistorico] = useState(false);
  const [histTipo, setHistTipo] = useState("");
  const [histAuto, setHistAuto] = useState("");
  const [histDe, setHistDe] = useState("");
  const [histAte, setHistAte] = useState("");
  const registrarHistoricoFn = useServerFn(registrarHistorico);
  const listarHistoricoFn = useServerFn(listarHistorico);

  /** Varre o bloco interno (ou usa os registros da automação) e casa as autorizações com a ordem da planilha. */
  async function varrerAutorizacoes(usarBloco: boolean) {
    if (!fila.length) { toast.error("Carregue a planilha da lista primeiro."); return; }
    setVarrendo(true);
    try {
      let lidos = processosSei;
      if (usarBloco) {
        const resposta = await enviar({ type: "SEI_PROCESSOS", bloco });
        lidos = resposta.processos ?? [];
        setProcessosSei(lidos);
      }
      const fontes: FonteBloco[] = [
        ...lidos.map((p) => ({ processo: p.numero, autorizacao: autorizacaoDaAnotacao(p.anotacao ?? ""), origem: "bloco" as const })),
        ...resultadosSei.filter((r) => !r.erro).map((r) => ({ processo: r.processo, autorizacao: r.numero || autorizacaoDaAnotacao(r.anotacao ?? ""), origem: "automacao" as const })),
      ];
      const res = conferir(fila.map((l, i) => ({ ordem: i + 1, sei: l.sei ?? "", nome: l.nome ?? "", rg: l.rg, autorizacao: l.autorizacao })), fontes);
      setConferencia(res);
      setFila((atual) => atual.map((l, i) => {
        const r = res[i]!;
        if (r.situacao === "valida") return { ...l, autorizacao: r.autorizacaoBloco || l.autorizacao };
        return { ...l, selecionada: false, situacao: "erro", detalhe: `Bloqueado: ${r.motivo}` };
      }));
      const ruins = res.filter((r) => r.situacao !== "valida").length;
      void gravarHistorico(
        "conferencia",
        "Conferência de autorizações (bloco × planilha)",
        `${res.length - ruins} válida(s), ${ruins} com problema(s).`,
        res.map((r) => ({ id: `ordem ${r.ordem} — ${r.sei || r.rg}`, ok: r.situacao === "valida", detalhe: r.motivo })),
      );
      if (ruins) toast.warning(`${ruins} linha(s) bloqueada(s) para cadastro. Veja a conferência.`);
      else toast.success("Todas as autorizações são únicas e casam com a ordem da planilha.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não consegui varrer o bloco interno.");
    } finally {
      setVarrendo(false);
    }
  }

  function exportarConferencia() {
    const cab = ["Ordem", "SEI", "Nome", "RG", "Autorização planilha", "Autorização bloco", "Situação", "Motivo"];
    const linhas = conferencia.map((r) => [r.ordem, r.sei ?? "", r.nome ?? "", r.rg, r.autorizacao, r.autorizacaoBloco, r.situacao, r.motivo]);
    const csv = [cab, ...linhas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    baixarArquivo("\ufeff" + csv, "conferencia-autorizacoes.csv", "text/csv;charset=utf-8");
  }

  /** Salva primeiro uma cópia local por usuário; repete gravações sem duplicar execuções. */
  async function gravarHistorico(tipo: "execucao" | "conferencia", automacao: string, resumo: string, itens: DetalheHistorico[], registroId = crypto.randomUUID()) {
    let chave = "";
    try {
      const { data: usuario } = await supabase.auth.getUser();
      if (!usuario.user) throw new Error("Entre novamente para salvar o histórico.");
      chave = `sismatbel-historico-pendente-${usuario.user.id}-${registroId}`;
      const data = {
          registroId,
          tipo,
          automacao,
          resumo,
          total: itens.length,
          acertos: itens.filter((i) => i.ok).length,
          erros: itens.filter((i) => !i.ok).length,
          detalhes: itens,
      };
      window.localStorage.setItem(chave, JSON.stringify(data));
      await registrarHistoricoFn({ data });
      window.localStorage.removeItem(chave);
    } catch (error) {
      console.warn("Histórico não registrado:", error);
      toast.warning("Histórico ainda não salvo. Mantenha esta página; a gravação será tentada novamente.", { id: "historico-pendente" });
    }
  }

  useEffect(() => {
    let ativo = true;
    let salvando = false;
    async function recuperar() {
      if (salvando) return;
      salvando = true;
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user || !ativo) return;
        const prefixo = `sismatbel-historico-pendente-${data.user.id}-`;
        for (const chave of Object.keys(window.localStorage).filter((k) => k.startsWith(prefixo))) {
          const bruto = window.localStorage.getItem(chave);
          if (!bruto) continue;
          await registrarHistoricoFn({ data: JSON.parse(bruto) });
          if (window.localStorage.getItem(chave) === bruto) window.localStorage.removeItem(chave);
        }
      } catch { /* mantém as cópias para a próxima tentativa */ }
      finally { salvando = false; }
    }
    void recuperar();
    const timer = window.setInterval(() => void recuperar(), 30000);
    window.addEventListener("online", recuperar);
    return () => { ativo = false; window.clearInterval(timer); window.removeEventListener("online", recuperar); };
  }, [registrarHistoricoFn]);

  /** Conferência da lista de SEIs colada no relatório, registrada no histórico. */
  function conferirListaSei() {
    const lista = seisColados(textoConferencia);
    if (!lista.length) {
      toast.error("Nenhum SEI válido na lista.");
      return;
    }
    setConferenciaSei(lista);
    const linhas = linhasRelatorioSei(resultadosSei, processosSei, lista);
    const acertos = linhas.filter((l) => l.situacao === "Acerto").length;
    const erros = linhas.filter((l) => l.situacao === "Erro").length;
    const pendentes = linhas.filter((l) => l.situacao === "Pendente").length;
    void gravarHistorico(
      "conferencia",
      "Conferência de lista de SEIs (relatório)",
      `${acertos} acerto(s), ${erros} erro(s), ${pendentes} pendente(s).`,
      linhas.map((l) => ({ id: l.processo, ok: l.situacao === "Acerto", detalhe: l.erro || l.anotacao || l.situacao })),
    );
    toast.success(`Lista conferida: ${acertos} acerto(s), ${erros} erro(s), ${pendentes} pendente(s).`);
  }

  /** Busca os registros do histórico gravados no banco. */
  async function buscarHistorico() {
    setBuscandoHistorico(true);
    try {
      const linhas = await listarHistoricoFn({ data: { tipo: histTipo, automacao: histAuto, de: histDe, ate: histAte, limite: 500 } });
      setHistorico(linhas);
      toast.success(`${linhas.length} registro(s) no histórico.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível buscar o histórico.");
    } finally {
      setBuscandoHistorico(false);
    }
  }

  function exportarHistorico(formato: "csv" | "txt" | "pdf") {
    if (!historico.length) {
      toast.error("Busque o histórico antes de exportar.");
      return;
    }
    const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR");
    if (formato === "csv") {
      const cab = ["Data/Hora", "Tipo", "Automação", "Usuário", "Total", "Acertos", "Erros", "Resumo"];
      const linhas = historico.map((r) => [dataHora(r.criado_em), r.tipo, r.automacao, r.usuario, r.total, r.acertos, r.erros, r.resumo]);
      const csv = [cab, ...linhas].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
      baixarArquivo("\ufeff" + csv, "historico-automacoes.csv", "text/csv;charset=utf-8");
      return;
    }
    if (formato === "txt") {
      const texto = historico
        .map((r) => `${dataHora(r.criado_em)} | ${r.tipo} | ${r.automacao} | ${r.usuario} | total ${r.total} · acertos ${r.acertos} · erros ${r.erros} | ${r.resumo}`)
        .join("\n");
      baixarArquivo("\ufeff" + texto, "historico-automacoes.txt", "text/plain;charset=utf-8");
      return;
    }
  const esc = (v: string) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const corpo = historico
      .map((r) => `<tr><td>${esc(dataHora(r.criado_em))}</td><td>${esc(r.tipo)}</td><td>${esc(r.automacao)}</td><td>${esc(r.usuario)}</td><td>${r.total}</td><td>${r.acertos}</td><td>${r.erros}</td><td>${esc(r.resumo)}</td></tr>`)
      .join("");
    const janela = window.open("", "_blank", "width=1000,height=750");
    if (!janela) return;
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Histórico de conferências e execuções</title>
<style>body{font-family:Georgia,serif;padding:32px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;font-size:12px;text-align:left}td,th{vertical-align:top}</style></head>
<body><h2>SisMatBel — Histórico de conferências e execuções</h2><p>Emitido em ${new Date().toLocaleString("pt-BR")} · ${historico.length} registro(s)</p>
<table><thead><tr><th>Data/Hora</th><th>Tipo</th><th>Automação</th><th>Usuário</th><th>Total</th><th>Acertos</th><th>Erros</th><th>Resumo</th></tr></thead><tbody>${corpo}</tbody></table>
<script>window.onload=()=>window.print()</script></body></html>`);
    janela.document.close();
  }
  const [faixaFilaDe, setFaixaFilaDe] = useState("");
  const [faixaFilaAte, setFaixaFilaAte] = useState("");
  const [lotePadrao, setLotePadrao] = useState("");
  const [quantidadePadrao, setQuantidadePadrao] = useState("50");
  const [coletePadrao, setColetePadrao] = useState("");
  const [pendencias, setPendencias] = useState<{ rg: string; motivos: string[] }[]>([]);
  const [itens, setItens] = useState<Itens>({ arma: true, municao: true, colete: true });
  const [tamanhoLote, setTamanhoLote] = useState("20");
  const [blocoAtual, setBlocoAtual] = useState(1);
  const [listaColetes, setListaColetes] = useState("");
  const [consultando, setConsultando] = useState(false);
  const parar = useRef(false);
  const [parando, setParando] = useState(false);
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const sessaoRef = useRef<Sessao | null>(null);
  const [sessaoMonitor, setSessaoMonitor] = useState<SessaoMonitor | null>(null);
  const [restaurado, setRestaurado] = useState(false);

  function gravarSessao(nova: Sessao | null) {
    sessaoRef.current = nova;
    setSessao(nova);
  }
  /** Registra o início (ou retomada) de uma automação para poder continuar após queda. */
  function iniciarSessao(tipo: TipoSessao, alvos: string[], continuar: boolean) {
    const atual = sessaoRef.current;
    const agora = new Date().toISOString();
    if (continuar && atual && atual.tipo === tipo) gravarSessao({ ...atual, atualizado: agora });
    else gravarSessao({ tipo, alvos: [...new Set(alvos)], feitos: [], inicio: agora, atualizado: agora });
    const nova = sessaoRef.current;
    if (nova) setSessaoMonitor((m) => ({ ...nova, estados: continuar && m?.tipo === tipo && m.inicio === nova.inicio ? m.estados : Object.fromEntries(nova.feitos.map((id) => [id, "Concluído" as const])) }));
  }
  function atualizarMonitor(id: string, estado: EstadoMonitor) {
    setSessaoMonitor((m) => !m || !m.alvos.includes(id) ? m : ({ ...m, estados: { ...m.estados, [id]: estado }, atual: estado === "Executando" ? id : m.atual === id ? undefined : m.atual }));
  }
  function marcarFeito(id: string) {
    const atual = sessaoRef.current;
    if (!atual || atual.feitos.includes(id)) return;
    gravarSessao({ ...atual, feitos: [...atual.feitos, id], atualizado: new Date().toISOString() });
  }
  /** Encerra só quando tudo foi feito; se faltou algo, mantém para retomar. */
  function finalizarSessao() {
    const atual = sessaoRef.current;
    if (atual && atual.alvos.every((a) => atual.feitos.includes(a))) gravarSessao(null);
  }
  const pendentesSessao = sessao ? sessao.alvos.filter((a) => !sessao.feitos.includes(a)) : [];

  // Restaura o estado salvo (após queda de conexão, energia ou fechamento do navegador).
  useEffect(() => {
    try {
      const bruto = window.localStorage.getItem(CHAVE_ESTADO);
      if (bruto) {
        const e = JSON.parse(bruto);
        if (Array.isArray(e.fila)) setFila(e.fila.map((l: Linha) => (l.situacao === "executando" ? { ...l, situacao: "aguardando", detalhe: "Interrompido — será retomado." } : l)));
        if (Array.isArray(e.processosSei)) setProcessosSei(e.processosSei);
        if (Array.isArray(e.resultadosSei)) setResultadosSei(e.resultadosSei);
        if (Array.isArray(e.resultadosCertificados)) setResultadosCertificados(e.resultadosCertificados);
        if (Array.isArray(e.selecionadosSei)) setSelecionadosSei(e.selecionadosSei);
        if (Array.isArray(e.pendencias)) setPendencias(e.pendencias);
        if (Array.isArray(e.fichas)) setFichas(e.fichas);
        if (Array.isArray(e.rgsConsultados)) setRgsConsultados(e.rgsConsultados);
        if (e.falhasConsulta && typeof e.falhasConsulta === "object") setFalhasConsulta(e.falhasConsulta);
        if (typeof e.bloco === "string") setBloco(e.bloco);
        if (typeof e.blocoAssinatura === "string" && e.blocoAssinatura) setBlocoAssinatura(e.blocoAssinatura);
        if (e.itens) setItens(e.itens);
        if (e.sessao) gravarSessao(e.sessao);
        if (e.sessaoMonitor || e.sessao) {
          const m = e.sessaoMonitor ?? e.sessao;
          setSessaoMonitor({ ...m, atual: undefined, estados: Object.fromEntries(m.alvos.map((id: string) => [id, m.estados?.[id] === "Executando" ? "Aguardando" : m.estados?.[id] ?? (m.feitos.includes(id) ? "Concluído" : "Aguardando")])) });
        }
      }
    } catch { /* estado salvo inválido: ignora */ }
    setRestaurado(true);
  }, []);

  useEffect(() => {
    if (!restaurado) return;
    try {
      window.localStorage.setItem(CHAVE_ESTADO, JSON.stringify({ fila, processosSei, resultadosSei, resultadosCertificados, selecionadosSei, pendencias, fichas, rgsConsultados, falhasConsulta, bloco, blocoAssinatura, itens, sessao, sessaoMonitor }));
    } catch { /* armazenamento cheio: ignora */ }
  }, [restaurado, fila, processosSei, resultadosSei, resultadosCertificados, selecionadosSei, pendencias, fichas, rgsConsultados, falhasConsulta, bloco, blocoAssinatura, itens, sessao, sessaoMonitor]);


  function continuarSessao() {
    if (!sessao) return;
    if (sessao.tipo === "gerar") void gerarBlocoSei(pendentesSessao);
    else if (sessao.tipo === "anotar") void anotarBlocoSei(pendentesSessao);
    else if (sessao.tipo === "apagar") void apagarAnotacoesBloco(pendentesSessao);
    else if (sessao.tipo === "assinatura") void incluirBlocoAssinatura(pendentesSessao);
    else if (sessao.tipo === "interno") void incluirBlocoInterno(pendentesSessao);
    else if (sessao.tipo === "materiais") void consultarMateriais(pendentesSessao);
    else if (sessao.tipo === "carteirinha") void imprimirCarteirinhas(pendentesSessao);
    else if (sessao.tipo === "certificados") void anexarCertificadosSei(pendentesSessao);
    else if (sessao.tipo === "despachoAnexo") void executarDespachoComAnexo(pendentesSessao);
    else void processarFila(true);
  }

  const automacaoAtiva =
    executando || consultando || consultandoMateriais || imprimindoCarteirinhas || acautelandoColete || anexandoCertificados || executandoDespachoAnexo || gerandoBloco || anotandoBloco || apagandoAnotacoes || incluindoAssinatura || incluindoInterno || gerandoSei || buscandoSei || listandoSei;

  // O quadro final permanece disponível mesmo após encerrar a sessão de recuperação.
  const ultimoEnvio = useRef(0);
  const filaEnvios = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!restaurado || !sessaoMonitor) return;
    const m = sessaoMonitor;
    let fontes: { id: string; dados: Record<string, unknown> }[];
    if (m.tipo === "fila") fontes = fila.map((l) => ({ id: l.rg, dados: { RG: l.rg, Nome: l.nome ?? "", SEI: l.sei ?? "", Autorização: l.autorizacao, Arma: l.arma, Lote: l.lote, Qtd: l.quantidade, Colete: l.colete, Detalhe: l.detalhe } }));
    else if (m.tipo === "materiais") fontes = m.alvos.map((id) => {
      const ficha = [...fichas].reverse().find((f) => f.rg.replace(/\D/g, "") === id.replace(/\D/g, ""));
      const l = ficha ? linhaDaFicha(ficha) : null;
      return { id, dados: { RG: id, Nome: l?.nome ?? "", GH: l?.gh ?? "", Arma: l?.arma ?? "", "Autorização arma": l?.autorizacaoArma ?? "", Munição: l?.loteMunicao ?? "", Qtd: l?.quantidadeMunicao ?? "", Colete: l?.colete ?? "", "Autorização colete": l?.autorizacaoColete ?? "", "Situação da cautela": l ? classificarCautela(l).texto : "", Detalhe: falhasConsulta[id] ?? "" } };
    });
    else if (m.tipo === "carteirinha") fontes = m.alvos.map((id) => {
      const r = resultadosCarteirinha.find((x) => x.rg === id);
      return { id, dados: { RG: id, Situação: r ? (r.ok ? "Impressa (2 vias)" : "Erro") : "", Detalhe: r?.detalhe ?? "" } };
    });
    else if (m.tipo === "certificados") fontes = m.alvos.map((id) => {
      const alvo = lerIdCertificadoSei(id);
      const r = resultadosCertificados.find((x) => (x.id ?? x.rg) === id) ?? (!alvo ? resultadosCertificados.find((x) => x.rg === id) : undefined);
      const grupo = alvo?.grupo ?? r?.grupo;
      return { id, dados: { RG: alvo?.rg ?? id, Grupo: grupoCertificadoSei(grupo ?? "")?.titulo ?? "", "Nome na Árvore": r?.nomeArvore ?? "", Autorização: r?.autorizacao ?? "", Arquivo: r?.arquivo ?? "", Situação: r ? (r.ok ? "Anexado" : "Erro") : "", Detalhe: r?.detalhe ?? "" } };
    });
    else if (m.tipo === "despachoAnexo") fontes = m.alvos.map((id) => {
      const r = resultadosDespachoAnexo.find((x) => x.rg === id);
      return { id, dados: { RG: id, Autorização: r?.autorizacao ?? "", Arquivo: r?.arquivo ?? "", Situação: r ? (r.ok ? "Concluído" : "Erro") : "", Detalhe: r?.detalhe ?? "" } };
    });
    else fontes = m.alvos.map((id) => {
      const r = resultadosSei.find((x) => chaveSei(x.processo) === chaveSei(id));
      return { id, dados: { Processo: id, Autorização: r?.numero ?? "", RG: r?.rg ?? "", Detalhe: r?.erro || r?.anotacao || "" } };
    });
    const q = montarQuadroMonitor(m.alvos, fontes, m.estados, m.atual);
    const ativa = automacaoAtiva && sessao?.inicio === m.inicio;
    const timer = window.setTimeout(() => {
      filaEnvios.current = filaEnvios.current.catch(() => {}).then(async () => {
        ultimoEnvio.current = Date.now();
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        let maquina = window.localStorage.getItem("sismatbel-maquina-id");
        if (!maquina) { maquina = crypto.randomUUID(); window.localStorage.setItem("sismatbel-maquina-id", maquina); }
        const { error } = await supabase.from("monitor_sessoes").upsert({
          id: `${data.user.id}-${maquina}`, created_by: data.user.id,
          usuario: data.user.email ?? "", maquina: maquina.slice(0, 8),
          automacao: NOMES_SESSAO[m.tipo], ativa,
          progresso: `${q.feitos} de ${q.total} processado(s) — ${q.concluidos} concluído(s), ${q.erros} erro(s)`,
          total: q.total, feitos: q.feitos, linhas: q.linhas as never,
          atualizado_em: new Date().toISOString(),
        });
        if (error) toast.error("Não foi possível atualizar o monitoramento ao vivo.");
      });
    }, Math.max(0, 1500 - (Date.now() - ultimoEnvio.current)));
    return () => window.clearTimeout(timer);
  }, [restaurado, sessaoMonitor, sessao, fila, fichas, falhasConsulta, resultadosSei, resultadosCarteirinha, resultadosCertificados, automacaoAtiva]);

  /** Interrompe qualquer automação em andamento. */
  function pararAutomacao() {
    parar.current = true;
    setParando(true);
    if (polling.current !== null) {
      window.clearInterval(polling.current);
      polling.current = null;
    }
    toast.warning("Parando a automação... a etapa atual será encerrada.");
  }

  /** Libera uma nova execução. */
  function liberarParada() {
    parar.current = false;
    setParando(false);
  }



  /** Autorizações lidas das anotações do bloco interno: { "112983": "141994968" }. */
  const autorizacoesPorRg = useMemo(() => {
    const mapa: Record<string, string> = {};
    const textos = [
      ...processosSei.map((p) => p.anotacao ?? ""),
      ...resultadosSei.map((r) => r.anotacao ?? ""),
      ...resultadosSei.map((r) => (r.rg && r.numero ? `Autorização ${r.numero} - RG ${r.rg}` : "")),
    ];
    for (const texto of textos) {
      const lido = lerAnotacao(texto);
      if (lido?.rg && lido.autorizacao) mapa[lido.rg] = lido.autorizacao;
    }
    return mapa;
  }, [processosSei, resultadosSei]);



  async function testarConexao(mostrarAviso = true) {
    try {
      const resposta = await enviar({ type: "SISMATBEL_PING" });
      setConectada(true);
      const instalada = resposta?.version ?? "desconhecida";
      setVersaoInstalada(instalada);
      if (instalada !== EXTENSAO_VERSAO) {
        if (mostrarAviso) toast.error(`O Chrome está usando a extensão ${instalada}. A correta é a ${EXTENSAO_VERSAO}.`);
      } else if (mostrarAviso) toast.success(`Extensão conectada (versão ${instalada}).`);
    } catch {
      setConectada(false);
      setVersaoInstalada(null);
      if (mostrarAviso) toast.error("Instale ou recarregue a extensão.");
    }
  }

  useEffect(() => {
    void testarConexao(false);
    const aoVoltar = () => { if (document.visibilityState === "visible") void testarConexao(false); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      if (polling.current !== null) window.clearInterval(polling.current);
    };
  }, []);

  async function baixarExtensao() {
    try {
      const response = await fetch(`/sismatbel-extensao-chrome.zip?v=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Download indisponível.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `sismatbel-extensao-${EXTENSAO_VERSAO}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível baixar a extensão.");
    }
  }

  /** Lê o número do Despacho no processo aberto no SEI. */
  async function lerNumeroSei() {
    setBuscandoSei(true);
    try {
      const resposta = await enviar({ type: "SEI_NUMERO" });
      setDespachosSei(resposta.despachos?.filter((item) => item.numero) ?? []);
      if (resposta.numero) {
        setAutorizacao(resposta.numero);
        toast.success(`Número ${resposta.numero} trazido do SEI.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o SEI.");
    } finally {
      setBuscandoSei(false);
    }
  }

  /** Lista os processos da tela do SEI (bloco interno / pesquisa). */
  async function listarProcessosSei() {
    setListandoSei(true);
    try {
      const resposta = await enviar({ type: "SEI_PROCESSOS", bloco });
      const lista = resposta.processos ?? [];
      setProcessosSei(lista);
      if (!processo && lista[0]) setProcesso(lista[0].numero);
      toast.success(`${lista.length} processo(s) encontrado(s) na tela do SEI.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível listar os processos do SEI.");
    } finally {
      setListandoSei(false);
    }
  }

  /** Usa uma lista de processos colada manualmente em vez da listagem do bloco. */
  function usarListaColada() {
    const encontrados = (listaColada.toUpperCase().match(/(?:SEI-?)?\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/g) ?? []).map((n) => "SEI-" + n.replace(/^SEI-?/, ""));
    const unicos = [...new Set(encontrados)];
    if (!unicos.length) {
      toast.error("Nenhum número no formato SEI-350007/018333/2026 foi encontrado.");
      return;
    }
    const lista = unicos.map((numero, i) => ({ numero, sequencia: String(i + 1) }));
    setProcessosSei(lista);
    setSelecionadosSei(unicos);
    setProcesso(unicos[0] ?? "");
    toast.success(`${unicos.length} processo(s) carregado(s) e selecionado(s).`);
  }

  /** Gera o Despacho no SEI (documento modelo + acesso restrito) e traz o número criado. */
  async function gerarDespachoSei() {
    setGerandoSei(true);
    setLogSei([]);
    try {
      const resposta = await enviar({ type: "SEI_GERAR_DESPACHO", bloco, modelo, processo });
      setLogSei(resposta.log || []);
      if (resposta.numero) {
        setAutorizacao(resposta.numero);
        toast.success(`Despacho ${resposta.numero} gerado no SEI.`);
      }
      if (resposta.rg && !rg) setRg(resposta.rg);
    } catch (error) {
      setLogSei((error as { log?: string[] })?.log || []);
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o Despacho no SEI.");
    } finally {
      setGerandoSei(false);
    }
  }

  function alternarSelecao(numero: string) {
    setSelecionadosSei((atual) =>
      atual.includes(numero) ? atual.filter((n) => n !== numero) : [...atual, numero],
    );
  }

  function alternarTodos() {
    setSelecionadosSei((atual) =>
      atual.length === processosSei.length ? [] : processosSei.map((p) => p.numero),
    );
  }

  /** Marca todos os processos cuja posição esteja entre os dois números informados. */
  function selecionarFaixa() {
    const a = Number(faixaDe);
    const b = Number(faixaAte);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !faixaDe || !faixaAte) {
      toast.error("Informe as duas posições, por exemplo de 336 até 170.");
      return;
    }
    const menor = Math.min(a, b);
    const maior = Math.max(a, b);
    const escolhidos = processosSei
      .filter((p) => {
        const s = Number(p.sequencia);
        return Number.isFinite(s) && s >= menor && s <= maior;
      })
      .map((p) => p.numero);
    if (!escolhidos.length) {
      toast.error("Nenhum processo encontrado nessa faixa de posições.");
      return;
    }
    setSelecionadosSei(escolhidos);
    toast.success(`${escolhidos.length} processos selecionados (da posição ${menor} até ${maior}).`);
  }

  /** Gera o Despacho em todos os processos selecionados, um após o outro. */
  async function gerarBlocoSei(lista?: string[]) {
    const alvos = lista ?? selecionadosSei;
    const continuar = !!lista;
    if (!alvos.length) {
      toast.error("Selecione ao menos um processo da lista.");
      return;
    }
    liberarParada();
    setGerandoBloco(true);
    const resultados: { processo: string; numero: string; rg: string; erro: string; anotacao?: string }[] = continuar ? resultadosSei.filter((x) => !alvos.includes(x.processo)) : [];
    setResultadosSei([...resultados]);
    iniciarSessao("gerar", alvos, continuar);
    for (const numeroProcesso of alvos) {
      if (parar.current) break;
      atualizarMonitor(numeroProcesso, "Executando");
      try {
        const resposta = await enviar({ type: "SEI_GERAR_DESPACHO", bloco, modelo, processo: numeroProcesso });
        resultados.push({ processo: numeroProcesso, numero: resposta.numero || "", rg: resposta.rg || "", erro: "" });
        marcarFeito(numeroProcesso);
      } catch (error) {
        resultados.push({
          processo: numeroProcesso,
          numero: "",
          rg: "",
          erro: error instanceof Error ? error.message : "Falha ao gerar o Despacho.",
        });
      }
      setResultadosSei([...resultados]);
      atualizarMonitor(numeroProcesso, resultados[resultados.length - 1]?.erro ? "Erro" : "Concluído");
    }
    setGerandoBloco(false);
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.gerar,
      `${resultados.filter((r) => r.numero).length} de ${alvos.length} Despacho(s) gerado(s).`,
      resultados.map((r) => ({ id: r.processo, ok: !!r.numero && !r.erro, detalhe: r.erro || (r.numero ? `Despacho ${r.numero}` : "sem número") })),
    );
    if (parar.current) { toast.warning("Automação parada pelo operador."); liberarParada(); return; }
    const ok = resultados.filter((r) => r.numero).length;
    if (ok) {
      const primeiro = resultados.find((r) => r.numero);
      if (primeiro) {
        setAutorizacao(primeiro.numero);
        if (primeiro.rg) setRg(primeiro.rg);
      }
      toast.success(`${ok} Despacho(s) gerado(s). Clique em um resultado para usar o número.`);
    } else {
      toast.error("Nenhum Despacho foi gerado. Veja o motivo em cada linha.");
    }
  }

  /** Grava somente a autorização do Despacho SEPM/CDAMB. */
  async function anotarBlocoSei(lista?: string[]) {
    const alvos = lista ?? selecionadosSei;
    const continuar = !!lista;
    if (!alvos.length) {
      toast.error("Selecione ao menos um processo da lista.");
      return;
    }
    liberarParada();
    setAnotandoBloco(true);
    const resultados: { processo: string; numero: string; rg: string; erro: string; anotacao?: string }[] = continuar ? resultadosSei.filter((x) => !alvos.includes(x.processo)) : [];
    setResultadosSei([...resultados]);
    iniciarSessao("anotar", alvos, continuar);
    for (const numeroProcesso of alvos) {
      if (parar.current) break;
      atualizarMonitor(numeroProcesso, "Executando");
      try {
        const resposta = await enviar({ type: "SEI_ANOTAR_BLOCO", processo: numeroProcesso, bloco });
        setLogSei(resposta.log ?? []);

        resultados.push({
          processo: numeroProcesso,
          numero: resposta.numero || "",
          rg: resposta.rg || "",
          erro: "",
          anotacao: resposta.texto || "",
        });
        marcarFeito(numeroProcesso);
        if (resposta.texto) {
          setProcessosSei((atual) =>
            atual.map((p) => (chaveSei(p.numero) === chaveSei(numeroProcesso) ? { ...p, anotacao: resposta.texto || "" } : p)),
          );
        }

      } catch (error) {
        const detalhe = (error as { log?: string[] })?.log;
        if (detalhe?.length) setLogSei(detalhe);
        resultados.push({
          processo: numeroProcesso,
          numero: "",
          rg: "",
          erro: error instanceof Error ? error.message : "Falha ao gravar a anotação.",
        });
      }
      setResultadosSei([...resultados]);
      atualizarMonitor(numeroProcesso, resultados[resultados.length - 1]?.erro ? "Erro" : "Concluído");
    }

    setAnotandoBloco(false);
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.anotar,
      `${resultados.filter((r) => r.anotacao).length} de ${alvos.length} anotação(ões) gravada(s).`,
      resultados.map((r) => ({ id: r.processo, ok: !r.erro, detalhe: r.erro || r.anotacao || "sem anotação" })),
    );
    if (parar.current) { toast.warning("Automação parada pelo operador."); liberarParada(); return; }
    const ok = resultados.filter((r) => r.anotacao).length;
    if (ok) toast.success(`${ok} anotação(ões) gravada(s) no bloco interno.`);
    else toast.error("Nenhuma anotação foi gravada. Veja o motivo em cada linha.");
  }



  async function apagarAnotacoesBloco(lista?: string[]) {
    const alvos = lista ?? selecionadosSei;
    if (automacaoAtiva || !alvos.length) return;
    if (!window.confirm(`Apagar TODO o texto das anotações de ${alvos.length} processo(s) selecionado(s)? Esta ação não pode ser desfeita.`)) return;
    liberarParada();
    setApagandoAnotacoes(true);
    const resultados: typeof resultadosSei = lista ? resultadosSei.filter((r) => !alvos.includes(r.processo)) : [];
    iniciarSessao("apagar", alvos, !!lista);
    setResultadosSei([...resultados]);
    try {
      for (const numeroProcesso of alvos) {
        if (parar.current) break;
        atualizarMonitor(numeroProcesso, "Executando");
        try {
          const resposta = await enviar({ type: "SEI_APAGAR_ANOTACAO_BLOCO", processo: numeroProcesso, bloco });
          setLogSei(resposta.log ?? []);
          resultados.push({ processo: numeroProcesso, numero: "", rg: "", erro: "", anotacao: "Anotação apagada e conferida" });
          setProcessosSei((atual) => atual.map((p) => chaveSei(p.numero) === chaveSei(numeroProcesso) ? { ...p, anotacao: "" } : p));
          marcarFeito(numeroProcesso);
        } catch (error) {
          resultados.push({ processo: numeroProcesso, numero: "", rg: "", erro: error instanceof Error ? error.message : "Falha ao apagar a anotação." });
        }
        setResultadosSei([...resultados]);
        atualizarMonitor(numeroProcesso, resultados[resultados.length - 1]?.erro ? "Erro" : "Concluído");
      }
    } finally {
      setApagandoAnotacoes(false);
      finalizarSessao();
    }
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.apagar,
      `${resultados.filter((r) => !r.erro).length} de ${alvos.length} anotação(ões) apagada(s).`,
      resultados.map((r) => ({ id: r.processo, ok: !r.erro, detalhe: r.erro || "Anotação apagada e conferida" })),
    );
    if (parar.current) { toast.warning("Automação parada pelo operador."); liberarParada(); return; }
    const total = resultados.filter((r) => !r.erro).length;
    if (total) toast.success(`${total} anotação(ões) apagada(s) e conferida(s).`);
    else toast.error("Nenhuma limpeza confirmada. Veja o motivo em cada linha.");
  }

  /** 4º fluxo: inclui o Despacho (autorização) de cada processo no bloco de assinatura. */
  async function incluirBlocoAssinatura(lista?: string[]) {
    const alvos = lista ?? selecionadosSei;
    const continuar = !!lista;
    if (!alvos.length) { toast.error("Selecione ao menos um processo da lista."); return; }
    liberarParada();
    setIncluindoAssinatura(true);
    const resultados: { processo: string; numero: string; rg: string; erro: string; anotacao?: string }[] = continuar ? resultadosSei.filter((x) => !alvos.includes(x.processo)) : [];
    setResultadosSei([...resultados]);
    iniciarSessao("assinatura", alvos, continuar);
    for (const numeroProcesso of alvos) {
      if (parar.current) break;
      atualizarMonitor(numeroProcesso, "Executando");
      const anot = processosSei.find((p) => p.numero === numeroProcesso)?.anotacao || "";
      const numero = lerAnotacao(anot)?.autorizacao || "";
      try {
        const resposta = await enviar({ type: "SEI_BLOCO_ASSINATURA", processo: numeroProcesso, bloco, blocoAssinatura, numero });
        setLogSei(resposta.log ?? []);
        resultados.push({ processo: numeroProcesso, numero: resposta.numero || "", rg: "", erro: "", anotacao: `incluído no bloco de assinatura ${blocoAssinatura}` });
        marcarFeito(numeroProcesso);
      } catch (error) {
        const detalhe = (error as { log?: string[] })?.log;
        if (detalhe?.length) setLogSei(detalhe);
        resultados.push({ processo: numeroProcesso, numero: "", rg: "", erro: error instanceof Error ? error.message : "Falha ao incluir no bloco de assinatura." });
      }
      setResultadosSei([...resultados]);
      atualizarMonitor(numeroProcesso, resultados[resultados.length - 1]?.erro ? "Erro" : "Concluído");
    }
    setIncluindoAssinatura(false);
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.assinatura,
      `${resultados.filter((r) => !r.erro).length} de ${alvos.length} despacho(s) incluído(s) no bloco de assinatura ${blocoAssinatura}.`,
      resultados.map((r) => ({ id: r.processo, ok: !r.erro, detalhe: r.erro || r.anotacao || "" })),
    );
    if (parar.current) { toast.warning("Automação parada pelo operador."); liberarParada(); return; }
    const ok = resultados.filter((r) => !r.erro).length;
    if (ok) toast.success(`${ok} despacho(s) incluído(s) no bloco de assinatura.`);
    else toast.error("Nenhum despacho foi incluído. Veja o motivo em cada linha.");
  }

  /** 5º fluxo: pesquisa cada processo no SEI e inclui no bloco interno de destino. */
  async function incluirBlocoInterno(lista?: string[]) {
    const alvos = lista ?? selecionadosSei;
    const continuar = !!lista;
    if (!alvos.length) { toast.error("Selecione ao menos um processo da lista."); return; }
    liberarParada();
    setIncluindoInterno(true);
    const resultados: { processo: string; numero: string; rg: string; erro: string; anotacao?: string }[] = continuar ? resultadosSei.filter((x) => !alvos.includes(x.processo)) : [];
    setResultadosSei([...resultados]);
    iniciarSessao("interno", alvos, continuar);
    for (const numeroProcesso of alvos) {
      if (parar.current) break;
      atualizarMonitor(numeroProcesso, "Executando");
      try {
        const resposta = await enviar({ type: "SEI_BLOCO_INTERNO", processo: numeroProcesso, blocoDestino });
        setLogSei(resposta.log ?? []);
        resultados.push({ processo: numeroProcesso, numero: "", rg: "", erro: "", anotacao: resposta.jaIncluido ? `já constava no bloco ${blocoDestino}` : `incluído no bloco interno ${blocoDestino}` });
        marcarFeito(numeroProcesso);
      } catch (error) {
        const detalhe = (error as { log?: string[] })?.log;
        if (detalhe?.length) setLogSei(detalhe);
        resultados.push({ processo: numeroProcesso, numero: "", rg: "", erro: error instanceof Error ? error.message : "Falha ao incluir no bloco interno." });
      }
      setResultadosSei([...resultados]);
      atualizarMonitor(numeroProcesso, resultados[resultados.length - 1]?.erro ? "Erro" : "Concluído");
    }
    setIncluindoInterno(false);
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.interno,
      `${resultados.filter((r) => !r.erro).length} de ${alvos.length} processo(s) incluído(s) no bloco interno ${blocoDestino}.`,
      resultados.map((r) => ({ id: r.processo, ok: !r.erro, detalhe: r.erro || r.anotacao || "" })),
    );
    if (parar.current) { toast.warning("Automação parada pelo operador."); liberarParada(); return; }
    const ok = resultados.filter((r) => !r.erro).length;
    if (ok) toast.success(`${ok} processo(s) no bloco interno ${blocoDestino}.`);
    else toast.error("Nenhum processo foi incluído. Veja o motivo em cada linha.");
  }

  /** Mostra o que a extensão está enxergando na tela do SEI (para ajustes). */
  async function inspecionarSei() {
    try {
      const resposta = await enviar({ type: "SEI_DIAGNOSTICO" });
      console.table(resposta.frames ?? []);
      console.log("SEI — telas encontradas", resposta.frames);
      toast.success("Diagnóstico enviado ao console do navegador (F12).");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível inspecionar o SEI.");
    }
  }

  /** Envia um cadastro e acompanha até terminar. */
  async function rodar(payload: Payload): Promise<OperationStatus> {
    if (parar.current) throw new Error("Automação interrompida.");
    const inicio = await enviar({ type: "SISMATBEL_START", payload });
    if (!inicio.operationId) throw new Error("A operação não foi iniciada.");
    let ultimo: OperationStatus | undefined;
    return await new Promise<OperationStatus>((resolve, reject) => {
      polling.current = window.setInterval(async () => {
        try {
          if (parar.current) {
            if (polling.current !== null) window.clearInterval(polling.current);
            polling.current = null;
            reject(Object.assign(new Error("Automação interrompida."), { resultado: ultimo }));
            return;
          }
          const result = await enviar({ type: "SISMATBEL_STATUS", operationId: inicio.operationId });
          if (!result.status) return;

          ultimo = { ...result.status, steps: result.status.steps ?? ultimo?.steps ?? { arma: "aguardando", municao: "aguardando", colete: "aguardando" } };
          setStatus(ultimo);
          if (result.status.state === "concluido" || result.status.state === "erro") {
            if (polling.current !== null) window.clearInterval(polling.current);
            polling.current = null;
            if (result.status.state === "concluido") resolve(ultimo);
            else reject(Object.assign(new Error(result.status.error || result.status.message), { resultado: ultimo }));
          }
        } catch (error) {
          if (polling.current !== null) window.clearInterval(polling.current);
          polling.current = null;
          reject(Object.assign(error instanceof Error ? error : new Error("A extensão perdeu a conexão."), { resultado: ultimo }));
        }
      }, 400);
    });
  }

  async function executar() {
    const rgLimpo = rg.replace(/\D/g, "");
    const daLista = autorizacoesPorRg[rgLimpo] ?? "";
    const autorizacaoFinal = autorizacao.trim() || daLista;
    if (!rgLimpo || (incluirArma && !arma) || (incluirMunicao && !lote) || (incluirColete && !colete)) {
      toast.error("Preencha os dados selecionados antes de executar.");
      return;
    }
    if (!incluirArma && !incluirMunicao && !incluirColete) {
      toast.error("Selecione ao menos um cadastro.");
      return;
    }
    if ((incluirArma || incluirColete) && !autorizacaoFinal) {
      toast.error(`Sem nº de autorização para o RG ${rgLimpo}. Rode "Anotar no bloco" ou informe o número.`);
      return;
    }
    if (!autorizacao.trim() && daLista) {
      setAutorizacao(daLista);
      toast.success(`Autorização ${daLista} encontrada na listagem do bloco interno.`);
    }
    liberarParada();
    setExecutando(true);
    setStatus({ state: "preparando", message: "Conectando ao SisMatBel oficial...", steps: { arma: "aguardando", municao: "aguardando", colete: "aguardando" } });
    const dadosHistorico = { rg: rgLimpo, autorizacao: autorizacaoFinal, arma: incluirArma ? arma.trim() : "", carregadores: Number(carregadores), lote: incluirMunicao ? lote.trim() : "", quantidade: Number(quantidade), colete: incluirColete ? colete.trim() : "" };
    try {
      const final = await rodar({
        rg: rgLimpo,
        arma: incluirArma ? { autorizacao: autorizacaoFinal, numero: arma.trim(), carregadores: Number(carregadores) } : null,
        municao: incluirMunicao ? { lote: lote.trim(), quantidade: Number(quantidade) } : null,
        colete: incluirColete ? { autorizacao: autorizacaoFinal, numero: colete.trim() } : null,
      });
      await gravarHistorico("execucao", NOMES_SESSAO.fila, `Cadastro único do RG ${rgLimpo}.`, [resultadoMilitar(dadosHistorico, 1, final.steps, final.message)]);
      toast.success(final.message);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Não foi possível iniciar.";
      const final = (error as { resultado?: OperationStatus })?.resultado;
      await gravarHistorico("execucao", NOMES_SESSAO.fila, `Cadastro único do RG ${rgLimpo}.`, [resultadoMilitar(dadosHistorico, 1, final?.steps ?? {}, msg, true)]);
      toast.error(msg);
    } finally {
      setExecutando(false);
    }
  }

  async function importarPlanilha(event: ChangeEvent<HTMLInputElement>) {
    const arquivo = event.target.files?.[0];
    event.target.value = "";
    if (!arquivo) return;
    try {
      const XLSX = await import("xlsx");
      const planilha = XLSX.read(await arquivo.arrayBuffer());
      const primeira = planilha.SheetNames[0];
      if (!primeira) throw new Error("A planilha está vazia.");
      // Modelo CFAP: Pel, RG, Nome, Nº do SEI, Arma, Carregador, Lote, QTD, Colete, Tamanho, Policial Fem, Autorização.
      // O título pode estar na 1ª linha; procura a linha que contém "RG".
      const matriz = XLSX.utils.sheet_to_json<unknown[]>(planilha.Sheets[primeira]!, { header: 1, defval: "" });
      const idxCab = matriz.slice(0, 15).findIndex((r) => r.some((c) => semAcento(c) === "rg"));
      const cab = (matriz[idxCab >= 0 ? idxCab : 0] ?? []).slice(0, 13).map((c) => String(c ?? "").trim());
      const bruto = matriz.slice((idxCab >= 0 ? idxCab : 0) + 1).map((r) => {
        const obj: Record<string, unknown> = {};
        cab.forEach((nome, i) => { if (nome && !(nome in obj)) obj[nome] = r[i] ?? ""; });
        return obj;
      });
      const inteiro = (v: string) => v.replace(/\.0+$/, "");
      const seiDe = (v: string) => (v.toUpperCase().match(/\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/)?.[0] ?? "");
      const linhas: Linha[] = bruto
        .map((item) => ({
          rg: inteiro(achar(item, "rg")).replace(/\D/g, ""),
          sei: seiDe(achar(item, "sei")),
          nome: achar(item, "nome"),
          autorizacao: inteiro(achar(item, "autoriza")).replace(/\D/g, ""),
          arma: achar(item, "arma"),
          carregadores: Number(achar(item, "carregad")) || 0,
          lote: achar(item, "lote"),
          quantidade: Number(achar(item, "qtd", "quantidade")) || 0,
          colete: achar(item, "colete"),
          selecionada: true,
          situacao: "aguardando" as const,
          detalhe: "",
        }))
        .filter((linha) => linha.rg.length > 0);
      const seis = [...new Set(linhas.map((l) => l.sei).filter(Boolean))];
      if (seis.length) setListaColada(seis.map((n) => `SEI-${n}`).join("\n"));
      if (!linhas.length) throw new Error("Nenhuma linha válida encontrada. Confira os títulos das colunas.");
      setFila(linhas);
      toast.success(`${linhas.length} militar(es) carregado(s) da planilha.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler a planilha.");
    }
  }

  function atualizarLinha(indice: number, dados: Partial<Linha>) {
    setFila((atual) => atual.map((linha, i) => (i === indice ? { ...linha, ...dados } : linha)));
    const linha = fila[indice];
    if (linha && dados.situacao && sessaoRef.current?.tipo === "fila") atualizarMonitor(linha.rg, dados.situacao === "erro" ? "Erro" : dados.situacao === "concluido" ? "Concluído" : dados.situacao === "executando" ? "Executando" : "Aguardando");
  }

  function alternarLinha(indice: number) {
    setFila((atual) => atual.map((linha, i) => (i === indice ? { ...linha, selecionada: !linha.selecionada } : linha)));
  }

  function alternarTodasLinhas() {
    const marcarTudo = fila.some((linha) => !linha.selecionada);
    setFila((atual) => atual.map((linha) => ({ ...linha, selecionada: marcarTudo })));
  }

  function comPadroes(linha: Linha): Linha {
    return {
      ...linha,
      lote: linha.lote || lotePadrao.trim(),
      quantidade: linha.quantidade || Number(quantidadePadrao) || 0,
      colete: linha.colete || coletePadrao.trim(),
      carregadores: linha.carregadores || Number(carregadores) || 1,
    };
  }

  /** Marca os policiais da ordem X até Y (numeração da planilha, começando em 1). */
  function selecionarFaixaFila() {
    const de = Math.max(1, Number(faixaFilaDe) || 1);
    const ate = Math.min(fila.length, Number(faixaFilaAte) || fila.length);
    if (de > ate) {
      toast.error("Faixa inválida: a ordem inicial é maior que a final.");
      return;
    }
    setFila((atual) => atual.map((linha, i) => ({ ...linha, selecionada: i + 1 >= de && i + 1 <= ate })));
    toast.success(`Faixa ${de} a ${ate}: ${ate - de + 1} militar(es) selecionado(s).`);
  }

  /** Marca apenas os policiais do bloco informado (ex.: 20 em 20). */
  function selecionarBloco(numeroBloco: number) {
    const tamanho = Math.max(1, Number(tamanhoLote) || 20);
    const inicio = (numeroBloco - 1) * tamanho;
    if (inicio >= fila.length) {
      toast.error("Não há mais policiais nesse bloco.");
      return;
    }
    setBlocoAtual(numeroBloco);
    setFila((atual) => atual.map((linha, i) => ({ ...linha, selecionada: i >= inicio && i < inicio + tamanho })));
    const marcados = Math.min(tamanho, fila.length - inicio);
    toast.success(`Bloco ${numeroBloco}: ${marcados} policial(is) selecionado(s).`);
  }

  /** Distribui a lista de coletes (um por linha) entre os policiais selecionados. */
  function aplicarListaColetes() {
    const numeros = listaColetes.split(/[\n,;]+/).map((v) => v.trim()).filter(Boolean);
    if (!numeros.length) {
      toast.error("Informe os números dos coletes, um por linha.");
      return;
    }
    const selecionadas = fila.filter((linha) => linha.selecionada).length;
    if (numeros.length < selecionadas) {
      toast.error(`Você selecionou ${selecionadas} policial(is) e informou apenas ${numeros.length} colete(s).`);
      return;
    }
    let indice = 0;
    setFila((atual) => atual.map((linha) => (linha.selecionada ? { ...linha, colete: numeros[indice++] ?? linha.colete } : linha)));
    toast.success(`${Math.min(numeros.length, selecionadas)} colete(s) atrelado(s) aos policiais selecionados.`);
  }

  /** Só consulta a ficha no SisMatBel e mostra o que já está cadastrado. */
  async function consultarFichas() {
    const selecionadas = fila.filter((linha) => linha.selecionada);
    if (!selecionadas.length) {
      toast.error("Selecione ao menos um policial da lista.");
      return;
    }
    liberarParada();
    setConsultando(true);
    for (let i = 0; i < fila.length; i += 1) {
      if (parar.current) break;
      const linha = fila[i]!;
      if (!linha.selecionada) continue;
      atualizarLinha(i, { situacao: "executando", detalhe: "Consultando a ficha..." });
      try {
        const final = await rodar({ ...montarPayload(comPadroes(linha), itens, autorizacoesPorRg), somenteConsulta: true });
        atualizarLinha(i, { situacao: "aguardando", detalhe: final.message });
      } catch (error) {
        atualizarLinha(i, { situacao: "erro", detalhe: error instanceof Error ? error.message : "Falha na consulta." });
      }
    }
    setConsultando(false);
    void gravarHistorico(
      "execucao",
      "Consulta de fichas (prévia)",
      `Consulta finalizada para ${fila.filter((l) => l.selecionada).length} policial(is).`,
      fila.filter((l) => l.selecionada).map((l) => ({ id: l.rg, ok: l.situacao !== "erro", detalhe: l.detalhe })),
    );
    if (parar.current) { toast.warning("Consulta parada pelo operador."); liberarParada(); return; }
    toast.success("Consulta das fichas finalizada.");
  }

  async function processarFila(continuar = false) {
    const selecionadas = fila.filter((linha) => linha.selecionada);
    if (!selecionadas.length) {
      toast.error("Selecione ao menos um policial da lista.");
      return;
    }
    if (!itens.arma && !itens.municao && !itens.colete) {
      toast.error("Marque ao menos um material: arma, munição ou colete.");
      return;
    }
    liberarParada();
    setExecutando(true);
    const naoCadastrados: { rg: string; motivos: string[] }[] = continuar ? [...pendencias] : [];
    if (!continuar) setPendencias([]);
    const registroId = crypto.randomUUID();
    const relatorio: DetalheHistorico[] = fila.flatMap((l, i) => !l.selecionada ? [] : [{
      ...l.historicoDetalhe, id: l.rg, ordem: i + 1, rg: l.rg, nome: l.nome, sei: l.sei,
      autorizacao: l.autorizacao, arma: l.arma, carregadores: l.carregadores, lote: l.lote,
      quantidade: l.quantidade, colete: l.colete,
      ok: l.historicoDetalhe?.ok ?? false, status: l.historicoDetalhe?.status ?? "Pendente", detalhe: l.historicoDetalhe?.detalhe ?? "Ainda não executado nesta execução",
    }]);
    async function salvarResultado(i: number, resultado: DetalheHistorico) {
      const posicao = relatorio.findIndex((r) => r.ordem === i + 1);
      if (posicao >= 0) relatorio[posicao] = resultado;
      atualizarLinha(i, { historicoDetalhe: resultado });
      await gravarHistorico("execucao", NOMES_SESSAO.fila, `${relatorio.filter((r) => r.status !== "Pendente").length}/${relatorio.length} militar(es) processado(s).`, [...relatorio], registroId);
    }
    await gravarHistorico("execucao", NOMES_SESSAO.fila, "Execução iniciada", relatorio, registroId);
    iniciarSessao("fila", selecionadas.map((l) => l.rg), continuar);
    for (const l of selecionadas) if (l.situacao === "concluido") { marcarFeito(l.rg); atualizarMonitor(l.rg, "Concluído"); }
    for (let i = 0; i < fila.length; i += 1) {
      if (parar.current) break;
      const linha = fila[i];
      if (!linha) continue;
      if (!linha.selecionada || linha.situacao === "concluido") continue;
      const dados = comPadroes(linha);
      const payload = montarPayload(dados, itens, autorizacoesPorRg);
      dados.autorizacao = payload.arma?.autorizacao || payload.colete?.autorizacao || dados.autorizacao;
      const pendenciasLinha: string[] = [];
      const passosOmitidos: Record<string, string> = {};
      if (itens.municao && !payload.municao) passosOmitidos["municao"] = "nao_cadastrada: lote não informado";
      if (itens.colete && !payload.colete) passosOmitidos["colete"] = "nao_cadastrada: colete não informado";
      if (payload.colete && !payload.colete.autorizacao) {
        pendenciasLinha.push("colete: sem nº de autorização");
        payload.colete = null;
      }
      if (payload.arma && !payload.arma.numero) {
        pendenciasLinha.push("arma: sem arma atribuída na lista");
        payload.arma = null;
      } else if (payload.arma && !payload.arma.autorizacao) {
        pendenciasLinha.push("arma: sem nº de autorização");
        payload.arma = null;
      }
      for (const p of pendenciasLinha) {
        const material = p.split(":")[0] ?? "material";
        passosOmitidos[material] = `nao_cadastrada: ${p.split(":").slice(1).join(":").trim()}`;
      }
      if (!payload.arma && !payload.municao && !payload.colete) {
        atualizarLinha(i, { situacao: "erro", detalhe: `Nada cadastrado: ${pendenciasLinha.join(" | ") || "sem materiais"}` });
        marcarFeito(linha.rg);
        naoCadastrados.push({ rg: payload.rg, motivos: pendenciasLinha.length ? pendenciasLinha : ["sem materiais"] });
        await salvarResultado(i, resultadoMilitar(dados, i + 1, passosOmitidos, `Nada cadastrado: ${pendenciasLinha.join(" | ") || "sem materiais"}`, true));
        continue;
      }
      atualizarLinha(i, { situacao: "executando", detalhe: "Cadastrando no SisMatBel..." });
      try {
        const final = await rodar(payload);
        const passos = Object.entries(final.steps || {});
        const naoFeitos = passos
          .filter(([, valor]) => String(valor).startsWith("nao_cadastrada"))
          .map(([nome, valor]) => `${nome}: ${String(valor).replace("nao_cadastrada: ", "")}`);
        pendenciasLinha.push(...naoFeitos);
        const ignorados = passos
          .filter(([, valor]) => String(valor).startsWith("ignorado:"))
          .map(([nome, valor]) => `${nome}: ${String(valor).replace("ignorado: ", "")}`);
        const extras = [...ignorados, ...pendenciasLinha.map((p) => `NÃO CADASTRADO — ${p}`)];
        atualizarLinha(i, {
          situacao: "concluido",
          detalhe: extras.length ? `${final.message} (${extras.join(" | ")})` : final.message,
        });
        const resultado = resultadoMilitar(dados, i + 1, { ...final.steps, ...passosOmitidos }, extras.length ? `${final.message} (${extras.join(" | ")})` : final.message);
        await salvarResultado(i, resultado);
        marcarFeito(linha.rg);
      } catch (error) {
        const msg = error instanceof Error ? error.message : "Falha no cadastro.";
        atualizarLinha(i, { situacao: "erro", detalhe: msg });
        pendenciasLinha.push(msg);
        const final = (error as { resultado?: OperationStatus })?.resultado;
        await salvarResultado(i, resultadoMilitar(dados, i + 1, { ...final?.steps, ...passosOmitidos }, msg, true));
      }
      if (pendenciasLinha.length) naoCadastrados.push({ rg: payload.rg, motivos: pendenciasLinha });
    }
    setPendencias(naoCadastrados);
    if (naoCadastrados.length) toast.warning(`${naoCadastrados.length} policial(is) com material não cadastrado. Veja a lista e imprima o relatório.`);
    setExecutando(false);
    finalizarSessao();
    await gravarHistorico(
      "execucao",
      NOMES_SESSAO.fila,
      `${relatorio.filter((r) => r.status !== "Pendente").length}/${selecionadas.length} processado(s); ${naoCadastrados.length} com pendência(s).`,
      relatorio, registroId,
    );
    if (parar.current) { toast.warning("Processamento parado pelo operador."); liberarParada(); return; }
    toast.success("Processamento da planilha finalizado.");
  }


  /** Consulta detalhada: arma, munição e colete de cada RG na ficha do SisMatBel. */
  async function consultarMateriais(lista?: string[]) {
    const digitados = rgsConsulta
      .split(/[\n,;]/)
      .map((valor) => valor.replace(/\D/g, ""))
      .filter(Boolean);
    const alvos = lista ?? (digitados.length
      ? digitados
      : fila.filter((linha) => linha.selecionada).map((linha) => linha.rg.replace(/\D/g, "")));
    if (!alvos.length) {
      toast.error("Informe ao menos um RG ou selecione policiais na planilha.");
      return;
    }
    liberarParada();
    setConsultandoMateriais(true);
    const coletadas: Ficha[] = lista ? [...fichas] : [];
    setFichas([...coletadas]);
    setRgsConsultados((atual) => (lista ? [...atual, ...alvos.filter((a) => !atual.includes(a))] : [...alvos]));
    const falhas: Record<string, string> = lista ? { ...falhasConsulta } : {};
    setFalhasConsulta({ ...falhas });
    iniciarSessao("materiais", alvos, !!lista);
    for (let i = 0; i < alvos.length; i += 1) {
      if (parar.current) break;
      const alvo = alvos[i];
      if (!alvo) continue;
      atualizarMonitor(alvo, "Executando");
      setProgressoConsulta(`Consultando RG ${alvo} (${i + 1} de ${alvos.length})...`);
      try {
        const final = await rodar({ rg: alvo, arma: null, municao: null, colete: null, detalhes: true });
        if (final.ficha) {
          const ficha = { ...final.ficha, rg: final.ficha.rg?.replace(/\D/g, "") || alvo };
          coletadas.push(ficha);
          setFichas([...coletadas]);
          delete falhas[alvo];
        } else falhas[alvo] = "Ficha não retornada.";
        setFalhasConsulta({ ...falhas });
        marcarFeito(alvo);
        atualizarMonitor(alvo, final.ficha ? "Concluído" : "Erro");
      } catch (error) {
        const motivo = error instanceof Error ? error.message : "falha na consulta.";
        falhas[alvo] = motivo;
        setFalhasConsulta({ ...falhas });
        atualizarMonitor(alvo, "Erro");
        toast.error(`RG ${alvo}: ${motivo}`);
      }
    }
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.materiais,
      `${coletadas.length} ficha(s) lida(s) de ${alvos.length}.`,
      alvos.map((alvo) => {
        const ficha = coletadas.find((f) => f.rg.replace(/\D/g, "") === alvo.replace(/\D/g, ""));
        const c = classificarCautela(ficha ? linhaDaFicha(ficha) : null);
        const status = c.situacao === "Completa" ? "Completo" : c.situacao === "Falha" ? "Erro" : "Com pendências";
        return { id: alvo, rg: alvo, ok: c.situacao === "Completa", status, detalhe: ficha ? c.texto : (falhas[alvo] ?? c.texto) };
      }),
    );
    if (parar.current) { liberarParada(); setProgressoConsulta("Consulta parada pelo operador."); setConsultandoMateriais(false); return { coletadas, falhas }; }
    setProgressoConsulta(`Consulta finalizada — ${coletadas.length} ficha(s) lida(s).`);
    setConsultandoMateriais(false);
    return { coletadas, falhas };
  }

  /** Envia um RG para a extensão imprimir a carteirinha em 2 vias e acompanha até terminar. */
  const [modoSdPm, setModoSdPm] = useState(true);
  const [desligarImpressaoColete, setDesligarImpressaoColete] = useState(false);
  useEffect(() => {
    if (localStorage.getItem("sismatbel_modo_sdpm") === "0") setModoSdPm(false);
  }, []);
  function alterarModoSdPm(valor: boolean) {
    setModoSdPm(valor);
    localStorage.setItem("sismatbel_modo_sdpm", valor ? "1" : "0");
  }

  async function rodarCarteirinha(rg: string, vias: 2 | 3 = 2): Promise<string> {
    if (parar.current) throw new Error("Automação interrompida.");
    const inicio = await enviar({ type: "SISMATBEL_CARTEIRINHA", payload: { rg, modoSdPm, vias } });
    if (!inicio.operationId) throw new Error("A impressão não foi iniciada.");
    return await new Promise<string>((resolve, reject) => {
      const timer = window.setInterval(async () => {
        try {
          if (parar.current) {
            window.clearInterval(timer);
            reject(new Error("Automação interrompida."));
            return;
          }
          const result = await enviar({ type: "SISMATBEL_STATUS", operationId: inicio.operationId });
          if (!result.status) return;
          if (result.status.state === "concluido" || result.status.state === "erro") {
            window.clearInterval(timer);
            if (result.status.state === "concluido") resolve(result.status.message);
            else reject(new Error(result.status.error || result.status.message));
          }
        } catch (error) {
          window.clearInterval(timer);
          reject(error instanceof Error ? error : new Error("A extensão perdeu a conexão."));
        }
      }, 500);
    });
  }

  /** Imprime as carteirinhas dos RGs (digitados ou selecionados na planilha), sempre em 2 vias. */
  async function imprimirCarteirinhas(lista?: string[]) {
    const digitados = rgsConsulta
      .split(/[\n,;]/)
      .map((valor) => valor.replace(/\D/g, ""))
      .filter(Boolean);
    const alvos = lista ?? (digitados.length
      ? digitados
      : fila.filter((linha) => linha.selecionada).map((linha) => linha.rg.replace(/\D/g, "")));
    if (!alvos.length) {
      toast.error("Informe ao menos um RG ou selecione policiais na planilha.");
      return;
    }
    liberarParada();
    setImprimindoCarteirinhas(true);
    const resultados: { rg: string; ok: boolean; detalhe: string }[] = lista ? [...resultadosCarteirinha] : [];
    setResultadosCarteirinha([...resultados]);
    iniciarSessao("carteirinha", alvos, !!lista);
    for (let i = 0; i < alvos.length; i += 1) {
      if (parar.current) break;
      const alvo = alvos[i];
      if (!alvo) continue;
      atualizarMonitor(alvo, "Executando");
      setProgressoConsulta(`Imprimindo carteirinha do RG ${alvo} (${i + 1} de ${alvos.length})...`);
      try {
        const mensagem = await rodarCarteirinha(alvo);
        resultados.push({ rg: alvo, ok: true, detalhe: mensagem });
        marcarFeito(alvo);
        atualizarMonitor(alvo, "Concluído");
      } catch (error) {
        const motivo = error instanceof Error ? error.message : "Falha na impressão.";
        resultados.push({ rg: alvo, ok: false, detalhe: motivo });
        atualizarMonitor(alvo, "Erro");
        toast.error(`RG ${alvo}: ${motivo}`);
      }
      setResultadosCarteirinha([...resultados]);
    }
    finalizarSessao();
    void gravarHistorico(
      "execucao",
      NOMES_SESSAO.carteirinha,
      `${resultados.filter((r) => r.ok).length} de ${alvos.length} carteirinha(s) impressa(s) em 2 vias.`,
      resultados.map((r) => ({ id: r.rg, rg: r.rg, ok: r.ok, status: r.ok ? "Completo" as const : "Erro" as const, detalhe: r.ok ? `Impressa em 2 vias — ${r.detalhe}` : r.detalhe })),
    );
    if (parar.current) { liberarParada(); setProgressoConsulta("Impressão parada pelo operador."); setImprimindoCarteirinhas(false); return; }
    const ok = resultados.filter((r) => r.ok).length;
    setProgressoConsulta(`Impressão finalizada — ${ok} de ${alvos.length} carteirinha(s) enviada(s) em 2 vias.`);
    setImprimindoCarteirinhas(false);
    if (ok) toast.success(`${ok} carteirinha(s) impressa(s) em 2 vias.`);
  }

  /** Acautela o colete da planilha (autorização da planilha ou copiada da arma) e imprime a carteirinha em 3 vias. */
  async function acautelarColetes() {
    const alvos = fila.filter((l) => l.selecionada && l.rg && l.colete);
    if (!alvos.length) {
      toast.error("Selecione na planilha policiais com número de colete.");
      return;
    }
    const semImpressao = desligarImpressaoColete;
    const resultadoAcao = semImpressao ? "acautelado(s), sem impressão" : "acautelado(s) e impresso(s) em 3 vias";
    if (!window.confirm(`Acautelar colete${semImpressao ? " sem impressão" : " e imprimir carteirinha em 3 vias"} para ${alvos.length} policial(is)?`)) return;
    liberarParada();
    setAcautelandoColete(true);
    const resultados: { rg: string; ok: boolean; detalhe: string }[] = [];
    setResultadosCarteirinha([]);
    for (let i = 0; i < alvos.length; i += 1) {
      if (parar.current) break;
      const linha = alvos[i];
      if (!linha) continue;
      const rg = linha.rg.replace(/\D/g, "");
      setProgressoConsulta(`Colete do RG ${rg} (${i + 1} de ${alvos.length})...`);
      try {
        const st = await rodar({ rg, arma: null, municao: null, colete: { autorizacao: linha.autorizacao?.trim() ?? "", numero: linha.colete.trim() } });
        const passo = String(st.steps?.colete ?? "");
        if (!/concluido|ja possui/i.test(passo.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) throw new Error(`Colete não registrado: ${passo || st.message}`);
        const msg = await imprimirAposColete(semImpressao, async () => {
          setProgressoConsulta(`Imprimindo carteirinha do RG ${rg} em 3 vias...`);
          return rodarCarteirinha(rg, 3);
        });
        resultados.push({ rg, ok: true, detalhe: `Colete ${linha.colete} (${passo}) — ${msg}` });
      } catch (error) {
        const motivo = error instanceof Error ? error.message : "Falha no acautelamento do colete.";
        resultados.push({ rg, ok: false, detalhe: motivo });
        toast.error(`RG ${rg}: ${motivo}`);
      }
      setResultadosCarteirinha([...resultados]);
    }
    void gravarHistorico(
      "execucao",
      semImpressao ? "Acautelamento de colete (sem impressão)" : "Acautelamento de colete + carteirinha (3 vias)",
      `${resultados.filter((r) => r.ok).length} de ${alvos.length} colete(s) ${resultadoAcao}.`,
      resultados.map((r) => ({ id: r.rg, rg: r.rg, ok: r.ok, status: r.ok ? "Completo" as const : "Erro" as const, detalhe: r.detalhe })),
    );
    if (parar.current) liberarParada();
    const ok = resultados.filter((r) => r.ok).length;
    setProgressoConsulta(`Colete finalizado — ${ok} de ${alvos.length} ${resultadoAcao}.`);
    setAcautelandoColete(false);
    if (ok) toast.success(`${ok} colete(s) ${resultadoAcao}.`);
  }

  function carregarCertificadosSei(grupo: GrupoCertificadoSei, event: ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!arquivos.length) return;
    const configuracao = grupoCertificadoSei(grupo);
    const indice = indexarNomesCertificados(arquivos.map((arquivo) => arquivo.name));
    const prefixo = configuracao ? `${configuracao.titulo}: ` : "";
    const grandes = arquivos.filter((arquivo) => arquivo.size > 20 * 1024 * 1024).map((arquivo) => `${arquivo.name} (maior que 20 MB)`);
    const vazios = arquivos.filter((arquivo) => arquivo.size === 0).map((arquivo) => `${arquivo.name} (arquivo vazio)`);
    setProblemasCertificados([
      ...indice.invalidos.map((nome) => `${prefixo}${nome}: o nome deve conter um único RG e terminar em .pdf`),
      ...indice.duplicados.map((nome) => `${prefixo}${nome}: RG repetido neste grupo; remova o arquivo duplicado`),
      ...grandes.map((problema) => `${prefixo}${problema}`),
      ...vazios.map((problema) => `${prefixo}${problema}`),
    ]);
    const selecionados: Record<string, File> = {};
    for (const arquivo of arquivos) {
      const rg = rgDoNomeCertificado(arquivo.name);
      if (!rg || indice.porRg.get(rg) !== arquivo.name || arquivo.size === 0 || arquivo.size > 20 * 1024 * 1024) continue;
      selecionados[rg] = arquivo;
    }
    setCertificados((atual) => ({ ...atual, [grupo]: selecionados }));
    const total = Object.keys(selecionados).length;
    if (total) toast.success(`${total} PDF(s) associado(s) pelo RG em ${configuracao?.titulo ?? "certificados"}.`);
    else toast.error("Nenhum PDF válido. Use nomes como 101540.pdf.");
  }

  /** Anexa cada PDF no processo da autorização, preservando grupo e RG como itens distintos. */
  async function anexarCertificadosSei(lista?: string[]) {
    const digitados = [...new Set(rgsCertificados.match(/\d[\d.]{3,7}\d/g)?.map((v) => v.replace(/\D/g, "")).filter((v) => v.length >= 5 && v.length <= 6) ?? [])];
    const alvos: { id: string; rg: string; grupo: GrupoCertificadoSei; autorizacao: string }[] = [];
    const adicionar = (rgInformado: string, grupo: GrupoCertificadoSei) => {
      const rg = rgInformado.replace(/\D/g, "");
      if (!/^\d{5,6}$/.test(rg)) return;
      const id = idCertificadoSei(grupo, rg);
      if (alvos.some((item) => item.id === id)) return;
      const daPlanilha = fila.find((linha) => linha.rg.replace(/\D/g, "") === rg);
      alvos.push({ id, rg, grupo, autorizacao: daPlanilha?.autorizacao ?? "" });
    };
    if (lista) {
      for (const item of lista) {
        const recuperado = lerIdCertificadoSei(item);
        if (recuperado) {
          adicionar(recuperado.rg, recuperado.grupo);
          continue;
        }
        // Sessões anteriores à divisão por grupos guardavam somente o RG.
        const grupos = GRUPOS_CERTIFICADOS_SEI.filter((grupo) => certificados[grupo.id][item.replace(/\D/g, "")]);
        if (grupos.length) for (const grupo of grupos) adicionar(item, grupo.id);
        else adicionar(item, "colete");
      }
    } else {
      for (const rg of digitados) {
        for (const grupo of GRUPOS_CERTIFICADOS_SEI) {
          if (certificados[grupo.id][rg]) adicionar(rg, grupo.id);
        }
      }
    }
    if (!lista && !digitados.length) {
      toast.error("Digite ou cole os RGs no campo do painel Anexar certificados no SEI.");
      return;
    }
    if (problemasCertificados.length) {
      toast.error("Corrija os arquivos duplicados ou inválidos antes de anexar.");
      return;
    }
    if (!alvos.length) {
      toast.error(lista ? "Após recarregar a página, carregue novamente os PDFs nos grupos para continuar." : "Carregue ao menos um PDF correspondente aos RGs digitados.");
      return;
    }
    if (!alvos.some((linha) => certificados[linha.grupo][linha.rg])) {
      toast.error("Após recarregar a página, carregue novamente os PDFs nos grupos para continuar.");
      return;
    }
    if (versaoInstalada !== EXTENSAO_VERSAO) {
      toast.error(`Atualize a extensão para a versão ${EXTENSAO_VERSAO} antes de anexar por grupo.`);
      return;
    }
    const semPdf = digitados.filter((rg) => !alvos.some((item) => item.rg === rg));
    if (!lista && semPdf.length) toast.warning(`${semPdf.length} RG(s) sem PDF nos grupos não serão processados.`);
    if (!lista && !window.confirm(`Anexar ${alvos.length} certificado(s) no SEI? O processo será reaberto se estiver concluído.`)) return;

    liberarParada();
    setAnexandoCertificados(true);
    const resultados = lista ? [...resultadosCertificados] : [];
    setResultadosCertificados([...resultados]);
    iniciarSessao("certificados", alvos.map((linha) => linha.id), !!lista);
    const registrarResultado = (resultado: ResultadoCertificado) => {
      const indice = resultados.findIndex((item) => (item.id ?? item.rg) === (resultado.id ?? resultado.rg));
      if (indice >= 0) resultados[indice] = resultado;
      else resultados.push(resultado);
      setResultadosCertificados([...resultados]);
    };

    try {
      for (let i = 0; i < alvos.length; i += 1) {
        if (parar.current) break;
        const linha = alvos[i];
        if (!linha) continue;
        const { rg, grupo } = linha;
        const nomeGrupo = grupoCertificadoSei(grupo)?.titulo ?? "Certificado";
        const arquivo = certificados[grupo][rg];
        if (!arquivo) {
          registrarResultado({ id: linha.id, rg, grupo, autorizacao: linha.autorizacao, arquivo: "", ok: false, detalhe: `PDF de ${nomeGrupo} não carregado para este RG.` });
          atualizarMonitor(linha.id, "Erro");
          continue;
        }
        atualizarMonitor(linha.id, "Executando");
        setProgressoConsulta(`${nomeGrupo} — RG ${rg} (${i + 1} de ${alvos.length})...`);
        let autorizacaoAtual = "";
        try {
          if (autorizacaoArmaSei) {
            setProgressoConsulta(`Consultando o RG ${rg} no SisMatBel e copiando a autorização da arma...`);
            const fichaAtual = await rodar({ rg, arma: null, municao: null, colete: null, detalhes: true });
            autorizacaoAtual = autorizacaoDaArma(fichaAtual.ficha);
            if (!autorizacaoAtual) throw new Error("O SisMatBel não mostrou autorização na aba Armas deste RG.");
          } else {
            autorizacaoAtual = autorizacaoDoCertificado(linha.autorizacao || autorizacoesPorRg[rg] || "");
            if (!autorizacaoAtual) {
              setProgressoConsulta(`Copiando a autorização do RG ${rg} no SisMatBel...`);
              const fichaAtual = await rodar({ rg, arma: null, municao: null, colete: null, detalhes: true });
              autorizacaoAtual = autorizacaoDoCertificado("", fichaAtual.ficha);
            }
          }
          if (!autorizacaoAtual) throw new Error("Nenhuma autorização encontrada na planilha ou na ficha do SisMatBel.");
          setProgressoConsulta(`Anexando ${arquivo.name} como ${nomeBaseCertificadoSei(rg, grupo)} no processo da autorização ${autorizacaoAtual}...`);
          const base64 = await certificadoEmBase64(arquivo);
          const resposta = await enviar({
            type: "SEI_ANEXAR_CERTIFICADO",
            payload: { rg, grupo, autorizacao: autorizacaoAtual, base64, concluir: concluirProcessoSei },
          });
          if (resposta.jaIncluido) throw new Error(`A extensão antiga não enviou este PDF. Atualize para a versão ${EXTENSAO_VERSAO} e tente novamente.`);
          const nomeBase = nomeBaseCertificadoSei(rg, grupo);
          if (resposta.grupo !== grupo || !resposta.nomeArvore?.startsWith(nomeBase)) {
            throw new Error("A extensão não confirmou o grupo e o Nome na Árvore esperados. Recarregue a extensão e confira o processo antes de tentar novamente.");
          }
          const nomeArvore = resposta.nomeArvore;
          const detalhe = `Anexo ${resposta.nomeArquivo || `${nomeArvore}.pdf`} salvo e confirmado no processo ${resposta.processo ?? "localizado"}.`
            + (concluirProcessoSei ? (resposta.concluido ? " Processo concluído." : ` Processo NÃO foi concluído; conclua manualmente.${resposta.motivoConclusao ? ` Motivo: ${resposta.motivoConclusao}` : ""}`) : "");
          registrarResultado({ id: linha.id, rg, grupo, autorizacao: autorizacaoAtual, arquivo: arquivo.name, nomeArvore, ok: true, detalhe });
          marcarFeito(linha.id);
          atualizarMonitor(linha.id, "Concluído");
        } catch (error) {
          const motivo = error instanceof Error ? error.message : "Falha ao anexar o certificado.";
          registrarResultado({ id: linha.id, rg, grupo, autorizacao: autorizacaoAtual, arquivo: arquivo.name, ok: false, detalhe: motivo });
          atualizarMonitor(linha.id, "Erro");
          toast.error(`${nomeGrupo} — RG ${rg}: ${motivo}`);
        }
      }
    } finally {
      finalizarSessao();
      const daExecucao = alvos.map((linha) => resultados.find((item) => (item.id ?? item.rg) === linha.id)).filter((item): item is ResultadoCertificado => Boolean(item));
      const ok = daExecucao.filter((item) => item.ok).length;
      void gravarHistorico(
        "execucao",
        NOMES_SESSAO.certificados,
        `${ok} de ${alvos.length} certificado(s) anexado(s).`,
        daExecucao.map((item) => ({
          id: item.id ?? item.rg,
          rg: item.rg,
          ok: item.ok,
          status: item.ok ? "Completo" as const : "Erro" as const,
          detalhe: `${grupoCertificadoSei(item.grupo ?? "")?.titulo ?? "Certificado"} — Autorização ${item.autorizacao || "não encontrada"} — ${item.detalhe}`,
        })),
      );
      if (parar.current) liberarParada();
      setProgressoConsulta(`Certificados finalizados — ${ok} de ${alvos.length} anexado(s).`);
      setAnexandoCertificados(false);
      if (ok) toast.success(`${ok} certificado(s) processado(s) no SEI.`);
    }
  }

  function carregarArquivosDespachoAnexo(event: ChangeEvent<HTMLInputElement>) {
    const arquivos = [...(event.target.files ?? [])];
    event.target.value = "";
    if (!arquivos.length) return;
    const indice = indexarNomesCertificados(arquivos.map((arquivo) => arquivo.name));
    const grandes = arquivos.filter((arquivo) => arquivo.size > 20 * 1024 * 1024).map((arquivo) => `${arquivo.name} (maior que 20 MB)`);
    const vazios = arquivos.filter((arquivo) => arquivo.size === 0).map((arquivo) => `${arquivo.name} (arquivo vazio)`);
    setProblemasDespachoAnexo([
      ...indice.invalidos.map((nome) => `${nome}: o nome deve conter um único RG e terminar em .pdf`),
      ...indice.duplicados.map((nome) => `${nome}: RG repetido; remova o arquivo duplicado`),
      ...grandes,
      ...vazios,
    ]);
    const selecionados: Record<string, File> = {};
    for (const arquivo of arquivos) {
      const rg = rgDoNomeCertificado(arquivo.name);
      if (!rg || indice.porRg.get(rg) !== arquivo.name || arquivo.size === 0 || arquivo.size > 20 * 1024 * 1024) continue;
      selecionados[rg] = arquivo;
    }
    setArquivosDespachoAnexo(selecionados);
    const total = Object.keys(selecionados).length;
    if (total) toast.success(`${total} anexo(s) PDF associado(s) pelo RG.`);
    else toast.error("Nenhum PDF válido. Use nomes como 101540.pdf.");
  }

  /** Fluxo independente duplicado de Certificados SEI para Despacho com anexo. */
  async function executarDespachoComAnexo(lista?: string[]) {
    const digitados = [...new Set(rgsDespachoAnexo.match(/\d[\d.]{3,7}\d/g)?.map((v) => v.replace(/\D/g, "")).filter((v) => v.length >= 5 && v.length <= 6) ?? [])];
    const rgsAlvo = lista ?? digitados;
    const alvos = rgsAlvo.map((rg) => {
      const daPlanilha = fila.find((linha) => linha.rg.replace(/\D/g, "") === rg);
      return { rg, autorizacao: daPlanilha?.autorizacao ?? "" };
    });
    if (!alvos.length) {
      toast.error("Digite ou cole os RGs no campo do painel Despacho com anexo.");
      return;
    }
    if (problemasDespachoAnexo.length) {
      toast.error("Corrija os arquivos duplicados ou inválidos antes de executar.");
      return;
    }
    const comPdf = alvos.filter((linha) => arquivosDespachoAnexo[linha.rg.replace(/\D/g, "")]);
    if (!comPdf.length) {
      toast.error(lista ? "Após recarregar a página, carregue novamente os PDFs para continuar." : "Carregue os PDFs nomeados com os RGs dos policiais selecionados.");
      return;
    }
    if (!lista && !window.confirm(`Executar Despacho com anexo no SEI para ${comPdf.length} policial(is)? O processo será reaberto se estiver concluído.`)) return;

    liberarParada();
    setExecutandoDespachoAnexo(true);
    const resultados = lista ? [...resultadosDespachoAnexo] : [];
    setResultadosDespachoAnexo([...resultados]);
    iniciarSessao("despachoAnexo", alvos.map((linha) => linha.rg.replace(/\D/g, "")), !!lista);
    const registrarResultado = (resultado: ResultadoCertificado) => {
      const indice = resultados.findIndex((item) => item.rg === resultado.rg);
      if (indice >= 0) resultados[indice] = resultado;
      else resultados.push(resultado);
      setResultadosDespachoAnexo([...resultados]);
    };

    try {
      for (let i = 0; i < alvos.length; i += 1) {
        if (parar.current) break;
        const linha = alvos[i];
        if (!linha) continue;
        const rg = linha.rg.replace(/\D/g, "");
        const arquivo = arquivosDespachoAnexo[rg];
        if (!arquivo) {
          registrarResultado({ rg, autorizacao: "", arquivo: "", ok: false, detalhe: "PDF correspondente ao RG não carregado." });
          atualizarMonitor(rg, "Erro");
          continue;
        }
        atualizarMonitor(rg, "Executando");
        setProgressoConsulta(`Despacho com anexo do RG ${rg} (${i + 1} de ${alvos.length})...`);
        let autorizacaoAtual = "";
        try {
          if (autorizacaoArmaDespachoAnexo) {
            setProgressoConsulta(`Consultando o RG ${rg} no SisMatBel e copiando a autorização da arma...`);
            const fichaAtual = await rodar({ rg, arma: null, municao: null, colete: null, detalhes: true });
            autorizacaoAtual = autorizacaoDaArma(fichaAtual.ficha);
            if (!autorizacaoAtual) throw new Error("O SisMatBel não mostrou autorização na aba Armas deste RG.");
          } else {
            autorizacaoAtual = autorizacaoDoCertificado(linha.autorizacao || autorizacoesPorRg[rg] || "");
            if (!autorizacaoAtual) {
              setProgressoConsulta(`Copiando a autorização do RG ${rg} no SisMatBel...`);
              const fichaAtual = await rodar({ rg, arma: null, municao: null, colete: null, detalhes: true });
              autorizacaoAtual = autorizacaoDoCertificado("", fichaAtual.ficha);
            }
          }
          if (!autorizacaoAtual) throw new Error("Nenhuma autorização encontrada na planilha ou na ficha do SisMatBel.");
          setProgressoConsulta(`Executando Despacho com anexo (${arquivo.name}) na autorização ${autorizacaoAtual}...`);
          const base64 = await certificadoEmBase64(arquivo);
          const resposta = await enviar({
            type: "SEI_DESPACHO_COM_ANEXO",
            payload: { rg, autorizacao: autorizacaoAtual, base64 },
          });
          const detalhe = (resposta.jaIncluido
            ? `O Anexo ${rg}.pdf já existia no processo ${resposta.processo ?? "localizado"}; nada foi duplicado.`
            : `Anexo ${rg}.pdf salvo e confirmado no processo ${resposta.processo ?? "localizado"}.`)
            + (resposta.despachoJaExistia
              ? " Já havia um Despacho depois desse Anexo; não criei outro."
              : resposta.editorAberto
                ? ` Despacho criado pelo modelo ${resposta.modelo ?? ""} e aberto para edição.`
                : " Despacho criado, mas a tela de edição não abriu; abra o Despacho pela árvore (confira se o Chrome bloqueou a janela).");
          registrarResultado({ rg, autorizacao: autorizacaoAtual, arquivo: arquivo.name, ok: true, detalhe });
          marcarFeito(rg);
          atualizarMonitor(rg, "Concluído");
        } catch (error) {
          const motivo = error instanceof Error ? error.message : "Falha ao executar Despacho com anexo.";
          registrarResultado({ rg, autorizacao: autorizacaoAtual, arquivo: arquivo.name, ok: false, detalhe: motivo });
          atualizarMonitor(rg, "Erro");
          toast.error(`RG ${rg}: ${motivo}`);
        }
      }
    } finally {
      finalizarSessao();
      const daExecucao = alvos.map((linha) => resultados.find((item) => item.rg === linha.rg.replace(/\D/g, ""))).filter((item): item is ResultadoCertificado => Boolean(item));
      const ok = daExecucao.filter((item) => item.ok).length;
      void gravarHistorico(
        "execucao",
        NOMES_SESSAO.despachoAnexo,
        `${ok} de ${alvos.length} registro(s) processado(s) em Despacho com anexo.`,
        daExecucao.map((item) => ({ id: item.rg, rg: item.rg, ok: item.ok, status: item.ok ? "Completo" as const : "Erro" as const, detalhe: `Autorização ${item.autorizacao || "não encontrada"} — ${item.detalhe}` })),
      );
      if (parar.current) liberarParada();
      setProgressoConsulta(`Despacho com anexo finalizado — ${ok} de ${alvos.length} concluído(s).`);
      setExecutandoDespachoAnexo(false);
      if (ok) toast.success(`${ok} registro(s) processado(s) em Despacho com anexo.`);
    }
  }

  function baixarConsulta() {
    const nomeArquivo = dataDia ? `acautelados-${dataDia}.csv` : "consulta-sismatbel.csv";
    salvarCsv(tabelaConsulta(linhasConsulta), nomeArquivo, true);
    return nomeArquivo;
  }

  function tabelaConsulta(itens: typeof linhasConsulta): (string | number)[][] {
    const cabecalho = [
      "Ordem", "Situacao da cautela", "Carteirinha (RG)", "Graduacao", "Nome", "Emissao",
      "N Cautela (arma)", "Autorizacao", "Especie", "Modelo", "Marca", "N Serie", "Calibre (arma)",
      "Municoes Qtd", "Lote", "Calibre (municao)",
      "Colete", "N Cautela (colete)", "Autorizacao (colete)", "Emissao (colete)",
    ];
    const linhas = itens.map((item) => [
      item.ordem, item.situacaoTexto, item.rg, modoSdPm ? item.gh.replace(/\bAL(?:UNO)?\.?\s*(?:-\s*)?CFP\b/gi, "SD PM") : item.gh, item.nome, item.dataArma || item.dataColete,
      item.cautelaArma, item.autorizacaoArma || item.autorizacaoColete, item.especieArma, item.modeloArma, item.marcaArma, item.arma, item.calibreArma,
      item.quantidadeMunicao, item.loteMunicao, item.calibreMunicao,
      item.colete, item.cautelaColete, item.autorizacaoColete, item.dataColete,
    ]);
    return [cabecalho, ...linhas];
  }

  const selecionadasFila = fila.filter((linha) => linha.selecionada).length;

  const todasConsulta = (() => {
    const porRg = new Map(fichas.map((f) => [f.rg.replace(/\D/g, ""), f]));
    const ordem = [...rgsConsultados.map((r) => r.replace(/\D/g, "")), ...[...porRg.keys()].filter((r) => !rgsConsultados.some((x) => x.replace(/\D/g, "") === r))];
    return [...new Set(ordem)].map((rg, i) => {
      const ficha = porRg.get(rg);
      const base = ficha ? linhaDaFicha(ficha) : { ...linhaDaFicha({ rg, nome: "", gh: "" } as Ficha) };
      const c = classificarCautela(ficha ? base : null);
      const texto = !ficha && falhasConsulta[rg] ? `${c.texto} (${falhasConsulta[rg]})` : c.texto;
      return { ...base, rg, ordem: i + 1, situacao: c.situacao, situacaoTexto: texto };
    });
  })();
  const contagemConsulta = todasConsulta.reduce((acc, l) => ({ ...acc, [l.situacao]: (acc[l.situacao] ?? 0) + 1 }), {} as Record<string, number>);

  async function enviarObicesParaCadastro() {
    const { data: u } = await supabase.auth.getUser();
    const { data: ok } = u.user ? await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" }) : { data: false };
    if (!ok) { toast.error("Somente o administrador pode liberar os óbices para cadastro."); return; }
    if (!fila.length) { toast.error("Carregue antes a planilha em Lista em Excel para ter os dados (arma, lote, colete, autorização)."); return; }
    const total = (contagemConsulta["Parcial"] ?? 0) + (contagemConsulta["Sem cautela"] ?? 0);
    if (!window.confirm(`Autorizar o cadastro dos ${total} RG(s) com cautela Parcial ou Sem cautela? O material já cadastrado será pulado.`)) return;
    const r = carregarObices(fila, todasConsulta);
    setFila(r.fila.map((l) => (l.selecionada ? { ...l, situacao: "aguardando", detalhe: "Óbice liberado pelo admin" } : l)));
    setItens({ arma: true, municao: true, colete: true });
    toast.success(`${r.marcados.length} militar(es) marcados no cadastro. Clique em Cadastrar na Lista em Excel.`);
    if (r.foraDaPlanilha.length) toast.warning(`Fora da planilha (não marcados): ${r.foraDaPlanilha.join(", ")}`);
  }
  const linhasConsulta = todasConsulta.filter((item) => {
    if (filtroSituacao2 !== "Todos" && item.situacao !== filtroSituacao2) return false;
    if (filtroRg && !item.rg.includes(filtroRg.replace(/\D/g, ""))) return false;
    if (item.situacao !== "Completa") return true;
    if (filtroGh && !semAcento(item.gh).includes(semAcento(filtroGh))) return false;
    const datas = [dataIso(item.dataArma), dataIso(item.dataColete)].filter(Boolean);
    if (filtroDe && !datas.some((iso) => iso >= filtroDe)) return false;
    if (filtroAte && !datas.some((iso) => iso <= filtroAte)) return false;
    return true;
  });

  const filaFiltrada = fila
    .map((linha, indice) => ({ linha, indice }))
    .filter(({ linha }) => semAcento(Object.values(linha).join(" ")).includes(semAcento(buscaFila)));
  const processosFiltrados = processosSei.filter((item) =>
    semAcento(`${item.sequencia} ${item.numero} ${item.anotacao ?? ""}`).includes(semAcento(buscaProcessos)),
  );
  const linhasRelatorio = linhasRelatorioSei(resultadosSei, processosSei, conferenciaSei);
  const linhasVisiveis = linhasRelatorio.filter((item) =>
    (filtroSituacao === "Todos" || item.situacao === filtroSituacao) &&
    semAcento(`${item.posicao} ${item.processo} ${item.numero} ${item.rg} ${item.erro} ${item.anotacao ?? ""}`).includes(semAcento(buscaResultados)),
  );
  const resultadosFiltrados = resultadosSei.filter((item) =>
    semAcento(`${item.processo} ${item.numero} ${item.rg} ${item.erro} ${item.anotacao ?? ""}`).includes(semAcento(buscaResultados)),
  );



  return (
    <AppShell titulo="Automação Oficial" subtitulo="Arma, munição e colete">
      {automacaoAtiva && (
        <Button
          variant="destructive"
          onClick={pararAutomacao}
          disabled={parando}
          className="fixed bottom-6 right-6 z-50 gap-2 shadow-lg"
        >
          <CircleStop className="size-4" />
          {parando ? "Parando..." : "Parar automação"}
        </Button>
      )}
      {sessao && !automacaoAtiva && pendentesSessao.length > 0 && (
        <Alert className="mb-6 border-warning">
          <CircleAlert className="size-4" />
          <AlertTitle>Automação interrompida: {NOMES_SESSAO[sessao.tipo]}</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Feito: {sessao.feitos.length} de {sessao.alvos.length} — faltam {pendentesSessao.length}. Última atividade em{" "}
              {new Date(sessao.atualizado).toLocaleString("pt-BR")}.
            </p>
            {sessao.feitos.length > 0 && (
              <p className="max-h-24 overflow-y-auto text-xs text-muted-foreground">Concluídos: {sessao.feitos.join(", ")}</p>
            )}
            <p className="max-h-24 overflow-y-auto text-xs">Pendentes: {pendentesSessao.join(", ")}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={continuarSessao} disabled={conectada !== true}>Continuar de onde parou</Button>
              <Button size="sm" variant="outline" onClick={() => gravarSessao(null)}>Descartar</Button>
              {conectada !== true && (
                <Button size="sm" variant="outline" onClick={() => void testarConexao()}>Verificar conexão</Button>
              )}
            </div>
          </AlertDescription>
        </Alert>
      )}
      <div className="sticky top-0 z-30 -mx-2 mb-6 bg-background/85 px-2 py-2 backdrop-blur-md">
        <div role="tablist" aria-label="Ferramentas da automação" className="flex gap-1 overflow-x-auto rounded-xl bg-secondary p-1">
          {ABAS.map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              onClick={() => setAba(id)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors ${aba === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {rotulo}
              {id === "extensao" && (
                <span aria-hidden className={`size-2 rounded-full ${versaoDesatualizada || conectada === false ? "bg-destructive" : conectada ? "bg-success" : "bg-muted-foreground"}`} />
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-6">

        <details open hidden={aba !== "cadastro"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="size-5 text-success" />
              <div>
                <h2 className="font-display text-2xl">Lista em Excel</h2>
                <p className="text-sm text-muted-foreground">Importação, seleção e cadastro dos policiais.</p>
              </div>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <section className="space-y-5 border-t border-border p-6">
          <div className="rounded-md border border-border p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">Conferir autorizações (bloco interno × ordem da planilha)</p>
                <p className="text-sm text-muted-foreground">Autorização repetida, ausente ou diferente da planilha bloqueia o cadastro daquela ordem no SisMatBel.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => varrerAutorizacoes(true)} disabled={varrendo || !fila.length}>
                  {varrendo ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Varrer bloco interno
                </Button>
                <Button type="button" variant="outline" onClick={() => varrerAutorizacoes(false)} disabled={varrendo || !fila.length}>Usar registros da automação</Button>
                {conferencia.length > 0 && <Button type="button" variant="ghost" onClick={exportarConferencia}><Download className="size-4" /> Exportar</Button>}
              </div>
            </div>
            {conferencia.length > 0 && (
              <>
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <span>Válidas: <b>{conferencia.filter((r) => r.situacao === "valida").length}</b></span>
                  <span className="text-destructive">Repetidas: <b>{conferencia.filter((r) => r.situacao === "repetida").length}</b></span>
                  <span>Divergentes: <b>{conferencia.filter((r) => r.situacao === "divergente").length}</b></span>
                  <span>Sem autorização / fora do bloco: <b>{conferencia.filter((r) => r.situacao === "sem_autorizacao" || r.situacao === "fora_do_bloco").length}</b></span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setFiltroConf(filtroConf === "todas" ? "problemas" : "todas")}>
                    {filtroConf === "todas" ? "Só problemas" : "Mostrar todas"}
                  </Button>
                </div>
                <div className="max-h-72 overflow-auto rounded border border-border">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-card"><tr className="text-left"><th className="p-2">Ordem</th><th className="p-2">SEI</th><th className="p-2">Nome</th><th className="p-2">Planilha</th><th className="p-2">Bloco</th><th className="p-2">Motivo</th></tr></thead>
                    <tbody>
                      {conferencia.filter((r) => filtroConf === "todas" || r.situacao !== "valida").map((r) => (
                        <tr key={r.ordem} className={r.situacao === "valida" ? "" : "text-destructive"}>
                          <td className="p-2">{r.ordem}</td><td className="p-2">{r.sei}</td><td className="p-2">{r.nome}</td>
                          <td className="p-2">{r.autorizacao}</td><td className="p-2">{r.autorizacaoBloco}</td><td className="p-2">{r.motivo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              Cadastro direto no SisMatBel pela planilha, sem depender do bloco do SEI: cada militar usa a arma, os carregadores, o lote, a quantidade (máx. 50), o colete e a autorização da própria linha. Os campos padrão só preenchem células vazias. Selecione por faixa (da ordem X até Y) ou por blocos.
            </p>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex">
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={importarPlanilha} disabled={executando} />
                <span className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-4 py-2 text-sm">
                  <FileSpreadsheet className="size-4" /> Carregar planilha
                </span>
              </label>
              <Button
                variant="outline"
                onClick={consultarFichas}
                disabled={executando || consultando || conectada !== true || selecionadasFila === 0}
                className="gap-2"
              >
                {consultando ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Consultar fichas
              </Button>
              <Button onClick={() => processarFila()} disabled={executando || consultando || conectada !== true || selecionadasFila === 0} className="gap-2">
                {executando ? <LoaderCircle className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
                Cadastrar {selecionadasFila > 0 ? `${selecionadasFila} militar(es)` : "lista"}
              </Button>
            </div>
          </div>
          {pendencias.length > 0 && (
            <div className="mt-4 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <strong>Não cadastrados ({pendencias.length})</strong>
                <Button size="sm" variant="outline" onClick={() => imprimirPendencias(pendencias)}>Imprimir relatório</Button>
              </div>
              <ol className="max-h-60 list-decimal space-y-1 overflow-y-auto pl-5">
                {pendencias.map((p) => (
                  <li key={p.rg}><span className="font-mono">RG {p.rg}</span> — {p.motivos.join(" | ")}</li>
                ))}
              </ol>
            </div>
          )}

          {fila.length > 0 && (
            <div className="rounded-md border border-border p-4">
              <p className="mb-3 font-display">O que cadastrar</p>
              <div className="flex flex-wrap gap-6">
                {([["arma", "Arma"], ["municao", "Munição"], ["colete", "Colete"]] as const).map(([chave, nome]) => (
                  <label key={chave} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={itens[chave]}
                      onCheckedChange={(valor) => setItens((atual) => ({ ...atual, [chave]: Boolean(valor) }))}
                    />
                    {nome}
                  </label>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Antes de salvar, a ficha de cada policial é conferida: o material já cadastrado é pulado automaticamente.
              </p>
            </div>
          )}

          {fila.length > 0 && (
            <div className="flex flex-wrap items-end gap-3 rounded-md border border-border p-4">
              <Campo label="Policiais por bloco">
                <Input inputMode="numeric" className="w-28" value={tamanhoLote} onChange={(e) => setTamanhoLote(e.target.value)} />
              </Campo>
              <Campo label="Bloco">
                <Input
                  inputMode="numeric"
                  className="w-24"
                  value={String(blocoAtual)}
                  onChange={(e) => setBlocoAtual(Math.max(1, Number(e.target.value) || 1))}
                />
              </Campo>
              <Button type="button" variant="secondary" onClick={() => selecionarBloco(blocoAtual)}>
                Selecionar bloco
              </Button>
              <Button type="button" variant="ghost" onClick={() => selecionarBloco(blocoAtual + 1)}>
                Próximo bloco
              </Button>
              <span className="mx-2 h-8 w-px bg-border" />
              <Campo label="Da ordem">
                <Input inputMode="numeric" className="w-24" value={faixaFilaDe} onChange={(e) => setFaixaFilaDe(e.target.value)} placeholder="1" />
              </Campo>
              <Campo label="Até a ordem">
                <Input inputMode="numeric" className="w-24" value={faixaFilaAte} onChange={(e) => setFaixaFilaAte(e.target.value)} placeholder={String(fila.length)} />
              </Campo>
              <Button type="button" variant="secondary" onClick={selecionarFaixaFila}>
                Selecionar faixa
              </Button>
              <p className="text-sm text-muted-foreground">
                {selecionadasFila} selecionado(s) — total de munição: {fila.filter((l) => l.selecionada).reduce((s, l) => s + Math.min(50, comPadroes(l).quantidade || 0), 0)}
              </p>
            </div>
          )}

          {fila.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              <Campo label="Lote da munição (padrão)">
                <Input value={lotePadrao} onChange={(e) => setLotePadrao(e.target.value)} placeholder="ENE94" />
              </Campo>
              <Campo label="Quantidade de munição (padrão)">
                <Input inputMode="numeric" value={quantidadePadrao} onChange={(e) => setQuantidadePadrao(e.target.value)} />
              </Campo>
              <Campo label="Nº do colete (padrão)">
                <Input value={coletePadrao} onChange={(e) => setColetePadrao(e.target.value)} placeholder="OC00518570435" />
              </Campo>
            </div>
          )}

          {fila.length > 0 && (
            <div className="rounded-md border border-border p-4">
              <Campo label="Lista de coletes (um número por linha)">
                <textarea
                  value={listaColetes}
                  onChange={(e) => setListaColetes(e.target.value)}
                  rows={4}
                  placeholder={"OC00518570435\n451.925\n..."}
                  className="w-full rounded-md border border-border bg-background p-3 text-sm"
                />
              </Campo>
              <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={aplicarListaColetes}>
                Atrelar coletes aos selecionados
              </Button>
            </div>
          )}



          {fila.length > 0 && (
            <div className="space-y-3">
              <Campo label="Pesquisar na lista de policiais">
                <div className="relative max-w-md">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={buscaFila} onChange={(e) => setBuscaFila(e.target.value)} placeholder="RG, arma, lote, colete ou situação" className="pl-9" />
                </div>
              </Campo>
              <div className="max-h-96 overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left font-display">
                  <tr>
                    <th className="px-3 py-2">Ordem</th>
                    <th className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        checked={fila.length > 0 && fila.every((linha) => linha.selecionada)}
                        onChange={alternarTodasLinhas}
                        disabled={executando}
                      />
                    </th>
                    <th className="px-3 py-2">SEI</th>
                    <th className="px-3 py-2">Nome</th>
                    <th className="px-3 py-2">RG</th>
                    <th className="px-3 py-2">Armas</th>
                    <th className="px-3 py-2">Carregadores</th>
                    <th className="px-3 py-2">Lote</th>
                    <th className="px-3 py-2">Qtd</th>
                    <th className="px-3 py-2">Colete</th>
                    <th className="px-3 py-2">Autorização</th>
                    <th className="px-3 py-2">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {filaFiltrada.map(({ linha, indice }) => (
                    <tr key={`${linha.rg}-${indice}`} className="border-t border-border">
                      <td className="px-3 py-2 text-muted-foreground">{indice + 1}</td>
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar RG ${linha.rg}`}
                          checked={linha.selecionada}
                          onChange={() => alternarLinha(indice)}
                          disabled={executando}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{linha.sei}</td>
                      <td className="px-3 py-2">{linha.nome}</td>
                      <td className="px-3 py-2">{linha.rg}</td>
                      <td className="px-3 py-2">{linha.arma}</td>
                      <td className="px-3 py-2">{linha.carregadores}</td>
                      <td className="px-3 py-2">{linha.lote}</td>
                      <td className="px-3 py-2">{linha.quantidade}</td>
                      <td className="px-3 py-2">{linha.colete}</td>
                      <td className="px-3 py-2">
                        {linha.autorizacao || autorizacoesPorRg[linha.rg.replace(/\D/g, "")] || (
                          <span className="text-xs text-warning">sem autorização</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className={
                          linha.situacao === "concluido" ? "text-success"
                            : linha.situacao === "erro" ? "text-destructive"
                            : linha.situacao === "executando" ? "text-warning"
                            : "text-muted-foreground"
                        }>
                          {linha.detalhe || linha.situacao}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              <p className="text-xs text-muted-foreground">{filaFiltrada.length} de {fila.length} policiais exibidos</p>
            </div>
          )}
          </section>
        </details>

        <details open hidden={aba !== "consulta"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="font-display text-2xl">Consulta de materiais por RG</h2>
              <p className="text-sm text-muted-foreground">Relatório de arma, munição e colete por policial.</p>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <section className="space-y-5 border-t border-border p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-3xl text-sm text-muted-foreground">
              Abre a ficha de cada RG no SisMatBel e traz arma, munição e colete com numeração, lote, calibre,
              quantidade, autorização, data e número da cautela.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => consultarMateriais()} disabled={consultandoMateriais || conectada !== true} className="gap-2">
                {consultandoMateriais ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Consultar materiais
              </Button>
              <Button variant="secondary" onClick={() => imprimirCarteirinhas()} disabled={imprimindoCarteirinhas || consultandoMateriais || conectada !== true} className="gap-2">
                {imprimindoCarteirinhas ? <LoaderCircle className="size-4 animate-spin" /> : <Printer className="size-4" />}
                Imprimir carteirinhas (2 vias)
              </Button>
              <Button variant="secondary" onClick={() => acautelarColetes()} disabled={acautelandoColete || imprimindoCarteirinhas || consultandoMateriais || conectada !== true} className="gap-2">
                {acautelandoColete ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {desligarImpressaoColete ? "Acautelar colete (sem impressão)" : "Acautelar colete + carteirinha (3 vias)"}
              </Button>
              <label className="flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm">
                <Switch checked={desligarImpressaoColete} onCheckedChange={setDesligarImpressaoColete} disabled={acautelandoColete} aria-label="Desligar impressão do colete" />
                Desligar impressão {desligarImpressaoColete ? "(ligado)" : "(desligado)"}
              </label>
              <label className="flex items-center gap-2 rounded-md border border-border px-3 text-sm">
                <Switch checked={modoSdPm} onCheckedChange={alterarModoSdPm} />
                Modo SD PM {modoSdPm ? "(ligado: AL CFP → SD PM)" : "(desligado)"}
              </label>
              <Button variant="outline" onClick={baixarConsulta} disabled={linhasConsulta.length === 0} className="gap-2">
                <Download className="size-4" /> Baixar planilha
              </Button>
            </div>
          </div>

          <div className="mb-4 rounded-md border border-border p-4">
            <p className="font-display">Acautelados do dia no SisMatBel</p>
            <p className="mb-3 text-sm text-muted-foreground">Informe a data e clique em Buscar relatórios: a extensão baixa Armas, Munições e Coletes Acauteladas em XLS do menu Relatórios (deixe o SisMatBel aberto e logado). Em seguida consulta cada RG do dia e baixa automaticamente o relatório com Carteirinha, Graduação, Nome, Emissão, Nº Cautela, Autorização, Espécie, Modelo, Marca, Nº Série, Munições Qtd, Lote, Calibre e Colete.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Input type="date" value={dataDia} onChange={(e) => setDataDia(e.target.value)} className="w-44" aria-label="Data de acautelamento" />
              <Button onClick={baixarRelatoriosDoDia} disabled={baixandoRelatorios} className="gap-2">
                <Download className="size-4" /> {baixandoRelatorios ? "Baixando do SisMatBel..." : "Buscar relatórios no SisMatBel"}
              </Button>
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <Upload className="size-4" /> Ou carregar arquivos baixados
                <input type="file" multiple accept=".xls,.xlsx,.csv" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void carregarAcauteladosDoDia(f); }} />
              </label>
              <Button variant={relatorioDia ? "default" : "outline"} onClick={() => { if (relatorioDia) { salvarCsv(relatorioDia.tabela, relatorioDia.nome, true); } }} disabled={!relatorioDia} className="gap-2">
                <Download className="size-4" /> Baixar relatório do dia
              </Button>
            </div>
            {etapaDia && (
              <p role="status" className={`mt-3 rounded-md border p-3 text-sm ${etapaDia.tipo === "erro" ? "border-destructive text-destructive" : etapaDia.tipo === "ok" ? "border-primary text-foreground" : "border-border text-muted-foreground"}`}>
                {baixandoRelatorios || (consultandoMateriais && etapaDia.tipo === "info") ? <LoaderCircle className="mr-2 inline size-4 animate-spin" /> : null}
                {etapaDia.texto}
                {consultandoMateriais && progressoConsulta ? ` — ${progressoConsulta}` : ""}
              </p>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Campo label="RGs para consultar (um por linha) — vazio usa os selecionados da planilha">
              <textarea
                value={rgsConsulta}
                onChange={(e) => setRgsConsulta(e.target.value)}
                rows={4}
                placeholder={"113049\n112985"}
                className="w-full rounded-md border border-border bg-background p-3 text-sm"
              />
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <Upload className="size-4" />
                <span className="underline">Carregar planilha de RGs (Excel ou CSV)</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={async (e) => {
                    const arquivo = e.target.files?.[0];
                    e.target.value = "";
                    if (!arquivo) return;
                    try {
                      const XLSX = await import("xlsx");
                      const wb = XLSX.read(await arquivo.arrayBuffer());
                      const linhas = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, defval: "" });
                      const cab = (linhas[0] ?? []).map((c) => String(c).toLowerCase());
                      let col = cab.findIndex((c) => /\brg\b/.test(c));
                      const inicio = col >= 0 ? 1 : 0;
                      if (col < 0) col = 0;
                      const rgs = Array.from(new Set(linhas.slice(inicio)
                        .map((l) => String(l[col] ?? "").replace(/\.0$/, "").replace(/\D/g, ""))
                        .filter((v) => v.length >= 5)));
                      if (!rgs.length) { toast.error("Não encontrei RGs na planilha."); return; }
                      setRgsConsulta(rgs.join("\n"));
                      toast.success(`${rgs.length} RGs carregados. Clique em Consultar materiais.`);
                    } catch {
                      toast.error("Não consegui ler a planilha.");
                    }
                  }}
                />
              </label>
            </Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Filtrar por RG"><Input value={filtroRg} onChange={(e) => setFiltroRg(e.target.value)} placeholder="113" /></Campo>
              <Campo label="Filtrar por GH"><Input value={filtroGh} onChange={(e) => setFiltroGh(e.target.value)} placeholder="AL CFP" /></Campo>
              <Campo label="Data da cautela de"><Input type="date" value={filtroDe} onChange={(e) => setFiltroDe(e.target.value)} /></Campo>
              <Campo label="Data da cautela até"><Input type="date" value={filtroAte} onChange={(e) => setFiltroAte(e.target.value)} /></Campo>
              <Campo label="Situação">
                <select className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={filtroSituacao2} onChange={(e) => setFiltroSituacao2(e.target.value as typeof filtroSituacao2)}>
                  {["Todos", "Completa", "Parcial", "Sem cautela", "Falha"].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </Campo>
            </div>
          </div>

          {progressoConsulta && <p className="text-sm text-muted-foreground">{progressoConsulta}</p>}

          {resultadosCarteirinha.length > 0 && (
            <div className="max-h-56 overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left font-display">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">RG</th>
                    <th className="px-3 py-2">Situação</th>
                    <th className="px-3 py-2">Detalhe</th>
                  </tr>
                </thead>
                <tbody>
                  {resultadosCarteirinha.map((r, i) => (
                    <tr key={`${r.rg}-${i}`} className="border-t border-border">
                      <td className="px-3 py-1.5">{i + 1}</td>
                      <td className="px-3 py-1.5">{r.rg}</td>
                      <td className="px-3 py-1.5">{r.ok ? "Impressa (2 vias)" : "Erro"}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{r.detalhe}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {todasConsulta.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {(["Completa", "Parcial", "Sem cautela", "Falha"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setFiltroSituacao2(filtroSituacao2 === k ? "Todos" : k)} className={`rounded-md border px-3 py-1 ${filtroSituacao2 === k ? "border-primary bg-accent" : "border-border"}`}>
                  {k}: <strong>{contagemConsulta[k] ?? 0}</strong>
                </button>
              ))}
              <span className="px-2 py-1 text-muted-foreground">Total: {todasConsulta.length}</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={!eAdmin || executando || ((contagemConsulta["Parcial"] ?? 0) + (contagemConsulta["Sem cautela"] ?? 0)) === 0}
                title={eAdmin ? "" : "Somente o administrador pode liberar"}
                onClick={enviarObicesParaCadastro}
              >
                Enviar óbices ao cadastro militar (admin)
              </Button>
              {!eAdmin && <span className="px-2 py-1 text-muted-foreground">Requer autorização do administrador.</span>}
            </div>
          )}

          {linhasConsulta.length > 0 && (
            <div className="max-h-[32rem] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left font-display">
                  <tr>
                    <th className="px-3 py-2" rowSpan={2}>Ordem</th>
                    <th className="px-3 py-2" rowSpan={2}>Situação da cautela</th>
                    <th className="px-3 py-2" rowSpan={2}>RG</th>
                    <th className="px-3 py-2" rowSpan={2}>Nome</th>
                    <th className="px-3 py-2" rowSpan={2}>Graduação</th>
                    <th className="px-3 py-2 text-center" colSpan={5}>Arma</th>
                    <th className="px-3 py-2 text-center" colSpan={3}>Munição</th>
                    <th className="px-3 py-2 text-center" colSpan={4}>Colete</th>
                  </tr>
                  <tr>
                    <th className="px-3 py-2">Numeração</th>
                    <th className="px-3 py-2">Calibre</th>
                    <th className="px-3 py-2">Autorização</th>
                    <th className="px-3 py-2">Cautela</th>
                    <th className="px-3 py-2">Data da cautela</th>
                    <th className="px-3 py-2">Lote</th>
                    <th className="px-3 py-2">Calibre</th>
                    <th className="px-3 py-2">Quantidade</th>
                    <th className="px-3 py-2">Numeração</th>
                    <th className="px-3 py-2">Autorização</th>
                    <th className="px-3 py-2">Cautela</th>
                    <th className="px-3 py-2">Data da cautela</th>
                  </tr>
                </thead>
                <tbody>
                  {linhasConsulta.map((item) => (
                    <tr key={item.rg} className={`border-t border-border ${item.situacao === "Completa" ? "" : "bg-destructive/10"}`}>
                      <td className="px-3 py-2 text-muted-foreground">{item.ordem}</td>
                      <td className={`px-3 py-2 font-medium ${item.situacao === "Completa" ? "text-primary" : "text-destructive"}`}>{item.situacaoTexto}</td>
                      <td className="px-3 py-2">{item.rg}</td>
                      <td className="px-3 py-2">{item.nome}</td>
                      <td className="px-3 py-2">{item.gh}</td>
                      <td className="px-3 py-2">{item.arma}</td>
                      <td className="px-3 py-2">{item.calibreArma}</td>
                      <td className="px-3 py-2">{item.autorizacaoArma}</td>
                      <td className="px-3 py-2">{item.cautelaArma}</td>
                      <td className="px-3 py-2">{item.dataArma}</td>
                      <td className="px-3 py-2">{item.loteMunicao}</td>
                      <td className="px-3 py-2">{item.calibreMunicao}</td>
                      <td className="px-3 py-2">{item.quantidadeMunicao}</td>
                      <td className="px-3 py-2">{item.colete}</td>
                      <td className="px-3 py-2">{item.autorizacaoColete}</td>
                      <td className="px-3 py-2">{item.cautelaColete}</td>
                      <td className="px-3 py-2">{item.dataColete}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {todasConsulta.length > 0 && linhasConsulta.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum material encontrado com os filtros informados.</p>
          )}
          </section>
        </details>


        <details open hidden={aba !== "certificados"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="font-display text-2xl">Anexar certificados no SEI</h2>
              <p className="mt-1 text-sm text-muted-foreground">Carregue os PDFs por grupo; cada arquivo é associado pelo RG do nome.</p>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <section className="space-y-5 border-t border-border p-6">
            <div className="space-y-2">
              <Label htmlFor="rgs-certificados-sei">RGs para anexar (um por linha, ou separados por espaço/vírgula)</Label>
              <Textarea id="rgs-certificados-sei" value={rgsCertificados} onChange={(e) => setRgsCertificados(e.target.value)} placeholder={"101540\n113.301\n64651"} className="min-h-24 font-mono text-sm" disabled={anexandoCertificados} />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setRgsCertificados([...new Set(GRUPOS_CERTIFICADOS_SEI.flatMap((grupo) => Object.keys(certificados[grupo.id])))].join("\n"))}
                  disabled={anexandoCertificados || !totalCertificados}
                >
                  Usar RGs de todos os PDFs carregados
                </Button>
                <span>O mesmo RG pode ser usado em mais de um grupo.</span>
              </div>
              <div className="flex flex-col gap-2 pt-1 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={autorizacaoArmaSei} onChange={(e) => setAutorizacaoArmaSei(e.target.checked)} disabled={anexandoCertificados} /> Consultar o RG no SisMatBel e usar a autorização da <strong>arma</strong></label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={concluirProcessoSei} onChange={(e) => setConcluirProcessoSei(e.target.checked)} disabled={anexandoCertificados} /> Concluir o processo depois de confirmar o anexo na árvore</label>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-3">
              {GRUPOS_CERTIFICADOS_SEI.map((grupo) => {
                const arquivos = certificados[grupo.id];
                return (
                  <section key={grupo.id} data-testid={`grupo-certificado-${grupo.id}`} className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/10 p-4">
                    <div>
                      <h3 className="font-display text-lg">{grupo.titulo}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">Nome na Árvore: <strong className="text-foreground">RG {grupo.sufixo}</strong></p>
                    </div>
                    <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-background p-4 text-center text-sm text-muted-foreground">
                      <Upload className="size-5" />
                      <span className="underline">Carregar PDFs de {grupo.titulo.toLowerCase()}</span>
                      <span className="text-xs">Ex.: 101540.pdf — máximo de 20 MB por arquivo.</span>
                      <input aria-label={`Carregar PDFs — ${grupo.titulo}`} type="file" accept=".pdf,application/pdf" multiple className="hidden" onChange={(event) => carregarCertificadosSei(grupo.id, event)} disabled={anexandoCertificados} />
                    </label>
                    <p className="text-xs text-muted-foreground">{Object.keys(arquivos).length} PDF(s) neste grupo</p>
                    {Object.keys(arquivos).length > 0 && (
                      <ul className="max-h-44 space-y-2 overflow-auto">
                        {Object.entries(arquivos).map(([rgCertificado, arquivo]) => (
                          <li key={rgCertificado} className="rounded-md border border-border bg-background p-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground"><span>RG {rgCertificado}</span><span>{arquivo.name}</span></div>
                            <p className="mt-1 break-words font-medium text-foreground">{nomeBaseCertificadoSei(rgCertificado, grupo.id)}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => anexarCertificadosSei()} disabled={automacaoAtiva || conectada !== true || versaoDesatualizada || !totalCertificados || !rgsCertificados.trim()} className="gap-2">
                {anexandoCertificados ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Anexar certificados no SEI
              </Button>
              <Button variant="outline" onClick={() => { setCertificados(certificadosPorGrupoVazios()); setProblemasCertificados([]); setResultadosCertificados([]); }} disabled={anexandoCertificados}>Limpar</Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Usa somente os RGs digitados e os PDFs carregados. Se faltar a autorização, abre a ficha no SisMatBel e copia a autorização do colete ou da arma.
              O documento será <strong className="text-foreground">Anexo</strong>, nato-digital, com data de hoje e acesso restrito por Controle Interno (Art. 26, § 3º, da Lei nº 10.180/2001).
              Se o nome completo já existir, o novo anexo recebe II, III, IV…; a contagem é independente em cada grupo.
            </p>
            <Alert>
              <CircleAlert className="size-4" />
              <AlertTitle>{totalCertificados} PDF(s) carregado(s)</AlertTitle>
              <AlertDescription>Os arquivos ficam somente nesta página e não são enviados ao banco. Se recarregar a página, carregue os PDFs novamente antes de continuar.</AlertDescription>
            </Alert>
            {problemasCertificados.length > 0 && (
              <Alert variant="destructive"><CircleAlert className="size-4" /><AlertTitle>Corrija os arquivos antes de executar</AlertTitle><AlertDescription><ul className="list-disc space-y-1 pl-5">{problemasCertificados.map((problema) => <li key={problema}>{problema}</li>)}</ul></AlertDescription></Alert>
            )}
            {resultadosCertificados.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-md border border-border">
                <table className="w-full min-w-[1050px] text-sm">
                  <thead className="sticky top-0 bg-muted text-left font-display"><tr><th className="px-3 py-2">#</th><th className="px-3 py-2">Grupo</th><th className="px-3 py-2">RG</th><th className="px-3 py-2">Nome na Árvore</th><th className="px-3 py-2">Autorização</th><th className="px-3 py-2">Situação</th><th className="px-3 py-2">Detalhe</th></tr></thead>
                  <tbody>{resultadosCertificados.map((resultado, indice) => <tr key={resultado.id ?? `${resultado.rg}-${indice}`} className="border-t border-border"><td className="px-3 py-2">{indice + 1}</td><td className="px-3 py-2">{grupoCertificadoSei(resultado.grupo ?? "")?.titulo ?? "—"}</td><td className="px-3 py-2">{resultado.rg}</td><td className="px-3 py-2">{resultado.nomeArvore || "—"}</td><td className="px-3 py-2">{resultado.autorizacao || "—"}</td><td className={`px-3 py-2 ${resultado.ok ? "text-success" : "text-destructive"}`}>{resultado.ok ? "Anexado" : "Erro"}</td><td className="px-3 py-2 text-muted-foreground">{resultado.detalhe}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </details>

        <PainelDespachoComAnexo
          visivel={aba === "despachoAnexo"}
          executando={executandoDespachoAnexo}
          automacaoAtiva={automacaoAtiva}
          conectada={conectada}
          arquivos={arquivosDespachoAnexo}
          rgs={rgsDespachoAnexo}
          autorizacaoArma={autorizacaoArmaDespachoAnexo}
          problemas={problemasDespachoAnexo}
          resultados={resultadosDespachoAnexo}
          onCarregarArquivos={carregarArquivosDespachoAnexo}
          onRgsChange={setRgsDespachoAnexo}
          onAutorizacaoArmaChange={setAutorizacaoArmaDespachoAnexo}
          onExecutar={() => void executarDespachoComAnexo()}
          onLimpar={() => { setArquivosDespachoAnexo({}); setProblemasDespachoAnexo([]); setResultadosDespachoAnexo([]); }}
        />

        <details open hidden={aba !== "sei"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="font-display text-2xl">Número do SEI</h2>
              <p className="mt-1 text-sm text-muted-foreground">Despachos, processos e anotações do bloco interno.</p>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-5 border-t border-border p-6">
            <div className="rounded-md border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-2xl text-sm text-muted-foreground">
                Com o processo aberto no SEI, gere o Despacho automaticamente ou traga um número já existente.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={gerarDespachoSei} disabled={gerandoSei}>
                  {gerandoSei ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                  Gerar Despacho no SEI
                </Button>
                <Button type="button" variant="outline" onClick={lerNumeroSei} disabled={buscandoSei}>
                  {buscandoSei ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                  Trazer número do SEI
                </Button>
                <Button type="button" variant="outline" onClick={listarProcessosSei} disabled={listandoSei}>
                  {listandoSei ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                  Listar processos do SEI
                </Button>
                <Button type="button" variant="ghost" onClick={inspecionarSei}>Inspecionar tela do SEI</Button>
              </div>
            </div>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <Campo label="Processo do SEI">
                <Input value={processo} onChange={(e) => setProcesso(e.target.value)} placeholder="SEI-350007/017807/2026" />
              </Campo>
              <Campo label="Documento modelo">
                <Input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="131735462" />
              </Campo>
              <Campo label="Bloco interno">
                <Input value={bloco} onChange={(e) => setBloco(e.target.value)} placeholder="1413413" inputMode="numeric" />
              </Campo>
            </div>

            <div className="mt-3 rounded-md border border-border p-3">
              <p className="mb-2 text-sm font-medium">Colar lista de processos (um por linha)</p>
              <textarea
                value={listaColada}
                onChange={(e) => setListaColada(e.target.value)}
                rows={5}
                placeholder={"SEI-350007/018333/2026\nSEI-350007/017774/2026"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={usarListaColada}>Usar lista colada</Button>
                <Button type="button" variant="ghost" onClick={() => setListaColada("")}>Limpar</Button>
                <label className="inline-flex cursor-pointer items-center rounded-md border border-input px-3 text-sm hover:bg-accent">
                  Carregar planilha (Excel/CSV)
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={async (e) => {
                      const arquivo = e.target.files?.[0];
                      e.target.value = "";
                      if (!arquivo) return;
                      const XLSX = await import("xlsx");
                      const wb = XLSX.read(await arquivo.arrayBuffer());
                      const textos = wb.SheetNames.flatMap((n: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, defval: "" }).flat().map(String));
                      const achados = textos.join("\n").toUpperCase().match(/(?:SEI-?)?\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/g) ?? [];
                      if (!achados.length) { toast.error("Nenhum número SEI (ex.: 350007/024399/2026) na planilha."); return; }
                      setListaColada([...new Set(achados.map((n: string) => "SEI-" + n.replace(/^SEI-?/, "")))].join("\n"));
                      toast.success(`${achados.length} número(s) lido(s). Clique em Usar lista colada.`);
                    }}
                  />
                </label>
              </div>
            </div>


            {processosSei.length > 0 && (
              <div className="mt-3 rounded-md border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={selecionadosSei.length === processosSei.length && processosSei.length > 0}
                      onChange={alternarTodos}
                    />
                    Selecionar todos ({selecionadosSei.length}/{processosSei.length})
                  </label>
                  <div className="relative min-w-64 flex-1 md:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={buscaProcessos} onChange={(e) => setBuscaProcessos(e.target.value)} placeholder="Pesquisar processo ou anotação" className="h-9 pl-9" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" onClick={() => gerarBlocoSei()} disabled={automacaoAtiva || !selecionadosSei.length}>
                      {gerandoBloco ? <LoaderCircle className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                      {gerandoBloco ? "Gerando despachos..." : `Gerar despachos dos selecionados (${selecionadosSei.length})`}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => anotarBlocoSei()}
                      disabled={automacaoAtiva || !selecionadosSei.length}
                    >
                      {anotandoBloco ? <LoaderCircle className="size-4 animate-spin" /> : null}
                      {anotandoBloco ? "Anotando..." : `Anotar no bloco (${selecionadosSei.length})`}
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => apagarAnotacoesBloco()} disabled={automacaoAtiva || !selecionadosSei.length}>
                      {apagandoAnotacoes ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                      {apagandoAnotacoes ? "Apagando anotações..." : `Apagar anotações (${selecionadosSei.length})`}
                    </Button>
                    <Input
                      value={blocoAssinatura}
                      onChange={(e) => setBlocoAssinatura(e.target.value)}
                      placeholder="Bloco de assinatura"
                      title="Nº do bloco de assinatura"
                      inputMode="numeric"
                      className="h-8 w-28"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => incluirBlocoAssinatura()}
                      disabled={automacaoAtiva || !selecionadosSei.length}
                    >
                      {incluindoAssinatura ? <LoaderCircle className="size-4 animate-spin" /> : null}
                      {incluindoAssinatura ? "Incluindo..." : `Incluir no bloco de assinatura (${selecionadosSei.length})`}
                    </Button>
                    <Input
                      value={blocoDestino}
                      onChange={(e) => setBlocoDestino(e.target.value)}
                      placeholder="Bloco interno"
                      title="Nº do bloco interno de destino"
                      inputMode="numeric"
                      className="h-8 w-28"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => incluirBlocoInterno()}
                      disabled={automacaoAtiva || !selecionadosSei.length}
                    >
                      {incluindoInterno ? <LoaderCircle className="size-4 animate-spin" /> : null}
                      {incluindoInterno ? "Incluindo..." : `Incluir no bloco interno (${selecionadosSei.length})`}
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-2 border-b border-border px-3 py-2">
                  <span className="text-sm text-muted-foreground">Selecionar da posição</span>
                  <Input
                    value={faixaDe}
                    onChange={(e) => setFaixaDe(e.target.value)}
                    placeholder="336"
                    inputMode="numeric"
                    className="h-8 w-24"
                  />
                  <span className="text-sm text-muted-foreground">até</span>
                  <Input
                    value={faixaAte}
                    onChange={(e) => setFaixaAte(e.target.value)}
                    placeholder="170"
                    inputMode="numeric"
                    className="h-8 w-24"
                  />
                  <Button type="button" size="sm" variant="secondary" onClick={selecionarFaixa}>
                    Aplicar faixa
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setSelecionadosSei(processosSei.filter((p) => !p.anotacao).map((p) => p.numero))}
                  >
                    Selecionar sem anotação
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelecionadosSei([])}>
                    Limpar seleção
                  </Button>

                </div>
                <div className="max-h-56 overflow-auto">
                  <ul className="divide-y divide-border text-sm">
                    {processosFiltrados.map((item) => {
                      const ordem = processosSei.findIndex((processoSei) => processoSei.numero === item.numero) + 1;
                      return (
                      <li key={item.numero} className="flex items-center gap-3 px-3 py-2 hover:bg-muted">
                        <span className="w-8 shrink-0 text-right text-muted-foreground">{ordem}</span>
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={selecionadosSei.includes(item.numero)}
                          onChange={() => alternarSelecao(item.numero)}
                        />
                        <button
                          type="button"
                          onClick={() => setProcesso(item.numero)}
                          className={`flex flex-1 items-center gap-3 text-left ${processo === item.numero ? "font-semibold" : ""}`}
                        >
                          <span className="w-10 text-muted-foreground">{item.sequencia}</span>
                          <span>{item.numero}</span>
                          {item.anotacao ? (
                            <span className="text-xs text-emerald-400">{item.anotacao}</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">sem anotação</span>
                          )}

                        </button>
                      </li>
                      );
                    })}
                  </ul>
                </div>
                <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{processosFiltrados.length} de {processosSei.length} processos exibidos</p>
              </div>
            )}
            {logSei.length > 0 && (
              <div className="mt-3 rounded-md border border-border bg-muted/40 p-3">
                <p className="mb-1 text-xs uppercase text-muted-foreground">O que a automação viu no SEI</p>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{logSei.join("\n")}</pre>
              </div>
            )}
            {resultadosSei.length > 0 && (
              <div className="mt-3 rounded-md border border-border">
                <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
                  <div className="relative max-w-sm flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={buscaResultados} onChange={(e) => setBuscaResultados(e.target.value)} placeholder="Pesquisar resultado" className="h-9 pl-9" />
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Acertos {resultadosSei.filter((r) => !r.erro).length} · Erros {resultadosSei.filter((r) => r.erro).length}
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={() => exportarRelatorioSei(linhasVisiveis)}>Exportar Excel (CSV)</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => imprimirRelatorioSei(linhasVisiveis)}>Imprimir relatório</Button>
                </div>
                <div className="space-y-2 border-b border-border p-3">
                  <p className="text-xs uppercase text-muted-foreground">Conferir por lista de SEIs (cole um por linha, na ordem desejada)</p>
                  <Textarea value={textoConferencia} onChange={(e) => setTextoConferencia(e.target.value)} placeholder={"SEI-350007/018333/2026\nSEI-350007/017774/2026"} className="min-h-20 text-xs" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" onClick={conferirListaSei}>Conferir lista</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => { setConferenciaSei([]); setTextoConferencia(""); }}>Limpar conferência</Button>
                    {(["Todos", "Acerto", "Erro", "Pendente"] as const).map((f) => (
                      <Button key={f} type="button" size="sm" variant={filtroSituacao === f ? "secondary" : "outline"} onClick={() => setFiltroSituacao(f)}>{f}</Button>
                    ))}
                    {conferenciaSei.length > 0 && (
                      <span className="text-xs text-muted-foreground">Conferindo {linhasRelatorio.length} SEIs · Acertos {linhasRelatorio.filter((x) => x.situacao === "Acerto").length} · Erros {linhasRelatorio.filter((x) => x.situacao === "Erro").length} · Pendentes {linhasRelatorio.filter((x) => x.situacao === "Pendente").length}</span>
                    )}
                  </div>
                </div>
                <ul className="max-h-56 divide-y divide-border overflow-auto text-sm">
                  {linhasVisiveis.map((item) => {
                    const ordem = item.posicao;
                    return (
                    <li key={item.processo} className="flex flex-wrap items-center gap-3 px-3 py-2">
                      {item.situacao === "Pendente" ? <span className="text-xs font-semibold text-muted-foreground">PENDENTE</span> : null}
                      <span className="w-8 shrink-0 text-right text-muted-foreground">{ordem}</span>
                      <span className="text-muted-foreground">{item.processo}</span>
                      {item.numero ? (
                        <button
                          type="button"
                          className="font-semibold underline-offset-2 hover:underline"
                          onClick={() => { setAutorizacao(item.numero); if (item.rg) setRg(item.rg); }}
                        >
                          Autorização {item.numero}{item.rg ? ` — RG ${item.rg}` : ""}
                        </button>
                      ) : null}
                      {item.erro ? <span className="text-destructive">{item.erro}</span> : null}
                      {item.anotacao ? (
                        <span className="text-xs text-muted-foreground">anotado: {item.anotacao}</span>
                      ) : null}

                    </li>
                    );
                  })}
                </ul>
                <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{linhasVisiveis.length} de {linhasRelatorio.length} linhas exibidas</p>
              </div>
            )}
            {despachosSei.length > 0 && (
              <ul className="mt-3 max-h-48 space-y-1 overflow-auto rounded-md border border-border p-3 text-sm">
                {despachosSei.map((item, i) => (
                  <li key={`${item.numero}-${i}`} className="flex gap-3">
                    <span className="w-8 shrink-0 text-right text-muted-foreground">{i + 1}</span>
                    <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => setAutorizacao(item.numero)}>
                      {item.texto || item.numero}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          </div>
        </details>

        <details open hidden={aba !== "cadastro"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="font-display text-2xl">Cadastro completo no SisMatBel</h2>
              <p className="mt-1 text-sm text-muted-foreground">Arma, munição e colete em uma única execução.</p>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <section className="space-y-6 border-t border-border p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
            <div>
              <p className="text-sm text-muted-foreground">Uma execução abre a ficha do RG e cadastra os três itens selecionados.</p>
            </div>
            <span className={`flex items-center gap-2 text-sm ${conectada ? "text-success" : "text-warning"}`}>
              {conectada ? <CheckCircle2 className="size-4" /> : <CircleAlert className="size-4" />}
              {conectada === null ? "Verificando..." : conectada ? (versaoDesatualizada ? `Extensão antiga (${versaoInstalada}) — atualize para ${EXTENSAO_VERSAO}` : `Extensão conectada (${versaoInstalada})`) : "Extensão não conectada"}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Campo label="RG do policial"><Input inputMode="numeric" value={rg} onChange={(e) => setRg(e.target.value)} placeholder="113049" /></Campo>
            <Campo label="Nº de autorização"><Input value={autorizacao} onChange={(e) => setAutorizacao(e.target.value)} placeholder="141816827" /></Campo>
          </div>



          <Bloco titulo="Arma" marcado={incluirArma} alternar={setIncluirArma}>
            <div className="grid gap-4 md:grid-cols-2">
              <Campo label="Nº da arma"><Input value={arma} onChange={(e) => setArma(e.target.value)} placeholder="AA074355B" /></Campo>
              <Campo label="Quantidade de carregadores"><Input type="number" min={0} max={20} value={carregadores} onChange={(e) => setCarregadores(e.target.value)} /></Campo>
            </div>
          </Bloco>
          <Bloco titulo="Munição" marcado={incluirMunicao} alternar={setIncluirMunicao}>
            <div className="grid gap-4 md:grid-cols-2">
              <Campo label="Lote"><Input value={lote} onChange={(e) => setLote(e.target.value)} placeholder="ENE94" /></Campo>
              <Campo label="Quantidade"><Input type="number" min={1} max={50} value={quantidade} onChange={(e) => setQuantidade(e.target.value)} /></Campo>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">A ficha será consultada. Se o RG já tiver 50 munições ativas, nenhuma nova será cadastrada.</p>
          </Bloco>
          <Bloco titulo="Colete" marcado={incluirColete} alternar={setIncluirColete}>
            <Campo label="Nº do colete"><Input value={colete} onChange={(e) => setColete(e.target.value)} placeholder="451.925" /></Campo>
          </Bloco>

          <Button onClick={executar} disabled={executando || conectada !== true} className="w-full gap-2">
            {executando ? <LoaderCircle className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
            {executando ? "Cadastro em andamento..." : "Cadastrar os três no SisMatBel oficial"}
          </Button>

          {automacaoAtiva && (
            <Button variant="destructive" onClick={pararAutomacao} disabled={parando} className="w-full gap-2">
              <CircleStop className="size-4" />
              {parando ? "Parando..." : "Parar automação"}
            </Button>
          )}


          {status && <Resultado status={status} />}
          </section>
        </details>

        <details hidden={aba !== "historico"} className="surface-panel group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6 [&::-webkit-details-marker]:hidden">
            <div>
              <h2 className="font-display text-2xl">Histórico de conferências e execuções</h2>
              <p className="mt-1 text-sm text-muted-foreground">Cada automação e conferência fica registrada com data e hora; pesquise e exporte o que foi feito.</p>
            </div>
            <ChevronDown className="size-5 shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <section className="space-y-4 border-t border-border p-6">
            <div className="flex flex-wrap items-end gap-3">
              <Campo label="Tipo">
                <select value={histTipo} onChange={(e) => setHistTipo(e.target.value)} className="h-9 rounded-md border border-border bg-background px-3 text-sm">
                  <option value="">Todos</option>
                  <option value="execucao">Execução</option>
                  <option value="conferencia">Conferência</option>
                </select>
              </Campo>
              <Campo label="Automação"><Input value={histAuto} onChange={(e) => setHistAuto(e.target.value)} placeholder="Ex.: bloco interno" className="w-56" /></Campo>
              <Campo label="De"><Input type="date" value={histDe} onChange={(e) => setHistDe(e.target.value)} className="w-40" /></Campo>
              <Campo label="Até"><Input type="date" value={histAte} onChange={(e) => setHistAte(e.target.value)} className="w-40" /></Campo>
              <Button type="button" onClick={() => void buscarHistorico()} disabled={buscandoHistorico} className="gap-2">
                {buscandoHistorico ? <LoaderCircle className="size-4 animate-spin" /> : <Search className="size-4" />} Buscar
              </Button>
            </div>
            {historico.length > 0 && (
              <div className="rounded-md border border-border">
                <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
                  <History className="size-4 text-muted-foreground" />
                  <span className="text-sm">{historico.length} registro(s)</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => exportarHistorico("csv")}><Download className="size-4" /> Excel (CSV)</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => exportarHistorico("txt")}>TXT</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => exportarHistorico("pdf")}>PDF / Imprimir</Button>
                </div>
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/60 text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="p-2">Data/Hora</th><th className="p-2">Tipo</th><th className="p-2">Automação</th><th className="p-2">Usuário</th>
                        <th className="p-2">Total</th><th className="p-2">Acertos</th><th className="p-2">Erros</th><th className="p-2">Resumo</th><th className="p-2">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {historico.map((r) => (
                        <tr key={r.id}>
                          <td className="whitespace-nowrap p-2">{new Date(r.criado_em).toLocaleString("pt-BR")}</td>
                          <td className="p-2">{r.tipo === "conferencia" ? "Conferência" : "Execução"}</td>
                          <td className="p-2">
                            <Link to="/historico" search={{ execucao: r.id }} className="font-medium text-primary underline-offset-4 hover:underline">
                              {r.automacao}
                            </Link>
                          </td>
                          <td className="p-2">{r.usuario}</td>
                          <td className="p-2">{r.total}</td>
                          <td className="p-2 text-success">{r.acertos}</td>
                          <td className={r.erros ? "p-2 text-destructive" : "p-2"}>{r.erros}</td>
                          <td className="p-2">{r.resumo}</td>
                          <td className="whitespace-nowrap p-2">
                            <Link to="/historico" search={{ execucao: r.id }} className="font-medium text-primary underline-offset-4 hover:underline">
                              Ver detalhes
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </details>

        <aside hidden={aba !== "extensao"} className="max-w-2xl space-y-4">
          <section className="surface-panel space-y-4 p-5">
            <div className="flex items-center gap-3"><ShieldCheck className="size-5 text-success" /><h2 className="font-display text-xl">Extensão Chrome</h2></div>
            <p className="text-sm text-muted-foreground">A extensão usa somente a sessão já aberta no SisMatBel. Sua senha não é lida nem armazenada.</p>
            <div className={`rounded-md border p-3 text-sm ${versaoDesatualizada ? "border-destructive bg-destructive/10" : "border-border"}`}>
              <p>Versão correta: <strong>{EXTENSAO_VERSAO}</strong></p>
              <p>Instalada no Chrome: <strong className={versaoDesatualizada ? "text-destructive" : conectada ? "text-success" : "text-warning"}>{conectada === null ? "verificando..." : conectada ? versaoInstalada : "não conectada"}</strong></p>
              {versaoDesatualizada && (
                <div className="mt-2 space-y-1 text-xs">
                  <p className="font-semibold text-destructive">O Chrome ainda está usando a versão antiga. As correções não serão aplicadas até trocar.</p>
                  <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
                    <li>Em chrome://extensions, clique em <strong className="text-foreground">Remover</strong> na extensão SisMatBel antiga.</li>
                    <li>Baixe abaixo e extraia o arquivo numa pasta <strong className="text-foreground">nova</strong> (não sobre a antiga).</li>
                    <li>Clique em <strong className="text-foreground">Carregar sem compactação</strong> e escolha a pasta extraída.</li>
                    <li>Feche e abra de novo as abas do SisMatBel e desta página.</li>
                  </ol>
                </div>
              )}
              <Button size="sm" variant="ghost" className="mt-2 h-7 px-2" onClick={() => testarConexao(true)}>Verificar novamente</Button>
            </div>
            <Button variant="outline" className="w-full gap-2" onClick={baixarExtensao}><Download className="size-4" /> Baixar extensão (versão {EXTENSAO_VERSAO})</Button>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
              <li>Clique com o botão direito no arquivo baixado e escolha <strong className="text-foreground">Extrair tudo</strong>. Não use o arquivo .zip direto.</li>
              <li>Abra <strong className="text-foreground">chrome://extensions</strong> e remova a extensão SisMatBel antiga, se houver.</li>
              <li>Ligue o <strong className="text-foreground">Modo do desenvolvedor</strong> (canto superior direito).</li>
              <li>Clique em <strong className="text-foreground">Carregar sem compactação</strong> e escolha a pasta extraída: a que tem o arquivo <strong className="text-foreground">manifest.json</strong> logo dentro.</li>
              <li>Recarregue esta página e as abas do SisMatBel.</li>
            </ol>
            <p className="text-xs text-muted-foreground">Se o botão "Carregar sem compactação" não aparecer ou estiver bloqueado, o computador tem bloqueio do administrador da rede. Nesse caso, use outro computador ou peça liberação à informática.</p>
            <Button variant="secondary" className="w-full" onClick={() => testarConexao()}>Testar conexão</Button>
          </section>
          <Alert><CircleAlert className="size-4" /><AlertTitle>Antes de executar</AlertTitle><AlertDescription>Entre no SisMatBel oficial em outra aba e mantenha o computador conectado à rede da PMERJ.</AlertDescription></Alert>
        </aside>
      </div>
    </AppShell>
  );
}

function Campo({ label, children }: { label: string; children: ReactNode }) {
  return <div className="space-y-2"><Label>{label}</Label>{children}</div>;
}

function Bloco({ titulo, marcado, alternar, children }: { titulo: string; marcado: boolean; alternar: (value: boolean) => void; children: ReactNode }) {
  return (
    <div className="border-t border-border pt-5">
      <label className="mb-4 flex items-center gap-3"><Checkbox checked={marcado} onCheckedChange={(value) => alternar(Boolean(value))} /><span className="font-display text-xl">{titulo}</span></label>
      <div className={marcado ? "" : "pointer-events-none opacity-40"}>{children}</div>
    </div>
  );
}

function Resultado({ status }: { status: OperationStatus }) {
  const nomes = { arma: "Arma", municao: "Munição", colete: "Colete" } as const;
  return (
    <div className="border-t border-border pt-5">
      <p className="mb-3 text-sm font-semibold">{status.message}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(nomes) as Array<keyof typeof nomes>).map((key) => (
          <div key={key} className="rounded-md border border-border bg-muted/30 p-3">
            <p className="font-display">{nomes[key]}</p>
            <p className="mt-1 text-xs text-muted-foreground">{status.steps[key]}</p>
          </div>
        ))}
      </div>
    </div>
  );
}