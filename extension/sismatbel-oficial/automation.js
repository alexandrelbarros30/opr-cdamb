(() => {
  const AUTOMATION_VERSION = "3.1.4";
  if (window.__SISMATBEL_EXTENSION_VERSION__ === AUTOMATION_VERSION) return;
  window.__SISMATBEL_EXTENSION_VERSION__ = AUTOMATION_VERSION;
  // O SisMatBel pergunta "Deseja realmente realizar isso?" ao salvar.
  // Se a pergunta for nativa do navegador, respondemos "Sim" automaticamente.
  window.confirm = () => true;
  window.alert = () => {};
  // Modo rápido: pausas fixas longas reduzidas em 40% (checagens curtas mantidas).
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms >= 400 ? Math.round(ms * 0.6) : ms));
  const visible = (el) => Boolean(el && (el.offsetParent !== null || el.getClientRects().length));
  const normalized = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase().replace(/\s+/g, " ");
  const stepLabel = { arma: "arma", municao: "munição", colete: "colete" };

  function notify(operationId, status) {
    window.dispatchEvent(new CustomEvent("SISMATBEL_EXTENSION_PROGRESS", { detail: { operationId, status } }));
  }

  async function until(fn, label, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const result = fn();
      if (result) return result;
      await wait(200);
    }
    throw new Error(`Não encontrei ${label}.`);
  }

  function setValue(el, value) {
    if (!el) throw new Error("Campo não encontrado.");
    el.focus();
    el.value = String(value ?? "");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function field(scope, ...prefixes) {
    const fields = [...scope.querySelectorAll("input,select,textarea")];
    return fields.find((el) => prefixes.some((prefix) =>
      (el.name || "").toLowerCase().startsWith(prefix) || (el.id || "").toLowerCase().startsWith(prefix)
    ));
  }

  function modal(prefix) {
    const target = prefix.toLowerCase();
    return [...document.querySelectorAll(".modal,[role=dialog]")].find((el) =>
      (el.id || "").toLowerCase().startsWith(target) && !/dev|consum/i.test(el.id || "")
    );
  }

  async function showModal(prefix) {
    const el = await until(() => modal(prefix), `a janela ${prefix}`);
    if (window.jQuery?.fn?.modal) window.jQuery(el).modal("show");
    else if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(el).show();
    else { el.classList.add("show", "in"); el.style.display = "block"; el.removeAttribute("aria-hidden"); }
    await until(() => visible(el), `a abertura da janela ${prefix}`);
    return el;
  }

  function botoesAdicionar(prefix, scope = document) {
    const alvo = normalized(prefix);
    return [...scope.querySelectorAll("a,button,input[type=button],input[type=submit],[onclick],[data-toggle],[data-bs-toggle]")]
      .filter(visible)
      .filter((el) => {
        const texto = normalized([
          el.innerText,
          el.value,
          el.title,
          el.getAttribute("aria-label"),
          el.getAttribute("onclick"),
          el.getAttribute("data-target"),
          el.getAttribute("data-bs-target"),
          el.getAttribute("href"),
        ].filter(Boolean).join(" "));
        return (/ADICIONAR|INCLUIR|NOVO|NOVA|CADASTRAR/.test(texto) || /MODAL(ARMA|MUNIC|COLETE)/.test(texto)) &&
          !/DEVOLV|CONSUM/.test(texto);
      })
      .sort((a, b) => {
        const textoA = normalized([a.getAttribute("data-target"), a.getAttribute("data-bs-target"), a.getAttribute("href"), a.getAttribute("onclick")].join(" "));
        const textoB = normalized([b.getAttribute("data-target"), b.getAttribute("data-bs-target"), b.getAttribute("href"), b.getAttribute("onclick")].join(" "));
        return Number(textoB.includes(alvo)) - Number(textoA.includes(alvo));
      });
  }

  async function abrirFormulario(prefix, campoEsperado, tabScope = document) {
    const esperarModal = async (timeout = 5000) => {
      const fim = Date.now() + timeout;
      while (Date.now() < fim) {
        const el = modal(prefix);
        if (el && visible(el)) return el;
        await wait(200);
      }
      return null;
    };

    const candidatosDaAba = botoesAdicionar(prefix, tabScope);
    const candidatos = candidatosDaAba.length ? candidatosDaAba : botoesAdicionar(prefix);
    for (const botao of candidatos.slice(0, 5)) {
      const ref = botao.getAttribute("data-target") || botao.getAttribute("data-bs-target") ||
        ((botao.getAttribute("href") || "").startsWith("#") ? botao.getAttribute("href") : "");
      if (ref && normalized(ref).includes(normalized(prefix))) {
        botao.click();
      } else {
        botao.click();
      }
      const aberto = await esperarModal();
      if (aberto) return aberto;
    }

    const existente = modal(prefix) || [...document.querySelectorAll(".modal,[role=dialog]")].find((item) =>
      [...item.querySelectorAll("input,select,textarea")].some((el) =>
        (el.name || "").toLowerCase().startsWith(campoEsperado) || (el.id || "").toLowerCase().startsWith(campoEsperado)
      )
    );
    if (existente) {
      if (window.jQuery?.fn?.modal) window.jQuery(existente).modal("show");
      else if (window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(existente).show();
      else { existente.classList.add("show", "in"); existente.style.display = "block"; existente.removeAttribute("aria-hidden"); }
      const aberto = await esperarModal(3000);
      if (aberto) return aberto;
    }
    throw new Error(`Não consegui acionar o botão Adicionar de ${prefix.replace("Modal", "")}.`);
  }


  function option(select, target) {
    const wanted = normalized(target);
    return [...select.options].find((item) => normalized(item.value) === wanted || normalized(item.text).includes(wanted));
  }

  async function selectValue(select, value) {
    const deadline = Date.now() + 5000;
    let item = option(select, value);
    while (!item && Date.now() < deadline) { await wait(250); item = option(select, value); }
    if (item) {
      select.value = item.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      window.jQuery?.(select).trigger("change");
      await wait(500);
      return;
    }
    if (window.jQuery?.(select).data("select2")) {
      window.jQuery(select).select2("open");
      await wait(300);
      const search = document.querySelector(".select2-search__field,.select2-search input,.select2-drop-active input.select2-input");
      if (search) {
        setValue(search, value);
        search.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "e" }));
      }
      const result = await until(() => [...document.querySelectorAll(".select2-results__option,.select2-results li")]
        .find((el) => visible(el) && normalized(el.innerText).includes(normalized(value))), `a opção ${value}`);
      result.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      await wait(500);
      if (select.value) return;
    }
    throw new Error(`${value} não está disponível na lista do SisMatBel.`);
  }

  function findConfirmButton(saveButton) {
    const dialogs = [...document.querySelectorAll(".swal2-container,.sweet-alert,.swal-modal,.bootbox,.modal,[role=dialog],.ui-dialog,.jconfirm,.iziModal")]
      .filter((el) => visible(el) && /realmente|deseja|confirm|tem certeza/i.test(el.innerText || ""));
    const inside = dialogs.flatMap((el) => [...el.querySelectorAll("button,a,input[type=button],input[type=submit]")])
      .find((el) => el !== saveButton && visible(el) && /^(sim|confirmar|ok|confirma|yes)$/i.test((el.innerText || el.value || "").trim()));
    if (inside) return inside;
    // Fallback: qualquer botão "Sim" visível na tela (exceto o próprio Salvar)
    return [...document.querySelectorAll("button,a,input[type=button],input[type=submit]")]
      .find((el) => el !== saveButton && visible(el) && /^(sim|yes)$/i.test((el.innerText || el.value || "").trim()));
  }

  async function confirmOnce(saveButton) {
    // Se a confirmação for nativa (window.confirm), já foi respondida "Sim" acima e nenhuma janela aparece.
    const end = Date.now() + 6000;
    while (Date.now() < end) {
      const button = findConfirmButton(saveButton);
      if (button) { button.click(); await wait(1800); return; }
      await wait(200);
    }
    // Nenhuma janela de confirmação apareceu — o sistema pode ter salvo direto ou usado confirmação nativa.
    await wait(800);
  }

  async function save(scope) {
    const saveButton = [...scope.querySelectorAll("button,a,input[type=submit],input[type=button]")]
      .find((el) => visible(el) && /salvar|cadastrar|gravar/i.test(el.innerText || el.value || ""));
    if (!saveButton) throw new Error("Botão Salvar não encontrado.");
    saveButton.click();
    await wait(400);
    await confirmOnce(saveButton);
  }

  async function clickTab(text) {
    const wanted = normalized(text);
    const nodes = [...document.querySelectorAll("a,button,[role=tab],li,span")]
      .filter(visible)
      .filter((node) => {
        const value = normalized(node.innerText || node.textContent);
        return value === wanted || value.startsWith(`${wanted} `);
      })
      .sort((a, b) => normalized(a.innerText).length - normalized(b.innerText).length);
    const el = nodes[0];
    const clickable = el?.closest("a,button,[role=tab],[data-toggle=tab],[data-bs-toggle=tab]") || el;
    if (!clickable) throw new Error(`Não encontrei a aba ${text}.`);
    const target = clickable.getAttribute("data-target") || clickable.getAttribute("data-bs-target") ||
      ((clickable.getAttribute("href") || "").startsWith("#") ? clickable.getAttribute("href") : "");
    clickable.click();
    if (window.jQuery?.fn?.tab && clickable.matches?.("[data-toggle=tab],[data-bs-toggle=tab],a")) {
      try { window.jQuery(clickable).tab("show"); } catch (_) { /* o clique normal continua válido */ }
    }
    if (!target) { await wait(900); return document; }
    const panel = await until(() => {
      try {
        const item = document.querySelector(target);
        return item && visible(item) ? item : null;
      } catch (_) { return null; }
    }, `a abertura da aba ${text}`, 6000);
    return panel;
  }

  function tableAfterTitle(title) {
    const heading = [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span")]
      .find((el) => normalized(el.innerText) === normalized(title));
    let block = heading?.parentElement;
    while (block && block !== document.body) {
      const table = block.querySelector("table");
      if (table) return table;
      block = block.parentElement;
    }
    return null;
  }

  function tabelaPorTitulo(...titulos) {
    const alvos = titulos.map(normalized);
    const heading = [...document.querySelectorAll("h1,h2,h3,h4,h5,div,span,legend,caption")]
      .find((el) => alvos.some((alvo) => normalized(el.innerText).startsWith(alvo)) && (el.innerText || "").length < 80);
    if (!heading) return null;
    let sibling = heading.nextElementSibling;
    while (sibling) {
      if (sibling.matches?.("table")) return sibling;
      const table = sibling.querySelector?.("table");
      if (table) return table;
      sibling = sibling.nextElementSibling;
    }
    let block = heading.parentElement;
    while (block && block !== document.body) {
      const tables = [...block.querySelectorAll("table")];
      const table = tables.find((item) => {
        const rect = item.getBoundingClientRect();
        const headingRect = heading.getBoundingClientRect();
        return rect.top >= headingRect.top && visible(item);
      });
      if (table) return table;
      block = block.parentElement;
    }
    return null;
  }

  function contarLinhas(...titulos) {
    const table = tabelaPorTitulo(...titulos);
    if (!table) return 0;
    const rows = [...table.querySelectorAll("tbody tr")].filter((row) => {
      if (!visible(row)) return false;
      const cells = [...row.querySelectorAll("td")];
      if (!cells.length) return false;
      const texto = normalized(row.innerText);
      return texto.length > 0 && !/NENHUM|NAO HA|SEM REGISTRO|NO DATA/.test(texto);
    });
    return rows.length;
  }

  function totalAmmo() {
    const table = tableAfterTitle("Munições Acauteladas");
    if (!table) return 0;
    const headers = [...table.querySelectorAll("thead th,tr:first-child th")].map((el) => normalized(el.innerText));
    const index = headers.findIndex((value) => value === "QUANTIDADE");
    if (index < 0) return 0;
    return [...table.querySelectorAll("tbody tr")].reduce((sum, row) => {
      const number = Number((row.querySelectorAll("td")[index]?.innerText || "").replace(/[^0-9,.-]/g, "").replace(",", "."));
      return sum + (Number.isFinite(number) ? number : 0);
    }, 0);
  }

  /** Só aceita a arma EXATA da lista; nunca escolhe outra parecida. */
  function opcaoArmaExata(select, numero) {
    const alvo = normalized(numero).replace(/\s+/g, "");
    return [...(select?.options || [])].find((item) => {
      if (!item.value) return false;
      const valor = normalized(item.value).replace(/\s+/g, "");
      const tokens = normalized(item.text).split(/[^A-Z0-9]+/).filter(Boolean);
      return valor === alvo || tokens.includes(alvo);
    });
  }

  async function addWeapon(data) {
    if (!data?.numero) return "nao_cadastrada: sem arma atribuída na lista";
    const tab = await clickTab("ARMAS");
    const jaTem = contarLinhas("Armas Acauteladas", "Arma Acautelada", "Armas Acauteladas do Policial");
    if (jaTem > 0) return `ignorado: policial ja possui arma cadastrada (${jaTem})`;
    const scope = await abrirFormulario("ModalArma", "nr_arma", tab);
    setValue(field(scope, "oficio"), data.autorizacao);
    await wait(1200);
    const seletor = field(scope, "nr_arma");
    let opcao = null;
    const limite = Date.now() + 6000;
    while (!opcao && Date.now() < limite) { opcao = opcaoArmaExata(seletor, data.numero); if (!opcao) await wait(300); }
    if (!opcao) {
      const fechar = scope.closest?.(".modal")?.querySelector('[data-dismiss="modal"],[data-bs-dismiss="modal"],.close,.btn-close');
      fechar?.click();
      return `nao_cadastrada: arma ${data.numero} não está disponível no SisMatBel (atribuída a outro ou inexistente)`;
    }
    seletor.value = opcao.value;
    seletor.dispatchEvent(new Event("change", { bubbles: true }));
    window.jQuery?.(seletor).trigger("change");
    await wait(500);
    if (!opcaoArmaExata({ options: [seletor.selectedOptions?.[0]].filter(Boolean) }, data.numero))
      throw new Error(`A arma selecionada não confere com ${data.numero}; cadastro cancelado.`);
    setValue(field(scope, "carregad"), data.carregadores ?? 1);
    for (const [name, enabled] of [["maleta",data.maleta],["municiad",data.municiador],["back_str",data.backStrap],["kit",data.kit],["coldre",data.coldre]]) {
      const checkbox = field(scope, name); if (checkbox && checkbox.checked !== Boolean(enabled)) checkbox.click();
    }
    if (data.observacoes) setValue(field(scope, "obs"), data.observacoes);
    await save(scope);
    return "concluido";
  }

  async function addAmmo(data) {
    if (!data?.lote) return "ignorado";
    const tab = await clickTab("MUNIÇÕES");
    const current = totalAmmo();
    const amount = Number(data.quantidade);
    if (current > 0) return `ignorado: policial já possui ${current} munição(ões) cadastrada(s)`;
    if (!Number.isFinite(amount) || amount <= 0 || current + amount > 50) throw new Error(`O total de munições do RG não pode ultrapassar 50 (atual: ${current}).`);
    const scope = await abrirFormulario("ModalMunicao", "lote", tab);
    const lot = field(scope, "lote", "nr_lote", "lotemun", "id_munic");
    await selectValue(lot, data.lote);
    const quantity = scope.querySelector('[name="qnt"],#qnt') || field(scope, "qnt", "qtd", "quantidade");
    setValue(quantity, amount);
    await save(scope);
    return "concluido";
  }

  async function addVest(data) {
    if (!data?.numero) return "ignorado";
    const tab = await clickTab("COLETE");
    const jaTemColete = contarLinhas("Coletes Acautelados", "Colete Acautelado", "Coletes Acautelados do Policial");
    if (jaTemColete > 0) return `ignorado: policial ja possui colete cadastrado (${jaTemColete})`;
    const scope = await abrirFormulario("ModalColete", "noficio", tab);
    setValue(field(scope, "noficio", "oficio"), data.autorizacao);
    await wait(1500);
    const labels = [...scope.querySelectorAll("label,span,div")];
    const label = labels.find((el) => visible(el) && normalized(el.innerText).includes("DO COLETE") && (el.innerText || "").length < 60);
    const container = label?.parentElement;
    const vest = container?.querySelector("select,input") || field(scope, "lotecol", "id_colet", "nr_colete", "lote");
    if (vest?.tagName === "SELECT") await selectValue(vest, data.numero); else setValue(vest, data.numero);
    if (data.observacoes) setValue(field(scope, "obs"), data.observacoes);
    await save(scope);
    return "concluido";
  }

  /** Lê uma tabela da ficha e devolve as linhas como objetos {coluna: valor}. */
  function linhasDaTabela(...titulos) {
    const table = tabelaPorTitulo(...titulos);
    if (!table) return [];
    const headers = [...table.querySelectorAll("thead th,thead td,tr:first-child th")].map((el) => normalized(el.innerText));
    return [...table.querySelectorAll("tbody tr")]
      .filter((row) => {
        const texto = normalized(row.innerText);
        return row.querySelectorAll("td").length > 0 && texto.length > 0 && !/NENHUM|NAO HA|SEM REGISTRO|NO DATA/.test(texto);
      })
      .map((row) => {
        const cells = [...row.querySelectorAll("td")].map((el) => (el.innerText || "").trim());
        const item = {};
        cells.forEach((valor, i) => {
          const chave = headers[i] || `COLUNA ${i + 1}`;
          if (chave !== "ACOES" && chave !== "ACAO") item[chave] = valor;
        });
        return item;
      });
  }

  const pegar = (item, ...chaves) => {
    const alvo = Object.keys(item).find((k) => chaves.some((c) => k.includes(normalized(c))));
    return alvo ? item[alvo] : "";
  };

  function cabecalhoFicha() {
    const texto = document.body.innerText.replace(/\u00a0/g, " ");
    const campo = (rotulo) => {
      const match = texto.match(new RegExp(`${rotulo}\\s*:\\s*([^\\n]*)`, "i"));
      return (match?.[1] || "").trim();
    };
    return {
      rg: campo("RG"),
      nome: campo("Nome"),
      gh: campo("GH"),
      opm: campo("OPM"),
      comportamento: campo("Comportamento"),
      sitSanitaria: campo("Sit\\. Sanit[áa]ria"),
    };
  }

  /** Consulta detalhada: números, lotes, calibres, quantidades, autorizações e datas. */
  async function detalharFicha() {
    await clickTab("ARMAS");
    const armas = linhasDaTabela("Armas Acauteladas", "Arma Acautelada", "Armas Acauteladas do Policial").map((item) => ({
      cautela: pegar(item, "CAUTELA"),
      numero: pegar(item, "N ARMA", "SERIE", "ARMA"),
      especie: pegar(item, "ESPECIE", "TIPO"),
      marca: pegar(item, "MARCA", "FABRICANTE"),
      modelo: pegar(item, "MODELO"),
      calibre: pegar(item, "CALIBRE"),
      autorizacao: pegar(item, "AUTORIZACAO"),
      data: pegar(item, "DATA"),
      validade: pegar(item, "VALIDADE"),
    }));
    await clickTab("MUNIÇÕES");
    const municoes = linhasDaTabela("Munições Acauteladas", "Municao Acautelada", "Munições Acauteladas do Policial").map((item) => ({
      cautela: pegar(item, "CAUTELA"),
      lote: pegar(item, "LOTE"),
      calibre: pegar(item, "CALIBRE"),
      quantidade: pegar(item, "QUANTIDADE", "QNT"),
      data: pegar(item, "DATA"),
      validade: pegar(item, "VALIDADE"),
    }));
    await clickTab("COLETE");
    const coletes = linhasDaTabela("Coletes Acautelados", "Colete Acautelado", "Coletes Acautelados do Policial").map((item) => ({
      cautela: pegar(item, "CAUTELA"),
      numero: pegar(item, "COLETE"),
      autorizacao: pegar(item, "AUTORIZACAO"),
      data: pegar(item, "DATA"),
      validade: pegar(item, "VALIDADE"),
    }));
    return { ...cabecalhoFicha(), armas, municoes, coletes };
  }

  async function conferirFicha() {
    await clickTab("ARMAS");
    const arma = contarLinhas("Armas Acauteladas", "Arma Acautelada", "Armas Acauteladas do Policial");
    await clickTab("MUNIÇÕES");
    const municao = totalAmmo();
    await clickTab("COLETE");
    const colete = contarLinhas("Coletes Acautelados", "Colete Acautelado", "Coletes Acautelados do Policial");
    return { arma, municao, colete };
  }


  async function run(operationId, payload) {
    if (!document.body.innerText.toUpperCase().includes("DADOS DA CAUTELA")) throw new Error("Faça login no SisMatBel oficial e tente novamente.");
    const steps = { arma: "aguardando", municao: "aguardando", colete: "aguardando" };
    if (payload.detalhes) {
      const ficha = await detalharFicha();
      steps.arma = ficha.armas.length ? ficha.armas.map((a) => `${a.numero} (cautela ${a.cautela})`).join(" | ") : "sem arma";
      steps.municao = ficha.municoes.length ? ficha.municoes.map((m) => `${m.lote} ${m.calibre} ${m.quantidade}`).join(" | ") : "sem munição";
      steps.colete = ficha.coletes.length ? ficha.coletes.map((c) => `${c.numero} (cautela ${c.cautela})`).join(" | ") : "sem colete";
      const message = `Ficha de ${ficha.nome || ficha.rg} consultada — ${ficha.armas.length} arma(s), ${ficha.municoes.length} lote(s) de munição, ${ficha.coletes.length} colete(s).`;
      notify(operationId, { state: "concluido", message, steps, ficha });
      return { ok: true, steps, ficha, message };
    }

    if (payload.somenteConsulta) {
      const ficha = await conferirFicha();
      steps.arma = ficha.arma > 0 ? `já possui ${ficha.arma} arma(s)` : "sem arma cadastrada";
      steps.municao = ficha.municao > 0 ? `já possui ${ficha.municao} munição(ões)` : "sem munição cadastrada";
      steps.colete = ficha.colete > 0 ? `já possui ${ficha.colete} colete(s)` : "sem colete cadastrado";
      const message = `Ficha consultada — arma: ${ficha.arma}, munição: ${ficha.municao}, colete: ${ficha.colete}.`;
      notify(operationId, { state: "concluido", message, steps });
      return { ok: true, steps };
    }


    // Sem autorização na planilha: copia a autorização da arma já acautelada na ficha.
    if (payload.colete && !String(payload.colete.autorizacao || "").trim()) {
      await clickTab("ARMAS");
      const armas = linhasDaTabela("Armas Acauteladas", "Arma Acautelada", "Armas Acauteladas do Policial");
      const aut = armas.map((item) => String(pegar(item, "AUTORIZACAO") || "").trim()).find(Boolean);
      if (!aut) throw new Error("Sem autorização na planilha e nenhuma autorização encontrada na aba ARMAS.");
      payload.colete = { ...payload.colete, autorizacao: aut };
    }
    const falhas = [];
    for (const [name, fn, data] of [["arma",addWeapon,payload.arma],["municao",addAmmo,payload.municao],["colete",addVest,payload.colete]]) {
      if (!data) { steps[name] = "ignorado"; continue; }
      steps[name] = "executando";
      notify(operationId, { state: "executando", message: `Cadastrando ${stepLabel[name]}...`, steps: { ...steps } });
      try { steps[name] = await fn(data); }
      catch (error) {
        steps[name] = `erro: ${error.message}`;
        falhas.push(`${stepLabel[name]}: ${error.message}`);
        notify(operationId, { state: "executando", message: `Falha em ${stepLabel[name]}; seguindo para o próximo material.`, steps: { ...steps } });
      }
    }
    if (falhas.length) {
      const error = falhas.join(" | ");
      notify(operationId, { state: "erro", message: "O cadastro terminou com pendências.", steps, error });
      throw new Error(error);
    }
    notify(operationId, { state: "concluido", message: "Cadastro finalizado no SisMatBel oficial.", steps });
    return { ok: true, steps };
  }

  let running = false;
  window.addEventListener("SISMATBEL_EXTENSION_RUN", async (event) => {
    const { operationId, payload } = event.detail || {};
    const responseType = `SISMATBEL_RESULT_${operationId}`;
    if (running) {
      window.dispatchEvent(new CustomEvent(responseType, { detail: { ok: false, error: "Já existe um cadastro em andamento." } }));
      return;
    }
    running = true;
    try {
      const result = await run(operationId, payload);
      window.dispatchEvent(new CustomEvent(responseType, { detail: result }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent(responseType, { detail: { ok: false, error: error.message } }));
    } finally { running = false; }
  });
})();
