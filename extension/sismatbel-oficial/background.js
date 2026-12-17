if (typeof importScripts === "function") importScripts("certificado-sei.js", "despacho-anexo-sei.js");

const OFFICIAL = "sismatbel.pmerj.rj.gov.br";
const statusKey = (id) => `operation:${id}`;

async function saveStatus(id, patch) {
  const key = statusKey(id);
  const current = (await chrome.storage.local.get(key))[key] || {};
  await chrome.storage.local.set({ [key]: { ...current, ...patch, updatedAt: Date.now() } });
}

async function findOfficialTab() {
  const tabs = await chrome.tabs.query({});
  return tabs.find((tab) => {
    try { return new URL(tab.url || "").hostname === OFFICIAL; } catch { return false; }
  });
}

function waitForTab(tabId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("O SisMatBel demorou para abrir."));
    }, 30000);
    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function reloadAndWait(tabId) {
  const ready = waitForTab(tabId);
  await chrome.tabs.reload(tabId);
  await ready;
}

function enviarParaAba(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const erro = chrome.runtime.lastError;
      if (erro) reject(new Error(erro.message));
      else resolve(response);
    });
  });
}

async function injetarScripts(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["automation.js"], world: "MAIN" });
  await chrome.scripting.executeScript({ target: { tabId }, files: ["relay.js"] });
}

// A aba pode ainda estar carregando quando o comando chega: tentamos algumas
// vezes e, se o content script não estiver presente, injetamos na hora.
async function entregarComando(tabId, message) {
  let ultimo;
  for (let tentativa = 0; tentativa < 12; tentativa += 1) {
    try {
      await enviarParaAba(tabId, { type: "SISMATBEL_RELAY_PING" });
      return await enviarParaAba(tabId, message);
    } catch (error) {
      ultimo = error;
      if (tentativa === 5) {
        try { await injetarScripts(tabId); } catch (_) { /* segue tentando */ }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(ultimo?.message || "A aba do SisMatBel não respondeu.");
}

async function startOperation(payload) {
  const operationId = crypto.randomUUID();
  await saveStatus(operationId, {
    operationId,
    state: "preparando",
    message: "Abrindo a ficha do RG no SisMatBel...",
    steps: { arma: "aguardando", municao: "aguardando", colete: "aguardando" },
  });
  const target = `http://${OFFICIAL}/sismatbel/rg_cautelas.php?rg=${encodeURIComponent(payload.rg)}`;
  let tab = await findOfficialTab();
  if (tab?.id) {
    const loading = tab.url !== target;
    if (loading) {
      tab = await chrome.tabs.update(tab.id, { url: target, active: true });
      await waitForTab(tab.id);
    } else {
      await chrome.tabs.update(tab.id, { active: true });
      await reloadAndWait(tab.id);
      tab = await chrome.tabs.get(tab.id);
    }
  } else {
    tab = await chrome.tabs.create({ url: target, active: true });
    if (!tab.id) throw new Error("Não foi possível abrir o SisMatBel.");
    await waitForTab(tab.id);
  }
  if (!tab.id) throw new Error("A aba do SisMatBel não foi encontrada.");
  await saveStatus(operationId, { state: "executando", message: "Cadastro em andamento...", tabId: tab.id });
  try {
    await entregarComando(tab.id, { type: "SISMATBEL_RUN", operationId, payload });
  } catch (error) {
    await saveStatus(operationId, {
      state: "erro",
      message: "A automação não conseguiu iniciar na aba do SisMatBel.",
      error: error.message,
    });
  }
  return operationId;
}

const SEI = "sei.rj.gov.br";

async function abasSei() {
  const tabs = await chrome.tabs.query({});
  return tabs.filter((item) => {
    try { return new URL(item.url || "").hostname === SEI; } catch { return false; }
  });
}

async function abaSei() {
  const tabs = await abasSei();
  const tab = tabs.find((item) => item.active) || tabs[0];
  if (!tab?.id) throw new Error("Abra o SEI no Chrome, dentro do processo, e tente de novo.");
  return tab;
}

// O SEI fica sem scripts da extensão enquanto não há um comando.
// Só preparamos os frames que ainda não respondem, sem recarregar a página.
async function perguntarNaAbaSei(tab, message) {
  if (!tab?.id) return [];
  const frames = await chrome.webNavigation?.getAllFrames?.({ tabId: tab.id }).catch(() => null);
  const ids = frames ? frames.filter((frame) => {
    try { return new URL(frame.url).hostname === SEI; } catch { return false; }
  }).map((frame) => frame.frameId) : [0];
  const enviar = (frameId, comando) => new Promise((resolve) => {
    chrome.tabs.sendMessage(tab.id, comando, { frameId }, (resposta) => {
      void chrome.runtime.lastError;
      resolve(resposta);
    });
  });
  const pings = await Promise.all(ids.map((id) => enviar(id, { type: "SEI_PING" })));
  const ausentes = ids.filter((_id, index) => !pings[index]?.ok);
  if (ausentes.length) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: ausentes }, files: ["sei.js"] });
    } catch (_) { /* Um frame pode navegar durante a preparação; o próximo comando tentará novamente. */ }
  }
  if (message.type === "SEI_PING" && !ausentes.length) return pings.filter(Boolean);
  return (await Promise.all(ids.map((id) => enviar(id, message)))).filter(Boolean);
}

async function perguntarAoSei(message, tabId) {
  const tab = tabId ? (await chrome.tabs.get(tabId).catch(() => null)) : await abaSei();
  const respostas = await perguntarNaAbaSei(tab, message);
  if (!respostas.length) throw new Error("A aba do SEI não respondeu. Recarregue a página do processo.");
  return respostas;
}

const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms >= 800 ? Math.round(ms * 0.6) : ms));

async function despachosAtuais(tabId) {
  const respostas = await perguntarAoSei({ type: "SEI_NUMERO" }, tabId).catch(() => []);
  const numeros = new Set();
  for (const r of respostas) for (const d of r.despachos || []) if (d.numero) numeros.add(d.numero);
  return numeros;
}

async function listarProcessosSei(bloco) {
  let tabs = await abasSei();
  let respostas = (await Promise.all(tabs.map((tab) => perguntarNaAbaSei(tab, { type: "SEI_PROCESSOS" })))).flat();
  const temLista = respostas.some((r) => (r.processos || []).length);
  if (!temLista && String(bloco || "").replace(/\D/g, "")) {
    await garantirListagemBloco(bloco).catch(() => {});
    tabs = await abasSei();
    respostas = (await Promise.all(tabs.map((tab) => perguntarNaAbaSei(tab, { type: "SEI_PROCESSOS" })))).flat();
  }
  const processos = [];
  const vistos = new Set();
  for (const r of respostas) {
    for (const p of r.processos || []) if (!vistos.has(p.numero)) {
      vistos.add(p.numero);
      processos.push(p);
    }
  }
  processos.sort((a, b) => (Number(a.sequencia) || 0) - (Number(b.sequencia) || 0));
  return { processos, aberto: respostas.map((r) => r.aberto).find(Boolean) || "" };
}

// Garante que a listagem do bloco interno esteja aberta numa aba do SEI.
// Se nenhuma aba mostrar a lista de processos, abrimos o bloco informado.
async function garantirListagemBloco(bloco, anotar = () => {}) {
  const tabs = await abasSei();
  for (const tab of tabs) {
    const respostas = await perguntarNaAbaSei(tab, { type: "SEI_PROCESSOS" });
    if (respostas.some((r) => (r.processos || []).length)) return tab;
  }
  const numeroBloco = String(bloco || "").replace(/\D/g, "");
  if (!numeroBloco) {
    throw new Error("Abra a listagem do bloco interno no SEI (ou informe o número do bloco) e tente de novo.");
  }
  anotar(`Abrindo o bloco interno ${numeroBloco}`);
  const url = `https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_bloco_listar&id_bloco=${numeroBloco}`;
  const nova = await chrome.tabs.create({ url, active: true });
  const limite = Date.now() + 30000;
  while (Date.now() < limite) {
    await espera(1500);
    const respostas = await perguntarNaAbaSei({ id: nova.id }, { type: "SEI_PROCESSOS" }).catch(() => []);
    if (respostas.some((r) => (r.processos || []).length)) return await chrome.tabs.get(nova.id);
  }
  throw new Error(`Abri o bloco ${numeroBloco}, mas a lista de processos não carregou a tempo.`);
}

// Abre o processo SEMPRE numa aba nova (a listagem do bloco fica intacta),
// para que a aba do processo possa ser fechada ao final.
async function abrirProcessoEmAbaNova(processo, bloco, anotar = () => {}) {
  const listagem = await garantirListagemBloco(bloco, anotar);
  const alvo = String(processo || "").replace(/\s+/g, "");
  const r = await chrome.scripting.executeScript({
    target: { tabId: listagem.id, allFrames: true }, world: "MAIN", args: [alvo],
    func: (p) => {
      const chave = (v) => (String(v || "").match(/\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/)?.[0] || "").replace(/\D/g, "");
      const a = [...document.querySelectorAll("a[href]")].find((x) => chave(x.textContent) === chave(p) && chave(p));
      return a ? a.href : null;
    },
  }).catch(() => []);
  const href = (r || []).map((x) => x.result).find(Boolean);
  if (!href) return abrirProcessoSei(processo, bloco, anotar);
  const nova = await chrome.tabs.create({ url: href, active: true });
  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    await espera(1000);
    const d = await perguntarNaAbaSei({ id: nova.id }, { type: "SEI_DIAGNOSTICO" }).catch(() => []);
    if (d.some((i) => (i.dados?.despachos || []).length || i.dados?.rg)) {
      return { tabProcessoId: nova.id, tabOrigemId: listagem.id };
    }
  }
  const erro = new Error("O processo abriu numa aba nova, mas a árvore de documentos não carregou a tempo.");
  erro.log = [];
  throw erro;
}

// Abre o processo na listagem do bloco e espera a árvore do processo carregar.
async function abrirProcessoSei(processo, bloco, anotar = () => {}) {
  const listagem = await garantirListagemBloco(bloco, anotar);
  const tabsAntes = await abasSei();
  const ordem = [listagem, ...tabsAntes.filter((t) => t.id !== listagem.id)];
  let tabOrigem = null;
  for (const tab of ordem) {
    const respostas = await perguntarNaAbaSei(tab, { type: "SEI_ABRIR_PROCESSO", processo });
    if (respostas.some((r) => r.ok)) { tabOrigem = tab; break; }
  }
  if (!tabOrigem?.id) throw new Error(`Não encontrei o processo ${processo} em nenhuma listagem aberta do SEI.`);

  let tabProcessoId = null;
  const processoAlvo = String(processo || "").replace(/\s+/g, "").toLowerCase();
  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    await espera(1000);
    // O SEI pode abrir uma aba nova, reutilizar uma aba antiga ou navegar na
    // própria listagem. Identificamos a aba pelo processo realmente aberto,
    // nunca apenas pelo primeiro id de aba que apareceu.
    for (const candidata of await abasSei()) {
      if (!candidata.id) continue;
      const estado = await perguntarNaAbaSei(candidata, { type: "SEI_PROCESSOS" }).catch(() => []);
      const abriuAlvo = estado.some(
        (item) => String(item.aberto || "").replace(/\s+/g, "").toLowerCase() === processoAlvo,
      );
      if (!abriuAlvo) continue;
      const diagnostico = await perguntarNaAbaSei(candidata, { type: "SEI_DIAGNOSTICO" }).catch(() => []);
      const temArvore = diagnostico.some((item) => (item.dados?.despachos || []).length || item.dados?.rg);
      if (temArvore) { tabProcessoId = candidata.id; break; }
    }
    if (tabProcessoId) return { tabProcessoId, tabOrigemId: tabOrigem.id };
  }
  throw new Error("O processo foi aberto, mas a árvore de documentos não carregou a tempo.");
}


// Gera o Despacho (documento modelo + acesso restrito) e devolve o número criado.
async function gerarDespachoSei(modelo, processo, bloco) {
  const log = [];
  const anotar = (texto) => { log.push(texto); if (log.length > 60) log.shift(); };
  const falhar = (mensagem) => { const e = new Error(mensagem); e.log = log; throw e; };

  let tabProcessoId;
  if (processo) {
    anotar(`Abrindo processo ${processo}`);
    try {
      const abertura = await abrirProcessoSei(processo, bloco, anotar);
      tabProcessoId = abertura.tabProcessoId;
    } catch (error) { anotar(error.message); falhar(error.message); }
    anotar("Processo aberto");
  }
  // Motor completo: roda o MESMO script do DevTools (sei-main.js) no contexto da página
  // (mundo principal), para que os avisos e janelas do SEI sejam controlados como no Console.
  const tab = tabProcessoId ? await chrome.tabs.get(tabProcessoId).catch(() => null) : await abaSei();
  if (!tab?.id) falhar("Abra o SEI no Chrome, dentro do processo, e tente de novo.");
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["sei-main.js"], world: "MAIN" })
    .catch((error) => falhar(`Não consegui preparar a automação na aba do SEI: ${error.message}`));
  anotar("motor do DevTools carregado na página");
  const resultados = await chrome.scripting
    .executeScript({
      target: { tabId: tab.id },
      world: "MAIN",
      args: [modelo],
      func: (modeloDespacho) => {
        window.__seiNaoFecharAba = true;
        return window.SEI.gerar(modeloDespacho)
          .then((dados) => {
            const saida = {
              ok: true,
              numero: dados.autorizacao,
              rg: dados.rg || "",
              anotacao: dados.anotacao || "",
              anotacaoErro: dados.anotacaoErro || "",
            };
            try { localStorage.setItem("SEI_ULTIMO_RESULTADO", JSON.stringify(saida)); } catch (_) {}
            return saida;
          })
          .catch((erro) => ({ ok: false, erro: String(erro?.message || erro) }));
      },
    })
    .catch(() => null);
  let resposta = resultados?.[0]?.result;
  // Se a aba/frame sumiu durante o fechamento das janelas, buscamos o resultado guardado.
  if (!resposta) resposta = await resultadoGuardado(tab.id);
  if (!resposta) falhar("A aba do SEI não respondeu. Recarregue a página do processo e tente de novo.");
  if (!resposta.ok) falhar(resposta.erro || "Não consegui gerar o Despacho.");
  anotar(`autorização gerada: ${resposta.numero}`);
  if (resposta.anotacao) anotar(`anotação registrada: ${resposta.anotacao}`);
  if (resposta.anotacaoErro) anotar(`anotação NÃO registrada: ${resposta.anotacaoErro}`);
  if (processo) await chrome.tabs.remove(tab.id).catch(() => {});
  return { numero: resposta.numero, rg: resposta.rg || "", anotacao: resposta.anotacao || "", anotacaoErro: resposta.anotacaoErro || "", log };
}

// A anotação usa o RG só com dígitos (ex.: "Autorização 141978018 - RG 112996").
const formatarRg = (rg) => String(rg || "").replace(/\D/g, "");

// Escreve diretamente no quadro em que o SEI abriu "Anotações". Esse caminho
// não depende da troca de mensagens entre os frames: cada frame procura seu
// próprio textarea, confirma o valor escrito e clica no Salvar visível.
async function salvarAnotacaoDireto(tabId, texto, apagar = false) {
  const resultados = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true }, world: "MAIN", args: [texto, apagar],
    func: (conteudo, limpar) => {
      const normalizar = (valor) => String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      const visivel = (el) => Boolean(el && (el.offsetParent !== null || el.getClientRects().length));
      // Um modal retido num iframe oculto não é a janela aberta.
      try {
        let w = window;
        while (w !== w.top) {
          if (!visivel(w.frameElement)) return { ignorar: true };
          w = w.parent;
        }
      } catch { return { ignorar: true }; }
      const campo = [...document.querySelectorAll("textarea")].find((el) => visivel(el)
        && /^(txaDescricao|txaAnotacao)$/.test(el.id))
        || [...document.querySelectorAll("textarea")].find(visivel);
      if (!campo) return { ignorar: true };
      const controles = [...document.querySelectorAll("button,input[type=button],input[type=submit],a,[role=button]")];
      const salvar = controles.find((el) => visivel(el) && [el.innerText, el.textContent, el.value, el.title, el.getAttribute("aria-label")]
        .filter(Boolean).some((rotulo) => /^salvar$/i.test(normalizar(rotulo))));
      if (!salvar) return { erro: "Não achei o botão Salvar na janela de Anotações." };
      // Preserva observações alheias e substitui a linha de autorização anterior.
      const outras = String(campo.value || "").split(/\r?\n/).filter((linha) =>
        !/^autoriza\S*\s+\d{7,10}\s*$/i.test(normalizar(linha))
        &&
        !/^autoriza\S*\s*[:nº°]*\s*[\d.]+\s*[-–—]\s*rg\s*[:nº°]*\s*[\d.]+\s*$/i.test(normalizar(linha))
        && !/^\d{7,10}\s*[-–—]\s*\d{3}\.?\d{3}\s*$/.test(linha.trim()));
      campo.focus();
      campo.value = limpar ? "" : [...outras.filter((linha) => linha.trim()), conteudo].join("\n");
      for (const tipo of ["input", "change"]) campo.dispatchEvent(new Event(tipo, { bubbles: true }));
      salvar.click(); // Uma única submissão; confirmação acontece fora do diálogo.
      return { enviado: true };
    },
  }).catch(() => []);
  return resultados.map((item) => item.result).filter(Boolean);
}

async function confirmarAnotacaoBloco(tabId, processo, numero, rg) {
  const respostas = await perguntarNaAbaSei({ id: tabId }, { type: "SEI_PROCESSOS" }).catch(() => []);
  const chave = (v) => String(v || "").replace(/\D/g, "");
  return respostas.some((r) => (r.processos || []).some((p) => {
    if (chave(p.numero) !== chave(processo)) return false;
    const texto = String(p.anotacao || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!rg) return texto.split(/\r?\n/).some((linha) => new RegExp(`^\\s*Autorizacao\\s+${numero}\\s*$`, "i").test(linha));
    const pares = [...texto.matchAll(/(?:autoriza\S*\s*[:nº°]*\s*)?(\d{7,10})\s*[-–—]\s*(?:RG\s*[:nº°]*\s*)?(\d{3}\.?\d{3})\b/gi)];
    return pares.some((m) => m[1] === numero && chave(m[2]) === chave(rg));
  }));
}

async function confirmarAnotacaoVazia(tabId, processo) {
  const respostas = await perguntarNaAbaSei({ id: tabId }, { type: "SEI_PROCESSOS" }).catch(() => []);
  const alvo = String(processo).replace(/\D/g, "");
  if (!alvo) return false;
  return respostas.some((r) => (r.processos || []).some((p) =>
    String(p.numero).replace(/\D/g, "") === alvo && p.anotacaoLida === true && String(p.anotacao ?? "").trim() === ""));
}

async function apagarAnotacaoBlocoSei(processo, bloco) {
  const log = [];
  const anotar = (texto) => log.push(texto);
  const listagem = await garantirListagemBloco(bloco, anotar);
  await gravarAnotacaoNoBloco(listagem.id, processo, "", "", "", anotar, true);
  return { texto: "", log };
}

// 3º fluxo: abre o processo e lê somente o Despacho da unidade SEPM/CDAMB,
// fecha a aba e grava a anotação na linha daquele processo dentro do bloco interno.
async function anotarBlocoSei(processo, bloco, dados = {}) {
  const log = [];
  const anotar = (texto) => { log.push(texto); if (log.length > 60) log.shift(); };
  const falhar = (mensagem) => { const e = new Error(mensagem); e.log = log; throw e; };

  let abertura;
  anotar(`Abrindo processo ${processo}`);
  try { abertura = await abrirProcessoEmAbaNova(processo, bloco, anotar); } catch (error) { anotar(error.message); falhar(error.message); }
  let numero = "";
  const rg = "";
  let leituraEstavel = "";
  let repeticoesEstaveis = 0;
  // Espera o processo carregar de verdade: só saímos com Despacho SEPM/CDAMB.
  // (ou quando o tempo acaba). A aba só é fechada depois de copiar os dados.
  const limite = Date.now() + 45000;
  while (Date.now() < limite && repeticoesEstaveis < 2) {
    const respostas = await perguntarAoSei({ type: "SEI_DESPACHO_CDAMB" }, abertura.tabProcessoId).catch(() => []);
    numero = respostas.find((r) => r.unidade === "SEPM/CDAMB" && /^\d{7,10}$/.test(r.numero || ""))?.numero || "";
    if (numero) {
      const leituraAtual = numero;
      repeticoesEstaveis = leituraAtual === leituraEstavel ? repeticoesEstaveis + 1 : 1;
      leituraEstavel = leituraAtual;
    } else {
      repeticoesEstaveis = 0;
    }
    if (repeticoesEstaveis < 2) await espera(1500);
  }
  anotar(`copiado do processo: Despacho ${numero || "(não achei)"} — SEPM/CDAMB`);
  if (!numero) {
    falhar("Não encontrei Despacho com unidade SEPM/CDAMB. A aba do processo ficou aberta para conferência.");
  }
  if (abertura.tabProcessoId !== abertura.tabOrigemId) {
    await chrome.tabs.remove(abertura.tabProcessoId).catch(() => {});
    anotar("aba do processo fechada");
  }

  // Voltamos para a listagem do bloco ANTES de anotar. Quando o SEI abre o
  // processo na mesma aba, a aba de origem deixou de mostrar a lista e o
  // ícone de Anotações não existe mais nela.
  const tabListagem = await voltarParaListagem(abertura.tabOrigemId, bloco, anotar);
  await chrome.tabs.update(tabListagem, { active: true }).catch(() => {});
  await espera(500);

  const texto = `Autorização ${numero}${rg ? ` - RG ${formatarRg(rg)}` : ""}`;
  await gravarAnotacaoNoBloco(tabListagem, processo, texto, numero, rg, anotar);
  return { numero, rg: formatarRg(rg), texto, log };
}

async function gravarAnotacaoNoBloco(tabListagem, processo, texto, numero, rg, anotar, apagar = false) {
  const falhar = (mensagem) => { throw new Error(mensagem); };
  const abasAntes = new Set((await abasSei()).map((tab) => tab.id));
  let aberturaAnotacao = [];
  let abriu = null;
  const limiteAbrirAnotacao = Date.now() + 20000;
  while (Date.now() < limiteAbrirAnotacao && !abriu) {
    aberturaAnotacao = await perguntarNaAbaSei(
      { id: tabListagem },
      { type: "SEI_ABRIR_ANOTACAO_BLOCO", processo },
    ).catch(() => []);
    abriu = aberturaAnotacao.find((r) => r?.ok) || null;
    if (!abriu) await espera(1000);
  }
  if (!abriu) {
    const erro = aberturaAnotacao.find((r) => r && !r.ignorar && r.erro);
    falhar(erro?.erro || "Não consegui abrir o ícone amarelo de Anotações na linha do processo.");
  }
  anotar("janela de Anotações aberta");

  // A caixa de Anotações pode aparecer na própria página, num quadro interno
  // ou numa janela separada. Esperamos encontrá-la antes de escrever e salvar.
  let abaAnotacao = null;
  const limiteAnotacao = Date.now() + 30000;
  while (Date.now() < limiteAnotacao && !abaAnotacao) {
    await espera(500);
    const candidatas = await abasSei();
    const ordem = [
      ...candidatas.filter((tab) => tab.id === tabListagem),
      ...candidatas.filter((tab) => tab.id !== tabListagem && !abasAntes.has(tab.id)),
    ];
    for (const tab of ordem) {
      const estado = await perguntarNaAbaSei(tab, { type: "SEI_ANOTACAO_PRONTA" }).catch(() => []);
      if (estado.some((r) => r?.ok)) { abaAnotacao = tab; break; }
    }
  }
  if (!abaAnotacao?.id) falhar("A janela de Anotações não abriu após clicar no ícone amarelo.");

  const respostas = await salvarAnotacaoDireto(abaAnotacao.id, texto, apagar);
  const erroSalvar = respostas.find((r) => r?.erro);
  if (erroSalvar && !respostas.some((r) => r?.enviado)) falhar(erroSalvar.erro);
  // Uma resposta perdida no fechamento não provoca outro clique em Salvar.
  // Só registramos sucesso quando a listagem lê de volta o par correto.
  let confirmado = false;
  const limiteConfirmar = Date.now() + 15000;
  while (Date.now() < limiteConfirmar && !confirmado) {
    confirmado = apagar
      ? await confirmarAnotacaoVazia(tabListagem, processo)
      : await confirmarAnotacaoBloco(tabListagem, processo, numero, rg);
    if (!confirmado) await espera(500);
  }
  if (!confirmado) falhar("Não consegui confirmar a anotação salva na linha deste processo. Confira no SEI antes de tentar novamente.");
  anotar(apagar ? "anotação apagada e conferida na listagem" : `anotação conferida na listagem: ${texto}`);
  if (abaAnotacao.id !== tabListagem && !abasAntes.has(abaAnotacao.id)) {
    await chrome.tabs.remove(abaAnotacao.id).catch(() => {});
  }
}

// Executa uma função no mundo da página, em todos os quadros da aba.
async function emTodosQuadros(tabId, func, args = [], limiteMs = 8000) {
  // Limite de tempo: durante a navegação do SEI o executeScript pode ficar sem resposta.
  const r = await Promise.race([
    chrome.scripting.executeScript({ target: { tabId, allFrames: true }, world: "MAIN", func, args }).catch(() => []),
    espera(limiteMs).then(() => []),
  ]);
  return (r || []).map((x) => x.result).filter(Boolean);
}

async function aguardarQuadros(tabId, func, args, ms, anotar, rotulo, intervalo = 700) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    // Um quadro em navegação pode segurar o executeScript; sem teto curto cada
    // tentativa travaria a fila por até 8s. Sondas rápidas usam teto de 2,5s.
    const r = await emTodosQuadros(tabId, func, args, intervalo <= 300 ? 2500 : 8000);
    const ok = r.find((x) => x.ok);
    if (ok) return ok;
    await espera(intervalo);
  }
  const e = new Error(rotulo);
  e.log = [];
  throw e;
}

// A barra fixa não depende do carregamento dos quadros da árvore/documento.
async function aguardarBarraSei(tabId, func, args, ms, anotar, rotulo, intervalo = 200) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    let timer;
    const resultados = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: "MAIN", func, args }).catch(() => []),
      new Promise((resolve) => { timer = setTimeout(() => resolve([]), Math.min(1000, limite - Date.now())); }),
    ]);
    clearTimeout(timer);
    const ok = (resultados || []).map((x) => x.result).find((x) => x?.ok);
    if (ok) return ok;
    if (Date.now() < limite) await espera(intervalo);
  }
  const erro = new Error(rotulo);
  erro.log = [];
  throw erro;
}

// 4º fluxo: inclui o Despacho (autorização) no bloco de assinatura.
async function incluirBlocoAssinaturaSei(processo, bloco, blocoAssinatura, numeroDespacho) {
  const log = [];
  const anotar = (t) => { log.push(t); if (log.length > 60) log.shift(); };
  const falhar = (m) => { const e = new Error(m); e.log = log; throw e; };
  const alvoBloco = String(blocoAssinatura || "1425301").replace(/\D/g, "");

  anotar(`Abrindo processo ${processo}`);
  let abertura;
  try { abertura = await abrirProcessoEmAbaNova(processo, bloco, anotar); } catch (error) { anotar(error.message); falhar(error.message); }
  const tabId = abertura.tabProcessoId;
  // Fecha a aba do processo em qualquer saída (erro ou sucesso), para não
  // acumular abas do SEI abertas durante o lote.
  const fecharAbaProcesso = async (motivo) => {
    if (!tabId) return;
    if (tabId === abertura.tabOrigemId) {
      // O processo abriu na própria aba do bloco interno: volta no histórico
      // (como o botão Voltar do navegador) até a listagem do bloco reaparecer.
      await voltarNoHistorico(tabId, anotar);
      anotar("processo fechado, de volta ao bloco interno" + (motivo ? ` (${motivo})` : ""));
      return;
    }
    await chrome.tabs.remove(tabId).catch(() => {});
    anotar("aba do processo fechada" + (motivo ? ` (${motivo})` : ""));
  };

  // 1-2. Identifica e seleciona o Despacho na árvore.
  let escolhido;
  try {
    escolhido = await aguardarQuadros(tabId, (numero) => {
      const links = [...document.querySelectorAll("a")].filter((a) => /^\s*Despacho\s+\d{6,}/i.test(a.textContent || ""));
      if (!links.length) return null;
      let link = numero ? links.find((a) => (a.textContent || "").includes(numero)) : null;
      if (!link) link = links[links.length - 1];
      const n = ((link.textContent || "").match(/\d{6,}/) || [""])[0];
      link.click();
      return { ok: true, numero: n };
    }, [String(numeroDespacho || "").replace(/\D/g, "")], 20000, anotar, "Não encontrei o Despacho na árvore do processo.");
  } catch (e) { await fecharAbaProcesso("erro"); falhar(e.message); }
  anotar(`Despacho ${escolhido.numero} selecionado`);
  await espera(1500);

  // 3. Clica em "Incluir em Bloco de Assinatura".
  try {
    await aguardarQuadros(tabId, (numero) => {
      // Somente o ícone da barra do DOCUMENTO: título exato ou link acao=bloco_escolher.
      // Nunca o menu "Blocos de Assinatura" (acao=bloco_assinatura_listar).
      const el = [...document.querySelectorAll("a, img, button")].find((x) => {
        const href = (x.closest("a")?.getAttribute("href")) || "";
        if (/bloco_assinatura_listar|rel_bloco/i.test(href)) return false;
        const t = [x.getAttribute("title"), x.getAttribute("alt"), x.getAttribute("aria-label")].join(" ");
        return /incluir\s+em\s+bloco\s+de\s+assinatura/i.test(t) || /acao=bloco_escolher/i.test(href);
      });
      if (el) { (el.closest("a") || el).click(); return { ok: true }; }
      // A barra do documento ainda não apareceu: clica de novo no Despacho
      // (nunca usa o botão "Incluir em Bloco" do processo).
      const agora = Date.now();
      if (!window.__ultimoCliqueDespacho || agora - window.__ultimoCliqueDespacho > 3000) {
        const link = [...document.querySelectorAll("a")].find((a) => numero && /^\s*Despacho\s+\d{6,}/i.test(a.textContent || "") && (a.textContent || "").includes(numero));
        if (link) { window.__ultimoCliqueDespacho = agora; link.click(); }
      }
      return null;
    }, [escolhido.numero], 30000, anotar, "Não encontrei o botão Incluir em Bloco de Assinatura.");
  } catch (e) { await fecharAbaProcesso("erro"); falhar(e.message); }
  anotar("abrindo Incluir em Bloco de Assinatura");
  await espera(1500);

  // 4. Escolhe o bloco de assinatura.
  try {
    await aguardarQuadros(tabId, (alvo) => {
      const sel = [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.text.trim().startsWith(alvo)));
      if (!sel) return null;
      const opt = [...sel.options].find((o) => o.text.trim().startsWith(alvo));
      if (sel.value !== opt.value) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return { ok: true };
    }, [alvoBloco], 20000, anotar, `Não encontrei o bloco de assinatura ${alvoBloco} na lista.`);
  } catch (e) { await fecharAbaProcesso("erro"); falhar(e.message); }
  anotar(`bloco ${alvoBloco} escolhido`);
  await espera(2000);

  // 5. Confere o documento marcado e clica em Incluir.
  let inclusao;
  try {
    inclusao = await aguardarQuadros(tabId, (alvo, numero) => {
      const sel = [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.text.trim().startsWith(alvo)));
      if (!sel) return null;
      const opt = sel.options[sel.selectedIndex];
      if (!opt || !opt.text.trim().startsWith(alvo)) {
        const o = [...sel.options].find((x) => x.text.trim().startsWith(alvo));
        sel.value = o.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return null;
      }
      const linhas = [...document.querySelectorAll("tr")].filter((tr) => tr.querySelector("input[type=checkbox]") && /\d{6,}/.test(tr.textContent || ""));
      if (!linhas.length) return null;
      const linha = linhas.find((tr) => numero && (tr.textContent || "").includes(numero));
      if (numero && !linha) {
        return { ok: true, semLinha: true };
      }
      for (const tr of linhas) {
        const cb = tr.querySelector("input[type=checkbox]");
        const deveMarcar = !numero || tr === linha;
        if (cb.checked !== deveMarcar) cb.click();
      }
      const btn = [...document.querySelectorAll("button, input[type=submit], input[type=button]")].find(
        (b) => /^\s*incluir\s*$/i.test(b.textContent || b.value || ""),
      );
      if (!btn) return null;
      btn.click();
      return { ok: true };
    }, [alvoBloco, escolhido.numero], 20000, anotar, "Não consegui marcar o Despacho e clicar em Incluir.");
  } catch (e) { await fecharAbaProcesso("erro"); falhar(e.message); }
  if (inclusao.semLinha) {
    await fecharAbaProcesso("despacho já no bloco");
    falhar(`O Despacho ${escolhido.numero} não aparece como disponível (provavelmente já está no bloco ${alvoBloco}).`);
  }
  anotar("Incluir acionado");
  await espera(2500);

  await fecharAbaProcesso();
  const tabListagem = await voltarParaListagem(abertura.tabOrigemId, bloco, anotar).catch(() => null);
  if (tabListagem) await chrome.tabs.update(tabListagem, { active: true }).catch(() => {});
  anotar("de volta ao bloco interno");
  return { numero: escolhido.numero, blocoAssinatura: alvoBloco, log };
}

// Endereço do formulário de Pesquisa Rápida do SEI (com infra_hash da sessão),
// capturado da barra fixa de uma tela de processo. Com ele, a próxima pesquisa
// é enviada direto, sem esperar o campo Pesquisar nem recarregar a tela inicial.
let pesquisaRapidaSei = null;
async function lerPesquisaRapida() {
  if (pesquisaRapidaSei) return pesquisaRapidaSei;
  try { pesquisaRapidaSei = (await chrome.storage.session.get("pesquisaRapidaSei")).pesquisaRapidaSei || null; } catch {}
  return pesquisaRapidaSei;
}
function guardarPesquisaRapida(p) {
  if (!p || !p.action || !/^https:\/\/sei\.rj\.gov\.br\//i.test(p.action)) return;
  pesquisaRapidaSei = p;
  try { chrome.storage.session.set({ pesquisaRapidaSei: p }).catch(() => {}); } catch {}
}

// Envia a Pesquisa Rápida criando o formulário no quadro principal.
// Funciona em qualquer tela do SEI (inclusive rel_bloco_protocolo_listar).
function pesquisaDiretaSei(n, p) {
  if (window !== window.top || !document.body || !p || !p.action) return null;
  const form = document.createElement("form");
  form.method = p.metodo || "post";
  form.action = p.action;
  form.style.display = "none";
  const campo = document.createElement("input");
  campo.type = "hidden";
  campo.name = p.nome || "txtPesquisaRapida";
  campo.value = n;
  form.appendChild(campo);
  document.body.appendChild(form);
  HTMLFormElement.prototype.submit.call(form);
  return { ok: true, via: "direta" };
}

// 5º fluxo: pesquisa rápida do processo e inclusão no bloco interno de destino.
// Procura a tela do processo na aba do bloco e em abas abertas depois da
// pesquisa. Sondas curtas no quadro principal; retorna a aba que abriu.
let abaBlocoInternoId = null;
// Escolha do bloco e OK rodam DENTRO do quadro da janela Selecionar Bloco
// (como na 3.5.4, que incluía corretamente). Antes do clique grava um recibo no
// quadro principal: se o diálogo fechar e a resposta se perder, a próxima sonda
// lê o recibo e não repete o OK. Recibo registra envio, não substitui o fechamento.
const CHAVE_RECIBO_BLOCO = "sismatbel:envioBlocoInterno";
function lerReciboBlocoInternoSei(alvo, numero, tentativa) {
  if (window !== window.top) return null;
  let recibo = window.__envioBlocoInterno;
  try { recibo = JSON.parse(window.sessionStorage.getItem("sismatbel:envioBlocoInterno") || "null") || recibo; } catch {}
  return recibo?.tentativa === tentativa && recibo.alvo === alvo && recibo.numero === numero ? { ok: true, ...recibo } : null;
}
function selecionarBlocoInternoSei(alvo, numero, tentativa) {
  const chave = "sismatbel:envioBlocoInterno";
  let topo = window;
  try { if (window.top && window.top.sessionStorage) topo = window.top; } catch {}
  let recibo = topo.__envioBlocoInterno;
  try { recibo = JSON.parse(topo.sessionStorage.getItem(chave) || "null") || recibo; } catch {}
  if (recibo?.tentativa === tentativa && recibo.alvo === alvo && recibo.numero === numero) return { ok: true, ...recibo };
  const linha = [...document.querySelectorAll("tr")].find((tr) => tr.querySelector("input[type=radio]") && [...tr.querySelectorAll("td")].some((td) => td.textContent.trim() === alvo));
  if (!linha) return null;
  const radio = linha.querySelector("input[type=radio]");
  if (!radio.checked) radio.click();
  if (!radio.checked) return null;
  const ok = [...document.querySelectorAll("button, input[type=submit], input[type=button]")].find((b) => /^\s*ok\s*$/i.test(b.textContent || b.value || ""));
  if (!ok) return null;
  recibo = { tentativa, alvo, numero, descricao: linha.textContent.replace(/\s+/g, " ").trim(), enviado: true };
  window.__alertaSei = "";
  try { topo.__alertaSei = ""; } catch {}
  const original = window.alert;
  window.alert = (m) => { window.__alertaSei = String(m || ""); try { topo.__alertaSei = window.__alertaSei; } catch {} };
  setTimeout(() => { window.alert = original; }, 8000);
  topo.__envioBlocoInterno = recibo;
  try { topo.sessionStorage.setItem(chave, JSON.stringify(recibo)); } catch {}
  try { ok.click(); } catch (e) {
    topo.__envioBlocoInterno = null;
    try { topo.sessionStorage.removeItem(chave); } catch {}
    window.alert = original;
    throw e;
  }
  return { ok: true, ...recibo };
}
async function enviarOkBlocoInterno(tabId, alvo, numero, ms) {
  const tentativa = `${Date.now()}-${Math.random()}`;
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    // 1º lê o recibo (resposta perdida do quadro destruído): nunca clica OK duas vezes.
    let timer;
    const lido = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, world: "MAIN", func: lerReciboBlocoInternoSei, args: [alvo, numero, tentativa] }).catch(() => []),
      new Promise((resolve) => { timer = setTimeout(() => resolve([]), 1000); }),
    ]);
    clearTimeout(timer);
    const recibo = (lido || []).map((x) => x.result).find((x) => x?.ok);
    if (recibo) return recibo;
    const r = await emTodosQuadros(tabId, selecionarBlocoInternoSei, [alvo, numero, tentativa], 2500);
    const ok = r.find((x) => x.ok);
    if (ok) return ok;
    await espera(200);
  }
  const e = new Error(`Não encontrei o bloco ${alvo} na janela Selecionar Bloco.`);
  e.log = [];
  throw e;
}
// Depois do OK, abre o link real da linha recém-incluída. Nunca inventa URL
// nem pesquisa o próximo número na listagem do bloco.
function clicarProcessoIncluidoSei(numero) {
  if (window !== window.top) return null;
  const normalizar = (texto) => String(texto || "").replace(/[\s\u200B-\u200D\uFEFF]/g, "").replace(/^SEI[-–—]?/i, "");
  const alvo = normalizar(numero);
  if (!/^\d+\/\d+\/\d{4}$/.test(alvo)) return null;
  const visivel = (el, quadro = false) => {
    try {
      const estilo = el.ownerDocument?.defaultView?.getComputedStyle(el);
      if (el.hidden || estilo?.display === "none" || estilo?.visibility === "hidden" || estilo?.visibility === "collapse") return false;
      // <frame> de frameset pode não expor retângulos apesar de estar ativo.
      return (quadro && String(el.tagName).toLowerCase() === "frame") || el.getClientRects().length > 0;
    } catch { return false; }
  };
  const corresponde = (texto) => {
    const limpo = normalizar(texto);
    const numeros = limpo.match(/\d+\/\d+\/\d{4}/g) || [];
    return numeros.length === 1 && numeros[0] === alvo && !new RegExp(`\\d${alvo.replace(/\//g, "\\/")}|${alvo.replace(/\//g, "\\/")}\\d`).test(limpo);
  };
  const procurar = (doc, profundidade = 0) => {
    if (!doc || profundidade > 8) return null;
    for (const link of doc.querySelectorAll("a[href]")) {
      if (!visivel(link)) continue;
      try {
        const url = new URL(link.getAttribute("href"), doc.baseURI);
        if (url.origin !== "https://sei.rj.gov.br") continue;
        if (/documento_visualizar|documento_consultar|protocolo_visualizar/i.test(url.searchParams.get("acao") || "")) continue;
        const texto = link.textContent || link.innerText || "";
        // Primeiro identifica o número exibido; URL só serve para links sem número no rótulo.
        const temNumero = /\d+\/\d+\/\d{4}/.test(normalizar(texto));
        if (!corresponde(texto) && (temNumero || !corresponde(link.getAttribute("title") || link.getAttribute("aria-label") || "") && !corresponde(decodeURIComponent(url.href)))) continue;
      } catch { continue; }
      return link;
    }
    for (const frame of doc.querySelectorAll("iframe, frame")) {
      if (!visivel(frame, true)) continue;
      try { const link = procurar(frame.contentDocument, profundidade + 1); if (link) return link; } catch {}
    }
    return null;
  };
  const link = procurar(document);
  if (!link) return null;
  link.click();
  return { ok: true, href: link.getAttribute("href") };
}

async function aguardarAbaDoProcesso(tabId, antes, func, args, ms) {
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    let candidatas = [tabId];
    try {
      if (chrome.tabs?.query) {
        const novas = (await chrome.tabs.query({})).filter((t) => {
          if (t.id === tabId) return false;
          const url = t.url || t.pendingUrl || "";
          try { return (!url && !antes.has(t.id)) || new URL(url).hostname === SEI; } catch { return false; }
        }).map((t) => t.id);
        candidatas = [...novas, tabId];
      }
    } catch {}
    // A Pesquisa Rápida também pode reutilizar uma aba antiga. Uma aba lenta
    // não pode segurar a resposta de outra que já contém o processo correto.
    try {
      return await Promise.any(candidatas.map(async (id) => {
        const ok = await aguardarBarraSei(id, func, args, 400, () => {}, "", 100);
        return { ...ok, tabId: id };
      }));
    } catch {}
    await espera(150);
  }
  throw new Error("pesquisa sem resposta");
}

async function incluirBlocoInternoSei(processo, blocoDestino) {
  const log = [];
  const anotar = (t) => { log.push(t); if (log.length > 60) log.shift(); };
  const falhar = (m) => { const e = new Error(m); e.log = log; throw e; };
  const alvo = String(blocoDestino || "1444034").replace(/\D/g, "");
  const numero = String(processo || "").toUpperCase().replace(/^SEI-?/, "").trim();
  if (!/^\d+\/\d+\/\d{4}$/.test(numero)) falhar(`Número de processo inválido: ${processo}`);
  // Entre inclusões, lembra a tela do SEI recém-incluído: é nela que a
  // próxima Pesquisa Rápida deve ser executada, conforme o fluxo manual.
  let tab = abaBlocoInternoId && chrome.tabs?.get ? await chrome.tabs.get(abaBlocoInternoId).catch(() => null) : null;
  try { if (tab && new URL(tab.url || "").hostname !== SEI) tab = null; } catch { tab = null; }
  if (!tab) tab = await abaSei();
  const tabId = tab.id;
  abaBlocoInternoId = tabId;

  // 1-2. Coloca o número no campo Pesquisar e aciona a pesquisa rápida.
  anotar(`Pesquisando ${numero}`);
  const pesquisar = (n) => {
    if (window !== window.top) return null;
    const capturar = (doc) => {
      try {
        const f = doc.querySelector("form#frmProtocoloPesquisaRapida, form[action*=pesquisa_rapida i]") || doc.querySelector("#txtPesquisaRapida")?.form;
        if (!f || !f.getAttribute("action")) return null;
        const c = f.querySelector("input[type=text], input[type=search], input:not([type])");
        return { action: new URL(f.getAttribute("action"), doc.baseURI).href, metodo: (f.getAttribute("method") || "post").toLowerCase(), nome: c?.name || "txtPesquisaRapida" };
      } catch { return null; }
    };
    // Após o OK o SEI cai em rel_bloco_protocolo_listar, que tem o campo
    // Pesquisar no cabeçalho (canto superior direito). Usa esse campo da
    // própria tela: digita o próximo SEI e aciona a lupa "Pesquisa Rápida".
    const seletores = [
      "#txtPesquisaRapida", "input[name=txtPesquisaRapida]",
      "input[id*=PesquisaRapida i]", "input[name*=PesquisaRapida i]",
      "form[id*=PesquisaRapida i] input[type=text]", "form[action*=pesquisa_rapida i] input[type=text]",
      "input[type=text][placeholder*=Pesquis i]", "input[type=search]",
    ];
    const visivel = (el) => { try { return el.getClientRects().length > 0; } catch { return false; } };
    const achar = (doc) => {
      let reserva = null;
      for (const s of seletores) {
        try {
          for (const c of doc.querySelectorAll(s)) { if (visivel(c)) return c; reserva = reserva || c; }
        } catch {}
      }
      return reserva;
    };
    let campo = achar(document);
    if (!campo) {
      for (const f of document.querySelectorAll("iframe, frame")) {
        try { campo = achar(f.contentDocument); } catch {}
        if (campo) break;
      }
    }
    if (!campo) return null;
    const doc = campo.ownerDocument;
    const pesquisa = capturar(doc);
    try { campo.focus(); } catch {}
    campo.value = n;
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    campo.dispatchEvent(new Event("change", { bubbles: true }));
    const form = campo.form || campo.closest("form");
    // Botão/lupa "Pesquisa Rápida" ao lado do campo (como o usuário faz).
    const escopo = form || campo.parentElement || doc;
    const lupa = escopo.querySelector("#spnPesquisaRapida, #imgPesquisaRapida, [id*=PesquisaRapida i] img, img[title*=Pesquisa i], a[title*=Pesquisa i], button[title*=Pesquisa i], a[onclick*=PesquisaRapida i], input[type=image], button[type=submit]")
      || doc.querySelector("#spnPesquisaRapida, #imgPesquisaRapida, img[title*=Pesquisa R i], a[onclick*=PesquisaRapida i]");
    if (lupa && lupa !== campo) { (lupa.closest("a, button") || lupa).click(); return { ok: true, via: "lupa", pesquisa }; }
    if (form) {
      try { form.requestSubmit ? form.requestSubmit() : form.submit(); } catch { try { form.submit(); } catch { return null; } }
      return { ok: true, via: "form", pesquisa };
    }
    for (const tipo of ["keydown", "keypress", "keyup"]) {
      campo.dispatchEvent(new KeyboardEvent(tipo, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
    }
    return { ok: true, via: "enter", pesquisa };
  };
  // Executa só no quadro principal e lê os quadros internos diretamente:
  // quadros em navegação não seguram a sonda.
  const abriu = (n) => {
    if (window !== window.top) return null;
    // A listagem do bloco/tela inicial pode mostrar o número sem o processo
    // ter sido aberto; só conta a tela do processo.
    if (/rel_bloco_protocolo_listar|procedimento_controlar|bloco_listar/i.test(location.href)) return null;
    const procurar = (doc, prof) => {
      if (!doc || prof > 4) return false;
      if ([...doc.querySelectorAll("a, span")].some((x) => (x.textContent || "").trim().replace(/^SEI-?/i, "") === n)) return true;
      for (const f of doc.querySelectorAll("iframe, frame")) {
        try { if (procurar(f.contentDocument, prof + 1)) return true; } catch {}
      }
      return false;
    };
    if (!procurar(document, 0)) return null;
    // Guarda o formulário da barra fixa para a próxima pesquisa ser direta.
    let pesquisa = null;
    try {
      const f = document.querySelector("form#frmProtocoloPesquisaRapida, form[action*=pesquisa_rapida i]") || document.querySelector("#txtPesquisaRapida")?.form;
      if (f && f.getAttribute("action")) {
        const c = f.querySelector("input[type=text], input[type=search], input:not([type])");
        pesquisa = { action: new URL(f.getAttribute("action"), document.baseURI).href, metodo: (f.getAttribute("method") || "post").toLowerCase(), nome: c?.name || "txtPesquisaRapida" };
      }
    } catch {}
    return { ok: true, pesquisa };
  };
  let aberto = false;
  let continuacaoPronta = false;
  let tp = tabId; // aba onde o processo abriu (a mesma ou uma aba nova)
  let abasAntes = new Set();
  try { if (chrome.tabs?.query) abasAntes = new Set((await chrome.tabs.query({})).map((t) => t.id)); } catch {}
  const direta = await lerPesquisaRapida();
  try {
    try {
      const r = await aguardarBarraSei(tabId, pesquisar, [numero], 2500, anotar, "Não encontrei o campo Pesquisar do SEI.", 100);
      guardarPesquisaRapida(r.pesquisa);
      anotar(`pesquisa rápida pelo campo Pesquisar (${r.via})`);
    } catch (e) {
      if (!direta) throw e;
      await aguardarBarraSei(tabId, pesquisaDiretaSei, [numero, direta], 2000, anotar, "Não consegui enviar a Pesquisa Rápida.", 100);
      anotar("pesquisa rápida enviada direto");
    }
    // Pesquisa enviada uma única vez. Não repetir cliques ou recarregar a
    // listagem quando a confirmação estiver em outra aba do navegador.
    const ok = await aguardarAbaDoProcesso(tabId, abasAntes, abriu, [numero], 12000);
    guardarPesquisaRapida(ok.pesquisa);
    tp = ok.tabId;
    if (tp !== tabId) anotar("processo localizado em outra aba");
    aberto = true;
  } catch (e) { falhar(e.message); }
  if (!aberto) falhar(`O processo ${numero} não abriu na pesquisa rápida (verifique o número).`);
  anotar("processo aberto");
  try {

    // 3. Com o processo aberto, clica em "Incluir em Bloco" (nunca "de Assinatura").
    try {
      await aguardarQuadros(tp, (n) => {
        const rotulo = (x) => [x.getAttribute("title"), x.getAttribute("alt"), x.getAttribute("aria-label"), x.textContent].join(" ").replace(/\s+/g, " ");
        const el = [...document.querySelectorAll("a, img, button")].find((x) => {
          const t = rotulo(x);
          const href = (x.closest("a")?.getAttribute("href") || "") + " " + (x.closest("a")?.getAttribute("onclick") || "");
          if (/assinatura|reuni/i.test(t) || /bloco_assinatura|bloco_reuniao|acao=bloco_escolher/i.test(href)) return false;
          return /incluir\s+(em|no)\s+bloco/i.test(t) || /rel_bloco_protocolo_cadastrar/i.test(href);
        });
        if (!el) return null;
        // A barra de comandos fica em ifrVisualizacao e a árvore em ifrArvore:
        // o processo já foi confirmado acima, então não exige ambos no mesmo quadro.
        (el.closest("a") || el).click();
        return { ok: true };
      }, [numero], 30000, anotar, `O processo ${numero} não abriu ou não encontrei o botão Incluir em Bloco.`, 200);
    } catch (e) { falhar(e.message); }
    anotar("abrindo Selecionar Bloco");

    // 4-5. Marca o bloco de destino e clica em OK.
    let r;
    try {
      const tentativa = `${Date.now()}-${Math.random()}`;
      r = await aguardarBarraSei(tp, selecionarBlocoInternoSei, [alvo, numero, tentativa], 25000, anotar, `Não consegui confirmar o envio do OK para o bloco ${alvo}.`, 100);
    } catch (e) { falhar(e.message); }
    anotar(`bloco escolhido: ${r.descricao}`);
    // O SEI mantém linhas/frames ocultos e camadas de fundo (.infraFundoTransparente)
    // depois do OK. Só a janela Selecionar Bloco VISÍVEL impede a próxima pesquisa;
    // o fundo genérico não conta. Ausência de resposta nunca confirma inclusão.
    let fechamento;
    try {
      fechamento = await aguardarBarraSei(tp, (a) => {
        if (window !== window.top) return null;
        const visivel = (el) => Boolean(el && el.getClientRects().length && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden");
        const dialogoUrl = /rel_bloco_protocolo_cadastrar|bloco_selecionar/i;
        const janelaAberta = (doc, prof = 0) => {
          if (!doc || prof > 4) return false;
          if ([...doc.querySelectorAll("tr")].some((tr) => visivel(tr) && tr.querySelector("input[type=radio]") && [...tr.querySelectorAll("td")].some((td) => td.textContent.trim() === a))) return true;
          for (const frame of doc.querySelectorAll("iframe, frame")) {
            if (!visivel(frame)) continue;
            // Quadros comuns em navegação não são janelas de seleção do bloco.
            let dialogo = dialogoUrl.test(frame.getAttribute?.("src") || "");
            try {
              const interno = frame.contentDocument;
              if (!dialogo && interno?.location) dialogo = dialogoUrl.test(String(interno.location.href || ""));
              if (dialogo) return true;
              if (interno && janelaAberta(interno, prof + 1)) return true;
            } catch { if (dialogo) return true; }
          }
          return false;
        };
        return janelaAberta(document) ? null : { ok: true, msg: window.__alertaSei || "" };
      }, [alvo], 10000, anotar, "O SEI não confirmou o fechamento da janela Selecionar Bloco após o OK.", 150);
    } catch (e) { falhar(e.message); }

    // 6. Confere mensagens do SEI após o OK.
    const msg = fechamento.msg || "";
    if (msg) {
      anotar(`SEI: ${msg}`);
      if (!/j[aá]\s+(consta|est[aá]|inclu)|sucesso|inclu[ií]do/i.test(msg)) falhar(`SEI: ${msg}`);
    }
    // 7. Inclusão confirmada: a próxima Pesquisa Rápida usa o campo Pesquisar
    // da própria tela atual (listagem do bloco), sem abrir links nem esperar abas.
    anotar(`processo incluído no bloco ${alvo}`);
    abaBlocoInternoId = tp;
    continuacaoPronta = true;
    anotar("pronto para pesquisar o próximo SEI na mesma tela");
    return { processo: numero, bloco: alvo, jaIncluido: /j[aá]\s+(consta|est[aá]|inclu)/i.test(msg), mensagem: msg, log };
  } finally {
    // A tela reaberta pelo link fica disponível para a próxima pesquisa.
    // Somente em falha mantém a limpeza anterior da aba auxiliar.
    if (!continuacaoPronta && tp !== tabId && chrome.tabs?.remove) {
      await chrome.tabs.remove(tp).catch(() => {});
      await chrome.tabs.update(tabId, { active: true }).catch(() => {});
    }
  }
}

// Garante que a aba informada esteja de novo na listagem do bloco interno,
// com a lista de processos carregada. Se ela navegou para dentro do processo,
// recarregamos a listagem do bloco na própria aba.
async function temListaBloco(id) {
  const r = await perguntarNaAbaSei({ id }, { type: "SEI_PROCESSOS" }).catch(() => []);
  return r.some((x) => (x.processos || []).length);
}

// Volta no histórico da aba até a listagem do bloco interno aparecer.
async function voltarNoHistorico(tabId, anotar = () => {}) {
  for (let passo = 0; passo < 4; passo++) {
    if (await temListaBloco(tabId)) return true;
    await chrome.tabs.goBack(tabId).catch(() => {});
    const limite = Date.now() + 8000;
    while (Date.now() < limite) {
      await espera(800);
      if (await temListaBloco(tabId)) { anotar("listagem do bloco interno recarregada"); return true; }
    }
  }
  return temListaBloco(tabId);
}

async function voltarParaListagem(tabId, bloco, anotar = () => {}) {
  const temLista = temListaBloco;
  if (await temLista(tabId)) return tabId;
  if (await voltarNoHistorico(tabId, anotar)) return tabId;

  const numeroBloco = String(bloco || "").replace(/\D/g, "");
  if (numeroBloco) {
    anotar("voltando para a listagem do bloco");
    const url = `https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_bloco_listar&id_bloco=${numeroBloco}`;
    await chrome.tabs.update(tabId, { url }).catch(() => {});
    const limite = Date.now() + 30000;
    while (Date.now() < limite) {
      await espera(1500);
      if (await temLista(tabId)) return tabId;
    }
  }
  // Última tentativa: qualquer outra aba do SEI que ainda mostre a listagem.
  for (const tab of await abasSei()) {
    if (tab.id !== tabId && (await temLista(tab.id))) return tab.id;
  }
  const erro = new Error("Não consegui voltar para a listagem do bloco interno para gravar a anotação.");
  erro.log = [];
  throw erro;
}

// Lê o último resultado guardado pelo motor, em qualquer aba do SEI ainda aberta.
async function resultadoGuardado(tabPreferido) {
  const tabs = await abasSei();
  const ordem = [...tabs].sort((a) => (a.id === tabPreferido ? -1 : 1));
  for (const tab of ordem) {
    const r = await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: () => {
          try {
            const bruto = localStorage.getItem("SEI_ULTIMO_RESULTADO");
            if (!bruto) return null;
            localStorage.removeItem("SEI_ULTIMO_RESULTADO");
            return JSON.parse(bruto);
          } catch (_) {
            return null;
          }
        },
      })
      .catch(() => null);
    const dado = r?.[0]?.result;
    if (dado?.numero) return dado;
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
async function gerarDespachoPorPassos(modelo, tabProcessoId, anotar, falhar, log, antes) {
  let salvo = false;
  const fim = Date.now() + 90000;
  while (Date.now() < fim && !salvo) {
    const respostas = await perguntarAoSei({ type: "SEI_DESPACHO_PASSO", modelo }, tabProcessoId).catch(() => []);
    for (const r of respostas) {
      if (!r?.etapa || r.etapa === "aguardando") continue;
      anotar(`${r.etapa} — ${(r.tela?.titulo || r.url || "").slice(0, 60)}`);
    }
    salvo = respostas.some((r) => r.etapa === "salvo");
    if (!salvo) await espera(1200);
  }
  if (!salvo) falhar("Não consegui concluir a geração do Despacho. Deixe o processo aberto no SEI e tente de novo.");

  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    await espera(1500);
    const respostas = await perguntarAoSei({ type: "SEI_NUMERO" }, tabProcessoId).catch(() => []);
    const novos = [];
    for (const r of respostas) for (const d of r.despachos || []) if (d.numero && !antes.has(d.numero)) novos.push(d.numero);
    if (novos.length) return { numero: novos.at(-1), rg: respostas.map((r) => r.rg).find(Boolean) || "", log };
  }
  falhar("O Despacho foi salvo, mas não consegui ler o novo número na árvore do processo.");
}

// ============= Impressão de carteirinhas (2 vias automáticas) =============

// Abre (ou reutiliza) a aba do SisMatBel na ficha de cautelas do RG.
async function abrirFichaOficial(rg) {
  const target = `http://${OFFICIAL}/sismatbel/rg_cautelas.php?rg=${encodeURIComponent(rg)}`;
  let tab = await findOfficialTab();
  if (tab?.id) {
    if (tab.url !== target) {
      tab = await chrome.tabs.update(tab.id, { url: target, active: true });
      await waitForTab(tab.id);
    } else {
      await chrome.tabs.update(tab.id, { active: true });
      await reloadAndWait(tab.id);
      tab = await chrome.tabs.get(tab.id);
    }
  } else {
    tab = await chrome.tabs.create({ url: target, active: true });
    if (!tab.id) throw new Error("Não foi possível abrir o SisMatBel.");
    await waitForTab(tab.id);
  }
  if (!tab?.id) throw new Error("A aba do SisMatBel não foi encontrada.");
  return tab;
}

// Clica no botão "Imprimir Carteirinha" no rodapé da ficha do militar.
// A ficha carrega depois da busca (modal RG + Buscar), então tenta por até 20s,
// em todos os frames, preenchendo o RG no modal se ele estiver visível.
async function clicarImprimirCarteirinha(tabId, rg) {
  rg = String(rg || "").trim();
  const fim = Date.now() + 20000;
  let buscou = false;
  while (Date.now() < fim) {
    const r = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: "MAIN",
      args: [rg, buscou],
      func: (rg, buscou) => {
        const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        const textoDe = (el) => norm(el.value || el.innerText || el.textContent || el.title || el.getAttribute("aria-label"));
        const visivel = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
        const clicaveis = [...document.querySelectorAll("button, input[type=button], input[type=submit], a, [onclick], [role=button], .btn")];
        // O SisMatBel grafa "Imprimir Carterinha" (sem o "i"); aceita as variantes.
        const ehCarteirinha = (s) => !!s && /cart[a-z]{0,4}inha/.test(s);
        const acao = (el) => textoDe(el) + " " + norm((el.getAttribute("onclick") || "") + " " + (el.getAttribute("href") || "") + " " + (el.getAttribute("data-url") || ""));
        const alvo =
          clicaveis.find((el) => visivel(el) && /imprimir/.test(textoDe(el)) && ehCarteirinha(textoDe(el))) ||
          clicaveis.find((el) => visivel(el) && ehCarteirinha(acao(el))) ||
          clicaveis.find((el) => /imprimir/.test(textoDe(el)) && ehCarteirinha(textoDe(el))) ||
          clicaveis.find((el) => ehCarteirinha(acao(el))) ||
          (() => {
            // Fallback: botão ao lado de "Imprimir Certificado" no mesmo bloco de ações.
            const cert = clicaveis.find((el) => /imprimir\s*certificado|imprimir\s*certidao/.test(textoDe(el)));
            if (!cert) return null;
            let bloco = cert.parentElement;
            for (let i = 0; i < 3 && bloco; i++) {
              const vizinho = [...bloco.querySelectorAll("button, input[type=button], input[type=submit], a, [onclick], [role=button], .btn")]
                .find((el) => el !== cert && visivel(el) && /cart/.test(acao(el)) && !/certificado|certidao/.test(textoDe(el)));
              if (vizinho) return vizinho;
              bloco = bloco.parentElement;
            }
            return null;
          })();
        if (alvo) {
          alvo.scrollIntoView({ block: "center" });
          alvo.click();
          return { ok: true };
        }
        if (!buscou) {
          const campo = [...document.querySelectorAll("input")].find((i) => visivel(i) && i.type !== "hidden" && /rg/i.test((i.name || "") + (i.id || "") + (i.placeholder || "")))
            || [...document.querySelectorAll(".modal input[type=text], .modal input[type=number], .modal input:not([type])")].find(visivel);
          if (campo) {
            campo.focus();
            campo.value = rg;
            campo.dispatchEvent(new Event("input", { bubbles: true }));
            campo.dispatchEvent(new Event("change", { bubbles: true }));
            const botao = clicaveis.find((el) => visivel(el) && /^buscar|pesquisar/.test(textoDe(el)));
            if (botao) botao.click();
            else campo.form?.requestSubmit?.();
            return { ok: false, buscou: true };
          }
        }
        return { ok: false };
      },
    }).catch(() => []);
    if (r.some((x) => x?.result?.ok)) return true;
    if (r.some((x) => x?.result?.buscou)) buscou = true;
    await new Promise((res) => setTimeout(res, 700));
  }
  return false;
}

// A carteirinha pode abrir em nova aba/janela ou na própria aba da ficha.
async function aguardarAbaImpressao(antes, tabFichaId, limiteMs = 20000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const tabs = await chrome.tabs.query({});
    const novas = tabs.filter((t) => {
      if (!t.id || antes.has(t.id)) return false;
      try { return new URL(t.url || "").hostname === OFFICIAL; } catch { return false; }
    });
    const impressao = novas.find((t) => /cart[a-z]{0,4}inha|imprim/i.test(t.url || "")) || novas[0];
    if (impressao?.id) return impressao.id;
    const ficha = tabs.find((t) => t.id === tabFichaId);
    if (ficha && /cart[a-z]{0,4}inha|imprim/i.test(ficha.url || "")) return tabFichaId;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("A tela de impressão da carteirinha não abriu.");
}

// Duplica o conteúdo da carteirinha em 2 vias (com quebra de página) e imprime.
// window.print() bloqueia até o operador confirmar ou cancelar a impressão.
async function duplicarEImprimir(tabId, modoSdPm, vias = 2) {
  const r = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    args: [!!modoSdPm, Math.max(1, Math.min(5, Number(vias) || 2))],
    func: (trocarSdPm, totalVias) => {
      try {
        if (trocarSdPm && !document.body.dataset.sdPm) {
          document.body.dataset.sdPm = "1";
          const re = /\bAL(?:UNO)?\.?\s*(?:-\s*)?CFP\b/gi;
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const nos = [];
          while (walker.nextNode()) nos.push(walker.currentNode);
          for (const n of nos) if (re.test(n.nodeValue)) { re.lastIndex = 0; n.nodeValue = n.nodeValue.replace(re, "SD PM"); }
          document.querySelectorAll("input[value]").forEach((i) => { if (re.test(i.value)) { re.lastIndex = 0; i.value = i.value.replace(re, "SD PM"); } });
        }
        if (!document.body.dataset.duasVias) {
          document.body.dataset.duasVias = "1";
          const via1 = document.createElement("div");
          via1.className = "via-carteirinha";
          while (document.body.firstChild) via1.appendChild(document.body.firstChild);
          document.body.appendChild(via1);
          for (let v = 2; v <= totalVias; v++) {
            const copia = via1.cloneNode(true);
            copia.className = "via-carteirinha via-carteirinha-2";
            document.body.appendChild(copia);
          }
          const estilo = document.createElement("style");
          estilo.textContent =
            ".via-carteirinha-2 { page-break-before: always; break-before: page; }" +
            "button, input, select, textarea, .noprint, .no-print { display: none !important; }";
          document.head.appendChild(estilo);
        }
        window.print();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    },
  });
  const res = r?.[0]?.result;
  if (!res?.ok) throw new Error(res?.error || "Não consegui preparar as vias para impressão.");
}

async function imprimirCarteirinha(payload) {
  const rg = String(payload?.rg || "").replace(/\D/g, "");
  if (!rg) throw new Error("Informe o RG para imprimir a carteirinha.");
  const operationId = crypto.randomUUID();
  await saveStatus(operationId, { operationId, state: "preparando", message: `Abrindo a ficha do RG ${rg}...` });
  (async () => {
    try {
      const ficha = await abrirFichaOficial(rg);
      await saveStatus(operationId, { state: "executando", message: "Procurando o botão Imprimir Carteirinha..." });
      const antes = new Set((await chrome.tabs.query({})).map((t) => t.id).filter(Boolean));
      const clicou = await clicarImprimirCarteirinha(ficha.id, rg);
      if (!clicou) throw new Error("Não encontrei o botão Imprimir Carteirinha na ficha. Confira se o RG existe no SisMatBel.");
      const abaImpressao = await aguardarAbaImpressao(antes, ficha.id);
      const info = await chrome.tabs.get(abaImpressao).catch(() => null);
      if (info && info.status !== "complete") await waitForTab(abaImpressao).catch(() => {});
      const vias = Number(payload?.vias) === 3 ? 3 : 2;
      await saveStatus(operationId, { state: "executando", message: `Preparando as ${vias} vias e abrindo a tela de impressão...` });
      await duplicarEImprimir(abaImpressao, payload?.modoSdPm === true, vias);
      if (abaImpressao !== ficha.id) await chrome.tabs.remove(abaImpressao).catch(() => {});
      else await chrome.tabs.goBack(abaImpressao).catch(() => {});
      await saveStatus(operationId, { state: "concluido", message: `Carteirinha do RG ${rg} enviada para impressão em ${vias} vias.` });
    } catch (error) {
      await saveStatus(operationId, { state: "erro", message: "Não foi possível imprimir a carteirinha.", error: error.message });
    }
  })();
  return operationId;
}


async function baixarRelatoriosSisMatBel() {
  const aba = (await chrome.tabs.query({})).find((t) => /sismatbel\.pmerj\.rj\.gov\.br/i.test(t.url || ""));
  if (!aba?.id) throw new Error("Abra o SisMatBel (já logado) em uma aba do Chrome e tente de novo.");
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: aba.id },
    func: async () => {
      const base = location.origin + "/sismatbel/";
      const nomes = { armas: "planilhacautela-arma-municao.php", municoes: "planilhacautela-municao.php", coletes: "planilhacautela-colete.php" };
      const saida = [];
      for (const [tipo, arq] of Object.entries(nomes)) {
        const resp = await fetch(base + arq, { credentials: "include" });
        if (!resp.ok) throw new Error(`Relatório de ${tipo}: HTTP ${resp.status}`);
        const bytes = new Uint8Array(await resp.arrayBuffer());
        let bin = "";
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        saida.push({ tipo, nome: arq, base64: btoa(bin) });
      }
      return saida;
    },
  });
  if (!r?.result) throw new Error("O SisMatBel não devolveu os relatórios. Confira se está logado.");
  return r.result;
}

chrome.runtime.onMessageExternal.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === "SISMATBEL_PING") {
      sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
      return;
    }
    if (message?.type === "SISMATBEL_MODO_GET") {
      sendResponse({ ok: true, modo: await lerModoOperacao(), version: chrome.runtime.getManifest().version });
      return;
    }
    if (message?.type === "SISMATBEL_MODO_SET") {
      const modo = await definirModoOperacao(message.modo);
      sendResponse({ ok: true, modo, version: chrome.runtime.getManifest().version });
      return;
    }
    if (message?.type === "SISMATBEL_RELATORIOS") {
      sendResponse({ ok: true, relatorios: await baixarRelatoriosSisMatBel() });
      return;
    }
    if (message?.type === "SISMATBEL_STATUS") {
      const key = statusKey(message.operationId);
      const value = (await chrome.storage.local.get(key))[key];
      sendResponse({ ok: true, status: value || null });
      return;
    }
    if (message?.type === "SISMATBEL_START") {
      const operationId = await startOperation(message.payload);
      sendResponse({ ok: true, operationId });
      return;
    }
    if (message?.type === "SISMATBEL_CARTEIRINHA") {
      const operationId = await imprimirCarteirinha(message.payload || {});
      sendResponse({ ok: true, operationId });
      return;
    }
    if (message?.type === "SEI_ANEXAR_CERTIFICADO") {
      const resultado = await anexarCertificadoSei(message.payload || {});
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_DESPACHO_COM_ANEXO") {
      const resultado = await despachoComAnexoSei(message.payload || {});
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_NUMERO") {
      const respostas = await perguntarAoSei({ type: "SEI_NUMERO" });
      const melhor = respostas.find((r) => r.numero) || {};
      sendResponse({
        ok: Boolean(melhor.numero),
        numero: melhor.numero || "",
        despachos: respostas.flatMap((r) => r.despachos || []),
        error: melhor.numero ? undefined : "Não encontrei o número do Despacho na tela do SEI aberta.",
      });
      return;
    }
    if (message?.type === "SEI_RG") {
      const respostas = await perguntarAoSei({ type: "SEI_NUMERO" });
      const rg = respostas.map((r) => r.rg).find(Boolean) || "";
      sendResponse({ ok: Boolean(rg), rg, error: rg ? undefined : "Não encontrei o RG no requerimento do processo aberto." });
      return;
    }
    if (message?.type === "SEI_PROCESSOS") {
      const { processos, aberto } = await listarProcessosSei(message.bloco || "");
      sendResponse({
        ok: processos.length > 0,
        processos,
        aberto,
        error: processos.length ? undefined : "Não encontrei processos na tela do SEI aberta.",
      });
      return;
    }
    if (message?.type === "SEI_ABRIR_PROCESSO") {
      await abrirProcessoSei(message.processo, message.bloco || "");
      sendResponse({ ok: true });
      return;
    }
    if (message?.type === "SEI_ANOTAR_BLOCO") {
      const resultado = await anotarBlocoSei(message.processo || "", message.bloco || "", { numero: message.numero, rg: message.rg });
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_APAGAR_ANOTACAO_BLOCO") {
      const resultado = await apagarAnotacaoBlocoSei(message.processo || "", message.bloco || "");
      sendResponse({ ok: true, ...resultado });
      return;
    }

    if (message?.type === "SEI_BLOCO_ASSINATURA") {
      const resultado = await incluirBlocoAssinaturaSei(message.processo || "", message.bloco || "", message.blocoAssinatura || "1425301", message.numero || "");
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_BLOCO_INTERNO") {
      const resultado = await incluirBlocoInternoSei(message.processo || "", message.blocoDestino || "1444034");
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_GERAR_DESPACHO") {
      const resultado = await gerarDespachoSei(message.modelo || "131735462", message.processo || "", message.bloco || "");
      sendResponse({ ok: true, ...resultado });
      return;
    }
    if (message?.type === "SEI_DIAGNOSTICO") {
      const respostas = await perguntarAoSei({ type: "SEI_DIAGNOSTICO" });
      sendResponse({ ok: true, frames: respostas.map((r) => r.dados) });
      return;
    }
    sendResponse({ ok: false, error: "Comando desconhecido." });
  })().catch((error) => sendResponse({ ok: false, log: error?.log, error: error.message }));
  return true;
});

// Abre a tela do Termo de Munição somente no processo Troca de Munição.
const PLATAFORMA = "https://opr-cdamb.lovable.app";
const CHAVE_MODO_OPERACAO = "modoOperacao";
const normalizarModoOperacao = (modo) => modo === "individual" ? "individual" : "troca";

async function lerModoOperacao() {
  const guardado = await chrome.storage.local.get(CHAVE_MODO_OPERACAO);
  return normalizarModoOperacao(guardado[CHAVE_MODO_OPERACAO]);
}

async function definirModoOperacao(modo) {
  if (modo !== "troca" && modo !== "individual") throw new Error("Modo de operação inválido. Escolha Troca de Munição ou Acautelamento Individual.");
  await chrome.storage.local.set({ [CHAVE_MODO_OPERACAO]: modo });
  // Atualiza os selos já abertos sem recarregar as telas do SisMatBel.
  const abas = await chrome.tabs.query({});
  for (const aba of abas) {
    try {
      if (aba.id && new URL(aba.url || "").hostname === OFFICIAL) {
        chrome.tabs.sendMessage(aba.id, { type: "SCAUTELA_MODO_ATUALIZADO", modo }, () => void chrome.runtime.lastError);
      }
    } catch { /* Aba sem URL acessível ou em navegação: o próximo selo lê o modo guardado. */ }
  }
  return modo;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "TERMO_MUNICAO") return;
  (async () => {
    const modo = await lerModoOperacao();
    // A trava fica no worker: mesmo uma tela antiga não consegue abrir o termo no modo individual.
    if (modo === "individual") return { ok: true, ignorado: true, modo };
    const d = message.dados || {};
    if (!String(d.rg || "").replace(/\D/g, "")) throw new Error("RG não identificado na ficha do SisMatBel.");
    const nomes = { nome: "Nome", posto: "Posto/graduação", lotacao: "Lotação", loteNovo: "Lote novo", loteAntigo: "Lote devolvido", quantidadeAntiga: "Quantidade devolvida" };
    const faltas = Object.entries(nomes).filter(([k]) => !d[k]).map(([, v]) => v);
    const q = new URLSearchParams({ auto: faltas.length ? "0" : "1" });
    for (const k of ["nome", "posto", "rg", "lotacao", "loteAntigo", "quantidadeAntiga", "loteNovo", "quantidadeNova"]) q.set(k, String(d[k] ?? ""));
    await chrome.tabs.create({ url: `${PLATAFORMA}/termo-municao?${q}`, active: false });
    return { ok: true, faltas, modo };
  })().then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SISMATBEL_PROGRESS") return;
  saveStatus(message.operationId, message.status)
    .then(() => sendResponse({ ok: true }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

// Espelhamento silencioso no SCautela, usando a sessão da própria página.
// Lê a ficha no quadro onde o operador salvou (home.php, rg_cautelas.php ou iframe).
async function lerMateriaisScautela(tabId, dados, frameId = 0) {
  const respostas = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] }, world: "MAIN", args: [dados],
    func: async (dados) => {
      if (location.hostname !== "sismatbel.pmerj.rj.gov.br") return { ok: false, error: "A aba de origem não é o SisMatBel." };
      const dig = (v) => String(v || "").replace(/\D/g, "");
      const rg = dig(dados.rg_recebido);
      if (!rg) return { ok: false, error: "RG não identificado na tela do SisMatBel. Nada enviado." };
      const rgUrl = dig(new URLSearchParams(location.search).get("rg"));
      if (rgUrl && rgUrl !== rg) return { ok: false, error: "RG da ficha diferente do cadastro. Nada enviado." };
      const etapa = dados.__etapa || null;
      try {
        const json = { armas: "", municao: "", colete: "" };
        for (const t of document.querySelectorAll("table")) {
          const cab = [...t.querySelectorAll("th")].map((th) => th.textContent.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()).join(" ");
          if (!cab.includes("cautela")) continue;
          const ctx = (t.closest("div[id], section, .tab-pane")?.innerText || "").slice(0, 80).toLowerCase();
          const k = cab.includes("colete") || /tamanho|nivel|placa/.test(cab) || (ctx.includes("colete") && !cab.includes("arma")) ? "colete" : (cab.includes("lote") || cab.includes("quantidade") || cab.includes("qtd")) ? "municao" : "armas";
          json[k] += t.outerHTML;
        }
        const norm = (v) => String(v || "").replace(/\s+/g, " ").trim();
        const linhas = (html) => {
          if (!html) return [];
          const tabela = /<table[\s>]/i.test(html) ? html : `<table><tbody>${html}</tbody></table>`;
          return [...new DOMParser().parseFromString(tabela, "text/html").querySelectorAll("tr")]
            .map((tr) => [...tr.querySelectorAll("td")].map((td) => norm(td.textContent)))
            .filter((c) => /\d+\/\d{4}/.test(c[0] || ""));
        };
        const iso = (c) => {
          const m = c.find((v) => /^\d{2}[-/]\d{2}[-/]\d{4}$/.test(v))?.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
          return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
        };
        const numero = (c) => Number((c[0] || "").split("/")[0]) || 0;
        const desc = (rows) => [...rows].sort((a, b) => iso(b).localeCompare(iso(a)) || numero(b) - numero(a));
        const todas = { armas: linhas(json.armas), municoes: linhas(json.municao), coletes: linhas(json.colete) };
        const d = new Date();
        const hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const datas = [...todas.armas, ...todas.municoes, ...todas.coletes].map(iso).filter(Boolean).sort();
        // Com etapa recém-salva, a guia é a de hoje; sem etapa, a data mais recente da ficha.
        const dataRef = etapa ? hoje : datas[datas.length - 1] || "";
        const doDia = (rows) => desc(rows.filter((c) => !iso(c) || !dataRef || iso(c) === dataRef));
        const mesmo = (a, b) => norm(a).toUpperCase() === norm(b).toUpperCase();
        const casar = (rows, valor, padrao) => {
          if (!valor) return padrao;
          const m = desc(rows.filter((c) => mesmo(c[1], valor)));
          return m.length ? m.slice(0, 1) : padrao;
        };
        const armas = casar(todas.armas, etapa?.nr_arma, doDia(todas.armas));
        const municoes = etapa?.tipo === "municao" && etapa.loteDigitado === true && etapa.lote
          ? desc(todas.municoes.filter((c) => mesmo(c[1], etapa.lote))).slice(0, 1) : [];
        const coletes = casar(todas.coletes, etapa?.serie_colete, doDia(todas.coletes));
        if (armas.length > 1) throw new Error("Mais de uma arma na mesma data. Confira qual cautela deve ir ao Controle; nada enviado.");
        if (municoes.length > 1 || coletes.length > 1) throw new Error("A ficha contém vários lotes ou coletes na mesma data. Confira os materiais antes de espelhar; nada enviado.");
        const arma = armas[0], mun = municoes[0];
        // Colete tem validade longa: sem colete do dia, usa o colete ativo mais recente da ficha.
        const col = coletes[0] || desc(todas.coletes)[0];
        // Autorização: a da arma do dia ou, se a arma foi cautelada antes, a da arma mais recente da ficha.
        const armaAut = arma || desc(todas.armas)[0];
        // Etapa individual: só o material que o operador acabou de salvar vai ao Controle.
        const so = etapa?.tipo;
        const nrArma = arma?.[1] || etapa?.nr_arma || "";
        const lote = so === "municao" && etapa.loteDigitado === true ? (etapa.lote || "") : "";
        const serie = col?.[1] || etapa?.serie_colete || "";
        const nrArmaFinal = so && so !== "arma" ? "" : nrArma;
        const loteFinal = so && so !== "municao" ? "" : lote;
        const serieFinal = so && so !== "colete" ? "" : serie;
        if (!nrArma && !lote && !serie) throw new Error("Não encontrei arma, munição ou colete salvos na tela do SisMatBel. Nada enviado ao Controle.");
        let quantidade = lote ? (etapa?.quantidade || mun?.[3] || "50") : "";
        if (lote && (!/^\d+$/.test(quantidade) || Number(quantidade) <= 0)) throw new Error("Quantidade de munição inválida no SisMatBel. Nada enviado.");
        // Munição: somente com lote digitado no modal salvo pelo operador e autorização da arma.
        if (so === "municao") {
          if (!etapa?.lote || etapa.loteDigitado !== true) throw new Error("Munição sem lote digitado no modal de Acautelar Munição. Nada enviado ao Controle.");
          if (!(armaAut?.[2] || etapa?.autorizacao)) throw new Error("Munição sem autorização da arma. Nada enviado ao Controle.");
        }
        const out = { ...dados };
        delete out.__etapa;
        return { ok: true, dados: {
          ...out, cautela_num: arma?.[0] || col?.[0] || mun?.[0] || "", autorizacao: armaAut?.[2] || (etapa?.tipo === "arma" ? etapa.autorizacao : "") || col?.[2] || etapa?.autorizacao || dados.autorizacao || "",
          autorizacao_arma: armaAut?.[2] || (etapa?.tipo === "arma" ? etapa.autorizacao || "" : ""),
          nr_arma: nrArmaFinal, fabricante_arma: "", modelo_arma: "", calibre_arma: "",
          lote_municao: loteFinal, quantidade_municao: loteFinal ? quantidade : "", tipo_municao: "",
          serie_colete: serieFinal, tamanho_colete: "", fabricante_colete: "",
        } };
      } catch (e) { return { ok: false, error: `Leitura do SisMatBel: ${e.message}` }; }
    },
  });
  return respostas?.[0]?.result || { ok: false, error: "SisMatBel não confirmou a leitura dos materiais; nada enviado." };
}

async function salvarNoScautela(dados) {
  const origem = SCAUTELA_ORIGEM;
  const abas = await chrome.tabs.query({ url: `${origem}/*` });
  let aba = abas.find((tab) => ehGuiaScautela(tab.url));
  if (!aba) {
    const outra = abas.find((tab) => ehScautela(tab.url));
    if (outra?.id) aba = await abrirGuiaScautela(outra.id);
    if (outra?.id && !aba) return { ok: false, error: "Não consegui abrir a Guia Individual no Controle. Confira se o login do Controle está ativo." };
  }
  if (!aba?.id) return { ok: false, error: "Abra a Guia de Cautela Individual ou o painel do Controle (10.0.70.98:5000) em outra aba e faça login antes de cadastrar no SisMatBel." };
  const respostas = await chrome.scripting.executeScript({
    target: { tabId: aba.id, frameIds: [0] },
    world: "MAIN",
    args: [{ ...dados, __ultimaGuia: (await chrome.storage?.local?.get("scautelaUltimaGuia"))?.scautelaUltimaGuia || "9908/2026" }],
    func: async (dados) => {
      if (location.origin !== "http://10.0.70.98:5000" || !/^\/cautela-individual\/?$/.test(location.pathname)) {
        return { ok: false, error: "A aba do SCautela mudou de página. Abra a Guia de Cautela Individual e faça login." };
      }
      const acharForm = () => [...document.forms].find((f) => /salvar_guia_individual/.test(f.action)) || document.querySelector('input[name="rg_recebido"]')?.form;
      let form = acharForm();
      for (let i = 0; !form && i < 50; i++) { await new Promise((r) => setTimeout(r, 200)); form = acharForm(); }
      if (!form) return { ok: false, error: "Formulário da Guia Individual não encontrado. Nada enviado." };
      // Campos sem o nome técnico esperado: localiza pelo rótulo visível do Controle.
      const ROTULOS = {
        rg_recebido: /^rg\b|rg do (recebedor|policial|militar)/,
        cautela_num: /(n[ºo°.]*|numero)\s*(da\s*)?cautela|cautela.*sismat/,
        autorizacao: /autoriza/,
        nr_arma: /(n[ºo°.]*|numero|serie)\s*(da\s*)?arma|^arma$/,
        lote_municao: /^lote\b|lote.*munic/,
        // "QTD CARREGADORES / AVULSOS" da arma não é a quantidade de munição.
        quantidade_municao: /^(quantidade|qtde?|quant)\b(?!.*carregador)|(quantidade|qtde?).*munic/,
        serie_colete: /(n[ºo°.]*|numero|serie)\s*(do\s*)?colete|^colete$/,
      };
      const NOMES = {
        cautela_num: ["cautela_num", "num_cautela", "nr_cautela", "numero_cautela", "cautela_sismatbel"],
        autorizacao: ["autorizacao_sismatbel", "autorizacao_sismatebel", "autorizacao", "num_autorizacao", "numero_autorizacao", "nr_autorizacao", "autorizacao_num"],
        lote_municao: ["lote_municao", "lote"],
        quantidade_municao: ["quantidade_municao", "qtd_municao", "qtde_municao", "quant_municao", "municao_quantidade", "quantidade"],
        serie_colete: ["serie_colete", "nr_colete", "num_colete", "numero_colete", "colete_serie", "colete"],
        nr_arma: ["nr_arma", "num_arma", "serie_arma", "numero_arma"],
      };
      const textoNorm = (el) => String(el?.textContent || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
      const entrada0 = (el) => el && "value" in el && el.type !== "hidden" ? el : null;
      const alvoDoRotulo = (l) => {
        if (l.htmlFor) return entrada0(document.getElementById(l.htmlFor));
        const dentro = entrada0(l.querySelector?.("input,select,textarea"));
        if (dentro) return dentro;
        let p = l.parentElement;
        for (let i = 0; p && i < 3; i++, p = p.parentElement) {
          const lista = [...(p.querySelectorAll?.("input,select,textarea") || [])].filter((el) => entrada0(el) && (!l.compareDocumentPosition || l.compareDocumentPosition(el) & 4));
          if (lista.length) return lista[0];
        }
        return null;
      };
      const porRotulo = (nome) => {
        const re = ROTULOS[nome];
        if (!re) return null;
        for (const raiz of [form, document]) {
          if (typeof raiz.querySelectorAll !== "function") continue;
          for (const seletor of ["label", "span,div,p,small,strong,b,th,td,h5,h6"]) {
            for (const l of raiz.querySelectorAll(seletor)) {
              if (seletor !== "label" && l.childElementCount > 0) continue;
              const t = textoNorm(l);
              if (!t || t.length > 60 || !re.test(t)) continue;
              const el = alvoDoRotulo(l);
              if (el) return el;
            }
          }
        }
        return null;
      };
      const campo = (nome) => {
        for (const n of NOMES[nome] || [nome]) { const el = form.elements.namedItem(n) || document.getElementById(n); if (el) return el; }
        return porRotulo(nome);
      };
      const definir = (nome, valor, eventos = true) => {
        const el = campo(nome);
        if (!el || !("value" in el)) return false;
        if (el.type === "checkbox") el.checked = String(valor) === "1";
        else el.value = String(valor ?? "");
        if (eventos) for (const tipo of ["input", "change", "blur"]) el.dispatchEvent(new Event(tipo, { bubbles: true }));
        return true;
      };
      const numeroNativo = campo("numero_doc_completo")?.value;
      const esperar = async (nomes) => {
        const fim = Date.now() + 15000;
        while (Date.now() < fim) {
          if (nomes.every((nome) => String(campo(nome)?.value || "").trim())) return true;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return false;
      };
      // Nunca aplicar a numeração externa no sequencial da guia do Controle.
      const entrada = { ...dados };
      delete entrada.numero_doc_completo;
      if (!entrada.rg_recebido || (!entrada.nr_arma && !entrada.serie_colete && !entrada.lote_municao)) return { ok: false, error: "RG ou materiais ausentes. Nada enviado." };
      if (!entrada.cautela_num && entrada.__salvarAuto === true) return { ok: false, error: "Nº da cautela do SisMatBel não encontrado. Nada salvo." };
      // Contador automático do Controle: última guia conhecida 9908/2026; deve continuar.
      const seq = String(numeroNativo || "").match(/(\d+)\s*\/\s*(\d{4})/);
      const ult = String(dados.__ultimaGuia || "9908/2026").match(/(\d+)\/(\d{4})/);
      if (seq && ult && (Number(seq[2]) < Number(ult[2]) || (seq[2] === ult[2] && Number(seq[1]) <= Number(ult[1])))) {
        return { ok: false, error: `A guia do Controle (${seq[0]}) não continua a sequência após ${ult[0]}. Recarregue a aba do Controle; nada salvo.` };
      }
      delete entrada.__ultimaGuia;
      const salvarAuto = entrada.__salvarAuto === true;
      delete entrada.__salvarAuto;
      // Tudo que não for lançado vai para a lista de faltas, exibida em vermelho no SisMatBel.
      const NOME_MSG = { rg_recebido: "RG", cautela_num: "Nº CAUTELA (SISMATBEL)", autorizacao: "AUTORIZAÇÃO (SISMATBEL)", nr_arma: "Nº SÉRIE ARMA", lote_municao: "LOTE da munição", quantidade_municao: "QUANTIDADE de munição", serie_colete: "SÉRIE COLETE" };
      const faltas = [];
      const esperados = {};
      for (const k of Object.keys(NOME_MSG)) if (String(entrada[k] ?? "").trim()) esperados[k] = String(entrada[k]).trim();
      for (const k of Object.keys(esperados)) if (!campo(k)) faltas.push(`${NOME_MSG[k]}: campo não encontrado na guia do Controle (valor ${esperados[k]})`);
      if (!esperados.autorizacao) faltas.push("AUTORIZAÇÃO (SISMATBEL): autorização da arma não encontrada no SisMatBel");
      if (!esperados.cautela_num) faltas.push("Nº CAUTELA (SISMATBEL): número da cautela não encontrado no SisMatBel");
      // Limpa características antigas antes de solicitar as consultas nativas.
      for (const nome of ["posto_grad", "nome_completo", "fabricante_arma", "modelo_arma", "calibre_arma", "tamanho_colete", "fabricante_colete"]) definir(nome, "", false);
      definir("rg_recebido", entrada.rg_recebido);
      if (!await esperar(["posto_grad", "nome_completo"])) faltas.push(`POSTO/GRAD e NOME: o Controle não carregou a identificação do RG ${entrada.rg_recebido}`);
      for (const [nome, valor] of Object.entries(entrada)) {
        if (nome in NOME_MSG || ["posto_grad", "nome_completo", "fabricante_arma", "modelo_arma", "calibre_arma", "tamanho_colete", "fabricante_colete"].includes(nome)) continue;
        definir(nome, valor);
      }
      // Campos do documento e da munição: reaplicados porque as consultas nativas do Controle podem limpá-los.
      const aplicarDoc = () => {
        for (const k of ["cautela_num", "autorizacao", "lote_municao", "quantidade_municao"]) {
          const el = campo(k);
          if (esperados[k] && el && String(el.value ?? "").trim() !== esperados[k]) definir(k, esperados[k]);
        }
      };
      aplicarDoc();
      if (esperados.nr_arma) {
        definir("nr_arma", esperados.nr_arma);
        if (!await esperar(["fabricante_arma", "modelo_arma", "calibre_arma"])) faltas.push(`Arma ${esperados.nr_arma}: o Controle não carregou fabricante/modelo/calibre — confira se a arma está cadastrada no Controle`);
      }
      if (esperados.serie_colete) {
        definir("serie_colete", esperados.serie_colete);
        if (!await esperar(["tamanho_colete", "fabricante_colete"])) faltas.push(`Colete ${esperados.serie_colete}: o Controle não carregou tamanho/fabricante — confira se o colete está cadastrado no Controle`);
      }
      aplicarDoc();
      await new Promise((r) => setTimeout(r, 600));
      aplicarDoc();
      for (const [k, v] of Object.entries(esperados)) {
        const el = campo(k);
        if (!el) continue;
        const atual = String(el.value ?? "").trim();
        if (atual !== v) faltas.push(`${NOME_MSG[k]}: não lançado (deveria ser ${v}, ficou ${atual ? `"${atual}"` : "vazio"})`);
        else if (el.name && el.name !== k) entrada[el.name] = atual;
      }
      if (numeroNativo !== undefined && campo("numero_doc_completo")?.value !== numeroNativo) return { ok: false, error: "A numeração nativa da guia mudou durante o preenchimento. Nada salvo." };
      // Padrão: deixa a guia preenchida para o operador conferir e clicar em Salvar no Controle.
      if (!salvarAuto) return { ok: faltas.length === 0, pronto: true, faltas, semCautela: !entrada.cautela_num, guia: seq ? `${Number(seq[1])}/${seq[2]}` : "", ...(faltas.length ? { error: `Não lançado no Controle:\n• ${faltas.join("\n• ")}` } : {}) };
      if (faltas.length) return { ok: false, faltas, error: `Nada salvo. Não lançado no Controle:\n• ${faltas.join("\n• ")}` };
      const corpo = new URLSearchParams();
      for (const [nome, valor] of new FormData(form)) if (typeof valor === "string") corpo.set(nome, valor);
      // Campos técnicos podem ser desabilitados e por isso ausentes no FormData.
      for (const nome of Object.keys(entrada)) {
        const el = campo(nome);
        if (el && "value" in el) corpo.set(nome, el.type === "checkbox" ? (el.checked ? "1" : "0") : el.value);
      }
      if (numeroNativo !== undefined) corpo.set("numero_doc_completo", numeroNativo);
      else corpo.delete("numero_doc_completo");
      // Preserva os tokens da página; não remove nem contorna a proteção CSRF.
      for (const input of form?.querySelectorAll('input[type="hidden"]') || []) {
        if (/csrf|token/i.test(input.name) && input.value) corpo.set(input.name, input.value);
      }
      const token = document.querySelector('meta[name="csrf-token"]')?.content || corpo.get("csrf_token") || corpo.get("csrfmiddlewaretoken");
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      try {
        const resp = await fetch("/salvar_guia_individual", {
          method: "POST", body: corpo, credentials: "same-origin", signal: ctrl.signal,
          ...(token ? { headers: { "X-CSRFToken": token } } : {}),
        });
        const texto = await resp.text();
        if (/login|entrar|senha/i.test(new URL(resp.url).pathname) || /name=["']?senha/i.test(texto)) {
          return { ok: false, error: "Sessão do SCautela expirada. Faça login na aba do SCautela e tente novamente." };
        }
        if (!resp.ok) return { ok: false, error: `SCautela respondeu ${resp.status}: ${texto.replace(/<[^>]+>/g, " ").trim().slice(0, 200)}` };
        if (!texto.trim()) return { ok: false, error: "SCautela devolveu uma resposta vazia; a gravação não foi confirmada. Confira a guia antes de tentar novamente." };
        let resultado;
        try { resultado = JSON.parse(texto); } catch {}
        if (resultado && (resultado.ok === false || resultado.success === false || resultado.erro || resultado.error)) {
          return { ok: false, error: `SCautela recusou: ${resultado.erro || resultado.error || resultado.mensagem || resultado.message || "gravação recusada"}` };
        }
        if (!(resultado?.ok === true || resultado?.success === true || /guia.{0,40}(salva|registrada).{0,20}(sucesso)|sucesso.{0,40}(salvar|salva)/i.test(texto))) return { ok: false, error: "O Controle não confirmou o salvamento. Confira a guia antes de repetir." };
        return { ok: true, guia: seq ? `${Number(seq[1])}/${seq[2]}` : "" };
      } catch (e) {
        return { ok: false, error: e.name === "AbortError" ? "SCautela não respondeu em 20s. Confira a guia antes de tentar novamente; a gravação não foi confirmada." : `Sem conexão com o SCautela: ${e.message}` };
      } finally { clearTimeout(timer); }
    },
  });
  const res = respostas?.[0]?.result;
  if (res?.ok && !res.pronto && res.guia) await chrome.storage?.local?.set({ scautelaUltimaGuia: res.guia });
  return res || { ok: false, error: "A aba do SCautela não confirmou a gravação. Confira a guia antes de tentar novamente." };
}

const SCAUTELA_ORIGEM = "http://10.0.70.98:5000";
const ehGuiaScautela = (u) => { try { const url = new URL(u || ""); return url.origin === SCAUTELA_ORIGEM && /^\/cautela-individual\/?$/.test(url.pathname); } catch { return false; } };
const ehScautela = (u) => { try { return new URL(u || "").origin === SCAUTELA_ORIGEM; } catch { return false; } };

// Leva uma aba do Controle (ex.: /painel) para a Guia Individual e espera carregar.
async function abrirGuiaScautela(tabId) {
  await chrome.tabs.update(tabId, { url: `${SCAUTELA_ORIGEM}/cautela-individual` });
  const fim = Date.now() + 20000;
  while (Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 300));
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) return null;
    if (t.status === "complete" && ehGuiaScautela(t.url)) return t;
    if (t.status === "complete" && ehScautela(t.url) && /login|entrar/i.test(new URL(t.url).pathname)) return null;
  }
  return null;
}

// Etapas já espelhadas por RG (arma → munição → colete) para reaproveitar cautela e autorização.
async function etapasGuardadas(rg) {
  const area = chrome.storage.session || chrome.storage.local;
  const { scautelaEtapas = {} } = await area.get("scautelaEtapas");
  const atual = scautelaEtapas[rg];
  return { area, todas: scautelaEtapas, atual: atual && Date.now() - atual.ts < 12 * 3600e3 ? atual.dados : null };
}

let filaScautela = Promise.resolve();
const recentesScautela = new Map();
async function processarScautela(message, sender) {
  const leitura = await lerMateriaisScautela(sender.tab.id, { ...(message.dados || {}), __etapa: message.etapa || null }, sender.frameId || 0);
  if (!leitura.ok) return leitura;
  const rg = String(leitura.dados.rg_recebido || "").replace(/\D/g, "");
  const { area, todas, atual } = await etapasGuardadas(rg);
  // Nova arma inicia uma nova guia; munição e colete completam a guia da arma.
  const base = message.etapa?.tipo === "arma" ? {} : atual || {};
  const d = { ...base };
  for (const [k, v] of Object.entries(leitura.dados)) if (String(v ?? "").trim() || !(k in d)) d[k] = v;
  if (base.cautela_num && message.etapa?.tipo !== "arma") { d.cautela_num = base.cautela_num; if (base.autorizacao) d.autorizacao = base.autorizacao; }
  // AUTORIZAÇÃO (SISMATBEL): sempre a da arma; a do colete só vale quando não há arma.
  const autArma = leitura.dados.autorizacao_arma || (base.nr_arma ? base.autorizacao_arma || base.autorizacao : "");
  if (autArma) { d.autorizacao = autArma; d.autorizacao_arma = autArma; }
  todas[rg] = { ts: Date.now(), dados: d };
  await area.set({ scautelaEtapas: todas });
  const chave = [d.rg_recebido, d.cautela_num, d.nr_arma, d.lote_municao, d.quantidade_municao, d.serie_colete].join("|");
  const ultima = recentesScautela.get(chave);
  if (ultima && Date.now() - ultima < 15000) return { ok: true, jaEnviado: true, cautela: d.cautela_num };
  const { scautelaFeitosV3103 = {} } = await chrome.storage.local.get("scautelaFeitosV3103");
  if (scautelaFeitosV3103[chave]) return { ok: true, jaEnviado: true, cautela: d.cautela_num };
  const { autorizacao_arma: _autArma, ...envio } = d;
  // A sessão pode conter munição de etapas anteriores: nunca reenviá-la ao salvar arma/colete ou reenviar a ficha.
  if (message.etapa?.tipo !== "municao") {
    delete envio.lote_municao;
    delete envio.quantidade_municao;
    delete envio.tipo_municao;
  }
  const resultado = await salvarNoScautela(envio);
  if (resultado.ok) recentesScautela.set(chave, Date.now());
  if (resultado.ok && !resultado.pronto) {
    scautelaFeitosV3103[chave] = Date.now();
    await chrome.storage.local.set({ scautelaFeitosV3103 });
  }
  return { ...resultado, cautela: d.cautela_num, materiais: { arma: envio.nr_arma, lote: envio.lote_municao, quantidade: envio.quantidade_municao, colete: envio.serie_colete } };
}

const deSisMatBel = (sender) => {
  try { const u = new URL(sender.url || sender.tab?.url || ""); return u.hostname === OFFICIAL && ["http:", "https:"].includes(u.protocol); } catch { return false; }
};

// Preenchimento inicial: RG digitado em "Cautelas por RG" vai ao campo RG da guia do Controle.
async function preencherRgScautela(rg) {
  const abas = await chrome.tabs.query({ url: `${SCAUTELA_ORIGEM}/*` });
  let aba = abas.find((t) => ehGuiaScautela(t.url));
  if (!aba) { const outra = abas.find((t) => ehScautela(t.url)); if (outra?.id) aba = await abrirGuiaScautela(outra.id); }
  if (!aba?.id) return { ok: false, error: "Abra a Guia Individual do Controle (10.0.70.98:5000) e faça login." };
  const r = await chrome.scripting.executeScript({
    target: { tabId: aba.id, frameIds: [0] }, world: "MAIN", args: [rg],
    func: async (rg) => {
      const porRotulo = () => { const l = [...document.querySelectorAll("label")].find((x) => /^\s*rg\b/i.test(x.textContent || "")); return l && (l.htmlFor ? document.getElementById(l.htmlFor) : l.parentElement?.querySelector("input")); };
      const el = document.querySelector('input[name="rg_recebido"]') || document.getElementById("rg_recebido") || document.querySelector('input[name*="rg" i]:not([type=hidden])') || porRotulo();
      if (!el) return { ok: false, error: "Campo RG não encontrado na Guia Individual do Controle." };
      const val = (n) => String((document.querySelector(`[name="${n}"]`) || document.getElementById(n))?.value || "").trim();
      if (String(el.value).replace(/\D/g, "") === rg && val("nome_completo")) return { ok: true, posto: val("posto_grad"), nome: val("nome_completo") };
      el.value = rg;
      for (const t of ["input", "keyup", "change", "blur"]) el.dispatchEvent(new Event(t, { bubbles: true }));
      const fim = Date.now() + 15000;
      while (Date.now() < fim) { if (val("nome_completo")) return { ok: true, posto: val("posto_grad"), nome: val("nome_completo") }; await new Promise((x) => setTimeout(x, 150)); }
      return { ok: false, error: `RG ${rg} lançado, mas o Controle não carregou posto/nome — confira se o policial está cadastrado no Controle.` };
    },
  });
  return r?.[0]?.result || { ok: false, error: "O Controle não respondeu." };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "SCAUTELA_RG") {
    if (!deSisMatBel(sender)) return;
    const rg = String(message.rg || "").replace(/\D/g, "");
    if (rg.length < 3) { sendResponse({ ok: false, error: "RG inválido." }); return; }
    const tarefa = filaScautela.then(() => preencherRgScautela(rg));
    filaScautela = tarefa.catch(() => {});
    tarefa.then(sendResponse, (e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }
  if (message?.type === "SCAUTELA_STATUS" || message?.type === "SCAUTELA_ABRIR_GUIA") {
    if (!deSisMatBel(sender)) return;
    (async () => {
      const abas = await chrome.tabs.query({ url: `${SCAUTELA_ORIGEM}/*` });
      const guia = abas.find((t) => ehGuiaScautela(t.url));
      const outra = abas.find((t) => ehScautela(t.url));
      if (message.type === "SCAUTELA_ABRIR_GUIA") {
        if (guia?.id) await chrome.tabs.update(guia.id, { active: true });
        else if (outra?.id) await abrirGuiaScautela(outra.id);
        else await chrome.tabs.create({ url: `${SCAUTELA_ORIGEM}/cautela-individual`, active: false });
      }
      const atual = (await chrome.tabs.query({ url: `${SCAUTELA_ORIGEM}/*` }));
      sendResponse({ estado: atual.some((t) => ehGuiaScautela(t.url)) ? "guia" : atual.length ? "outra" : "ausente", modo: await lerModoOperacao() });
    })().catch(() => sendResponse({ estado: "ausente" }));
    return true;
  }
  if (message?.type !== "SCAUTELA_SALVAR") return;
  if (!deSisMatBel(sender)) { sendResponse({ ok: false, error: "Envio permitido somente pela tela do SisMatBel." }); return; }
  if (!sender.tab?.id) { sendResponse({ ok: false, error: "Aba SisMatBel não identificada. Nada enviado." }); return; }
  // Fila: cada etapa espera a anterior terminar no Controle, sem descartar nenhuma.
  const tarefa = filaScautela.then(() => processarScautela(message, sender));
  filaScautela = tarefa.catch(() => {});
  tarefa.then(sendResponse, (e) => sendResponse({ ok: false, error: `Não foi possível enviar pela aba do SCautela: ${e.message}` }));
  return true;
});
