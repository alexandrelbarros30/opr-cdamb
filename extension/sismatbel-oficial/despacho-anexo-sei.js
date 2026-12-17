// Automação Despacho com anexo no SEI (base independente duplicada de certificado-sei.js).
// O PDF chega somente para a operação atual: não é gravado no armazenamento da extensão.
const DESP_ANEXO_SEI_HOST = "sei.rj.gov.br";
const despAnexoSeiEspera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function despAnexoSeiExecutar(tabId, func, args = []) {
  const respostas = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    world: "MAIN",
    args,
    func,
  });
  return respostas.map((item) => item.result).filter(Boolean);
}

function despAnexoSeiTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

const DESP_ANEXO_SEI_ALERTAS_ID = "despacho-anexo-sei-alertas";

async function despAnexoSeiPrepararAlertas() {
  // O script entra antes dos scripts do SEI nas páginas da aba duplicada. Assim,
  // até um alerta emitido logo após uma navegação recebe OK sem bloquear o fluxo.
  await chrome.scripting.unregisterContentScripts({ ids: [DESP_ANEXO_SEI_ALERTAS_ID] }).catch(() => {});
  await chrome.scripting.registerContentScripts([{
    id: DESP_ANEXO_SEI_ALERTAS_ID,
    matches: ["https://sei.rj.gov.br/*"],
    js: ["certificado-alertas.js"],
    allFrames: true,
    runAt: "document_start",
    world: "MAIN",
    persistAcrossSessions: false,
  }]);
}

async function despAnexoSeiEncerrarAlertas() {
  await chrome.scripting.unregisterContentScripts({ ids: [DESP_ANEXO_SEI_ALERTAS_ID] }).catch(() => {});
}

async function despAnexoSeiPrincipal(tabId, func, args = []) {
  const respostas = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args, func });
  return respostas?.[0]?.result ?? null;
}

// Roda na tela do SEI: marca a tela atual e envia a autorização pelo campo Pesquisar.
function despAnexoSeiPaginaEnviarPesquisa(numero, marca, modo) {
  const seletores = [
    "#txtPesquisaRapida", "input[name=txtPesquisaRapida]",
    "input[id*=PesquisaRapida i]", "input[name*=PesquisaRapida i]",
    "input[type=text][placeholder*=Pesquis i]", "input[type=search]",
  ];
  const campo = seletores.map((s) => document.querySelector(s)).find(Boolean);
  if (!campo) return { ok: false, error: "Não encontrei o campo Pesquisar do SEI." };
  // A marca some quando a tela é trocada: é a prova de que o resultado é desta pesquisa.
  window.__certSeiTelaAnterior = marca;
  campo.focus();
  campo.value = numero;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
  campo.dispatchEvent(new Event("change", { bubbles: true }));
  const form = campo.form || campo.closest("form");
  const escopo = form || campo.parentElement || document;
  const lupa = escopo.querySelector("#spnPesquisaRapida, #imgPesquisaRapida, [id*=PesquisaRapida i] img, img[title*=Pesquisa i], a[title*=Pesquisa i], button[title*=Pesquisa i], input[type=image], button[type=submit]");
  const teclas = () => {
    for (const tipo of ["keydown", "keypress", "keyup"]) {
      campo.dispatchEvent(new KeyboardEvent(tipo, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
    }
  };
  if (modo === 0 && lupa) (lupa.closest("a,button") || lupa).click();
  else if (form) {
    try { modo === 0 && form.requestSubmit ? form.requestSubmit() : form.submit(); }
    catch (_) { form.submit(); }
  } else teclas();
  return { ok: true };
}

async function despAnexoSeiPesquisar(tabId, autorizacao) {
  // A aba de trabalho pode ter herdado um processo já aberto. Nada do que estava
  // na tela antes da pesquisa pode ser aceito como resultado desta autorização.
  const marca = `cert-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const resultado = await despAnexoSeiPrincipal(tabId, despAnexoSeiPaginaEnviarPesquisa, [autorizacao, marca, 0]);
  if (!resultado?.ok) throw new Error(resultado?.error || "Não consegui enviar a pesquisa da autorização no SEI.");

  let clicouResultado = false;
  let reenviou = false;
  let trocouDeTela = false;
  const inicio = Date.now();
  const limite = inicio + 90000;
  while (Date.now() < limite) {
    const estado = await despAnexoSeiPrincipal(tabId, (m) => ({
      antiga: window.__certSeiTelaAnterior === m,
      pronta: document.readyState === "complete",
      href: location.href,
      texto: String(document.body?.innerText || "").slice(0, 6000),
    }), [marca]).catch(() => null);

    if (!estado || !estado.pronta) { await despAnexoSeiEspera(400); continue; }
    if (estado.antiga) {
      // A tela ainda é a anterior: reenvia uma vez por outro caminho e continua aguardando.
      if (!reenviou && Date.now() - inicio > 15000) {
        reenviou = true;
        await despAnexoSeiPrincipal(tabId, despAnexoSeiPaginaEnviarPesquisa, [autorizacao, marca, 1]).catch(() => null);
      }
      await despAnexoSeiEspera(400);
      continue;
    }
    trocouDeTela = true;

    const naTelaDoProcesso = /acao=procedimento_trabalhar/i.test(estado.href);
    if (naTelaDoProcesso) {
      const abertos = await despAnexoSeiExecutar(tabId, () => {
        const texto = document.body?.innerText || "";
        const processo = texto.match(/SEI-?\s*\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/i)?.[0] || "";
        return processo ? { ok: true, processo, arvore: /procedimento_visualizar|arvore/i.test(location.href) } : null;
      }).catch(() => []);
      const aberto = abertos.find((item) => item.arvore) || abertos.find((item) => item.ok);
      if (aberto) return aberto.processo;
    } else {
      const semResultado = despAnexoSeiTexto(estado.texto);
      if (/nenhum (resultado|registro|processo)|nao (foi|foram) encontrad|nao encontrad/i.test(semResultado)) {
        throw new Error(`Autorização ${autorizacao} não localizada no SEI.`);
      }
      if (!clicouResultado) {
        const cliques = await despAnexoSeiExecutar(tabId, () => {
          const link = [...document.querySelectorAll("a[href]")].find((a) =>
            /procedimento_trabalhar|procedimento_visualizar/i.test(a.href) &&
            /SEI-?|\d+\/\d+\/\d{4}/i.test(a.textContent || a.title || ""));
          if (!link) return null;
          link.click();
          return { ok: true };
        }).catch(() => []);
        clicouResultado = cliques.some((item) => item.ok);
      }
    }
    await despAnexoSeiEspera(500);
  }
  if (!trocouDeTela) {
    throw new Error(`A pesquisa da autorização ${autorizacao} não saiu da tela anterior do SEI; nenhum processo foi usado.`);
  }
  throw new Error(`Autorização ${autorizacao} não localizada no SEI.`);
}

async function despAnexoSeiAnexoExistente(tabId, rg) {
  const respostas = await despAnexoSeiExecutar(tabId, (numeroRg) => {
    const norm = (v) => String(v || "").replace(/\s+/g, " ").trim();
    const encontrado = [...document.querySelectorAll("a,span")].some((el) => {
      // Na árvore o SEI mostra "Anexo 66147 (149062084)": o protocolo entre parênteses é ignorado.
      const confere = (valor) => {
        const limpo = norm(valor).replace(/\s*\(\d+\)\s*$/, "");
        return limpo === numeroRg || new RegExp(`^Anexo\\s*[-:]?\\s*${numeroRg}$`, "i").test(limpo);
      };
      return confere(el.textContent) || confere(el.getAttribute?.("title"));
    });
    return encontrado ? { ok: true } : null;
  }, [rg]).catch(() => []);
  return respostas.some((item) => item.ok);
}

async function despAnexoSeiAbrirTipos(tabId) {
  // Repete Reabrir/Incluir até a tela de tipos de documento abrir de verdade.
  let reaberturas = 0;
  let inclusoes = 0;
  let ultimoClique = 0;
  let ultimaAcao = "";
  let inclusaoAberta = false;
  // Repetir antes da resposta do SEI cancelaria a abertura em andamento.
  const REPETIR = 15000;
  const limite = Date.now() + 120000;
  while (Date.now() < limite) {
    const telas = await despAnexoSeiExecutar(tabId, (selecionarRaiz) => {
      const t = (document.body?.innerText || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (/Registrar Documento Externo|Escolha o Tipo do Documento/i.test(t) || /[?&]acao=(documento_escolher_tipo|documento_receber|documento_gerar)/i.test(location.href)) return { ok: true };
      // Na árvore: se um documento (ex.: CI) estiver selecionado, clica na pasta raiz do processo
      // para a barra mostrar Reabrir Processo / Incluir Documento do processo.
      if (selecionarRaiz) {
        const raiz = [...document.querySelectorAll("a")].find((a) => /^SEI-?\s*\d{2,7}[-./]/i.test(String(a.textContent || "").trim()));
        if (raiz) {
          const marcado = [raiz, ...raiz.querySelectorAll("*")].some((el) => /Selecionad/i.test(el.className || ""));
          if (!marcado) { raiz.click(); return { raiz: true }; }
        }
      }
      return null;
    }, [Date.now() - ultimoClique > REPETIR]).catch(() => []);
    if (telas.some((item) => item.ok)) { inclusaoAberta = true; break; }
    // Ação nova (ex.: Incluir após Reabrir) é imediata; a mesma ação só repete após 15 s.
    if (ultimaAcao !== "pendente" && (ultimaAcao !== "" ? Date.now() - ultimoClique > REPETIR : true) || ultimaAcao === "reabrir") {
      const podeReabrir = ultimaAcao !== "reabrir" || Date.now() - ultimoClique > REPETIR;
      const acoes = await despAnexoSeiExecutar(tabId, (repetirReabrir) => {
        const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
        const controles = [...document.querySelectorAll("a,button,input[type=button],input[type=submit],img,[onclick]")];
        const rotulo = (el) => norm([el.textContent, el.value, el.title, el.alt, el.getAttribute("aria-label"), el.getAttribute("onmouseover"), el.closest("a")?.title, el.closest("a")?.getAttribute("onmouseover")].filter(Boolean).join(" "));
        const acao = (el) => norm(`${el.getAttribute("href") || ""} ${el.getAttribute("onclick") || ""} ${el.closest("a")?.getAttribute("href") || ""}`);
        const liberar = () => {
          for (const w of [window, window.parent, window.top]) {
            try {
              const a0 = w.alert; const c0 = w.confirm;
              w.alert = (m) => { w.__certSeiUltimoAlerta = String(m || ""); };
              w.confirm = () => true;
              setTimeout(() => { w.alert = a0; w.confirm = c0; }, 10000);
            } catch (_) {}
          }
        };
        const acionar = (el) => {
          const alvo = el.closest("a,button") || el;
          liberar();
          for (const tipo of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
            try { alvo.dispatchEvent(new MouseEvent(tipo, { bubbles: true, cancelable: true, view: window })); } catch (_) {}
          }
          alvo.click();
          const href = alvo.getAttribute?.("href") || "";
          if (href && !/^javascript:|^#/i.test(href)) {
            const destino = alvo.href;
            const nome = alvo.getAttribute("target");
            const antes = location.href;
            setTimeout(() => {
              try {
                // Se a tela de tipos ou o formulário já abriu em qualquer quadro, não navega:
                // refazer a abertura aqui apagaria o documento que está sendo preenchido.
                const aberta = (w) => {
                  try {
                    if (/[?&]acao=(documento_escolher_tipo|documento_receber|documento_gerar)/i.test(String(w.location.href))) return true;
                    for (let i = 0; i < w.frames.length; i += 1) if (aberta(w.frames[i])) return true;
                  } catch (_) {}
                  return false;
                };
                if (aberta(window.top)) return;
                const frame = nome && window.top.document.querySelector(`iframe[name="${nome}"]`);
                if (frame) {
                  const atual = String(frame.contentWindow.location.href);
                  if (!/[?&]acao=(documento_escolher_tipo|documento_receber|documento_gerar)/i.test(atual)) frame.contentWindow.location.href = destino;
                } else if (location.href === antes && nome !== "_blank") location.href = destino;
              } catch (_) { location.href = destino; }
            }, 6000);
          }
        };
        const incluir = controles.find((el) => /incluir documento/.test(rotulo(el)) || /documento_escolher_tipo/.test(acao(el)));
        if (incluir) { acionar(incluir); return { ok: true, acao: "incluir" }; }
        const reabrir = controles.find((el) => /reabrir processo/.test(rotulo(el)) || /procedimento_reabrir/.test(acao(el)));
        if (reabrir && repetirReabrir) { acionar(reabrir); return { ok: true, acao: "reabrir" }; }
        return null;
      }, [podeReabrir]).catch(() => []);
      const feita = acoes.find((item) => item.acao === "incluir") || acoes.find((item) => item.ok);
      if (feita && (feita.acao !== ultimaAcao || Date.now() - ultimoClique > REPETIR)) {
        ultimaAcao = feita.acao;
        ultimoClique = Date.now();
        if (feita.acao === "incluir") inclusoes += 1; else reaberturas += 1;
      }
    }
    await despAnexoSeiEspera(500);
  }
  if (!inclusaoAberta) {
    if (!inclusoes && reaberturas) throw new Error("Cliquei em Reabrir Processo, mas o SEI não liberou Incluir Documento.");
    if (inclusoes) throw new Error("Cliquei em Incluir Documento, mas a tela de tipos de documento não abriu.");
    throw new Error("O processo não abriu ou não encontrei Incluir Documento/Reabrir Processo.");
  }
}

async function despAnexoSeiAbrirFormulario(tabId) {
  await despAnexoSeiAbrirTipos(tabId);

  // Escolhe "Externo" na lista de tipos e só segue quando o formulário abrir.
  let externoVisto = false;
  let tentativa = 0;
  let ultimaTentativa = -Infinity;
  // O SEI pode demorar a responder: outro clique antes da resposta cancelaria a
  // abertura em andamento, por isso cada caminho tem 12 s antes do próximo.
  const limiteExterno = Date.now() + 100000;
  while (Date.now() < limiteExterno) {
    const pronto = await despAnexoSeiExecutar(tabId, () =>
      /Registrar Documento Externo/i.test(document.body?.innerText || "") || /acao=documento_receber/i.test(location.href) ? { ok: true } : null).catch(() => []);
    if (pronto.some((item) => item.ok)) return;
    if (Date.now() - ultimaTentativa > 12000) {
      const respostas = await despAnexoSeiExecutar(tabId, despAnexoSeiPaginaEscolherExterno, [tentativa]).catch(() => []);
      // Só conta o tempo de espera quando o Externo foi acionado de fato.
      if (respostas.some((item) => item.ok)) { externoVisto = true; tentativa += 1; ultimaTentativa = Date.now(); }
    }
    await despAnexoSeiEspera(400);
  }
  if (!externoVisto) throw new Error("Não encontrei a opção Externo em Incluir Documento.");
  throw new Error("Selecionei Externo, mas a tela Registrar Documento Externo não abriu.");
}

// Roda na tela "Escolha o Tipo do Documento". Cada tentativa usa um caminho diferente,
// porque a lista do SEI muda de formato entre versões (link, linha clicável ou filtro com Enter).
function despAnexoSeiPaginaEscolherExterno(tentativa) {
  const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!/escolha o tipo do documento/.test(norm(document.body?.innerText)) && !/documento_escolher_tipo/i.test(location.href)) return null;
  const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const candidatos = [...document.querySelectorAll("a,button,td,li,span,div,label,option,tr")]
    .filter((el) => norm(el.textContent) === "externo" && visivel(el));
  // O elemento mais interno com o texto exato: o clique nele sobe para a linha e a tabela.
  const interno = candidatos.find((el) => el.matches("a,button")) || candidatos.find((el) => !candidatos.some((o) => o !== el && el.contains(o)));
  const urlExterno = () => {
    const ancora = [...document.querySelectorAll("a[href]")].find((a) => /acao=documento_receber/i.test(a.getAttribute("href") || ""));
    if (ancora) return ancora.href;
    const bruto = document.documentElement.innerHTML.match(/controlador\.php\?acao=documento_receber[^"'\s<>\\]*/i)?.[0];
    return bruto ? new URL(bruto.replace(/&amp;/g, "&"), location.href).href : "";
  };
  const destino = urlExterno();
  if (!interno && !destino) return null;

  const clicar = (el) => {
    try { el.scrollIntoView({ block: "center" }); } catch (_) {}
    try { el.focus?.(); } catch (_) {}
    const r = el.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    for (const tipo of ["pointerover", "mouseover", "pointerdown", "mousedown", "pointerup", "mouseup"]) {
      try { el.dispatchEvent(new MouseEvent(tipo, base)); } catch (_) {}
    }
    el.click();
  };
  const enter = (el) => {
    for (const tipo of ["keydown", "keypress", "keyup"]) {
      el.dispatchEvent(new KeyboardEvent(tipo, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
  };
  const abriu = () => /Registrar Documento Externo/i.test(document.body?.innerText || "");

  if (tentativa % 3 === 0 && interno) {
    // 1º caminho: clique real no próprio "Externo".
    clicar(interno);
    const href = interno.closest("a")?.getAttribute("href") || "";
    if (href && !/^(javascript:|#)/i.test(href)) {
      const url = interno.closest("a").href;
      setTimeout(() => { if (!abriu()) location.href = url; }, 1500);
    }
    return { ok: true, caminho: "clique" };
  }
  if (tentativa % 3 === 1 && interno) {
    // 2º caminho: filtra por "Externo" e confirma com Enter, como o operador faz no teclado.
    const filtro = document.querySelector("#txtFiltro, input[id*=Filtro i], input[name*=Filtro i]")
      || [...document.querySelectorAll("input[type=text], input:not([type])")].find(visivel);
    if (filtro) {
      filtro.focus();
      filtro.value = "Externo";
      for (const tipo of ["input", "keyup", "change"]) filtro.dispatchEvent(new Event(tipo, { bubbles: true }));
      enter(filtro);
    }
    setTimeout(() => {
      if (abriu()) return;
      const alvo = [...document.querySelectorAll("a,button,td,li,span,div")].find((el) => norm(el.textContent) === "externo" && visivel(el) && !el.querySelector("a,button,td,li,span,div"));
      if (alvo) { enter(alvo); clicar(alvo); }
    }, 600);
    return { ok: true, caminho: "filtro" };
  }
  // 3º caminho: abre direto o endereço do documento externo que a própria tela informa.
  if (destino) { location.href = destino; return { ok: true, caminho: "endereco" }; }
  if (interno) { clicar(interno); return { ok: true, caminho: "clique" }; }
  return null;
}

// Roda na tela "Registrar Documento Externo". Não é destrutiva: só mexe no campo que
// ainda está diferente do esperado, porque regravar um campo já certo faz o SEI
// refazer partes do formulário e apagar o que tinha sido preenchido.
function despAnexoSeiPaginaPreencher(dados) {
  try {
    if (!/Registrar Documento Externo/i.test(document.body?.innerText || "")) return null;
    const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const evento = (el, tipos) => { for (const tipo of tipos) el.dispatchEvent(new Event(tipo, { bubbles: true })); };
    const todos = (seletores) => { try { return [...document.querySelectorAll(seletores)]; } catch (_) { return []; } };
    // Campos pelo identificador conhecido e também pelo rótulo visível.
    const porRotulo = (rotulo, tipoCampo) => {
      const achados = [];
      for (const label of todos("label").filter((el) => rotulo.test(norm(el.textContent)))) {
        const alvo = label.htmlFor && document.getElementById(label.htmlFor);
        if (alvo?.matches?.(tipoCampo)) achados.push(alvo);
        for (let irmao = label.nextElementSibling; irmao; irmao = irmao.nextElementSibling) {
          if (irmao.matches?.("label")) break;
          if (irmao.matches?.(tipoCampo)) { achados.push(irmao); break; }
          const interno = irmao.querySelector?.(tipoCampo);
          if (interno) { achados.push(interno); break; }
        }
        const doPai = label.parentElement?.querySelector?.(tipoCampo);
        if (doPai) achados.push(doPai);
      }
      return achados;
    };
    const candidatos = (seletores, rotulo, tipoCampo) => [...new Set([...todos(seletores), ...porRotulo(rotulo, tipoCampo)])];
    const pendentes = [];
    const escolher = (select, predicado) => {
      const atual = select.options[select.selectedIndex];
      if (atual && predicado(norm(atual.textContent))) return true;
      const opcao = [...select.options].find((item) => predicado(norm(item.textContent)));
      if (!opcao) return false;
      select.value = opcao.value;
      opcao.selected = true;
      evento(select, ["change"]);
      return false;
    };
    const escrever = (el, valor) => {
      if (String(el.value || "").trim() === valor) return true;
      el.focus?.();
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
      if (setter) setter.call(el, valor); else el.value = valor;
      evento(el, ["input", "change", "blur"]);
      return false;
    };
    const marcar = (radio) => {
      if (radio.checked) return true;
      radio.click();
      if (!radio.checked) { radio.checked = true; evento(radio, ["change"]); }
      return false;
    };

    // Tipo do Documento: entre os campos possíveis, vale o que tem a opção "Anexo".
    const ehAnexo = (t) => t === "anexo";
    const tipos = candidatos("#selSerie, #selTipoDocumento, select[name*=Serie i], select[id*=Serie i], select[name*=TipoDocumento i], select[id*=TipoDocumento i]", /^tipo do documento:?$/, "select");
    const tipo = tipos.find((s) => [...s.options].some((o) => ehAnexo(norm(o.textContent))));
    if (!tipo) pendentes.push(tipos.length ? "a opção Anexo não apareceu em Tipo do Documento" : "não encontrei o campo Tipo do Documento");
    else if (!escolher(tipo, ehAnexo)) pendentes.push("selecionando Anexo em Tipo do Documento");

    const texto = "input[type=text], input:not([type])";
    const hoje = new Date();
    const data = `${String(hoje.getDate()).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`;
    const campoData = candidatos("#txtDataElaboracao, #txtDataDocumento, input[name*=DataElaboracao i], input[name*=DataDocumento i], input[id*=DataDocumento i]", /^data do documento:?$/, texto)[0];
    if (!campoData) pendentes.push("não encontrei o campo Data do Documento");
    else if (!escrever(campoData, data)) pendentes.push("preenchendo a Data do Documento");

    const campoNome = candidatos("#txtNomeArvore, input[name*=NomeArvore i], input[id*=NomeArvore i]", /^nome na arvore:?$/, texto)[0];
    if (!campoNome) pendentes.push("não encontrei o campo Nome na Árvore");
    else if (!escrever(campoNome, dados.rg)) pendentes.push("digitando o RG em Nome na Árvore");

    const radio = (expressao, seletores) => {
      const direto = todos(seletores)[0];
      if (direto) return direto;
      const label = todos("label").find((el) => expressao.test(norm(el.textContent)));
      const doLabel = label && ((label.htmlFor && document.getElementById(label.htmlFor)) || label.querySelector("input[type=radio]"));
      if (doLabel) return doLabel;
      return todos("input[type=radio]").find((r) => expressao.test(norm(r.parentElement?.textContent)) || expressao.test(norm(r.nextSibling?.textContent)));
    };
    const nato = radio(/^nato-?digital$/, "#optNato, #optNatoDigital, #rdoNatoDigital, input[name*=Formato i][value=N]");
    if (!nato) pendentes.push("não encontrei o formato Nato-digital");
    else if (!marcar(nato)) pendentes.push("marcando Nato-digital");

    const restrito = radio(/^restrito$/, "#optRestrito, #rdoRestrito, input[name*=NivelAcesso i][value=R]");
    if (!restrito) pendentes.push("não encontrei o nível de acesso Restrito");
    else if (!marcar(restrito)) pendentes.push("marcando o nível de acesso Restrito");
    else {
      // A lista de hipóteses só chega depois que o SEI processa o Restrito.
      const art26 = (t) => /controle interno/.test(t) && /art\. ?26/.test(t);
      const hipoteses = candidatos("#selHipoteseLegal, select[name*=HipoteseLegal i], select[id*=HipoteseLegal i]", /^hipotese legal:?$/, "select");
      const hipotese = hipoteses.find((s) => [...s.options].some((o) => art26(norm(o.textContent))));
      if (!hipotese) pendentes.push("a hipótese Controle Interno (Art. 26) ainda não apareceu na lista");
      else if (!escolher(hipotese, art26)) pendentes.push("selecionando Controle Interno (Art. 26)");
    }
    return pendentes.length ? { pendente: pendentes.join("; ") } : { pronto: true };
  } catch (erro) {
    return { pendente: `erro ao preencher: ${String(erro?.message || erro)}` };
  }
}

// Coloca o PDF no campo Anexar Arquivo, uma única vez por formulário.
function despAnexoSeiPaginaAnexarArquivo(dados) {
  try {
    if (!/Registrar Documento Externo/i.test(document.body?.innerText || "")) return null;
    if (window.__certSeiArquivoEnviado === dados.nomeArquivo) return { ok: true, repetido: true };
    const entrada = [...document.querySelectorAll("input[type=file]")].find((el) => /pdf/i.test(el.accept || "")) || document.querySelector("input[type=file]");
    if (!entrada) return { ok: false, error: "Não encontrei o campo Anexar Arquivo." };
    const binario = atob(dados.base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    const arquivo = new File([bytes], dados.nomeArquivo, { type: "application/pdf", lastModified: Date.now() });
    const transferencia = new DataTransfer();
    transferencia.items.add(arquivo);
    entrada.files = transferencia.files;
    window.__certSeiArquivoEnviado = dados.nomeArquivo;
    entrada.dispatchEvent(new Event("input", { bubbles: true }));
    entrada.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true };
  } catch (erro) {
    return { ok: false, error: String(erro?.message || erro) };
  }
}

async function despAnexoSeiPreencherEAnexar(tabId, payload) {
  // Os campos precisam ficar certos em duas leituras seguidas: o SEI refaz partes do
  // formulário depois de cada escolha e pode apagar o que acabou de ser preenchido.
  const limite = Date.now() + 60000;
  let estaveis = 0;
  let pendente = "";
  let semTela = 0;
  let viuTela = false;
  while (Date.now() < limite) {
    const respostas = await despAnexoSeiExecutar(tabId, despAnexoSeiPaginaPreencher, [{ rg: payload.rg }]).catch(() => []);
    if (!respostas.length) {
      semTela += 1;
      // ~12 s sem o formulário: a tela foi trocada e não adianta continuar esperando.
      if (viuTela && semTela >= 20) throw new Error(`A tela Registrar Documento Externo saiu antes de terminar o preenchimento${pendente ? ` (parou em: ${pendente})` : ""}. Nada foi salvo.`);
      estaveis = 0;
    } else {
      viuTela = true;
      semTela = 0;
      if (respostas.some((item) => item.pronto)) estaveis += 1;
      else { estaveis = 0; pendente = respostas.find((item) => item.pendente)?.pendente || pendente; }
      if (estaveis >= 2) break;
    }
    await despAnexoSeiEspera(600);
  }
  if (estaveis < 2) {
    throw new Error(viuTela
      ? `Não consegui preencher Registrar Documento Externo: ${pendente || "os campos não ficaram preenchidos"}. Nada foi salvo.`
      : "A tela Registrar Documento Externo não respondeu. Nada foi salvo.");
  }
  const anexos = await despAnexoSeiExecutar(tabId, despAnexoSeiPaginaAnexarArquivo, [{ base64: payload.base64, nomeArquivo: payload.nomeArquivo }]).catch(() => []);
  if (!anexos.some((item) => item.ok)) throw new Error(anexos.find((item) => item.error)?.error || "Não consegui anexar o PDF em Registrar Documento Externo.");
}

async function despAnexoSeiAguardarAnexo(tabId, nomeArquivo) {
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    const respostas = await despAnexoSeiExecutar(tabId, (nome) => {
      if (!/Registrar Documento Externo/i.test(document.body?.innerText || "")) return null;
      const texto = document.body.innerText || "";
      const norm = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const quantidade = Number(norm.match(/Lista de Anexos\s*\((\d+)\s*registro/i)?.[1] || 0);
      const nomeVisivel = texto.includes(nome);
      const enviando = /enviando|carregando arquivo|aguarde.*upload/i.test(norm);
      if ((quantidade > 0 || (nomeVisivel && !/Lista de Anexos \(0 registros/i.test(norm))) && !enviando) return { ok: true };
      return { ok: false };
    }, [nomeArquivo]).catch(() => []);
    if (respostas.some((item) => item.ok)) return;
    await despAnexoSeiEspera(500);
  }
  throw new Error("O PDF não apareceu na Lista de Anexos; o documento não foi salvo.");
}

async function despAnexoSeiSalvar(tabId, rg) {
  const cliques = await despAnexoSeiExecutar(tabId, () => {
    if (!/Registrar Documento Externo/i.test(document.body?.innerText || "")) return null;
    const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const salvar = [...document.querySelectorAll("button,input[type=button],input[type=submit],a,[role=button]")].find((el) => norm(el.textContent || el.value || el.title) === "salvar");
    if (!salvar) return { ok: false, error: "Não encontrei o botão Salvar." };
    const alertaOriginal = window.alert;
    const confirmacaoOriginal = window.confirm;
    window.alert = (mensagem) => { window.__certSeiUltimoAlerta = String(mensagem || ""); };
    window.confirm = () => true;
    setTimeout(() => { window.alert = alertaOriginal; window.confirm = confirmacaoOriginal; }, 10000);
    salvar.click();
    return { ok: true };
  }).catch(() => []);
  if (!cliques.some((item) => item.ok)) throw new Error(cliques.find((item) => item.error)?.error || "Não consegui acionar Salvar.");

  const limite = Date.now() + 90000;
  while (Date.now() < limite) {
    const respostas = await despAnexoSeiExecutar(tabId, (numeroRg) => {
      const texto = document.body?.innerText || "";
      if (/Registrar Documento Externo/i.test(texto)) return null;
      const processo = texto.match(/SEI-?\s*\d{2,7}(?:[-.]\d{1,7})?(?:\/\d{3,7}){1,2}\/\d{4}/i)?.[0] || "";
      const confere = (valor) => {
        const limpo = String(valor || "").replace(/\s+/g, " ").trim().replace(/\s*\(\d+\)\s*$/, "");
        return limpo === numeroRg || new RegExp(`^Anexo\\s*[-:]?\\s*${numeroRg}$`, "i").test(limpo);
      };
      const anexo = [...document.querySelectorAll("a,span")].some((el) => confere(el.textContent) || confere(el.getAttribute?.("title")));
      if (processo && anexo) return { ok: true, processo };
      return null;
    }, [rg]).catch(() => []);
    const salvo = respostas.find((item) => item.ok);
    if (salvo) return salvo.processo;
    await despAnexoSeiEspera(500);
  }
  throw new Error("O SEI não confirmou o Anexo com o RG na árvore do processo.");
}

// ===== Despacho pelo documento modelo (depois do Anexo confirmado na árvore) =====
const DESP_ANEXO_SEI_MODELO = "139255239";

// Lê a árvore do processo: quantos Despachos existem e se já há um depois do Anexo do RG.
async function despAnexoSeiDespachosNaArvore(tabId, rg) {
  const respostas = await despAnexoSeiExecutar(tabId, (numeroRg) => {
    const norm = (v) => String(v || "").replace(/\s+/g, " ").trim();
    const links = [...document.querySelectorAll("a")];
    // Só o quadro da árvore tem o link do próprio processo.
    if (!links.some((a) => /^SEI-?\s*\d{2,7}[-./]/i.test(norm(a.textContent)))) return null;
    const textos = links.map((a) => norm(a.textContent) || norm(a.getAttribute("title")));
    const ehAnexo = (t) => {
      const limpo = t.replace(/\s*\(\d+\)\s*$/, "");
      return limpo === numeroRg || new RegExp(`^Anexo\\s*[-:]?\\s*${numeroRg}$`, "i").test(limpo);
    };
    const ehDespacho = (t) => /^Despacho(\s|$)/i.test(t);
    let ultimoAnexo = -1;
    textos.forEach((t, i) => { if (ehAnexo(t)) ultimoAnexo = i; });
    return {
      arvore: true,
      total: textos.filter(ehDespacho).length,
      depoisDoAnexo: ultimoAnexo >= 0 && textos.slice(ultimoAnexo + 1).some(ehDespacho),
    };
  }, [rg]).catch(() => []);
  return {
    total: Math.max(0, ...respostas.map((item) => item.total || 0)),
    depoisDoAnexo: respostas.some((item) => item.depoisDoAnexo),
  };
}

// Roda na tela "Escolha o Tipo do Documento": escolhe exatamente "Despacho"
// (nunca "Despacho de Encaminhamento..." e semelhantes).
function despAnexoSeiPaginaEscolherDespacho(tentativa) {
  const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!/escolha o tipo do documento/.test(norm(document.body?.innerText))) return null;
  const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const itens = [...document.querySelectorAll("a,button,td,li,span,div,label,tr")].filter((el) => norm(el.textContent) === "despacho");
  const visiveis = itens.filter(visivel);
  const interno = visiveis.find((el) => el.matches("a,button")) || visiveis.find((el) => !visiveis.some((o) => o !== el && el.contains(o)));
  const filtro = document.querySelector("#txtFiltro, input[id*=Filtro i], input[name*=Filtro i]")
    || [...document.querySelectorAll("input[type=text], input:not([type])")].find(visivel);
  if (!interno) {
    // A lista inicial mostra só os tipos mais usados: filtra por "Despacho" ou exibe todos.
    if (filtro && norm(filtro.value) !== "despacho") {
      filtro.focus();
      filtro.value = "Despacho";
      for (const tipo of ["input", "keyup", "change"]) filtro.dispatchEvent(new Event(tipo, { bubbles: true }));
    } else if (!window.__despAnexoSeiTodosTipos) {
      const mais = [...document.querySelectorAll("img,a")].find((el) => /exibir todos/.test(norm(`${el.title || ""} ${el.alt || ""}`)) && visivel(el));
      if (mais) { window.__despAnexoSeiTodosTipos = true; mais.click(); }
    }
    return { preparando: true };
  }
  const ancora = interno.closest("a");
  const href = ancora?.getAttribute("href") || "";
  const destino = href && !/^(javascript:|#)/i.test(href) ? ancora.href : "";
  const clicar = (el) => {
    try { el.scrollIntoView({ block: "center" }); } catch (_) {}
    try { el.focus?.(); } catch (_) {}
    const r = el.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    for (const tipo of ["pointerover", "mouseover", "pointerdown", "mousedown", "pointerup", "mouseup"]) {
      try { el.dispatchEvent(new MouseEvent(tipo, base)); } catch (_) {}
    }
    el.click();
  };
  const enter = (el) => {
    for (const tipo of ["keydown", "keypress", "keyup"]) {
      el.dispatchEvent(new KeyboardEvent(tipo, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    }
  };
  if (tentativa % 3 === 0) { clicar(interno); return { ok: true, caminho: "clique" }; }
  if (tentativa % 3 === 1) { enter(interno); clicar(interno); return { ok: true, caminho: "teclado" }; }
  // 3º caminho: abre direto o endereço que o próprio item "Despacho" informa.
  if (destino) { location.href = destino; return { ok: true, caminho: "endereco" }; }
  clicar(interno);
  return { ok: true, caminho: "clique" };
}

// Roda na tela "Gerar Documento" do Despacho. Só mexe no campo que ainda está errado.
// Com salvar=true confere tudo de novo e aciona Salvar uma única vez (recibo no quadro superior).
function despAnexoSeiPaginaDespacho(dados) {
  try {
    const norm = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const corpo = norm(document.body?.innerText);
    if (/escolha o tipo do documento/.test(corpo)) return null;
    if (!(/texto inicial/.test(corpo) && /documento modelo/.test(corpo))) return null;
    let recibo = {};
    try { recibo = window.top.__despAnexoSeiDespacho || {}; } catch (_) {}
    if (recibo.salvarEnviado) return { tela: true, salvarEnviado: true, alerta: recibo.alerta || "" };

    const evento = (el, tipos) => { for (const tipo of tipos) el.dispatchEvent(new Event(tipo, { bubbles: true })); };
    const todos = (seletores) => { try { return [...document.querySelectorAll(seletores)]; } catch (_) { return []; } };
    const visivel = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const radio = (expressao, seletores) => {
      const direto = todos(seletores)[0];
      if (direto) return direto;
      const label = todos("label").find((el) => expressao.test(norm(el.textContent)));
      const doLabel = label && ((label.htmlFor && document.getElementById(label.htmlFor)) || label.querySelector("input[type=radio]"));
      if (doLabel) return doLabel;
      return todos("input[type=radio]").find((r) => expressao.test(norm(r.nextSibling?.textContent)) || expressao.test(norm(r.nextElementSibling?.textContent)));
    };
    const marcar = (el) => {
      if (el.checked) return true;
      el.click();
      if (!el.checked) { el.checked = true; evento(el, ["change"]); }
      return false;
    };
    const pendentes = [];

    const modelo = radio(/^documento modelo$/, "#optProtocoloDocumentoTextoBase, input[type=radio][id*=ProtocoloDocumentoTextoBase i]");
    if (!modelo) pendentes.push("não encontrei a opção Documento Modelo");
    else if (!marcar(modelo)) pendentes.push("marcando Documento Modelo");
    else {
      const campoTexto = "input[type=text], input:not([type])";
      const campo = todos("#txtProtocoloDocumentoTextoBase, input[id*=ProtocoloDocumentoTextoBase i]:not([type=radio]):not([type=hidden])").find(visivel)
        || [...(modelo.closest("fieldset")?.querySelectorAll(campoTexto) || [])].find(visivel);
      if (!campo) pendentes.push("o campo do número do Documento Modelo ainda não apareceu");
      else if (String(campo.value || "").trim() !== dados.modelo) {
        campo.focus?.();
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(campo), "value")?.set;
        if (setter) setter.call(campo, dados.modelo); else campo.value = dados.modelo;
        evento(campo, ["input", "change", "blur"]);
        pendentes.push(`digitando o Documento Modelo ${dados.modelo}`);
      }
    }

    const restrito = radio(/^restrito$/, "#optRestrito, #rdoRestrito, input[name*=NivelAcesso i][value=R]");
    if (!restrito) pendentes.push("não encontrei o nível de acesso Restrito");
    else if (!marcar(restrito)) pendentes.push("marcando o nível de acesso Restrito");
    else {
      // A lista de hipóteses só chega depois que o SEI processa o Restrito.
      const art26 = (t) => /controle interno/.test(t) && /art\. ?26/.test(t);
      const hipotese = todos("#selHipoteseLegal, select[name*=HipoteseLegal i], select[id*=HipoteseLegal i]").find((s) => [...s.options].some((o) => art26(norm(o.textContent))));
      if (!hipotese) pendentes.push("a hipótese Controle Interno (Art. 26) ainda não apareceu na lista");
      else {
        const atual = hipotese.options[hipotese.selectedIndex];
        if (!atual || !art26(norm(atual.textContent))) {
          const opcao = [...hipotese.options].find((o) => art26(norm(o.textContent)));
          hipotese.value = opcao.value;
          opcao.selected = true;
          evento(hipotese, ["change"]);
          pendentes.push("selecionando Controle Interno (Art. 26)");
        }
      }
    }
    if (pendentes.length) return { tela: true, pendente: pendentes.join("; ") };
    if (!dados.salvar) return { tela: true, pronto: true };

    const salvar = todos("button,input[type=button],input[type=submit],a,[role=button]").find((el) => visivel(el) && norm(el.textContent || el.value || el.title) === "salvar");
    if (!salvar) return { tela: true, error: "Não encontrei o botão Salvar do Despacho; nada foi salvo." };
    for (const w of [window, window.parent, window.top]) {
      try {
        const alertaOriginal = w.alert;
        const confirmacaoOriginal = w.confirm;
        w.alert = (mensagem) => {
          try { window.top.__despAnexoSeiDespacho = { ...(window.top.__despAnexoSeiDespacho || {}), alerta: String(mensagem || "") }; } catch (_) {}
        };
        w.confirm = () => true;
        setTimeout(() => { w.alert = alertaOriginal; w.confirm = confirmacaoOriginal; }, 10000);
      } catch (_) {}
    }
    // O recibo no quadro superior impede outro Salvar se a resposta se perder na navegação.
    try { window.top.__despAnexoSeiDespacho = { salvarEnviado: true, alerta: "" }; } catch (_) {}
    salvar.click();
    return { tela: true, salvarEnviado: true, clicou: true };
  } catch (erro) {
    return { tela: true, pendente: `erro ao preencher: ${String(erro?.message || erro)}` };
  }
}

async function despAnexoSeiAbasEditor() {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  return tabs.filter((tab) => {
    const url = String(tab.url || tab.pendingUrl || "");
    return url.includes(DESP_ANEXO_SEI_HOST) && /acao=editor_montar/i.test(url);
  });
}

// Ponto de extensão: os dados do SisMatBel (arma, munição, colete e local de remessa)
// serão escritos no texto do Despacho aqui, quando o fluxo for definido pelo operador.
async function despAnexoSeiEditarDespacho(_editorTabId, _dados) {
  return { editado: false };
}

// Incluir Documento → Despacho → Documento Modelo → Restrito (Art. 26) → Salvar,
// parando na tela de edição do Despacho. O processo não é concluído e nada é fechado.
async function despAnexoSeiGerarDespacho(tabId, rg, modelo) {
  const antes = await despAnexoSeiDespachosNaArvore(tabId, rg);
  // Já existe um Despacho depois do Anexo deste RG: não cria outro.
  if (antes.depoisDoAnexo) return { criado: false, jaExistia: true, editorAberto: false, editorTabId: null };
  const editoresAntes = new Set((await despAnexoSeiAbasEditor()).map((tab) => tab.id));

  await despAnexoSeiAbrirTipos(tabId);
  let despachoVisto = false;
  let tentativa = 0;
  let ultimaTentativa = -Infinity;
  let aberto = false;
  const limiteTipo = Date.now() + 100000;
  while (Date.now() < limiteTipo) {
    const telas = await despAnexoSeiExecutar(tabId, () => {
      const t = String(document.body?.innerText || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return !/Escolha o Tipo do Documento/i.test(t) && /Texto Inicial/i.test(t) && /Documento Modelo/i.test(t) ? { ok: true } : null;
    }).catch(() => []);
    if (telas.some((item) => item.ok)) { aberto = true; break; }
    // Outro clique antes da resposta do SEI cancelaria a abertura em andamento.
    if (Date.now() - ultimaTentativa > 12000) {
      const respostas = await despAnexoSeiExecutar(tabId, despAnexoSeiPaginaEscolherDespacho, [tentativa]).catch(() => []);
      if (respostas.some((item) => item.ok)) { despachoVisto = true; tentativa += 1; ultimaTentativa = Date.now(); }
    }
    await despAnexoSeiEspera(400);
  }
  if (!aberto) {
    throw new Error(despachoVisto
      ? "Anexo salvo, mas selecionei Despacho e a tela Gerar Documento não abriu. Nenhum Despacho foi criado."
      : "Anexo salvo, mas não encontrei o tipo Despacho em Incluir Documento. Nenhum Despacho foi criado.");
  }

  // Campos certos em duas leituras seguidas antes de salvar; Salvar nunca repete.
  let estaveis = 0;
  let pendente = "";
  let salvarEnviado = false;
  let semTela = 0;
  const limiteCampos = Date.now() + 60000;
  while (Date.now() < limiteCampos && !salvarEnviado) {
    const respostas = await despAnexoSeiExecutar(tabId, despAnexoSeiPaginaDespacho, [{ modelo, salvar: estaveis >= 2 }]).catch(() => []);
    const erro = respostas.find((item) => item.error);
    if (erro) throw new Error(erro.error);
    if (respostas.some((item) => item.salvarEnviado)) { salvarEnviado = true; break; }
    if (!respostas.length) {
      semTela += 1;
      estaveis = 0;
      if (semTela >= 20) throw new Error(`A tela do Despacho saiu antes de terminar o preenchimento${pendente ? ` (parou em: ${pendente})` : ""}. Nenhum Despacho foi salvo.`);
    } else {
      semTela = 0;
      if (respostas.some((item) => item.pronto)) estaveis += 1;
      else { estaveis = 0; pendente = respostas.find((item) => item.pendente)?.pendente || pendente; }
    }
    await despAnexoSeiEspera(600);
  }
  if (!salvarEnviado) throw new Error(`Não consegui preencher o Despacho: ${pendente || "os campos não ficaram preenchidos"}. Nenhum Despacho foi salvo.`);

  // Confirmação: a tela de edição do Despacho abre (janela própria) e/ou a árvore ganha o Despacho.
  let criadoEm = 0;
  const limiteSalvar = Date.now() + 90000;
  while (Date.now() < limiteSalvar) {
    const editor = (await despAnexoSeiAbasEditor()).find((tab) => !editoresAntes.has(tab.id));
    if (editor) return { criado: true, jaExistia: false, editorAberto: true, editorTabId: editor.id };
    const arvore = await despAnexoSeiDespachosNaArvore(tabId, rg);
    if (arvore.total > antes.total || arvore.depoisDoAnexo) {
      if (!criadoEm) criadoEm = Date.now();
      // Despacho criado; dá um tempo para a janela de edição aparecer.
      if (Date.now() - criadoEm > 20000) return { criado: true, jaExistia: false, editorAberto: false, editorTabId: null };
    } else {
      const recibo = await despAnexoSeiPrincipal(tabId, () => window.__despAnexoSeiDespacho || null).catch(() => null);
      const aindaNoFormulario = await despAnexoSeiExecutar(tabId, () => {
        const t = String(document.body?.innerText || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        return /Texto Inicial/i.test(t) && /Documento Modelo/i.test(t) ? { ok: true } : null;
      }).catch(() => []);
      if (recibo?.alerta && aindaNoFormulario.length) throw new Error(`O SEI recusou o Despacho: ${recibo.alerta}`);
    }
    await despAnexoSeiEspera(500);
  }
  throw new Error("Cliquei em Salvar no Despacho, mas o SEI não confirmou a criação. Confira a árvore do processo antes de repetir.");
}

async function despachoComAnexoSei(payload) {
  const rg = String(payload?.rg || "").replace(/\D/g, "");
  const autorizacao = String(payload?.autorizacao || "").replace(/\D/g, "");
  const base64 = String(payload?.base64 || "");
  const nomeArquivo = `${rg}.pdf`;
  const modelo = String(payload?.modelo || DESP_ANEXO_SEI_MODELO).replace(/\D/g, "");
  if (!/^\d{5,6}$/.test(rg)) throw new Error("RG do certificado inválido.");
  if (!/^\d{7,10}$/.test(autorizacao)) throw new Error(`Autorização inválida para o RG ${rg}.`);
  if (!base64) throw new Error(`O PDF do RG ${rg} está vazio.`);

  const tabs = await chrome.tabs.query({});
  const origem = tabs.find((tab) => {
    try { return new URL(tab.url || "").hostname === DESP_ANEXO_SEI_HOST && tab.active; }
    catch { return false; }
  }) || tabs.find((tab) => {
    try { return new URL(tab.url || "").hostname === DESP_ANEXO_SEI_HOST; }
    catch { return false; }
  });
  if (!origem?.id) throw new Error("Abra o SEI no Chrome e faça login antes de anexar os certificados.");

  await despAnexoSeiPrepararAlertas();
  let tab;
  try {
    tab = await chrome.tabs.duplicate(origem.id);
    if (!tab.id) throw new Error("Não consegui abrir a aba de trabalho do SEI.");
    const inicio = Date.now();
    while (Date.now() - inicio < 30000) {
      const atual = await chrome.tabs.get(tab.id).catch(() => null);
      if (atual?.status === "complete") break;
      await despAnexoSeiEspera(300);
    }
    const processoPesquisado = await despAnexoSeiPesquisar(tab.id, autorizacao);
    let processo = processoPesquisado;
    const jaIncluido = await despAnexoSeiAnexoExistente(tab.id, rg);
    if (!jaIncluido) {
      await despAnexoSeiAbrirFormulario(tab.id);
      await despAnexoSeiPreencherEAnexar(tab.id, { rg, base64, nomeArquivo });
      await despAnexoSeiAguardarAnexo(tab.id, nomeArquivo);
      processo = (await despAnexoSeiSalvar(tab.id, rg)) || processoPesquisado;
    }
    // Despacho pelo documento modelo; o processo fica aberto e a aba não é fechada.
    let despacho;
    try {
      despacho = await despAnexoSeiGerarDespacho(tab.id, rg, modelo);
    } catch (erro) {
      const anexo = jaIncluido ? `O Anexo ${rg} já existia no processo ${processo}.` : `Anexo ${rg} salvo no processo ${processo}.`;
      throw new Error(`${anexo} Despacho não criado: ${erro?.message || "falha desconhecida"}`);
    }
    if (despacho.editorAberto) await despAnexoSeiEditarDespacho(despacho.editorTabId, payload?.dadosDespacho || null);
    return {
      processo,
      jaIncluido,
      modelo,
      despachoCriado: despacho.criado,
      despachoJaExistia: despacho.jaExistia,
      editorAberto: despacho.editorAberto,
    };
  } catch (erro) {
    // Em caso de erro a aba fica aberta para o operador conferir a etapa exata.
    throw new Error(erro?.message || "Não foi possível executar o Despacho com anexo.");
  } finally {
    // Fora da automação, o SEI volta a apresentar todos os alertas normalmente.
    await despAnexoSeiEncerrarAlertas();
  }
}

