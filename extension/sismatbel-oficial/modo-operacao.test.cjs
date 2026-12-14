const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/background.js`, 'utf8');
const externoInicio = source.indexOf('chrome.runtime.onMessageExternal.addListener');
const externoFim = source.indexOf('\n// Abre a tela do Termo', externoInicio);
const modoInicio = source.indexOf('const PLATAFORMA =');
const modoFim = source.indexOf('\nchrome.runtime.onMessage.addListener', source.indexOf('return true;', modoInicio));

function ambiente() {
  let listener;
  const valores = {};
  const avisos = [];
  const context = vm.createContext({
    URL, URLSearchParams, OFFICIAL: 'sismatbel.pmerj.rj.gov.br',
    chrome: {
      runtime: {
        lastError: null,
        getManifest: () => ({ version: '3.10.21' }),
        onMessageExternal: { addListener: fn => { listener = fn; } },
        onMessage: { addListener() {} },
      },
      storage: { local: {
        get: async key => ({ [key]: valores[key] }),
        set: async novos => Object.assign(valores, novos),
      } },
      tabs: {
        query: async () => [
          { id: 10, url: 'http://sismatbel.pmerj.rj.gov.br/sismatbel/home.php' },
          { id: 11, url: 'https://exemplo.invalid/' },
        ],
        sendMessage: (tabId, message) => avisos.push({ tabId, message }),
      },
    },
  });
  vm.runInContext(source.slice(externoInicio, externoFim) + '\n' + source.slice(modoInicio, modoFim), context);
  return {
    valores,
    avisos,
    enviar: message => new Promise(resolve => {
      assert.equal(listener(message, {}, resolve), true);
    }),
  };
}

test('Painel salva Acautelamento Individual na extensão e atualiza somente abas SisMatBel', async () => {
  const env = ambiente();
  const resposta = await env.enviar({ type: 'SISMATBEL_MODO_SET', modo: 'individual' });
  assert.equal(resposta.ok, true);
  assert.equal(resposta.modo, 'individual');
  assert.equal(resposta.version, '3.10.21');
  assert.equal(env.valores.modoOperacao, 'individual');
  assert.equal(env.avisos.length, 1);
  assert.equal(env.avisos[0].tabId, 10);
  assert.equal(env.avisos[0].message.type, 'SCAUTELA_MODO_ATUALIZADO');
  assert.equal(env.avisos[0].message.modo, 'individual');
  const consulta = await env.enviar({ type: 'SISMATBEL_MODO_GET' });
  assert.equal(consulta.modo, 'individual');
});

test('Troca de Munição pode ser reativada e permanece gravada para a próxima consulta', async () => {
  const env = ambiente();
  await env.enviar({ type: 'SISMATBEL_MODO_SET', modo: 'individual' });
  await env.enviar({ type: 'SISMATBEL_MODO_SET', modo: 'troca' });
  assert.equal(env.valores.modoOperacao, 'troca');
  assert.equal((await env.enviar({ type: 'SISMATBEL_MODO_GET' })).modo, 'troca');
});

test('modo desconhecido é recusado e não apaga a escolha anterior', async () => {
  const env = ambiente();
  await env.enviar({ type: 'SISMATBEL_MODO_SET', modo: 'individual' });
  const resposta = await env.enviar({ type: 'SISMATBEL_MODO_SET', modo: 'outro' });
  assert.equal(resposta.ok, false);
  assert.match(resposta.error, /inválido/);
  assert.equal(env.valores.modoOperacao, 'individual');
});
