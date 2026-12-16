// Ativo somente durante a automação de certificados, por registro dinâmico.
// Equivale a pressionar OK apenas no aviso informativo de processo já aberto.
(() => {
  if (window.__certSeiAlertaAbertoInstalado) return;
  const alertaNativo = window.alert;
  const norm = (valor) => String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  window.__certSeiAlertaAbertoInstalado = true;
  window.alert = function (mensagem) {
    const texto = String(mensagem || "");
    if (norm(texto) === "processo ja esta aberto na unidade atual.") {
      window.__certSeiUltimoAlerta = texto;
      try { window.top.__certSeiUltimoAlerta = texto; } catch (_) {}
      return undefined;
    }
    return alertaNativo.call(window, mensagem);
  };
})();
