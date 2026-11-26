const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/background.js`, 'utf8');
const trecho = source.slice(source.indexOf('async function salvarNoScautela'), source.indexOf('\nchrome.runtime.onMessage.addListener', source.indexOf('async function salvarNoScautela')));

function ambiente({ tabs = [{ id: 7, url: 'http://10.0.70.98:5000/cautela-individual' }], status = 200, texto = '{"success":true}', vazio = false, url = 'http://10.0.70.98:5000/salvar_guia_individual' } = {}) {
  const calls = [];
  const context = vm.createContext({
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    location: { origin: 'http://10.0.70.98:5000', pathname: '/cautela-individual' },
    document: { forms: [{ action: url, querySelectorAll: () => [{ name: 'csrf_token', value: 'test-token' }] }], querySelector: () => null },
    fetch: async (path, options) => { calls.push({ path, options }); return { ok: status === 200, status, url, text: async () => texto }; },
    chrome: { tabs: { query: async () => tabs }, scripting: { executeScript: async (options) => {
      assert.equal(options.world, 'MAIN');
      assert.deepEqual(Array.from(options.target.frameIds), [0]);
      assert.equal(options.target.tabId, 7);
      return vazio ? [] : [{ result: await options.func(...options.args) }];
    } } },
  });
  vm.runInContext(trecho, context);
  return { calls, salvar: () => context.salvarNoScautela({ rg_recebido: '65202', cautela_num: '10/2026' }) };
}

test('envia na aba da guia com sessão e token CSRF preservados', async () => {
  const { calls, salvar } = ambiente();
  assert.equal((await salvar()).ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/salvar_guia_individual');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.body.get('rg_recebido'), '65202');
  assert.equal(calls[0].options.body.get('csrf_token'), 'test-token');
  assert.equal(calls[0].options.headers['X-CSRFToken'], 'test-token');
});
test('sem aba da guia não grava e informa como abrir', async () => {
  const { calls, salvar } = ambiente({ tabs: [] });
  assert.match((await salvar()).error, /Abra a Guia/);
  assert.equal(calls.length, 0);
});
test('aba de outra origem não recebe dados', async () => {
  const { calls, salvar } = ambiente({ tabs: [{ id: 7, url: 'http://outro/cautela-individual' }] });
  assert.equal((await salvar()).ok, false);
  assert.equal(calls.length, 0);
});
test('403 continua como erro, sem repetir ou contornar proteção', async () => {
  const { calls, salvar } = ambiente({ status: 403, texto: 'Forbidden' });
  assert.match((await salvar()).error, /403/);
  assert.equal(calls.length, 1);
});
test('retorno ao login não é sucesso', async () => {
  assert.match((await ambiente({ url: 'http://10.0.70.98:5000/login' }).salvar()).error, /expirada/);
});
test('recusa JSON após mais de 400 caracteres não é truncada', async () => {
  assert.equal((await ambiente({ texto: JSON.stringify({ padding: 'x'.repeat(500), success: false, error: 'Recusado' }) }).salvar()).ok, false);
});
test('ausência de resposta da aba nunca confirma gravação', async () => {
  assert.equal((await ambiente({ vazio: true }).salvar()).ok, false);
});
test('resposta HTTP vazia nunca confirma gravação', async () => {
  assert.equal((await ambiente({ texto: '' }).salvar()).ok, false);
});