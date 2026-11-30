// Espelhamento SisMatBel -> Controle (SCautela 10.0.70.98:5000), por etapas.
// Roda em todas as telas e quadros do SisMatBel (home.php, rg_cautelas.php, modais).
(() => {
  if (window.__scautelaEspelho) return;
  window.__scautelaEspelho = true;

  const topo = window === window.top;
  const norm = (t) => String(t || "").replace(/\s+/g, " ").trim();
  const semAcento = (t) => norm(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const dig = (v) => String(v || "").replace(/\D/g, "");
  const docTopo = () => { try { return window.top.document; } catch { return document; } };
  const rotulo = { arma: "Arma", municao: "Munição", colete: "Colete" };

  function aviso(texto, tipo) {
    const doc = docTopo();
    let box = doc.getElementById("scautela-aviso");
    if (!box) {
      box = doc.createElement("div");
      box.id = "scautela-aviso";
      box.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;max-width:440px;padding:12px 36px 12px 14px;border-radius:8px;font:14px/1.4 Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:pre-wrap";
      doc.body.appendChild(box);
    }
    const cores = { ok: ["#14532d", "#dcfce7"], erro: ["#7f1d1d", "#fee2e2"], info: ["#1e3a8a", "#dbeafe"] }[tipo];
    box.style.background = cores[1]; box.style.color = cores[0]; box.style.border = `2px solid ${cores[0]}`;
    box.textContent = texto;
    const x = doc.createElement("button");
    x.textContent = "×"; x.title = "Fechar";
    x.style.cssText = "position:absolute;top:4px;right:8px;border:0;background:none;font-size:20px;cursor:pointer;color:inherit";
    x.onclick = () => box.remove();
    box.appendChild(x);
    if (tipo === "ok") setTimeout(() => box.isConnected && box.remove(), 12000);
  }

  // Selo fixo: mostra que a extensão está ativa e a situação da aba do Controle.
  function selo() {
    if (!topo || !document.body) return;
    let el = document.getElementById("scautela-selo");
    if (!el) {
      el = document.createElement("div");
      el.id = "scautela-selo";
      el.style.cssText = "position:fixed;bottom:10px;right:10px;z-index:2147483646;padding:6px 10px;border-radius:999px;font:12px/1.3 Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3);cursor:default";
      document.body.appendChild(el);
    }
    chrome.runtime.sendMessage({ type: "SCAUTELA_STATUS" }, (r) => {
      if (chrome.runtime.lastError) { el.textContent = "Espelhamento: extensão reiniciando…"; return; }
      const estado = r?.estado;
      const cfg = estado === "guia"
        ? ["✓ Espelhamento ativo — Guia do Controle pronta", "#14532d", "#dcfce7", ""]
        : estado === "outra"
          ? ["Controle aberto fora da Guia — clique para abrir a Guia Individual", "#713f12", "#fef9c3", "pointer"]
          : ["Controle não está aberto — clique para abrir a Guia Individual", "#7f1d1d", "#fee2e2", "pointer"];
      el.textContent = cfg[0]; el.style.color = cfg[1]; el.style.background = cfg[2]; el.style.border = `1px solid ${cfg[1]}`; el.style.cursor = cfg[3];
      el.onclick = estado === "guia" ? null : () => { el.textContent = "Abrindo a Guia Individual no Controle…"; chrome.runtime.sendMessage({ type: "SCAUTELA_ABRIR_GUIA" }, () => { void chrome.runtime.lastError; selo(); }); };
    });
  }

  function campoCabecalho(rot) {
    const m = (document.body?.innerText || "").match(new RegExp(rot + "\\s*:\\s*([^\\n]+)", "i"));
    return m ? norm(m[1]).split(/\s{2,}|\t/)[0] : "";
  }

  function rgDaTela(escopo) {
    const nomeRg = (el) => /(^|[^a-z])rg([^a-z]|$)/i.test(`${el.name || ""} ${el.id || ""}`);
    const noModal = escopo && [...escopo.querySelectorAll("input,select")].find((el) => nomeRg(el) && dig(el.value).length >= 3);
    if (noModal) return dig(noModal.value);
    const url = dig(new URLSearchParams(location.search).get("rg"));
    if (url) return url;
    const cab = dig(campoCabecalho("RG"));
    if (cab.length >= 3) return cab;
    const busca = [...document.querySelectorAll("input")].find((el) => nomeRg(el) && dig(el.value).length >= 3);
    return busca ? dig(busca.value) : "";
  }

  const valorDe = (el) => el.tagName === "SELECT" ? norm(el.selectedOptions?.[0]?.textContent || el.value) : norm(el.value);
  const primeiro = (v) => norm(String(v || "").split(/\s+-\s+|\s{2,}|\t/)[0]);

  // Fotografa os campos do modal no clique em Salvar (Arma, Munição ou Colete).
  function fotografar(modal) {
    const id = semAcento(modal.id || "");
    const campos = [...modal.querySelectorAll("input,select,textarea")]
      .filter((el) => !["button", "submit", "checkbox", "radio"].includes(el.type))
      .map((el) => ({ chave: semAcento(`${el.name || ""} ${el.id || ""}`), valor: valorDe(el) }))
      .filter((c) => c.valor);
    const pega = (...res) => { for (const re of res) { const c = campos.find((x) => re.test(x.chave)); if (c) return c.valor; } return ""; };
    let tipo = id.includes("colete") ? "colete" : id.includes("munic") ? "municao" : id.includes("arma") ? "arma" : "";
    if (!tipo) tipo = pega(/nr_arma/) ? "arma" : pega(/lote/) ? "municao" : pega(/colete/) ? "colete" : "";
    if (!tipo) return null;
    return {
      tipo,
      rg: rgDaTela(modal),
      autorizacao: pega(/autoriza/, /oficio/),
      nr_arma: tipo === "arma" ? primeiro(pega(/nr_arma/, /n_arma|num_arma|arma/, /serie/)) : "",
      lote: tipo === "municao" ? primeiro(pega(/lote/)) : "",
      quantidade: tipo === "municao" ? dig(pega(/quant/, /qtd/)) : "",
      serie_colete: tipo === "colete" ? primeiro(pega(/nr_colete|n_colete|serie_colete|num_colete/, /serie/, /colete(?!.*tamanho)/)) : "",
    };
  }

  const CHAVE = "__scautelaPendente";
  // Mensagens reais variam: "Arma acautelada com sucesso", "Cautela realizada com sucesso", "Colete ... com sucesso".
  const RE_SUCESSO = /(arma|muni[cç][aã]o|colete|cautela|material)[^\n]{0,50}?com\s+sucesso/i;
  const textoSucesso = () => {
    for (const d of new Set([document, docTopo()])) { const m = (d.body?.innerText || "").match(RE_SUCESSO); if (m) return norm(m[0]); }
    return "";
  };
  const tipoDoAviso = (t) => { const s = semAcento(t); return s.includes("colete") ? "colete" : s.includes("munic") ? "municao" : s.includes("arma") ? "arma" : ""; };
  // Evita repetir o mesmo aviso de sucesso a cada recarga da ficha.
  const chaveAviso = () => {
    const nums = ((document.body?.innerText || "").match(/\b\d{3,6}\/\d{4}\b/g) || []).map((n) => Number(n.split("/")[0]));
    return `${rgDaTela(null)}|${textoSucesso()}|${nums.length ? Math.max(...nums) : ""}`;
  };
  const FEITOS = "__scautelaAvisosFeitos";
  const avisoFeito = (k) => { try { return JSON.parse(sessionStorage.getItem(FEITOS) || "[]").includes(k); } catch { return false; } };
  const marcarAviso = (k) => { try { const l = JSON.parse(sessionStorage.getItem(FEITOS) || "[]"); l.push(k); sessionStorage.setItem(FEITOS, JSON.stringify(l.slice(-30))); } catch { /* sem sessionStorage */ } };
  const contarSucesso = () => {
    let n = 0;
    for (const d of new Set([document, docTopo()])) n += ((d.body?.innerText || "").match(/com\s+sucesso/gi) || []).length;
    return n;
  };
  const lerPendente = () => { try { const p = JSON.parse(sessionStorage.getItem(CHAVE) || "null"); return p && Date.now() - p.desde < 90000 ? p : null; } catch { return null; } };
  const gravarPendente = (p) => { try { p ? sessionStorage.setItem(CHAVE, JSON.stringify(p)) : sessionStorage.removeItem(CHAVE); } catch { /* sem sessionStorage */ } };

  let executando = false;
  let visto = false;
  async function replicar(etapa) {
    if (executando) return;
    executando = true;
    if (textoSucesso()) marcarAviso(chaveAviso());
    try {
      const rg = etapa?.rg || rgDaTela(null);
      if (!rg) throw new Error("RG não identificado na tela do SisMatBel.");
      const nome = etapa ? rotulo[etapa.tipo] : "Cautela";
      aviso(`Controle: espelhando ${nome.toLowerCase()} do RG ${rg}…`, "info");
      const dados = {
        rg_recebido: rg, posto_grad: campoCabecalho("GH"), nome_completo: campoCabecalho("Nome"), opm_atual: campoCabecalho("OPM"),
        data_doc_rem: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })(),
        arma_temporaria: "0", devolucao_arma: "0", placa_balistica: "0", recebedor_inativo: "0",
      };
      const r = await chrome.runtime.sendMessage({ type: "SCAUTELA_SALVAR", dados, etapa: etapa || null });
      const m = r?.materiais || {};
      const lista = [m.arma && `Arma ${m.arma}`, m.lote && `Munição lote ${m.lote} (${m.quantidade})`, m.colete && `Colete ${m.colete}`].filter(Boolean).join("\n• ");
      if (r?.pronto && r.faltas?.length) aviso(`✗ ${nome}: guia do Controle preenchida com FALHAS${r.guia ? ` (guia ${r.guia})` : ""}.\nNÃO LANÇADO:\n• ${r.faltas.join("\n• ")}\n\nLançado: ${lista ? `\n• ${lista}` : "—"}\nCorrija no Controle antes de clicar em Salvar.`, "erro");
      else if (r?.ok && r.pronto) aviso(`✓ ${nome} espelhada na Guia do Controle${r.guia ? ` (guia ${r.guia})` : ""}.\nCautela SisMatBel: ${r.cautela || "não encontrada — preencha no Controle"}\n• ${lista}\nConfira e clique em Salvar no Controle quando terminar.`, r.semCautela ? "info" : "ok");
      else if (r?.ok) aviso(`✓ ${r.jaEnviado ? "Esta etapa já foi espelhada" : "Guia gravada"} no Controle. Cautela SisMatBel: ${r.cautela || "—"}.`, "ok");
      else aviso(`✗ ${nome} NÃO espelhada no Controle.\nMotivo: ${r?.error || "a extensão não respondeu"}`, "erro");
    } catch (e) {
      aviso(`✗ Erro ao espelhar no Controle: ${e.message}`, "erro");
    } finally {
      executando = false;
      selo();
    }
  }

  // Aguarda a confirmação do SisMatBel ("... com sucesso") depois do clique em Salvar.
  let vigia = 0;
  function vigiar() {
    clearInterval(vigia);
    const inicial = lerPendente();
    vigia = setInterval(() => {
      const p = lerPendente();
      if (!p) {
        clearInterval(vigia);
        // Salvar percebido, mas o SisMatBel não confirmou: nada foi lançado no Controle.
        if (inicial && !executando) aviso(`✗ ${rotulo[inicial.tipo]} NÃO espelhada no Controle.\nMotivo: o SisMatBel não mostrou a mensagem de sucesso em 90 segundos. Confira o cadastro e lance no Controle manualmente.`, "erro");
        return;
      }
      if (contarSucesso() > p.sucessosAntes) {
        clearInterval(vigia);
        gravarPendente(null);
        visto = true;
        setTimeout(() => replicar(p), 800);
      }
    }, 400);
  }

  const textoBotao = (b) => semAcento(b.innerText || b.value || b.title || "");
  const ehSalvar = (botao) => /salvar|gravar|confirmar|cadastrar|acautelar|incluir|registrar|enviar/.test(textoBotao(botao));
  // "Sim"/"OK" do alerta de confirmação, que fica fora do modal.
  const ehConfirmacao = (botao) => /^(sim|ok|yes)$/.test(textoBotao(botao));
  const visivel = (el) => el.getClientRects?.().length > 0;
  function capturar(alvo, soSeNovo) {
    if (soSeNovo && lerPendente()) return;
    let escopo = alvo?.closest?.(".modal,[role=dialog]");
    if (!escopo) escopo = [...document.querySelectorAll(".modal.show,.modal.in,.modal[style*='block'],[role=dialog]")].find(visivel) || alvo?.closest?.("form");
    if (!escopo || /dev|consum/i.test(`${escopo.id || ""} ${escopo.getAttribute?.("action") || ""}`)) return;
    const foto = fotografar(escopo);
    if (!foto) return;
    gravarPendente({ ...foto, desde: Date.now(), sucessosAntes: contarSucesso() });
    aviso(`Espelhamento: salvar de ${rotulo[foto.tipo].toLowerCase()} detectado${foto.rg ? ` (RG ${foto.rg})` : ""}. Aguardando a confirmação do SisMatBel…`, "info");
    vigiar();
  }
  document.addEventListener("click", (ev) => {
    const botao = ev.target?.closest?.("button,input[type=submit],input[type=button],a");
    if (!botao) return;
    if (ehSalvar(botao)) capturar(botao);
    else if (ehConfirmacao(botao)) capturar(botao, true);
  }, true);
  document.addEventListener("submit", (ev) => capturar(ev.target), true);

  // Recarga após salvar: retoma a etapa pendente desta aba.
  const pend = lerPendente();
  if (pend) {
    visto = true;
    if (contarSucesso() > 0) { gravarPendente(null); setTimeout(() => replicar(pend), 800); }
    else vigiar();
  }

  // Ficha rg_cautelas.php sem clique capturado: usa o aviso verde ("Arma acautelada com sucesso" etc.).
  if (/rg_cautelas\.php/i.test(location.pathname)) {
    let agendado = 0;
    const verificar = () => {
      agendado = 0;
      const s = textoSucesso();
      if (s && !visto && !lerPendente() && !avisoFeito(chaveAviso())) {
        visto = true;
        const tipo = tipoDoAviso(s);
        const rg = rgDaTela(null);
        setTimeout(() => replicar(tipo ? { tipo, rg } : null), 800);
      }
      if (!s) visto = false;
    };
    verificar();
    new MutationObserver(() => { if (!agendado) agendado = setTimeout(verificar, 400); })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  if (topo) {
    selo();
    setInterval(() => { if (!document.hidden) selo(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) selo(); });
  }
})();
