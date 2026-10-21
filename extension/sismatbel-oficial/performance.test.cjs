const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = (name) => readFileSync(join(__dirname, name), 'utf8');

test('SEI stays unloaded during idle browsing', () => {
  const manifest = JSON.parse(source('manifest.json'));
  assert.equal(manifest.version, '3.4.3');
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