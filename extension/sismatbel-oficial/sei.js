// Leitura do número de autorização (Index) no SEI-RJ.
// O SEI usa frames: a árvore do processo fica em ifrArvore e o documento em ifrVisualizacao.
if (!window.__SEI_RELAY_READY__) {
  window.__SEI_RELAY_READY__ = true;

  const limpo = (valor) =>
    String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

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
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "SEI_PING") { sendResponse({ ok: true, url: location.href }); return false; }
    if (message?.type === "SEI_DIAGNOSTICO") { sendResponse({ ok: true, dados: diagnostico() }); return false; }
    if (message?.type === "SEI_NUMERO") {
      const despachos = despachosDaArvore().filter((item) => item.numero);
      const numeros = numerosDaPagina();
      const numero = despachos.at(-1)?.numero || numeros.at(-1) || "";
      sendResponse({ ok: Boolean(numero), numero, despachos, numeros });
      return false;
    }
    if (message?.type === "SEI_CLICAR") {
      sendResponse({ ok: clicarPorTexto(message.texto) });
      return false;
    }
    return false;
  });
}
