// Leitura e geração do número de autorização (Despacho) no SEI-RJ.
// O SEI usa frames: a árvore do processo fica em ifrArvore e as telas em ifrVisualizacao.
if (!window.__SEI_RELAY_READY__) {
  window.__SEI_RELAY_READY__ = true;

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

  // O requerimento traz o RG do policial: "Requerimento CAUTELA AL CFP 113.013 (...)"
  function rgDoProcesso() {
    for (const link of document.querySelectorAll("a,span,td")) {
      const texto = limpo(link.innerText);
      if (!/requerimento/i.test(texto)) continue;
      const m = /(\d{3}\.?\d{3})/.exec(texto.replace(/\(\d{7,10}\)/g, ""));
      if (m) return m[1].replace(/\D/g, "");
    }
    return "";
  }

  // ---------- Lista de processos (bloco interno / listagens) ----------

  const RE_PROCESSO = /(\d{5,7}[-.]?\d{0,7}\/\d{5,7}\/\d{4})/;

  function linhaDaSequencia(el) {
    const tr = el.closest("tr");
    if (!tr) return "";
    const celula = [...tr.querySelectorAll("td")].map((td) => limpo(td.innerText)).find((t) => /^\d{1,5}$/.test(t));
    return celula || "";
  }

  function processosDaLista() {
    const itens = [];
    for (const link of document.querySelectorAll("a")) {
      const texto = limpo(link.innerText);
      const m = /SEI-?\s*([\d./-]{10,})/i.exec(texto) || RE_PROCESSO.exec(texto);
      if (!m) continue;
      const numero = texto.replace(/\s+/g, "");
      if (itens.some((i) => i.numero === numero)) continue;
      itens.push({ numero, sequencia: linhaDaSequencia(link), href: link.getAttribute("href") || "" });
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

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "SEI_PING") { sendResponse({ ok: true, url: location.href }); return false; }
    if (message?.type === "SEI_DIAGNOSTICO") { sendResponse({ ok: true, dados: diagnostico() }); return false; }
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
