const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = (name) => readFileSync(join(__dirname, name), 'utf8');

test('SEI stays unloaded during idle browsing', () => {
  const manifest = JSON.parse(source('manifest.json'));
  assert.equal(manifest.version, '3.5.6');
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
test('a missing process confirmation does not repeat search or reload the list', async () => {
  const harness = internalBlockHarness();
  let searches = 0;
  let updates = 0;
  harness.context.chrome.tabs = { update: async () => { updates++; } };
  harness.context.countSearch = () => { searches++; };
  vm.runInContext(`
    aguardarBarraSei = async () => { countSearch(); return { ok: true, via: 'lupa' }; };
    aguardarAbaDoProcesso = async () => { throw new Error('pesquisa sem resposta'); };
  `, harness.context);
  await assert.rejects(harness.run(), /pesquisa sem resposta/);
  assert.equal(searches, 1);
  assert.equal(updates, 0);
});

test('next search types into the block page field and clicks Pesquisa Rapida; captured form is only a fallback', async () => {
  const harness = internalBlockHarness();
  const labels = [];
  harness.context.mockLabel = (label, name) => labels.push([label, name]);
  vm.runInContext(`
    pesquisaRapidaSei = { action: 'https://sei.rj.gov.br/sei/controlador.php?acao=protocolo_pesquisa_rapida&infra_hash=abc', metodo: 'post', nome: 'txtPesquisaRapida' };
    aguardarBarraSei = async (tab, func, args, ms, log, label) => { mockLabel(label, func.name); return { ok: true, via: 'lupa', descricao: '1444034' }; };
  `, harness.context);
  const result = await harness.run();
  assert.equal(result.bloco, '1444034');
  assert.equal(labels[0][1], 'pesquisar');
  assert.ok(!labels.some(([, name]) => name === 'pesquisaDiretaSei'));
});

test('block page field: types the SEI number and clicks the Pesquisa Rapida button', () => {
  let clicked = false;
  const lupa = { click() { clicked = true; }, closest: () => null };
  const form = { querySelector: (s) => s.includes('PesquisaRapida') ? lupa : null, getAttribute: () => 'controlador.php?acao=protocolo_pesquisa_rapida' };
  const campo = { value: '', form, focus() {}, dispatchEvent() {}, getClientRects: () => [{}], ownerDocument: null, closest: () => form };
  const document = { readyState: 'complete', baseURI: 'https://sei.rj.gov.br/sei/', querySelectorAll: (s) => s === 'iframe, frame' ? [] : (s === '#txtPesquisaRapida' ? [campo] : []), querySelector: () => null };
  campo.ownerDocument = document;
  const window = {}; window.top = window;
  const context = vm.createContext({ chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } }, URL, setTimeout, clearTimeout, window, document, Event: class { constructor(t) { this.type = t; } } });
  const src = source('background.js');
  const start = src.indexOf('const pesquisar = (n) =>');
  const end = src.indexOf('// Executa só no quadro principal', start);
  const r = vm.runInContext(src.slice(start, end) + '; pesquisar("350007/024399/2026")', context);
  assert.equal(r.via, 'lupa');
  assert.equal(clicked, true);
  assert.equal(campo.value, '350007/024399/2026');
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

test('included process link is opened and retained as the next quick-search origin', async () => {
  const probes = [];
  const removed = [];
  const activated = [];
  let tabs = [{ id: 12, url: 'https://sei.rj.gov.br/sei/controlador.php?acao=rel_bloco_protocolo_listar' }];
  const window = {}; window.top = window;
  const context = vm.createContext({
    chrome: {
      runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } },
      tabs: {
        query: async () => tabs,
        get: async (id) => tabs.find((t) => t.id === id),
        remove: async (id) => { removed.push(id); tabs = tabs.filter((t) => t.id !== id); },
        update: async (id, props) => { if (props.active) activated.push(id); },
      },
    },
    URL, setTimeout, clearTimeout, window, document: { querySelectorAll: () => [] },
  });
  vm.runInContext(source('background.js'), context);
  context.onProbe = (tabId, label) => {
    probes.push([tabId, label]);
    if (label === 'pesquisa') { tabs = [...tabs, { id: 99, url: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar' }]; return { ok: true, via: 'lupa' }; }
    if (label === '' && tabId === 12) throw new Error('bloco tab never shows the process');
    return { ok: true, descricao: '1444034' };
  };
  vm.runInContext(`
    aguardarQuadros = async (tab, func, args, ms, log, label) => onProbe(tab, 'quadro');
    aguardarBarraSei = async (tab, func, args, ms, log, label) => onProbe(tab, label.includes('Pesquisar') ? 'pesquisa' : label);
  `, context);
  const started = Date.now();
  const result = await vm.runInContext('incluirBlocoInternoSei("350007/024399/2026", "1444034")', context);
  assert.ok(Date.now() - started < 1000);
  assert.equal(result.bloco, '1444034');
  assert.ok(probes.filter(([, l]) => l === 'quadro').every(([id]) => id === 99));
  assert.deepEqual(removed, []);
  assert.deepEqual(activated, [99]);
  assert.ok(probes.some(([id, label]) => id === 99 && label.includes('link do SEI')));
  const next = await vm.runInContext('incluirBlocoInternoSei("350007/018333/2026", "1444034")', context);
  assert.equal(next.processo, '350007/018333/2026');
  assert.equal(probes.filter(([, l]) => l === 'pesquisa')[1][0], 99);
});

test('post-inclusion click uses only the exact visible SEI row and preserves its real link', () => {
  const clicks = [];
  const link = (text, href, visible = true) => ({ textContent: text, getAttribute: () => href, getClientRects: () => visible ? [{}] : [], click: () => clicks.push(href) });
  const links = [
    link('SEI-350007/018333/2026', '/sei/wrong'),
    link('SEI-350007/024399/2026', 'https://example.org/other'),
    link('SEI-350007/024399/2026', '/sei/hidden', false),
    link('SEI-350007/024399/2026', '/sei/controlador.php?acao=procedimento_trabalhar&infra_hash=real'),
  ];
  const window = {}; window.top = window;
  const context = vm.createContext({ window, URL, setTimeout, clearTimeout, chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } }, document: { baseURI: 'https://sei.rj.gov.br/sei/', querySelectorAll: (selector) => selector === 'a[href]' ? links : [] } });
  vm.runInContext(source('background.js'), context);
  assert.equal(vm.runInContext('clicarProcessoIncluidoSei("350007/024399/2026")', context).ok, true);
  assert.deepEqual(clicks, ['/sei/controlador.php?acao=procedimento_trabalhar&infra_hash=real']);
  assert.equal(vm.runInContext('clicarProcessoIncluidoSei("350007/999999/2026")', context), null);
});

test('failure to reopen included link stops continuation instead of searching from the list', async () => {
  const harness = internalBlockHarness();
  vm.runInContext(`aguardarBarraSei = async (_tab, func) => {
    if (func.name === 'clicarProcessoIncluidoSei') throw new Error('link ausente');
    return { ok: true };
  };`, harness.context);
  await assert.rejects(harness.run(), /link ausente/);
});

test('a reused process tab responds without waiting for a stalled new tab', async () => {
  const probes = [];
  const context = vm.createContext({
    chrome: {
      runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } },
      tabs: { query: async () => [
        { id: 12, url: 'https://sei.rj.gov.br/sei/bloco' },
        { id: 99, url: 'https://sei.rj.gov.br/sei/processo' },
        { id: 25, url: 'https://sei.rj.gov.br/sei/processo' },
      ] },
    }, URL, setTimeout, clearTimeout,
    probe: async (id) => {
      probes.push(id);
      if (id === 99) return new Promise(() => {});
      if (id === 25) return { ok: true };
      throw new Error('listagem');
    },
  });
  vm.runInContext(source('background.js'), context);
  vm.runInContext('aguardarBarraSei = probe;', context);
  const result = await Promise.race([
    vm.runInContext('aguardarAbaDoProcesso(12, new Set([12, 25]), () => null, [], 12000)', context),
    new Promise((_, reject) => { const t = setTimeout(() => reject(new Error('waiting on stalled tab')), 500); t.unref(); }),
  ]);
  assert.equal(result.tabId, 25);
  assert.deepEqual(probes, [99, 25, 12]);
});

test('visible quick-search field works while unrelated resources still load', () => {
  let clicks = 0;
  const lupa = { closest: () => null, click: () => { clicks++; } };
  const form = { querySelector: () => lupa, getAttribute: () => null };
  const campo = { value: '', form, closest: () => form, focus() {}, dispatchEvent() {}, getClientRects: () => [{}] };
  const document = { readyState: 'loading', querySelectorAll: (s) => s === '#txtPesquisaRapida' ? [campo] : [], querySelector: () => null };
  campo.ownerDocument = document;
  const window = {}; window.top = window;
  const context = vm.createContext({ window, document, Event: class {} });
  const src = source('background.js');
  const start = src.indexOf('const pesquisar = (n) =>');
  const end = src.indexOf('// Executa só no quadro principal', start);
  const result = vm.runInContext(src.slice(start, end) + '; pesquisar("350007/018333/2026")', context);
  assert.equal(result.via, 'lupa');
  assert.equal(campo.value, '350007/018333/2026');
  assert.equal(clicks, 1);
});

test('post-inclusion traverses visible iframe and zero-rectangle frameset, ignoring hidden or unreadable frames', () => {
  const clicks = [];
  const href = '/sei/controlador.php?acao=procedimento_trabalhar&infra_hash=real';
  const link = { textContent: ' SEI – 350007 / 024399 / 2026\u200B ', getAttribute: () => href, getClientRects: () => [{}], click: () => clicks.push(href) };
  const doc = (links = [], frames = []) => ({ baseURI: 'https://sei.rj.gov.br/sei/', querySelectorAll: (s) => s === 'a[href]' ? links : frames });
  const inner = doc([link]);
  const hidden = { tagName: 'FRAME', hidden: true, getClientRects: () => [], contentDocument: inner };
  const unreadable = { tagName: 'IFRAME', getClientRects: () => [{}], get contentDocument() { throw new Error('cross-origin'); } };
  const legacy = { tagName: 'FRAME', getClientRects: () => [], contentDocument: inner };
  const visible = { tagName: 'IFRAME', getClientRects: () => [{}], contentDocument: doc([], [legacy]) };
  const window = {}; window.top = window;
  const context = vm.createContext({ window, URL, setTimeout, clearTimeout, chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } }, document: doc([], [hidden, unreadable, visible]) });
  vm.runInContext(source('background.js'), context);
  assert.equal(vm.runInContext('clicarProcessoIncluidoSei("350007/024399/2026")', context).href, href);
  assert.deepEqual(clicks, [href]);
});

test('process link number must be exact, not another row, a longer number or a document link', () => {
  const clicks = [];
  const link = (text, href) => ({ textContent: text, getAttribute: () => href, getClientRects: () => [{}], click: () => clicks.push(href) });
  const links = [
    link('SEI-1350007/024399/2026', '/sei/wrong-prefix'),
    link('SEI-350007/024399/20260', '/sei/wrong-year'),
    link('SEI-350007/018333/2026', '/sei/?numero=350007%2F024399%2F2026'),
    link('SEI-350007/024399/2026', '/sei/?acao=documento_visualizar'),
    link('Abrir processo', '/sei/?acao=procedimento_trabalhar&numero=350007%2F024399%2F2026'),
  ];
  const window = {}; window.top = window;
  const document = { baseURI: 'https://sei.rj.gov.br/sei/', querySelectorAll: (s) => s === 'a[href]' ? links : [] };
  const context = vm.createContext({ window, document, URL, setTimeout, clearTimeout, chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } } });
  vm.runInContext(source('background.js'), context);
  assert.equal(vm.runInContext('clicarProcessoIncluidoSei("350007/024399/2026")', context).ok, true);
  assert.deepEqual(clicks, ['/sei/?acao=procedimento_trabalhar&numero=350007%2F024399%2F2026']);
});

function blockSubmissionHarness() {
  let clicks = 0;
  let detached = false;
  let shown = true;
  const storage = new Map();
  const radio = { checked: false, click() { this.checked = true; } };
  const row = {
    querySelector: () => radio,
    querySelectorAll: () => [{ textContent: '1444034' }],
    get textContent() { if (detached) throw new Error('dialog destroyed'); return '1444034 CAUTELA ALUNOS DO CFAP OUTUBRO 2026'; },
  };
  const ok = { textContent: 'OK', click() { clicks++; detached = true; shown = false; } };
  const window = { alert() {}, sessionStorage: { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) } };
  window.top = window;
  const document = { querySelectorAll: (s) => !shown ? [] : s === 'tr' ? [row] : s.startsWith('button') ? [ok] : [] };
  const context = vm.createContext({ window, document, URL, setTimeout: () => {}, clearTimeout,
    chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } },
  });
  vm.runInContext(source('background.js'), context);
  return { context, ok, clicks: () => clicks, hide: () => { shown = false; }, run: (attempt = 'one') => vm.runInContext(`selecionarBlocoInternoSei('1444034', '350007/024399/2026', '${attempt}')`, context) };
}

test('block row is selected and OK clicked inside the dialog frame itself', () => {
  const h = blockSubmissionHarness();
  const r = h.run();
  assert.equal(r.ok, true);
  assert.equal(r.enviado, true);
  assert.equal(r.alvo, '1444034');
  assert.equal(r.numero, '350007/024399/2026');
  assert.equal(h.clicks(), 1);
});

test('lost OK response is recovered from the receipt without clicking twice or confirming a new attempt', () => {
  const h = blockSubmissionHarness();
  h.run();
  vm.runInContext('delete window.__envioBlocoInterno', h.context);
  assert.equal(vm.runInContext(`lerReciboBlocoInternoSei('1444034', '350007/024399/2026', 'one')`, h.context).enviado, true);
  assert.equal(h.run().enviado, true);
  assert.equal(h.clicks(), 1);
  assert.equal(h.run('two'), null);
  assert.equal(vm.runInContext(`lerReciboBlocoInternoSei('1444034', '350007/024399/2026', 'two')`, h.context), null);
});

test('missing dialog never creates a submission receipt', () => {
  const h = blockSubmissionHarness();
  h.hide();
  assert.equal(h.run(), null);
  assert.equal(h.clicks(), 0);
  assert.equal(vm.runInContext('window.__envioBlocoInterno', h.context), undefined);
});

test('failed OK click clears the receipt instead of reporting submitted', () => {
  const h = blockSubmissionHarness();
  h.ok.click = () => { throw new Error('clique falhou'); };
  assert.throws(() => h.run(), /clique falhou/);
  assert.equal(vm.runInContext('window.__envioBlocoInterno', h.context), null);
});

test('block selection probes all frames (dialog lives in a child frame) and stops at the first OK', async () => {
  const calls = [];
  let clicked = 0;
  const chrome = {
    runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } },
    scripting: { executeScript: async ({ target, func }) => {
      calls.push(target.allFrames ? 'all' : 'top');
      if (func.name === 'lerReciboBlocoInternoSei') return [{ frameId: 0, result: null }];
      clicked++;
      return [{ frameId: 0, result: null }, { frameId: 5, result: { ok: true, enviado: true, descricao: '1444034 CAUTELA' } }];
    } },
  };
  const context = vm.createContext({ chrome, URL, setTimeout, clearTimeout });
  vm.runInContext(source('background.js'), context);
  const r = await vm.runInContext(`enviarOkBlocoInterno(1, '1444034', '350007/024399/2026', 5000)`, context);
  assert.equal(r.ok, true);
  assert.equal(clicked, 1);
  assert.deepEqual(calls, ['top', 'all']);
});
