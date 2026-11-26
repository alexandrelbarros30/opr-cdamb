// Espelhamento automático SisMatBel -> SCautela (10.0.70.98:5000).
(() => {
  if (window.__scautelaEspelho) return;
  window.__scautelaEspelho = true;
  if (!/rg_cautelas\.php/i.test(location.pathname)) return;

  const norm = (t) => String(t || "").replace(/\s+/g, " ").trim();
  const semAcento = (t) => norm(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function aviso(texto, tipo) {
    let box = document.getElementById("scautela-aviso");
    if (!box) {
      box = document.createElement("div");
      box.id = "scautela-aviso";
      box.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;max-width:420px;padding:12px 36px 12px 14px;border-radius:8px;font:14px/1.4 Arial,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35);white-space:pre-wrap";
      document.body.appendChild(box);
    }
    const cores = { ok: ["#14532d", "#dcfce7"], erro: ["#7f1d1d", "#fee2e2"], info: ["#1e3a8a", "#dbeafe"] }[tipo];
    box.style.background = cores[1]; box.style.color = cores[0]; box.style.border = `2px solid ${cores[0]}`;
    box.textContent = texto;
    const x = document.createElement("button");
    x.textContent = "×"; x.title = "Fechar";
    x.style.cssText = "position:absolute;top:4px;right:8px;border:0;background:none;font-size:20px;cursor:pointer;color:inherit";
    x.onclick = () => box.remove();
    box.appendChild(x);
    if (tipo === "ok") setTimeout(() => box.isConnected && box.remove(), 8000);
  }

  function campoCabecalho(rotulo) {
    const re = new RegExp(rotulo + "\\s*:\\s*([^\\n]+)", "i");
    const m = (document.body.innerText || "").match(re);
    return m ? norm(m[1]).split(/\s{2,}|\t/)[0] : "";
  }

  function lerTabelas() {
    const itens = [];
    document.querySelectorAll("table").forEach((tabela) => {
      const ths = [...tabela.querySelectorAll("thead th, tr:first-child th")].map((th) => semAcento(th.textContent));
      if (!ths.some((h) => h.includes("cautela"))) return;
      const titulo = semAcento(tabela.closest("div[id], section, .tab-pane")?.innerText.slice(0, 80) || "");
      tabela.querySelectorAll("tbody tr").forEach((tr) => {
        const tds = [...tr.querySelectorAll("td")].map((td) => norm(td.textContent));
        if (tds.length < 2) return;
        const linha = {};
        ths.forEach((h, i) => { linha[h] = tds[i] || ""; });
        const pega = (...chaves) => { for (const k of Object.keys(linha)) if (chaves.some((c) => k.includes(c))) return linha[k]; return ""; };
        let tipo = "arma";
        if (ths.some((h) => h.includes("colete"))) tipo = "colete";
        else if (ths.some((h) => h.includes("lote") || h.includes("quantidade") || h.includes("qtd"))) tipo = "municao";
        else if (titulo.includes("colete")) tipo = "colete";
        itens.push({
          tipo,
          cautela: pega("cautela"),
          autorizacao: pega("autoriza"),
          data: pega("data"),
          serie: pega("colete", "serie", "n° arma", "nº arma", "numero"),
          lote: pega("lote"),
          quantidade: pega("quantidade", "qtd"),
          calibre: pega("calibre"),
          modelo: pega("modelo"),
          marca: pega("marca", "fabricante"),
          tipoMun: pega("tipo", "especie"),
          tamanho: pega("tamanho"),
        });
      });
    });
    return itens.filter((i) => /\d+\/\d{4}/.test(i.cautela));
  }

  function dataIso(d) {
    const m = String(d).match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
  }

  function hojeIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  let executando = false;
  async function replicar() {
    if (executando) return;
    executando = true;
    try {
      const rg = (new URLSearchParams(location.search).get("rg") || campoCabecalho("RG")).replace(/\D/g, "");
      const militar = {
        rg_recebido: rg,
        posto_grad: campoCabecalho("GH"),
        nome_completo: campoCabecalho("Nome"),
        opm_atual: campoCabecalho("OPM"),
      };
      const hoje = hojeIso();
      const novos = lerTabelas().filter((i) => dataIso(i.data) === hoje);
      if (!novos.length) {
        aviso("SCautela: cautela gravada, mas não encontrei na tela itens com data de hoje para replicar.\nAbra a aba do material e confira.", "erro");
        return;
      }
      // O SCautela usa uma única guia: todos os materiais de hoje vão juntos, com a cautela da ARMA do SisMatBel.
      const { scautelaFeitos = {} } = await chrome.storage.local.get("scautelaFeitos");
      const msgs = []; let erro = false;
      const arma = novos.find((i) => i.tipo === "arma" && i.serie) || {};
      const mun = novos.find((i) => i.tipo === "municao" && i.lote) || {};
      const col = novos.find((i) => i.tipo === "colete" && i.serie) || {};
      const cautela = arma.cautela || col.cautela || mun.cautela || novos[0].cautela;
      const cautelas = [...new Set(novos.map((i) => i.cautela))].sort();
      const chave = `${rg}|${cautelas.join("+")}`;
      if (!arma.serie && !mun.lote && !col.serie) {
        erro = true; msgs.push(`✗ Cautela ${cautela}: nenhum material (arma, munição ou colete) identificado na tela; nada enviado ao SCautela.`);
      } else if (!scautelaFeitos[chave]) {
        const dados = {
          ...militar,
          data_doc_rem: hoje,
          autorizacao: arma.autorizacao || col.autorizacao || mun.autorizacao || "",
          cautela_num: cautela,
          numero_doc_completo: cautela,
          nr_arma: arma.serie || "", fabricante_arma: arma.marca || "", modelo_arma: arma.modelo || "", calibre_arma: arma.calibre || "",
          qtd_carregadores: "",
          lote_municao: mun.lote || "", quantidade_municao: mun.quantidade || "", tipo_municao: mun.tipoMun || "",
          // Série do colete exatamente como no SisMatBel (com ou sem ponto).
          serie_colete: col.serie || "", tamanho_colete: col.tamanho || "", fabricante_colete: col.marca || "",
          arma_temporaria: "0", devolucao_arma: "0", placa_balistica: "0", recebedor_inativo: "0",
        };
        if (!dados.rg_recebido) { erro = true; msgs.push(`✗ Cautela ${cautela}: RG não identificado na tela.`); }
        else {
          aviso(`SCautela: enviando cautela ${cautela}...`, "info");
          let r;
          try { r = await chrome.runtime.sendMessage({ type: "SCAUTELA_SALVAR", dados }); }
          catch (e) { r = { ok: false, error: `Extensão sem resposta (${e.message}). Atualize a página com F5.` }; }
          const desc = [arma.serie && `arma ${arma.serie}`, mun.lote && `munição lote ${mun.lote}`, col.serie && `colete ${col.serie}`].filter(Boolean).join(", ");
          if (r?.ok) { scautelaFeitos[chave] = Date.now(); msgs.push(`✓ Cautela ${cautela} (${desc}) replicada no SCautela.`); }
          else { erro = true; msgs.push(`✗ Cautela ${cautela} (${desc}) NÃO replicada no SCautela.\nMotivo: ${r?.error || "erro desconhecido"}`); }
        }
      }
      await chrome.storage.local.set({ scautelaFeitos });
      if (msgs.length) aviso(msgs.join("\n\n"), erro ? "erro" : "ok");
    } catch (e) {
      aviso(`✗ Erro ao replicar no SCautela: ${e.message}`, "erro");
    } finally {
      executando = false;
    }
  }

  const temSucesso = () => /cautela realizada com sucesso/i.test(document.body?.innerText || "");
  let visto = false;
  const verificar = () => {
    const s = temSucesso();
    if (s && !visto) { visto = true; setTimeout(replicar, 800); }
    if (!s) visto = false;
  };
  verificar();
  new MutationObserver(verificar).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
