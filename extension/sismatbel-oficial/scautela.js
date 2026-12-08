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
      const modo = r?.modo === "individual" ? "Acautelamento Individual" : "Troca de Munição";
      const cfg = estado === "guia"
        ? ["✓ Espelhamento ativo — clique para reenviar a ficha ao Controle", "#14532d", "#dcfce7", "pointer"]
        : estado === "outra"
          ? ["Controle aberto fora da Guia — clique para abrir a Guia Individual", "#713f12", "#fef9c3", "pointer"]
          : ["Controle não está aberto — clique para abrir a Guia Individual", "#7f1d1d", "#fee2e2", "pointer"];
      el.textContent = `${cfg[0]} | Modo: ${modo}`; el.style.color = cfg[1]; el.style.background = cfg[2]; el.style.border = `1px solid ${cfg[1]}`; el.style.cursor = cfg[3];
      el.title = estado === "guia" ? "Clique para reenviar arma, munição e colete desta ficha ao Controle" : "";
      el.onclick = estado === "guia" ? () => replicar(null) : () => { el.textContent = "Abrindo a Guia Individual no Controle…"; chrome.runtime.sendMessage({ type: "SCAUTELA_ABRIR_GUIA" }, () => { void chrome.runtime.lastError; selo(); }); };
    });
  }

  // A troca feita no Painel aparece imediatamente no selo, sem recarregar o SisMatBel.
  chrome.runtime.onMessage?.addListener((message) => {
    if (message?.type === "SCAUTELA_MODO_ATUALIZADO") selo();
  });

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
  // Valor realmente editado nesta tela, não preenchimento inicial do modal.
  const lotesDigitados = new WeakMap();
  const lotesIniciais = new WeakMap();
  const ehLote = (el) => el && /lote/i.test(`${el.name || ""} ${el.id || ""}`) && !/col/i.test(`${el.name || ""} ${el.id || ""}`);
  const lotesDoModal = (alvo) => {
    const m = alvo?.closest?.(".modal, [role=dialog], form");
    return m ? [...m.querySelectorAll("input,select,textarea")].filter(ehLote) : [];
  };
  // Guarda o lote que já estava no modal antes de qualquer interação (pré-carregado).
  const guardaInicial = (ev) => { for (const el of lotesDoModal(ev.target)) if (!lotesIniciais.has(el)) lotesIniciais.set(el, primeiro(valorDe(el))); };
  document.addEventListener("focusin", guardaInicial, true);
  document.addEventListener("mousedown", guardaInicial, true);
  const marcaDigitado = (ev) => { const el = ev.target; if (ehLote(el)) lotesDigitados.set(el, primeiro(valorDe(el))); };
  for (const t of ["input", "change", "keyup", "paste"]) document.addEventListener(t, marcaDigitado, true);
  // Fotografa os campos do modal no clique em Salvar (Arma, Munição ou Colete).
  function fotografar(modal) {
    const id = semAcento(modal.id || "");
    const campos = [...modal.querySelectorAll("input,select,textarea")]
      .filter((el) => !["button", "submit", "checkbox", "radio"].includes(el.type))
      .map((el) => ({ chave: semAcento(`${el.name || ""} ${el.id || ""}`), valor: valorDe(el) }))
      .filter((c) => c.valor);
    const pega = (...res) => { for (const re of res) { const c = campos.find((x) => re.test(x.chave)); if (c) return c.valor; } return ""; };
    let tipo = id.includes("colete") ? "colete" : id.includes("munic") ? "municao" : id.includes("arma") ? "arma" : "";
    if (!tipo) tipo = pega(/colet/) ? "colete" : pega(/nr_arma/) ? "arma" : pega(/lote/) ? "municao" : "";
    if (!tipo) return null;
    const campoLote = [...modal.querySelectorAll("input,select,textarea")].find((el) => /^(?!.*col).*lote/.test(semAcento(`${el.name || ""} ${el.id || ""}`)));
    return {
      tipo,
      loteDigitado: tipo === "municao" && Boolean(campoLote && primeiro(valorDe(campoLote)) && (lotesDigitados.get(campoLote) === primeiro(valorDe(campoLote)) || (lotesIniciais.has(campoLote) && lotesIniciais.get(campoLote) !== primeiro(valorDe(campoLote))))),
      rg: rgDaTela(modal),
      autorizacao: pega(/autoriza/, /oficio/),
      nr_arma: tipo === "arma" ? primeiro(pega(/nr_arma/, /n_arma|num_arma|arma/, /serie/)) : "",
      lote: tipo === "municao" ? primeiro(pega(/^(?!.*col).*lote/)) : "",
      quantidade: tipo === "municao" ? dig(pega(/quant/, /qtd/)) : "",
      serie_colete: tipo === "colete" ? primeiro(pega(/nr_colete|n_colete|serie_colete|num_colete|id_colet|lotecol/, /serie/, /colet(?!.*(tamanho|fabric|nivel|autoriz))/)) : "",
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
    if (foto.tipo === "municao" && !foto.loteDigitado) {
      gravarPendente(null);
      aviso("✗ Munição NÃO espelhada no Controle. Digite o lote no SisMatBel antes de salvar; lote já carregado não será enviado.", "erro");
      return;
    }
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

  // Preenchimento inicial do Controle ao abrir "Cautelas por RG" (somente o RG; materiais vêm depois).
  function enviarRg(rg) {
    rg = dig(rg);
    if (rg.length < 3) return;
    try { const [u, t] = String(sessionStorage.getItem("__scautelaRgEnviado") || "").split("|"); if (u === rg && Date.now() - Number(t) < 20000) return; sessionStorage.setItem("__scautelaRgEnviado", `${rg}|${Date.now()}`); } catch { /* sem sessionStorage */ }
    aviso(`Controle: lançando RG ${rg} na Guia Individual…`, "info");
    chrome.runtime.sendMessage({ type: "SCAUTELA_RG", rg }, (r) => {
      if (chrome.runtime.lastError || !r) return aviso(`✗ RG ${rg} NÃO lançado no Controle.\nMotivo: a extensão não respondeu.`, "erro");
      if (r.ok) aviso(`✓ Controle: RG ${rg} identificado na Guia Individual${r.nome ? ` (${[r.posto, r.nome].filter(Boolean).join(" ")})` : ""}.`, "ok");
      else aviso(`✗ RG ${rg} NÃO lançado no Controle.\nMotivo: ${r.error}`, "erro");
    });
  }
  // Modal "Digite o RG do Policial Militar" (home.php): Buscar ou Enter.
  const rgDoModalBusca = (alvo) => {
    let box = alvo?.closest?.(".swal2-popup,.swal2-container,.sweet-alert,.modal,[role=dialog],.bootbox");
    if (!box) { box = alvo?.parentElement; while (box && !/digite o rg/i.test(box.innerText || "")) box = box.parentElement; }
    box = box || document.body;
    if (!/digite o rg/i.test(box?.innerText || "")) return "";
    if (alvo?.tagName === "INPUT" && dig(alvo.value).length >= 3) return alvo.value;
    const inp = [...box.querySelectorAll("input")].find((i) => i.type !== "hidden" && visivel(i) && dig(i.value).length >= 3);
    return inp ? inp.value : "";
  };
  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("button,input[type=button],input[type=submit],a");
    if (b && /^buscar$/.test(textoBotao(b))) enviarRg(rgDoModalBusca(b));
  }, true);
  document.addEventListener("keydown", (ev) => { if (ev.key === "Enter") enviarRg(rgDoModalBusca(ev.target)); }, true);
  // Digitação no campo do modal: envia após uma pausa curta, mesmo que a tela navegue em seguida.
  let tDigita = 0;
  document.addEventListener("input", (ev) => {
    const alvo = ev.target;
    if (alvo?.tagName !== "INPUT") return;
    clearTimeout(tDigita);
    tDigita = setTimeout(() => { const rg = rgDoModalBusca(alvo); if (dig(rg).length >= 4) enviarRg(rg); }, 350);
  }, true);
  if (topo && /rg_cautelas\.php/i.test(location.pathname) && !lerPendente() && !textoSucesso()) enviarRg(new URLSearchParams(location.search).get("rg"));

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
        // Munição só espelha a partir do modal salvo (lote digitado), nunca do aviso/tabela.
        if (tipo && tipo !== "municao") setTimeout(() => replicar({ tipo, rg }), 800);
      }
      if (!s) visto = false;
    };
    verificar();
    new MutationObserver(() => { if (!agendado) agendado = setTimeout(verificar, 400); })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // Termo de entrega de munição (.docx): gerado ao clicar em "Imprimir Carteirinha".
  const dataIso = (c) => { const m = c.find((v) => /^\d{2}[-/]\d{2}[-/]\d{4}$/.test(v))?.match(/(\d{2})[-/](\d{2})[-/](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
  function linhasMunicao() {
    const out = [];
    for (const d of new Set([document, docTopo()])) for (const t of d.querySelectorAll("table")) {
      const cab = semAcento([...t.querySelectorAll("th")].map((th) => th.textContent).join(" "));
      if (!cab.includes("lote") || cab.includes("colete")) continue;
      const ths = [...t.querySelectorAll("th")].map((th) => semAcento(th.textContent));
      const iLote = ths.findIndex((h) => h.includes("lote"));
      const iQtd = ths.findIndex((h) => /quant|qtd/.test(h));
      for (const tr of t.querySelectorAll("tr")) {
        const c = [...tr.querySelectorAll("td")].map((td) => norm(td.textContent));
        if (!/\d+\/\d{4}/.test(c[0] || "")) continue;
        out.push({ num: Number(c[0].split("/")[0]) || 0, data: dataIso(c), lote: c[iLote >= 0 ? iLote : 1] || "", qtd: Number(dig(c[iQtd >= 0 ? iQtd : 3])) || 0 });
      }
    }
    return out.filter((l) => l.lote).sort((a, b) => b.data.localeCompare(a.data) || b.num - a.num);
  }
  const CHAVE_INICIAL = "__termoLoteInicial";
  // Lote presente quando a ficha foi aberta (antes da nova cautela): vira o lote devolvido.
  // Captura em qualquer frame e também quando a ficha carrega depois (modal/AJAX), gravando na aba principal.
  const armazemTopo = () => { try { return window.top.sessionStorage; } catch { return sessionStorage; } };
  const capturarInicial = () => {
    const rg0 = dig(rgDaTela(null)), l0 = linhasMunicao()[0];
    if (!rg0 || !l0) return;
    try { const st = armazemTopo(); const m = JSON.parse(st.getItem(CHAVE_INICIAL) || "{}"); if (!m[rg0]) { m[rg0] = l0; st.setItem(CHAVE_INICIAL, JSON.stringify(m)); } } catch { /* sem sessionStorage */ }
  };
  capturarInicial();
  { let tIni = 0; new MutationObserver(() => { clearTimeout(tIni); tIni = setTimeout(capturarInicial, 300); }).observe(document.documentElement, { childList: true, subtree: true }); }
  function dadosTermo() {
    const rg = rgDaTela(null);
    const linhas = linhasMunicao();
    const nova = linhas[0];
    let antiga = linhas.find((l) => nova && l.lote.toUpperCase() !== nova.lote.toUpperCase()) || linhas[1];
    try { const ini = JSON.parse(armazemTopo().getItem(CHAVE_INICIAL) || "{}")[dig(rg)]; if (ini && nova && ini.lote.toUpperCase() !== nova.lote.toUpperCase()) antiga = ini; } catch { /* idem */ }
    return { rg, nome: campoCabecalho("Nome"), posto: campoCabecalho("GH") || campoCabecalho("Gradua[cç][aã]o"), lotacao: campoCabecalho("OPM") || campoCabecalho("Lota[cç][aã]o"),
      loteNovo: nova?.lote || "", quantidadeNova: nova?.qtd || 50, loteAntigo: antiga?.lote || "", quantidadeAntiga: antiga?.qtd || 0 };
  }
  let ultimoTermo = 0;
  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("button,input[type=button],input[type=submit],a,[onclick]");
    if (!b) return;
    const txt = semAcento(`${b.innerText || b.value || ""} ${b.getAttribute("onclick") || ""} ${b.getAttribute("href") || ""}`);
    if (!/cart[a-z]{0,4}inha/.test(txt) || Date.now() - ultimoTermo < 5000) return;
    ultimoTermo = Date.now();
    const d = dadosTermo();
    chrome.runtime.sendMessage({ type: "TERMO_MUNICAO", dados: d }, (r) => {
      if (r?.ok && r.ignorado && r.modo === "individual") aviso("✓ Acautelamento Individual: termo de munição NÃO gerado nem impresso. O espelhamento no Controle continua ativo.", "ok");
      else if (chrome.runtime.lastError || !r?.ok) aviso(`✗ Termo de munição não gerado: ${r?.error || chrome.runtime.lastError?.message || "extensão não respondeu"}`, "erro");
      else if (r.faltas?.length) aviso(`Termo de munição aberto, mas FALTOU ler: ${r.faltas.join(", ")}. Complete na tela antes de gerar.`, "erro");
      else aviso("✓ Termo de munição (.docx) sendo gerado — confira a pasta Downloads.", "ok");
    });
  }, true);

  if (topo) {
    selo();
    setInterval(() => { if (!document.hidden) selo(); }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) selo(); });
  }
})();
