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
    tab = await chrome.tabs.update(tab.id, { url: target, active: true });
    if (loading) await waitForTab(tab.id);
  } else {
    tab = await chrome.tabs.create({ url: target, active: true });
    if (!tab.id) throw new Error("Não foi possível abrir o SisMatBel.");
    await waitForTab(tab.id);
  }
  if (!tab.id) throw new Error("A aba do SisMatBel não foi encontrada.");
  await saveStatus(operationId, { state: "executando", message: "Cadastro em andamento...", tabId: tab.id });
  chrome.tabs.sendMessage(tab.id, { type: "SISMATBEL_RUN", operationId, payload }).catch(async (error) => {
    await saveStatus(operationId, {
      state: "erro",
      message: "A automação não conseguiu iniciar na aba do SisMatBel.",
      error: error.message,
    });
  });
  return operationId;
}

chrome.runtime.onMessageExternal.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === "SISMATBEL_PING") {
      sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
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
    sendResponse({ ok: false, error: "Comando desconhecido." });
  })().catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SISMATBEL_PROGRESS") return;
  saveStatus(message.operationId, message.status)
    .then(() => sendResponse({ ok: true }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
