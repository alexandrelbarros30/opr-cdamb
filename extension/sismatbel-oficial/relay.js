chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "SISMATBEL_RUN") return;
  const responseType = `SISMATBEL_RESULT_${message.operationId}`;
  const onResult = (event) => {
    window.removeEventListener(responseType, onResult);
    sendResponse(event.detail);
  };
  window.addEventListener(responseType, onResult, { once: true });
  window.dispatchEvent(new CustomEvent("SISMATBEL_EXTENSION_RUN", { detail: message }));
  return true;
});

window.addEventListener("SISMATBEL_EXTENSION_PROGRESS", (event) => {
  chrome.runtime.sendMessage({ type: "SISMATBEL_PROGRESS", ...event.detail });
});
