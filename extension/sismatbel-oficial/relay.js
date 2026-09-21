// Ponte entre a página do SisMatBel (mundo isolado) e o service worker.
if (!window.__SISMATBEL_RELAY_READY__) {
  window.__SISMATBEL_RELAY_READY__ = true;

  const enviarProgresso = (detail) => {
    try {
      chrome.runtime.sendMessage({ type: "SISMATBEL_PROGRESS", ...detail }, () => void chrome.runtime.lastError);
    } catch (_) {
      /* o service worker pode estar reiniciando; o próximo evento reenvia */
    }
  };

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "SISMATBEL_RELAY_PING") {
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type !== "SISMATBEL_RUN") return false;

    const responseType = `SISMATBEL_RESULT_${message.operationId}`;
    window.addEventListener(
      responseType,
      (event) => {
        const detail = event.detail || {};
        enviarProgresso({
          operationId: message.operationId,
          status: detail.ok
            ? {
                state: "concluido",
                message: detail.message || "Cadastro finalizado no SisMatBel oficial.",
                steps: detail.steps,
                ...(detail.ficha ? { ficha: detail.ficha } : {}),
              }
            : { state: "erro", message: "O cadastro não foi concluído.", error: detail.error },
        });

      },
      { once: true }
    );

    window.dispatchEvent(new CustomEvent("SISMATBEL_EXTENSION_RUN", { detail: message }));
    // Responde de imediato: o resultado chega depois por SISMATBEL_PROGRESS,
    // evitando que o canal de mensagem feche antes da resposta.
    sendResponse({ ok: true, started: true });
    return false;
  });

  window.addEventListener("SISMATBEL_EXTENSION_PROGRESS", (event) => {
    enviarProgresso(event.detail);
  });
}
