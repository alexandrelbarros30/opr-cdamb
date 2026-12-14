// ============================================================
// SEI-RJ — Geração automática do Despacho (nº de autorização) — v3
// Cole no Console (F12) com o PROCESSO ABERTO no SEI e rode:
//    SEI.gerar()                      -> usa o documento modelo padrão
//    SEI.gerar("131735462")           -> outro documento modelo
//    SEI.numero()                     -> mostra os Despachos já existentes
//    SEI.rg()                         -> lê o RG do Requerimento
//    SEI.fechar()                     -> fecha a janela do despacho e a aba do processo
//    SEI.ver()                        -> diagnóstico da tela atual
// Antes de colar, digite:  allow pasting
// ============================================================
(() => {
  const MODELO_PADRAO = "131735462";
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  let ultimoAlerta = "";
  const limpo = (v) =>
    String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const visivel = (el) => !!(el && (el.offsetParent || el.getClientRects().length));

  // guarda as janelas que o SEI abrir (o Despacho abre em janela separada)
  const abertas = (window.top.__seiAbertas = window.top.__seiAbertas || []);

  function docs() {
    const lista = [];
    const varrer = (win) => {
      try {
        if (win.document) lista.push(win.document);
      } catch { return; }
      for (let i = 0; i < win.frames.length; i += 1) varrer(win.frames[i]);
    };
    varrer(window.top);
    return lista;
  }

  // intercepta window.open em todos os frames para poder fechar depois
  function vigiarAberturas() {
    for (const d of docs()) {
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
      } catch {}
    }
  }

  const texto = (doc) => limpo(doc.body?.innerText || "").toLowerCase();
  const achar = (sel, filtro) => {
    for (const doc of docs()) {
      for (const el of doc.querySelectorAll(sel)) if (filtro(el, doc)) return { el, doc };
    }
    return null;
  };

  function clicar(el) {
    (el.closest("a,button,label") || el).click();
    return true;
  }

  function preencher(el, valor) {
    el.focus();
    el.value = String(valor ?? "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "e" }));
  }

  const docTipo = () => docs().find((d) => /escolha o tipo do documento/.test(texto(d))) || null;
  const docForm = () =>
    docs().find((d) => /texto inicial/.test(texto(d)) && /nivel de acesso/.test(texto(d))) || null;
  const telaTipo = () => Boolean(docTipo());
  const telaForm = () => Boolean(docForm());

  const buscaDoTopo = (el) =>
    /pesquisa|pesquisar|txtpesquisa/i.test(`${el.id || ""} ${el.name || ""} ${el.placeholder || ""}`);

  function botaoIncluir() {
    return achar("a,img,button,input[type=image],div[onclick],span[onclick]", (el) => {
      const rotulo = limpo(
        [el.title, el.alt, el.getAttribute("aria-label"), el.innerText].filter(Boolean).join(" "),
      ).toLowerCase();
      const href = String(el.getAttribute("href") || "");
      const onclick = String(el.getAttribute("onclick") || "");
      const src = String(el.getAttribute("src") || el.querySelector?.("img")?.getAttribute("src") || "");
      return (
        rotulo.includes("incluir documento") ||
        (rotulo.includes("incluir") && rotulo.includes("document")) ||
        /documento_escolher_tipo/.test(href) ||
        /documento_escolher_tipo/.test(onclick) ||
        /documento_incluir|incluir_documento|novo_documento/i.test(src)
      );
    });
  }

  async function esperarBotaoIncluir(tentativas = 20) {
    for (let i = 0; i < tentativas; i += 1) {
      const achado = botaoIncluir();
      if (achado) return achado;
      await espera(500);
    }
    return null;
  }

  function despachos() {
    const itens = [];
    for (const doc of docs()) {
      for (const a of doc.querySelectorAll("a,span,td")) {
        const t = limpo(a.innerText);
        if (!/despacho/i.test(t)) continue;
        const n = (/(\d{7,10})/.exec(t) || [])[1];
        if (n && !itens.includes(n)) itens.push(n);
      }
    }
    return itens;
  }

  function rg(documentos = docs()) {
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

  function porId(id) {
    for (const doc of docs()) {
      const el = doc.getElementById(id);
      if (el) return el;
    }
    return null;
  }

  function radioPorRotulo(alvo) {
    const desejado = limpo(alvo).toLowerCase();
    return achar("input[type=radio]", (el, doc) => {
      const lab = el.id ? doc.querySelector(`label[for="${el.id}"]`) : null;
      const rot = limpo(lab?.innerText || el.parentElement?.innerText || "").toLowerCase();
      return rot.startsWith(desejado);
    })?.el || null;
  }

  // SOMENTE o tipo "Despacho" puro — nunca "Despacho de Análise de Situação de Ocupação"
  function opcaoDespacho(doc) {
    const candidatos = [...doc.querySelectorAll("a,option,li,td,span,div")].filter((el) => {
      const t = limpo(el.innerText || el.textContent).toLowerCase();
      return t === "despacho" && visivel(el);
    });
    if (!candidatos.length) return null;
    // prefere o elemento clicável mais interno (evita pegar a linha inteira)
    candidatos.sort((a, b) => (a.innerText || "").length - (b.innerText || "").length);
    const exato = candidatos.find((el) => /^(A|OPTION)$/.test(el.tagName)) || candidatos[0];
    return exato;
  }

  function clicarOpcao(el) {
    if (el.tagName === "OPTION") {
      const sel = el.closest("select");
      sel.value = el.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    const alvo = el.tagName === "A" ? el : el.closest("a") || el;
    if (limpo(alvo.innerText).toLowerCase() !== "despacho" && el !== alvo) {
      el.click();
      return;
    }
    alvo.click();
  }

  async function escolherTipoDespacho() {
    const doc = docTipo();
    if (!doc) throw new Error("A lista de tipos de documento não está aberta.");
    const filtro = [...doc.querySelectorAll("input[type=text]")].find((el) => visivel(el) && !buscaDoTopo(el));
    if (filtro && limpo(filtro.value).toLowerCase() !== "despacho") {
      preencher(filtro, "despacho");
      await espera(1500);
    }
    let opcao = opcaoDespacho(doc);
    for (let i = 0; i < 10 && !opcao; i += 1) {
      await espera(500);
      opcao = opcaoDespacho(doc);
    }
    if (!opcao) throw new Error("Não achei a opção 'Despacho' (exata) na lista de tipos.");
    console.log("Tipo escolhido:", limpo(opcao.innerText || opcao.textContent));
    clicarOpcao(opcao);
  }

  function selectHipotese() {
    return (
      porId("selHipoteseLegal") ||
      achar("select", (el) => /hipotese/i.test(`${el.id || ""} ${el.name || ""}`))?.el ||
      achar("select", (el) => [...el.options].some((o) => /controle interno/i.test(o.text)))?.el ||
      null
    );
  }

  async function definirHipoteseLegal() {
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
    hip.dispatchEvent(new Event("input", { bubbles: true }));
    hip.dispatchEvent(new Event("change", { bubbles: true }));
    if (typeof hip.onchange === "function") hip.onchange();
    hip.blur();
    await espera(400);
    if (!/controle interno|art\.?\s*26/i.test(hip.options[hip.selectedIndex]?.text || "")) {
      throw new Error("Não consegui fixar a Hipótese Legal.");
    }
    console.log("Hipótese Legal:", hip.options[hip.selectedIndex].text);
  }

  async function preencherFormulario(modelo) {
    const radioModelo = porId("optDocumentoModelo") || radioPorRotulo("documento modelo");
    if (radioModelo && !radioModelo.checked) clicar(radioModelo);
    await espera(400);

    const form = docForm();
    const campo =
      porId("txtProtocoloDocumentoTextoBase") ||
      (form && [...form.querySelectorAll("input[type=text]")].find((el) => visivel(el) && !el.readOnly && !buscaDoTopo(el)));
    if (!campo) throw new Error("Não achei o campo do documento modelo.");
    preencher(campo, modelo);

    const restrito = porId("optRestrito") || radioPorRotulo("restrito");
    if (!restrito) throw new Error("Não achei a opção 'Restrito'.");
    if (!restrito.checked) clicar(restrito);
    restrito.dispatchEvent(new Event("change", { bubbles: true }));
    if (typeof restrito.onclick === "function") restrito.onclick();
    await espera(600);

    await definirHipoteseLegal();

    const salvar =
      porId("btnSalvar") ||
      (form &&
        [...form.querySelectorAll("button,input[type=submit],input[type=button]")].find(
          (el) => visivel(el) && /^salvar$/i.test(limpo(el.innerText || el.value)),
        ));
    if (!salvar) throw new Error("Não achei o botão Salvar.");
    vigiarAberturas();
    salvar.click();
    await espera(800);
    if (/hipotese legal/i.test(ultimoAlerta)) {
      throw new Error("O SEI ainda pediu a Hipótese Legal — rode SEI.gerar() de novo nesta tela.");
    }
  }

  async function gerar(modelo = MODELO_PADRAO) {
    vigiarAberturas();
    const antes = new Set(despachos());
    console.log("Despachos já existentes:", [...antes]);

    if (!telaTipo() && !telaForm()) {
      const incluir = await esperarBotaoIncluir();
      if (!incluir) throw new Error("Não achei o botão 'Incluir Documento'. Abra o processo e tente de novo.");
      clicar(incluir.el);
      for (let i = 0; i < 20 && !telaTipo() && !telaForm(); i += 1) await espera(500);
    }

    if (telaTipo()) {
      await escolherTipoDespacho();
      for (let i = 0; i < 40 && !telaForm(); i += 1) await espera(500);
    }

    if (!telaForm()) throw new Error("A tela 'Gerar Documento' não abriu.");
    ultimoAlerta = "";
    await preencherFormulario(modelo);
    console.log("Formulário salvo. Aguardando o número...");

    for (let i = 0; i < 40; i += 1) {
      await espera(1500);
      const novo = despachos().find((n) => !antes.has(n));
      if (novo) {
        const dados = { autorizacao: novo, rg: rg() };
        console.log("%cNº de autorização: " + novo + (dados.rg ? " — RG " + dados.rg : ""), "color:#0a0;font-weight:bold");
        await espera(2000);
        await fecharDespacho();
        await espera(1200);
        const textoAnotacao = `Autorização ${novo}${dados.rg ? " - RG " + dados.rg : ""}`;
        try {
          await anotarProcesso(textoAnotacao);
          dados.anotacao = textoAnotacao;
        } catch (e) {
          dados.anotacaoErro = e.message;
          console.warn("Não consegui registrar a anotação:", e.message);
        }
        await espera(800);
        await fecharAba();
        return dados;
      }
    }
    throw new Error("O documento foi salvo, mas não consegui ler o novo número na árvore.");
  }

  // ---------- Anotações do processo ----------

  function janelasAuxiliares() {
    const lista = [...docs()];
    const varrer = (win) => {
      try {
        if (!win || win.closed || !win.document) return;
        if (!lista.includes(win.document)) lista.push(win.document);
        for (let i = 0; i < win.frames.length; i += 1) varrer(win.frames[i]);
      } catch {}
    };
    for (const w of abertas) varrer(w);
    return lista;
  }

  function campoAnotacao() {
    for (const doc of janelasAuxiliares()) {
      const el =
        doc.getElementById?.("txaDescricao") ||
        doc.getElementById?.("txaAnotacao") ||
        [...doc.querySelectorAll("textarea")].find((t) => visivel(t));
      if (el) return { el, doc };
    }
    return null;
  }

  function botaoAnotacoes() {
    for (const doc of janelasAuxiliares()) {
      for (const el of doc.querySelectorAll(
        "a,img,button,input[type=image],div[onclick],span[onclick]",
      )) {
        const rotulo = limpo(
          [el.title, el.alt, el.getAttribute("aria-label"), el.innerText].filter(Boolean).join(" "),
        ).toLowerCase();
        const href = String(el.getAttribute("href") || "");
        const onclick = String(el.getAttribute("onclick") || "");
        const src = String(
          el.getAttribute("src") || el.querySelector?.("img")?.getAttribute("src") || "",
        );
        const alvo = `${href} ${onclick} ${src}`;
        if (
          /anotac/i.test(rotulo) ||
          /criar uma nota|nota do processo/i.test(rotulo) ||
          /anotacao/i.test(alvo)
        ) {
          return { el, doc };
        }
      }
    }
    return null;
  }

  async function anotarProcesso(texto) {
    vigiarAberturas();
    let campo = campoAnotacao();
    if (!campo) {
      let botao = botaoAnotacoes();
      for (let i = 0; i < 10 && !botao; i += 1) {
        await espera(500);
        botao = botaoAnotacoes();
      }
      if (!botao) throw new Error("Não achei o botão 'Anotações'.");
      clicar(botao.el);
      for (let i = 0; i < 30 && !campo; i += 1) {
        await espera(500);
        campo = campoAnotacao();
      }
    }
    if (!campo) throw new Error("A tela de anotação não abriu.");

    const atual = limpo(campo.el.value);
    preencher(campo.el, atual ? `${atual}\n${texto}` : texto);
    await espera(300);

    const doc = campo.doc;
    const salvar =
      doc.getElementById?.("sbmSalvar") ||
      doc.getElementById?.("btnSalvar") ||
      [...doc.querySelectorAll("button,input[type=submit],input[type=button],a")].find(
        (el) => visivel(el) && /^(salvar|gravar|ok)$/i.test(limpo(el.innerText || el.value)),
      );
    if (!salvar) throw new Error("Não achei o botão Salvar da anotação.");
    salvar.click();
    await espera(1500);
    console.log("Anotação registrada:", texto);
  }

  // Fecha a janela do Despacho (janela separada do navegador) e a aba do processo
  async function fecharJanelas() {
    await fecharDespacho();
    await fecharAba();
  }

  async function fecharDespacho() {
    // 1) janelas abertas pelo SEI (editor do Despacho)
    let fechou = 0;
    for (const w of abertas.splice(0)) {
      try {
        if (w && !w.closed) {
          w.close();
          fechou += 1;
        }
      } catch {}
    }

    // 2) qualquer janela/frame de edição que ainda esteja visível, pelo botão Fechar
    const varrerFrames = (win, saida) => {
      for (let i = 0; i < win.frames.length; i += 1) {
        saida.push(win.frames[i]);
        try { varrerFrames(win.frames[i], saida); } catch {}
      }
      return saida;
    };
    for (const w of varrerFrames(window.top, [])) {
      let doc = null;
      try { doc = w.document; } catch { continue; }
      if (!doc) continue;
      if (!/assinado eletronicamente|cke_|editor/i.test(doc.body?.innerHTML?.slice(0, 5000) || "")) continue;
      const btn = [...doc.querySelectorAll("a,button,img,input")].find((el) =>
        /fechar/i.test(limpo(el.title || el.alt || el.innerText || el.value || "")),
      );
      if (btn && visivel(btn)) {
        (btn.closest("a,button") || btn).click();
        fechou += 1;
      }
    }

    await espera(800);
    console.log("Fechamento: " + fechou + " janela(s) do despacho.");
  }

  async function fecharAba() {
    // a extensão fecha a aba por conta própria quando roda pela plataforma
    if (window.__seiNaoFecharAba) return;
    try { window.top.opener = window.top.opener || window.top; } catch {}
    try { window.top.close(); } catch {}
    await espera(600);
    if (!window.closed) {
      console.warn(
        "O Chrome não deixa fechar uma aba que você abriu manualmente. " +
          "Feche esta aba com Ctrl+W (ou Alt+F4 na janela do despacho).",
      );
    }
  }

  function ver() {
    console.table(
      docs().map((d) => ({
        url: d.location.href.slice(-70),
        tipo: telaTipo() ? "escolher tipo" : telaForm() ? "gerar documento" : "processo",
        botoes: [...d.querySelectorAll("a,button,img,input[type=image]")]
          .map((el) => limpo(el.title || el.alt || el.innerText || el.value))
          .filter((t) => t && t.length < 40)
          .slice(0, 8)
          .join(" | "),
      })),
    );
    console.log("Despachos:", despachos(), "RG:", rg());
  }

  for (const d of docs()) {
    try {
      const w = d.defaultView;
      if (w && !w.__seiAlerta) {
        const orig = w.alert;
        w.alert = (msg) => {
          ultimoAlerta = String(msg ?? "");
          console.warn("SEI avisou:", ultimoAlerta);
        };
        w.__seiAlerta = orig;
      }
    } catch {}
  }
  vigiarAberturas();

  window.SEI = { gerar, numero: despachos, rg, ver, fechar: fecharJanelas, anotar: anotarProcesso, MODELO_PADRAO };
  console.log("%cSEI pronto (v4). Rode: SEI.gerar()", "color:#09f;font-weight:bold");
})();
