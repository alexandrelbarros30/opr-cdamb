const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = (name) => readFileSync(join(__dirname, name), 'utf8');

test('SEI stays unloaded during idle browsing', () => {
  const manifest = JSON.parse(source('manifest.json'));
  assert.equal(manifest.version, '3.4.9');
  assert.equal(manifest.content_scripts.some((entry) => entry.matches.some((url) => url.includes('sei.rj.gov.br'))), false);
});

test('prepare only missing same-origin frames; reuse responders and handle frame navigation', async () => {
  const live = new Set();
  const injections = [];
  let reloads = 0;
  const chrome = {
    runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } },
    webNavigation: { getAllFrames: async () => [
      { frameId: 0, url: 'https://sei.rj.gov.br/sei/' },
      { frameId: 3, url: 'https://sei.rj.gov.br/sei/arvore' },
      { frameId: 7, url: 'https://example.org/' },
    ] },
    tabs: {
      query: async () => [{ id: 12, url: 'https://sei.rj.gov.br/sei/' }],
      reload: async () => { reloads++; },
      sendMessage(_id, message, { frameId }, callback) {
        if (!live.has(frameId)) return callback(undefined);
        callback(message.type === 'SEI_PING' ? { ok: true } : {
          processos: [{ numero: 'SEI-350007/024399/2026', sequencia: '1' }],
        });
      },
    },
    scripting: { executeScript: async ({ target }) => {
      injections.push(Array.from(target.frameIds));
      for (const id of target.frameIds) live.add(id);
    } },
  };
  const context = vm.createContext({ chrome, URL, setTimeout, clearTimeout });
  vm.runInContext(source('background.js'), context);
  assert.equal(injections.length, 0);
  let result = await vm.runInContext('listarProcessosSei("")', context);
  assert.equal(result.processos.length, 1);
  assert.equal(result.processos[0].numero, 'SEI-350007/024399/2026');
  assert.deepEqual(injections, [[0, 3]]);
  await vm.runInContext('listarProcessosSei("")', context);
  assert.equal(injections.length, 1);
  live.delete(3);
  result = await vm.runInContext('listarProcessosSei("")', context);
  assert.equal(result.processos.length, 1);
  assert.deepEqual(injections, [[0, 3], [3]]);
  assert.equal(reloads, 0);
});

test('large list reads annotation header once and reinjection does not duplicate listeners', () => {
  let headerReads = 0;
  const header = [{ innerText: 'Processo' }, { innerText: 'Anotações' }];
  const table = { querySelectorAll() {
    headerReads++;
    return [{ querySelectorAll: () => header }];
  } };
  const links = Array.from({ length: 500 }, (_, index) => {
    const cells = [{ innerText: String(index + 1) }, { innerText: `Autorização ${140000000 + index} - RG 112996` }];
    const row = { closest: () => table, querySelectorAll: () => cells };
    return {
      innerText: `SEI-350007/${String(index + 1).padStart(6, '0')}/2026`,
      closest: () => row, getAttribute: () => '/sei/processo',
    };
  });
  const listeners = [];
  const window = {};
  const context = vm.createContext({
    window, self: window,
    chrome: { runtime: { id: 'test', getManifest: () => ({ version: '3.4.1' }), onMessage: { addListener: (listener) => listeners.push(listener) } } },
    document: { body: { innerText: '' }, querySelectorAll: () => links },
    location: { href: 'https://sei.rj.gov.br/sei/' },
  });
  vm.runInContext(source('sei.js'), context);
  vm.runInContext(source('sei.js'), context);
  assert.equal(listeners.length, 1);
  assert.equal(headerReads, 0);
  let response;
  listeners[0]({ type: 'SEI_PROCESSOS' }, {}, (value) => { response = value; });
  assert.equal(response.processos.length, 500);
  assert.equal(response.processos[499].anotacao, 'Autorizacao 140000499 - RG 112996');
  assert.equal(headerReads, 1);
  header[1].innerText = 'Outra coluna';
  listeners[0]({ type: 'SEI_PROCESSOS' }, {}, () => {});
  assert.equal(headerReads, 2);
});

function internalBlockHarness() {
  const waits = [];
  let closureCheck;
  let failClosure = false;
  const window = {};
  window.top = window;
  const document = { readyState: 'complete', querySelectorAll: () => [] };
  const context = vm.createContext({
    chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } },
    URL, setTimeout, clearTimeout, window, document,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    mockWait: (ms) => { waits.push(ms); },
    mockStep: async (_tab, func, _args, _ms, _log, label) => {
      if (label.includes('fechamento')) {
        closureCheck = func;
        if (failClosure) throw new Error('Janela ainda aberta');
      }
      return { ok: true, descricao: '1444034' };
    },
  });
  vm.runInContext(source('background.js').replace('const espera =', 'let espera ='), context);
  vm.runInContext(`
    abaSei = async () => ({ id: 12 });
    aguardarQuadros = mockStep;
    aguardarBarraSei = mockStep;
    emTodosQuadros = async () => [];
    espera = async (ms) => mockWait(ms);
  `, context);
  return {
    context, document, waits,
    run: () => vm.runInContext('incluirBlocoInternoSei("350007/024399/2026", "1444034")', context),
    check: () => closureCheck('1444034'),
    fail: () => { failClosure = true; },
  };
}

test('two internal-block inclusions proceed without fixed sleeps after confirmation', async () => {
  const harness = internalBlockHarness();
  for (let index = 0; index < 2; index++) {
    const result = await harness.run();
    assert.equal(result.processo, '350007/024399/2026');
    assert.equal(result.bloco, '1444034');
  }
  assert.deepEqual(harness.waits, []);
});

test('retained hidden block rows do not delay closure but visible rows still block it', async () => {
  const harness = internalBlockHarness();
  await harness.run();
  let visible = false;
  const row = {
    getClientRects: () => visible ? [{}] : [],
    querySelector: () => ({}),
    querySelectorAll: () => [{ textContent: '1444034' }],
  };
  harness.document.querySelectorAll = (selector) => selector === 'tr' ? [row] : [];
  assert.equal(harness.check().ok, true);
  visible = true;
  assert.equal(harness.check(), null);
});

test('a visible block-selection dialog blocks closure; a hidden one does not', async () => {
  const harness = internalBlockHarness();
  await harness.run();
  let visible = true;
  const frame = {
    getClientRects: () => visible ? [{}] : [],
    getAttribute: () => '/sei/controlador.php?acao=rel_bloco_protocolo_cadastrar',
    contentDocument: { querySelectorAll: () => [] },
  };
  harness.document.querySelectorAll = (selector) => selector === 'iframe, frame' ? [frame] : [];
  assert.equal(harness.check(), null);
  visible = false;
  assert.equal(harness.check().ok, true);
});

test('a retained visible transparent backdrop does not hold the next search', async () => {
  const harness = internalBlockHarness();
  await harness.run();
  const fundo = { getClientRects: () => [{}] };
  harness.document.querySelectorAll = (selector) => selector.includes('infraFundoTransparente') || selector.includes('divInfraModal') ? [fundo] : [];
  assert.equal(harness.check().ok, true);
});

test('unconfirmed closure stays an error rather than marking the process included', async () => {
  const harness = internalBlockHarness();
  harness.fail();
  await assert.rejects(harness.run(), /Janela ainda aberta/);
});

test('ordinary navigating frames do not hold closure; an unreadable selection dialog does', async () => {
  const harness = internalBlockHarness();
  await harness.run();
  let src = '/sei/controlador.php?acao=procedimento_visualizar';
  const frame = {
    getClientRects: () => [{}],
    getAttribute: () => src,
    contentDocument: null,
  };
  harness.document.querySelectorAll = (selector) => selector === 'iframe, frame' ? [frame] : [];
  assert.equal(harness.check().ok, true);
  src = '/sei/controlador.php?acao=rel_bloco_protocolo_cadastrar';
  assert.equal(harness.check(), null);
});

test('closure returns captured SEI alert without a second all-frame scan', async () => {
  const harness = internalBlockHarness();
  await harness.run();
  vm.runInContext('window.__alertaSei = "Erro ao incluir"', harness.context);
  assert.equal(harness.check().msg, 'Erro ao incluir');
});

test('fixed-bar probes run only in frame 0 and do not wait for unrelated frames', async () => {
  const targets = [];
  const context = vm.createContext({
    chrome: {
      runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } },
      scripting: { executeScript: async ({ target }) => {
        targets.push(target);
        return [{ frameId: 0, result: { ok: true } }];
      } },
    },
    URL, setTimeout, clearTimeout,
  });
  vm.runInContext(source('background.js'), context);
  for (let index = 0; index < 2; index++) {
    const result = await vm.runInContext('aguardarBarraSei(12, () => ({ ok: true }), [], 1000, () => {}, "timeout")', context);
    assert.equal(result.ok, true);
  }
  assert.equal(targets.length, 2);
  for (const target of targets) {
    assert.deepEqual(Array.from(target.frameIds), [0]);
    assert.equal(target.allFrames, undefined);
  }
});
test("after block OK, quick search never jumps straight to the heavy home reload", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "background.js"), "utf8");
  const fn = src.slice(src.indexOf("async function incluirBlocoInternoSei"), src.indexOf("async function temListaBloco"));
  const back = fn.indexOf("chrome.tabs.goBack(tabId)");
  const reload = fn.indexOf("acao=procedimento_controlar`");
  assert.ok(back > 0 && reload > back, "history back must be tried before reloading procedimento_controlar");
  assert.match(fn, /tentativa === 0 \? 3000/);
  assert.match(fn, /rel_bloco_protocolo_listar\|procedimento_controlar/);
});

test('with a captured quick-search form, the next search is sent directly without waiting for the field', async () => {
  const harness = internalBlockHarness();
  const labels = [];
  vm.runInContext(`
    pesquisaRapidaSei = { action: 'https://sei.rj.gov.br/sei/controlador.php?acao=protocolo_pesquisa_rapida&infra_hash=abc', metodo: 'post', nome: 'txtPesquisaRapida' };
    aguardarBarraSei = async (tab, func, args, ms, log, label) => { mockLabel(label, func.name); return { ok: true, descricao: '1444034' }; };
  `, harness.context);
  harness.context.mockLabel = (label, name) => labels.push([label, name]);
  const result = await harness.run();
  assert.equal(result.bloco, '1444034');
  assert.equal(labels[0][1], 'pesquisaDiretaSei');
  assert.ok(!labels.some(([label]) => /campo Pesquisar/.test(label)));
});

test('direct quick search posts the process number to the captured SEI form', () => {
  const created = [];
  let submitted = null;
  const document = {
    body: { appendChild: (el) => created.push(el) },
    createElement: (tag) => ({ tag, style: {}, children: [], appendChild(c) { this.children.push(c); } }),
  };
  const window = {}; window.top = window;
  const context = vm.createContext({
    chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } },
    URL, setTimeout, clearTimeout, window, document,
    HTMLFormElement: { prototype: { submit() { submitted = this; } } },
  });
  vm.runInContext(source('background.js'), context);
  const r = vm.runInContext(`pesquisaDiretaSei('350007/024399/2026', { action: 'https://sei.rj.gov.br/sei/controlador.php?acao=protocolo_pesquisa_rapida&infra_hash=abc', metodo: 'post', nome: 'txtPesquisaRapida' })`, context);
  assert.equal(r.via, 'direta');
  assert.equal(submitted, created[0]);
  assert.equal(submitted.method, 'post');
  assert.match(submitted.action, /protocolo_pesquisa_rapida/);
  assert.equal(submitted.children[0].name, 'txtPesquisaRapida');
  assert.equal(submitted.children[0].value, '350007/024399/2026');
});
