// Leitura e geração do número de autorização (Despacho) no SEI-RJ.
// O SEI usa frames: a árvore do processo fica em ifrArvore e as telas em ifrVisualizacao.
// A marca leva um código único por carga da extensão: depois de atualizar ou
// recarregar a extensão, o script antigo fica "morto" e precisamos registrar de novo.
(() => {
const __SEI_MARCA__ = (() => { try { return chrome.runtime.id + ":" + chrome.runtime.getManifest().version + ":" + (self.__SEI_CARGA__ || ""); } catch { return ""; } })();
if (window.__SEI_RELAY_READY__ !== __SEI_MARCA__ || !window.__SEI_RELAY_VIVO__?.()) {
  window.__SEI_RELAY_READY__ = __SEI_MARCA__;
  window.__SEI_RELAY_VIVO__ = () => { try { return Boolean(chrome.runtime?.id); } catch { return false; } };

  const limpo = (valor) =>
    String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

  const visivel = (el) => Boolean(el && (el.offsetParent !== null || el.getClientRects().length));

  function disparar(el, ...eventos) {
    for (const nome of eventos) el.dispatchEvent(new Event(nome, { bubbles: true }));
  }

  function preencher(el, valor) {
    if (!el) return false;
    el.focus();
    el.value = String(valor ?? "");
    disparar(el, "input", "change");
    el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "e" }));
    return true;
  }

  function clicar(el) {
    if (!el) return false;
    (el.closest("a,button,label") || el).click();
    return true;
  }

  // Número Index do SEI: 7 a 10 dígitos, normalmente entre parênteses após o tipo do documento.
  function numerosDaPagina() {
    const texto = document.body?.innerText || "";
    const achados = [];
    const push = (n) => { if (n && !achados.includes(n)) achados.push(n); };
    for (const item of texto.matchAll(/\((\d{7,10})\)/g)) push(item[1]);
    for (const link of document.querySelectorAll("a,span,td")) {
      const t = limpo(link.innerText);
      const m = /despacho[^0-9]{0,20}(\d{7,10})/i.exec(t);
      if (m) push(m[1]);
    }
    return achados;
  }

  function despachosDaArvore() {
    const itens = [];
    for (const link of document.querySelectorAll("a")) {
      const texto = limpo(link.innerText);
      if (!/despacho/i.test(texto)) continue;
      const numero = (/(\d{7,10})/.exec(texto) || [])[1] || "";
      itens.push({ texto, numero });
    }
    return itens;
  }

  function despachoCdamb(documentos = docsTodos()) {
    const encontrados = [];
    for (const doc of documentos) {
      for (const link of doc.querySelectorAll("a")) {
        const texto = limpo(link.innerText || link.textContent || link.getAttribute("title"));
        if (!/^despacho\b/i.test(texto)) continue;
        const numero = /(?<!\d)\d{7,10}(?!\d)/.exec(texto)?.[0];
        if (!numero) continue;
        const rotulos = [texto, link.getAttribute("title") || ""];
        // A etiqueta de unidade é irmã do link na árvore; nunca ler a árvore
        // inteira, pois outro documento pode pertencer a SEPM/CDAMB.
        let irmao = link.nextElementSibling;
        for (let i = 0; i < 3 && irmao; i++, irmao = irmao.nextElementSibling) {
          if (/^despacho\b/i.test(limpo(irmao.innerText || irmao.textContent))) break;
          rotulos.push(limpo(irmao.innerText || irmao.textContent), irmao.getAttribute?.("title") || "", irmao.getAttribute?.("alt") || "");
        }
        const pai = link.parentElement;
        if (pai) {
          const textoPai = limpo(pai.innerText || pai.textContent);
          const numeros = [...textoPai.matchAll(/(?<!\d)\d{7,10}(?!\d)/g)].map((m) => m[0]);
          if (numeros.length && numeros.every((n) => n === numero)) rotulos.push(textoPai);
        }
        if (rotulos.some((rotulo) => /\bSEPM\s*\/\s*CDAMB\b/i.test(rotulo))) encontrados.push({ numero, texto, unidade: "SEPM/CDAMB" });
      }
    }
    return encontrados.at(-1) || null;
  }

  // O RG do formando (6 dígitos, com ou sem ponto: 111.222 ou 111222) costuma
  // estar no nome do Requerimento, mas pode estar em outro documento da árvore
  // (normalmente um PDF). Procuramos primeiro no Requerimento; se não achar,
  // varremos os demais documentos. Na árvore o nome costuma vir cortado
  // ("... CFP 113"), então também olhamos o título (tooltip) do link, que
  // guarda o nome completo do documento.
  function rgDoProcesso(documentos = docsTodos()) {
    const req = [], anexos = [], demais = [];
    for (const doc of documentos) {
    for (const el of doc.querySelectorAll("a,span,td,img,[title],[aria-label],[alt]")) {
      for (const bruto of [el.getAttribute?.("title"), el.getAttribute?.("aria-label"), el.getAttribute?.("alt"), el.textContent, el.innerText]) {
        const texto = limpo(bruto || "");
        if (!texto) continue;
        if (/requerimento/i.test(texto)) req.push(texto);
        else if (/anexo|comprovante|\.pdf/i.test(texto)) anexos.push(texto);
        else if (!/despacho|parecer|correspond|oficio|memorando/i.test(texto)) demais.push(texto);
      }
    }
    }
    const extrair = (texto) => {
      const semIds = texto
        .replace(/(?:SEI[-\s]?)?\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/gi, " ")
        .replace(/\(\d{7,10}\)/g, " ");
      const m = /(?<![\d./])(\d{3}\.\d{3}|\d{6})(?![\d/])/.exec(semIds);
      const rg = m ? m[1].replace(/\D/g, "") : "";
      return rg === "350007" ? "" : rg;
    };
    // Requerimento, depois Anexo/Comprovante/PDF, depois outros (sem Despacho/Parecer).
    for (const lista of [req, anexos, demais]) {
      for (const texto of lista) { const rg = extrair(texto); if (rg) return rg; }
    }
    return "";
  }


  // ---------- Lista de processos (bloco interno / listagens) ----------

  const RE_PROCESSO = /(\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4})/;

  function linhaDaSequencia(el) {
    const tr = el.closest("tr");
    if (!tr) return "";
    const celula = [...tr.querySelectorAll("td")].map((td) => limpo(td.innerText)).find((t) => /^\d{1,5}$/.test(t));
    return celula || "";
  }

  // Descobre a posição da coluna "Anotações" pelo cabeçalho da tabela.
  function indiceColunaAnotacao(tr, cache) {
    if (!tr) return -1;
    const tabela = tr.closest("table");
    if (!tabela) return -1;
    if (cache.has(tabela)) return cache.get(tabela);
    let indice = -1;
    for (const linha of tabela.querySelectorAll("tr")) {
      const celulas = [...linha.querySelectorAll("th,td")];
      indice = celulas.findIndex((c) => /anota/i.test(limpo(c.innerText)));
      if (indice >= 0) break;
    }
    cache.set(tabela, indice);
    return indice;
  }

  // Lê a anotação já gravada na linha do bloco interno (coluna "Anotações").
  function anotacaoDaLinha(link, cache) {
    const tr = link.closest("tr");
    if (!tr) return "";
    const tds = [...tr.querySelectorAll("td")];
    const idx = indiceColunaAnotacao(tr, cache);
    if (idx >= 0 && tds[idx]) {
      return limpo(tds[idx].innerText || "");
    }
    for (const td of tds) {
      const texto = limpo(td.innerText || "");
      if (!texto) continue;
      if (/autoriza|RG\s*\d/i.test(texto)) return texto;
      // formato curto usado no bloco: "141971733 - 112994"
      if (/^\S*\s*\d{6,12}\s*[-–—]\s*\d{3}\.?\d{3}\b/.test(texto)) return texto;
    }
    return "";
  }


  function processosDaLista() {
    const itens = [];
    const vistos = new Set();
    const colunas = new WeakMap();
    for (const link of document.querySelectorAll("a")) {
      const texto = limpo(link.innerText);
      const m = /SEI-?\s*([\d./-]{10,})/i.exec(texto) || RE_PROCESSO.exec(texto);
      if (!m) continue;
      const numero = texto.replace(/\s+/g, "");
      if (vistos.has(numero)) continue;
      vistos.add(numero);
      itens.push({
        numero,
        sequencia: linhaDaSequencia(link),
        href: link.getAttribute("href") || "",
        anotacao: anotacaoDaLinha(link, colunas),
        anotacaoLida: indiceColunaAnotacao(link.closest("tr"), colunas) >= 0,
      });
    }
    itens.sort((a, b) => (Number(a.sequencia) || 0) - (Number(b.sequencia) || 0));
    return itens;
  }


  function abrirProcesso(numero) {
    const alvo = String(numero || "").replace(/\s+/g, "");
    const link = [...document.querySelectorAll("a")].find(
      (el) => limpo(el.innerText).replace(/\s+/g, "") === alvo,
    );
    if (!link) return false;
    link.click();
    return true;
  }

  function processoAberto() {
    const texto = limpo(document.body?.innerText || "");
    const m = /SEI-?\s*([\d./-]{10,})/i.exec(texto);
    return m ? m[0].replace(/\s+/g, "") : "";
  }

  function clicarPorTexto(alvo) {
    const desejado = limpo(alvo).toLowerCase();
    const candidatos = [...document.querySelectorAll("a,button,input[type=button],input[type=submit],td,li")];
    const el = candidatos.find((node) => {
      const texto = limpo(node.innerText || node.value || node.title || "").toLowerCase();
      return texto === desejado || texto.startsWith(desejado);
    });
    if (!el) return false;
    (el.closest("a,button") || el).click();
    return true;
  }

  // ---------- Geração do Despacho ----------

  const textoPagina = () => limpo(document.body?.innerText || "").toLowerCase();

  function botaoIncluirDocumento() {
    return [...document.querySelectorAll("a,img,button,input[type=image]")].find((el) => {
      if (!visivel(el) && el.tagName !== "IMG") return false;
      const rotulo = limpo(
        [el.title, el.alt, el.getAttribute?.("aria-label"), el.innerText].filter(Boolean).join(" "),
      ).toLowerCase();
      const href = String(el.getAttribute?.("href") || "");
      const onclick = String(el.getAttribute?.("onclick") || "");
      return (
        rotulo.includes("incluir documento") ||
        /documento_escolher_tipo/.test(href) ||
        /documento_escolher_tipo/.test(onclick)
      );
    });
  }

  function telaEscolherTipo() {
    return /escolha o tipo do documento/.test(textoPagina());
  }

  function telaGerarDocumento() {
    return /texto inicial/.test(textoPagina()) && /nivel de acesso/.test(textoPagina());
  }

  function campoFiltroTipo() {
    return [...document.querySelectorAll("input[type=text]")].find(
      (el) => visivel(el) && !/pesquisa|pesquisar/i.test(`${el.id || ""} ${el.name || ""} ${el.placeholder || ""}`),
    );
  }

  function opcaoDespacho() {
    return [...document.querySelectorAll("a,td,li,div,span")]
      .filter(visivel)
      .find((el) => limpo(el.innerText).toLowerCase() === "despacho" && (el.innerText || "").length < 20);
  }

  function radioPorRotulo(texto) {
    const alvo = limpo(texto).toLowerCase();
    for (const radio of document.querySelectorAll("input[type=radio]")) {
      const label = radio.id ? document.querySelector(`label[for="${radio.id}"]`) : null;
      const rotulo = limpo(label?.innerText || radio.parentElement?.innerText || "").toLowerCase();
      if (rotulo.startsWith(alvo)) return radio;
    }
    return null;
  }

  function preencherGerarDocumento(modelo) {
    const radioModelo = document.getElementById("optDocumentoModelo") || radioPorRotulo("documento modelo");
    if (radioModelo && !radioModelo.checked) { radioModelo.click(); disparar(radioModelo, "change"); }
    const campoModelo =
      document.getElementById("txtProtocoloDocumentoTextoBase") ||
      [...document.querySelectorAll("input[type=text]")].find((el) => visivel(el) && !el.readOnly);
    preencher(campoModelo, modelo);

    const radioRestrito = document.getElementById("optRestrito") || radioPorRotulo("restrito");
    if (radioRestrito && !radioRestrito.checked) { radioRestrito.click(); disparar(radioRestrito, "change"); }

    const hipotese =
      document.getElementById("selHipoteseLegal") ||
      [...document.querySelectorAll("select")].find((el) => [...el.options].some((o) => /controle interno/i.test(o.text)));
    if (hipotese) {
      const opcao = [...hipotese.options].find((o) => /controle interno/i.test(o.text));
      if (opcao) { hipotese.value = opcao.value; disparar(hipotese, "change"); }
    }

    const salvar =
      document.getElementById("btnSalvar") ||
      [...document.querySelectorAll("button,input[type=submit],input[type=button]")]
        .find((el) => visivel(el) && /^salvar$/i.test(limpo(el.innerText || el.value)));
    if (!salvar) return "formulario";
    salvar.click();
    return "salvo";
  }

  // Cada chamada avança um passo; o SEI recarrega os frames entre eles.
  function resumoTela() {
    return {
      url: location.href,
      titulo: document.title,
      botoes: [...document.querySelectorAll("a,button,input[type=button],input[type=submit],img")]
        .filter((el) => visivel(el) || el.tagName === "IMG")
        .map((el) => limpo(el.title || el.alt || el.innerText || el.value))
        .filter((t) => t && t.length < 40)
        .slice(0, 12),
    };
  }

  function passoDespacho(modelo) {
    try {
      if (telaGerarDocumento()) return { etapa: preencherGerarDocumento(modelo) };
      if (telaEscolherTipo()) {
        const opcao = opcaoDespacho();
        if (opcao) { clicar(opcao); return { etapa: "tipo-escolhido" }; }
        const filtro = campoFiltroTipo();
        if (filtro && limpo(filtro.value).toLowerCase() !== "despacho") {
          preencher(filtro, "despacho");
          return { etapa: "filtrando" };
        }
        return { etapa: "escolhendo-tipo" };
      }
      const incluir = botaoIncluirDocumento();
      if (incluir) { clicar(incluir); return { etapa: "incluindo" }; }
      return { etapa: "aguardando" };
    } catch (error) {
      return { etapa: "erro", error: error.message };
    }
  }

  function diagnostico() {
    return {
      url: location.href,
      titulo: document.title,
      frame: window.top === window ? "principal" : "interno",
      botoes: [...document.querySelectorAll("a,button,input[type=button],input[type=submit]")]
        .map((el) => limpo(el.innerText || el.value || el.title))
        .filter((t) => t && t.length < 60)
        .slice(0, 60),
      despachos: despachosDaArvore().slice(0, 30),
      numeros: numerosDaPagina().slice(0, 30),
      rg: rgDoProcesso(),
    };
  }

  // ---------- Motor completo (mesma lógica do script do DevTools v3) ----------
  // Roda apenas no frame principal, que enxerga todos os frames do SEI (mesma origem).

  const espera = (ms) => new Promise((r) => setTimeout(r, ms >= 800 ? Math.round(ms * 0.65) : ms));
  let ultimoAlerta = "";

  function docsTodos() {
    const lista = [];
    const varrer = (win) => {
      try { if (win.document) lista.push(win.document); } catch { return; }
      for (let i = 0; i < win.frames.length; i += 1) varrer(win.frames[i]);
    };
    varrer(window.top);
    return lista;
  }

  const textoDoc = (doc) => limpo(doc.body?.innerText || "").toLowerCase();
  const docTipo = () => docsTodos().find((d) => /escolha o tipo do documento/.test(textoDoc(d))) || null;
  const docForm = () =>
    docsTodos().find((d) => /texto inicial/.test(textoDoc(d)) && /nivel de acesso/.test(textoDoc(d))) || null;
  const buscaDoTopo = (el) =>
    /pesquisa|pesquisar|txtpesquisa/i.test(`${el.id || ""} ${el.name || ""} ${el.placeholder || ""}`);

  function acharEm(sel, filtro) {
    for (const doc of docsTodos()) {
      for (const el of doc.querySelectorAll(sel)) if (filtro(el, doc)) return el;
    }
    return null;
  }

  function porId(id) {
    for (const doc of docsTodos()) {
      const el = doc.getElementById(id);
      if (el) return el;
    }
    return null;
  }

  function botaoIncluirTodos() {
    return acharEm("a,img,button,input[type=image],div[onclick],span[onclick]", (el) => {
      const rotulo = limpo(
        [el.title, el.alt, el.getAttribute("aria-label"), el.innerText].filter(Boolean).join(" "),
      ).toLowerCase();
      const src = String(el.getAttribute("src") || el.querySelector?.("img")?.getAttribute("src") || "");
      return (
        rotulo.includes("incluir documento") ||
        (rotulo.includes("incluir") && rotulo.includes("document")) ||
        /documento_escolher_tipo/.test(String(el.getAttribute("href") || "")) ||
        /documento_escolher_tipo/.test(String(el.getAttribute("onclick") || "")) ||
        /documento_incluir|incluir_documento|novo_documento/i.test(src)
      );
    });
  }

  function despachosTodos() {
    const itens = [];
    for (const doc of docsTodos()) {
      for (const a of doc.querySelectorAll("a,span,td")) {
        const t = limpo(a.innerText);
        if (!/despacho/i.test(t)) continue;
        const n = (/(\d{7,10})/.exec(t) || [])[1];
        if (n && !itens.includes(n)) itens.push(n);
      }
    }
    return itens;
  }

  function rgTodos() {
    return rgDoProcesso();
  }

  function radioPorRotuloTodos(alvo) {
    const desejado = limpo(alvo).toLowerCase();
    return acharEm("input[type=radio]", (el, doc) => {
      const lab = el.id ? doc.querySelector(`label[for="${el.id}"]`) : null;
      const rot = limpo(lab?.innerText || el.parentElement?.innerText || "").toLowerCase();
      return rot.startsWith(desejado);
    });
  }

  // Somente o tipo "Despacho" puro — nunca "Despacho de Análise de Situação de Ocupação"
  function opcaoDespachoExata(doc) {
    const candidatos = [...doc.querySelectorAll("a,option,li,td,span,div")].filter((el) => {
      const t = limpo(el.innerText || el.textContent).toLowerCase();
      return t === "despacho" && (visivel(el) || el.tagName === "OPTION");
    });
    if (!candidatos.length) return null;
    candidatos.sort((a, b) => (a.innerText || "").length - (b.innerText || "").length);
    return candidatos.find((el) => /^(A|OPTION)$/.test(el.tagName)) || candidatos[0];
  }

  function clicarOpcao(el) {
    if (el.tagName === "OPTION") {
      const sel = el.closest("select");
      sel.value = el.value;
      disparar(sel, "change");
      return;
    }
    const alvo = el.tagName === "A" ? el : el.closest("a") || el;
    alvo.click();
  }

  async function escolherTipoDespacho(anotar) {
    const doc = docTipo();
    if (!doc) throw new Error("A lista de tipos de documento não está aberta.");
    const filtro = [...doc.querySelectorAll("input[type=text]")].find((el) => visivel(el) && !buscaDoTopo(el));
    if (filtro && limpo(filtro.value).toLowerCase() !== "despacho") {
      preencher(filtro, "despacho");
      anotar("filtrei a lista por 'despacho'");
      await espera(1500);
    }
    let opcao = opcaoDespachoExata(doc);
    for (let i = 0; i < 10 && !opcao; i += 1) {
      await espera(500);
      opcao = opcaoDespachoExata(doc);
    }
    if (!opcao) throw new Error("Não achei a opção 'Despacho' (exata) na lista de tipos.");
    anotar("tipo escolhido: Despacho");
    clicarOpcao(opcao);
  }

  function selectHipotese() {
    return (
      porId("selHipoteseLegal") ||
      acharEm("select", (el) => /hipotese/i.test(`${el.id || ""} ${el.name || ""}`)) ||
      acharEm("select", (el) => [...el.options].some((o) => /controle interno/i.test(o.text)))
    );
  }

  async function definirHipoteseLegal(anotar) {
    let hip = selectHipotese();
    for (let i = 0; i < 30 && (!hip || hip.options.length < 2); i += 1) {
      await espera(400);
      hip = selectHipotese();
    }
    if (!hip) throw new Error("Não achei o campo 'Hipótese Legal'.");
    const op =
      [...hip.options].find((o) => /controle interno/i.test(o.text)) ||
      [...hip.options].find((o) => /art\.?\s*26/i.test(o.text));
    if (!op) throw new Error("A lista de Hipótese Legal não trouxe 'Controle Interno'.");
    hip.focus();
    hip.value = op.value;
    hip.selectedIndex = [...hip.options].indexOf(op);
    disparar(hip, "input", "change");
    if (typeof hip.onchange === "function") hip.onchange();
    hip.blur();
    await espera(400);
    if (!/controle interno|art\.?\s*26/i.test(hip.options[hip.selectedIndex]?.text || "")) {
      throw new Error("Não consegui fixar a Hipótese Legal.");
    }
    anotar("hipótese legal: " + limpo(hip.options[hip.selectedIndex].text));
  }

  async function preencherFormularioSei(modelo, anotar) {
    const radioModelo = porId("optDocumentoModelo") || radioPorRotuloTodos("documento modelo");
    if (radioModelo && !radioModelo.checked) clicar(radioModelo);
    await espera(400);

    const form = docForm();
    const campo =
      porId("txtProtocoloDocumentoTextoBase") ||
      (form &&
        [...form.querySelectorAll("input[type=text]")].find((el) => visivel(el) && !el.readOnly && !buscaDoTopo(el)));
    if (!campo) throw new Error("Não achei o campo do documento modelo.");
    preencher(campo, modelo);
    anotar("documento modelo " + modelo);

    const restrito = porId("optRestrito") || radioPorRotuloTodos("restrito");
    if (!restrito) throw new Error("Não achei a opção 'Restrito'.");
    if (!restrito.checked) clicar(restrito);
    disparar(restrito, "change");
    if (typeof restrito.onclick === "function") restrito.onclick();
    await espera(600);

    await definirHipoteseLegal(anotar);

    const salvar =
      porId("btnSalvar") ||
      (form &&
        [...form.querySelectorAll("button,input[type=submit],input[type=button]")].find(
          (el) => visivel(el) && /^salvar$/i.test(limpo(el.innerText || el.value)),
        ));
    if (!salvar) throw new Error("Não achei o botão Salvar.");
    vigiarAberturas();
    salvar.click();
    anotar("salvei o formulário");
    await espera(800);
    if (/hipotese legal/i.test(ultimoAlerta)) {
      throw new Error("O SEI pediu a Hipótese Legal novamente — tente outra vez nesta tela.");
    }
  }

  function vigiarAberturas() {
    const abertas = (window.top.__seiAbertas = window.top.__seiAbertas || []);
    for (const d of docsTodos()) {
      try {
        const w = d.defaultView;
        if (!w || w.__seiOpen) continue;
        const orig = w.open;
        w.__seiOpen = orig;
        w.open = function (...args) {
          const nova = orig.apply(this, args);
          if (nova) abertas.push(nova);
          return nova;
        };
        if (!w.__seiAlerta) {
          w.__seiAlerta = w.alert;
          w.alert = (msg) => { ultimoAlerta = String(msg ?? ""); };
        }
      } catch { /* frame de outra origem */ }
    }
  }

  async function fecharJanelasSei() {
    const abertas = window.top.__seiAbertas || [];
    for (const w of abertas.splice(0)) {
      try { if (w && !w.closed) w.close(); } catch { /* ignora */ }
    }
    for (const doc of docsTodos()) {
      if (doc === document) continue;
      if (!/assinado eletronicamente|cke_|editor/i.test(doc.body?.innerHTML?.slice(0, 5000) || "")) continue;
      const btn = [...doc.querySelectorAll("a,button,img,input")].find((el) =>
        /fechar/i.test(limpo(el.title || el.alt || el.innerText || el.value || "")),
      );
      if (btn) (btn.closest("a,button") || btn).click();
    }
    await espera(600);
  }

  async function gerarDespacho(modelo, fechar) {
    const log = [];
    const anotar = (t) => { log.push(t); };
    vigiarAberturas();
    ultimoAlerta = "";
    const antes = new Set(despachosTodos());
    anotar(`despachos existentes: ${[...antes].join(", ") || "nenhum"}`);

    if (!docTipo() && !docForm()) {
      // Com um documento selecionado na árvore, a barra não mostra Incluir Documento:
      // seleciona a raiz do processo e repete o clique até a tela de tipos abrir.
      let cliques = 0;
      for (let i = 0; i < 60 && !docTipo() && !docForm(); i += 1) {
        if (i % 5 === 0) {
          const incluir = botaoIncluirTodos();
          if (incluir) {
            const alvo = incluir.closest("a,button") || incluir;
            for (const tipo of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
              try { alvo.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true })); } catch (_) {}
            }
            clicar(incluir);
            cliques += 1;
            anotar(`cliquei em Incluir Documento (${cliques})`);
          } else {
            const raiz = acharEm("a", (a) => /^SEI-?\s*\d{2,7}[-./]/i.test(limpo(a.textContent)));
            if (raiz) { raiz.click(); anotar("selecionei a raiz do processo na árvore"); }
          }
        }
        await espera(500);
      }
      if (!cliques && !docTipo() && !docForm()) throw Object.assign(new Error("Não achei o botão 'Incluir Documento'. Abra o processo e tente de novo."), { log });
    }

    if (docTipo()) {
      await escolherTipoDespacho(anotar);
      for (let i = 0; i < 40 && !docForm(); i += 1) await espera(500);
    }
    if (!docForm()) throw Object.assign(new Error("A tela 'Gerar Documento' não abriu."), { log });

    await preencherFormularioSei(modelo, anotar);

    for (let i = 0; i < 40; i += 1) {
      await espera(1500);
      const novo = despachosTodos().find((n) => !antes.has(n));
      if (novo) {
        const dados = { numero: novo, rg: rgTodos(), log };
        if (fechar !== false) { await espera(1500); await fecharJanelasSei(); }
        return dados;
      }
    }
    throw Object.assign(new Error("O Despacho foi salvo, mas não consegui ler o novo número na árvore."), { log });
  }

  // ---------- Anotação na listagem do bloco interno ----------

  function linhaDoProcesso(processo) {
    const chave = (valor) => (limpo(valor).match(RE_PROCESSO)?.[1] || "").replace(/\D/g, "");
    const alvo = chave(processo);
    if (!alvo) return null;
    for (const doc of docsTodos()) {
      for (const link of doc.querySelectorAll("a")) {
        if (chave(link.innerText || link.textContent) !== alvo || !visivel(link)) continue;
        const tr = link.closest("tr");
        if (tr) return { tr, doc };
      }
    }
    return null;
  }

  function iconeAnotacao(tr) {
    return [...tr.querySelectorAll("a,img,button,input[type=image],span[onclick],div[onclick]")].find((el) => {
      const rotulo = limpo(
        [el.title, el.alt, el.getAttribute?.("aria-label"), el.querySelector?.("img")?.getAttribute("title")]
          .filter(Boolean)
          .join(" "),
      ).toLowerCase();
      const alvo = `${el.getAttribute?.("href") || ""} ${el.getAttribute?.("onclick") || ""} ${
        el.getAttribute?.("src") || el.querySelector?.("img")?.getAttribute("src") || ""
      }`;
      return /anotac/i.test(rotulo) || /anotacao|anotaçao|anotacoes/i.test(alvo);
    });
  }

  function campoAnotacaoAberto() {
    for (const doc of docsTodos()) {
      const el =
        doc.getElementById?.("txaDescricao") ||
        doc.getElementById?.("txaAnotacao") ||
        [...doc.querySelectorAll("textarea")].find((t) => visivel(t));
      if (el && visivel(el)) return { el, doc };
    }
    return null;
  }

  function rotuloControle(el) {
    return limpo([
      el.innerText,
      el.textContent,
      el.value,
      el.title,
      el.alt,
      el.getAttribute?.("aria-label"),
      el.getAttribute?.("name"),
      el.getAttribute?.("id"),
    ].filter(Boolean).join(" "));
  }

  function textoVisivelControle(el) {
    return limpo([
      el.innerText,
      el.textContent,
      el.value,
      el.title,
      el.alt,
      el.getAttribute?.("aria-label"),
    ].filter(Boolean).join(" "));
  }

  function botaoSalvarAnotacao(campo) {
    const docs = [campo.doc, ...docsTodos().filter((doc) => doc !== campo.doc)];
    const seletores = "button,input,a,img,[role=button],[onclick]";
    for (const doc of docs) {
      // No modal do bloco, o Salvar é um pequeno input acima do textarea.
      // Procuramos primeiro dentro da própria caixa de Anotações e pelo texto
      // que o usuário vê, sem misturá-lo com id/name internos do SEI.
      const caixa = campo.el.closest("[role=dialog],.ui-dialog,.modal,.infraBarraComandos,.infraAreaDados") || campo.el.parentElement;
      const locais = caixa && caixa.ownerDocument === doc ? [caixa, doc] : [doc];
      const controles = locais.flatMap((raiz) => [...raiz.querySelectorAll(seletores)]);
      const unicos = [...new Set(controles)];
      const exato = unicos.find((el) => [
        el.innerText,
        el.textContent,
        el.value,
        el.title,
        el.alt,
        el.getAttribute?.("aria-label"),
      ].filter(Boolean).some((rotulo) => /^salvar$/i.test(limpo(rotulo))) && visivel(el));
      if (exato) return exato;
      const identificado = unicos.find((el) => {
        const identificacao = `${el.id || ""} ${el.getAttribute?.("name") || ""} ${el.getAttribute?.("onclick") || ""} ${el.getAttribute?.("href") || ""}`;
        return /salvar/i.test(identificacao) && !/nao.?salvar|cancelar/i.test(identificacao);
      });
      if (identificado) return identificado;
    }
    return null;
  }

  async function abrirAnotacaoNoBloco(processo) {
    const log = [];
    const anotar = (t) => log.push(t);
    let linha = linhaDoProcesso(processo);
    for (let i = 0; i < 20 && !linha; i += 1) {
      await espera(500);
      linha = linhaDoProcesso(processo);
    }
    if (!linha) {
      const total = docsTodos().reduce((soma, d) => soma + d.querySelectorAll("tr").length, 0);
      anotar(`linhas visíveis na tela: ${total}`);
      throw Object.assign(new Error(`Não achei a linha do processo ${processo} na listagem do bloco.`), { log });
    }
    anotar("achei a linha do processo na listagem");


    let icone = iconeAnotacao(linha.tr);
    for (let i = 0; i < 10 && !icone; i += 1) {
      await espera(500);
      linha = linhaDoProcesso(processo) || linha;
      icone = iconeAnotacao(linha.tr);
    }
    if (!icone) throw Object.assign(new Error("Não achei o ícone de Anotações na linha do processo."), { log });
    (icone.closest("a,button") || icone).click();
    anotar("cliquei no ícone amarelo de Anotações");
    return { log };
  }

  async function salvarAnotacao(texto) {
    const log = [];
    const anotar = (t) => log.push(t);
    let campo = campoAnotacaoAberto();
    for (let i = 0; i < 30 && !campo; i += 1) {
      await espera(500);
      campo = campoAnotacaoAberto();
    }
    if (!campo) throw Object.assign(new Error("A área de texto de Anotações não apareceu."), { log });

    const atual = limpo(campo.el.value);
    if (atual.includes(texto)) {
      anotar("a anotação já estava registrada");
      return { texto, log, repetida: true };
    }
    preencher(campo.el, atual ? `${atual}\n${texto}` : texto);
    await espera(300);

    let salvar = null;
    for (let i = 0; i < 20 && !salvar; i += 1) {
      salvar = botaoSalvarAnotacao(campo);
      if (!salvar) await espera(250);
    }
    if (!salvar) {
      const controles = docsTodos().flatMap((doc) =>
        [...doc.querySelectorAll("button,input,a,img")].map(rotuloControle).filter(Boolean).slice(0, 30),
      );
      anotar(`controles encontrados: ${controles.join(" | ") || "nenhum"}`);
      throw Object.assign(new Error("Não achei o botão escrito Salvar na janela de Anotações."), { log });
    }
    anotar(`botão encontrado: ${rotuloControle(salvar) || salvar.tagName}`);
    const alvoSalvar = salvar.closest("button,a,input,[role=button]") || salvar;
    alvoSalvar.scrollIntoView?.({ block: "center", inline: "center" });
    alvoSalvar.focus?.();
    campo.doc.defaultView.HTMLElement.prototype.click.call(alvoSalvar);
    await espera(1200);
    if (campo.el.isConnected && visivel(campo.el)) {
      for (const tipo of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        alvoSalvar.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: campo.doc.defaultView }));
      }
      await espera(800);
    }
    if (campo.el.isConnected && visivel(campo.el)) {
      const form = alvoSalvar.closest("form") || campo.el.closest("form");
      if (form?.requestSubmit) form.requestSubmit(alvoSalvar.matches("button,input[type=submit]") ? alvoSalvar : undefined);
      else if (form) form.submit();
      await espera(1200);
    }
    if (campo.el.isConnected && visivel(campo.el)) {
      throw Object.assign(new Error("O texto foi inserido, mas o SEI não confirmou o botão Salvar."), { log });
    }
    anotar(`anotação salva e janela fechada: ${texto}`);
    return { texto, log };
  }

  async function anotarNoBloco(processo, texto) {
    const abertura = await abrirAnotacaoNoBloco(processo);
    const salvo = await salvarAnotacao(texto);
    return { ...salvo, log: [...abertura.log, ...salvo.log] };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "SEI_ANOTAR_BLOCO") {
      if (window.top !== window) { sendResponse({ ok: false, ignorar: true }); return false; }
      anotarNoBloco(message.processo, message.texto)
        .then((dados) => sendResponse({ ok: true, ...dados }))
        .catch((erro) => sendResponse({ ok: false, erro: erro.message, log: erro.log || [] }));
      return true;
    }
    if (message?.type === "SEI_ABRIR_ANOTACAO_BLOCO") {
      if (window.top !== window) { sendResponse({ ok: false, ignorar: true }); return false; }
      abrirAnotacaoNoBloco(message.processo)
        .then((dados) => sendResponse({ ok: true, ...dados }))
        .catch((erro) => sendResponse({ ok: false, erro: erro.message, log: erro.log || [] }));
      return true;
    }
    if (message?.type === "SEI_ANOTACAO_PRONTA") {
      if (window.top !== window) { sendResponse({ ok: false, ignorar: true }); return false; }
      sendResponse({ ok: Boolean(campoAnotacaoAberto()) });
      return false;
    }
    if (message?.type === "SEI_SALVAR_ANOTACAO") {
      if (window.top !== window) { sendResponse({ ok: false, ignorar: true }); return false; }
      salvarAnotacao(message.texto)
        .then((dados) => sendResponse({ ok: true, ...dados }))
        .catch((erro) => sendResponse({ ok: false, erro: erro.message, log: erro.log || [] }));
      return true;
    }

    if (message?.type === "SEI_PING") { sendResponse({ ok: true, url: location.href }); return false; }
    if (message?.type === "SEI_GERAR") {
      if (window.top !== window) { sendResponse({ ok: false, ignorar: true }); return false; }
      gerarDespacho(message.modelo, message.fechar)
        .then((dados) => sendResponse({ ok: true, ...dados }))
        .catch((erro) => sendResponse({ ok: false, erro: erro.message, log: erro.log || [] }));
      return true;
    }

    if (message?.type === "SEI_DIAGNOSTICO") { sendResponse({ ok: true, dados: diagnostico() }); return false; }
    if (message?.type === "SEI_DESPACHO_CDAMB") {
      const despacho = despachoCdamb();
      sendResponse({ ok: Boolean(despacho), ...despacho });
      return false;
    }
    if (message?.type === "SEI_NUMERO") {
      const despachos = despachosDaArvore().filter((item) => item.numero);
      const numeros = numerosDaPagina();
      const numero = despachos.at(-1)?.numero || numeros.at(-1) || "";
      sendResponse({ ok: Boolean(numero), numero, despachos, numeros, rg: rgDoProcesso() });
      return false;
    }
    if (message?.type === "SEI_PROCESSOS") {
      const processos = processosDaLista();
      sendResponse({ ok: processos.length > 0, processos, aberto: processoAberto(), url: location.href });
      return false;
    }
    if (message?.type === "SEI_ABRIR_PROCESSO") {
      sendResponse({ ok: abrirProcesso(message.processo), aberto: processoAberto() });
      return false;
    }
    if (message?.type === "SEI_DESPACHO_PASSO") {
      sendResponse({ ok: true, ...passoDespacho(message.modelo), tela: resumoTela(), url: location.href });
      return false;
    }
    if (message?.type === "SEI_CLICAR") {
      sendResponse({ ok: clicarPorTexto(message.texto) });
      return false;
    }
    return false;
  });
}
})();
