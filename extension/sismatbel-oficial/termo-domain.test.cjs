const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/background.js`, 'utf8');
const manifest = JSON.parse(readFileSync(`${__dirname}/manifest.json`, 'utf8'));
const start = source.indexOf('const PLATAFORMA =');
const end = source.indexOf('\nchrome.runtime.onMessage.addListener', source.indexOf('return true;', start));
const trecho = source.slice(start, end);

function ambiente(modo) {
  let listener;
  const opened = [];
  const valores = modo ? { modoOperacao: modo } : {};
  const context = vm.createContext({
    URL, URLSearchParams,
    chrome: {
      runtime: { onMessage: { addListener: fn => { listener = fn; } } },
      storage: { local: {
        get: async key => ({ [key]: valores[key] }),
        set: async novos => Object.assign(valores, novos),
      } },
      tabs: { create: async options => { opened.push(options); return { id: 1 }; } },
    },
  });
  vm.runInContext(trecho, context);
  return {
    opened,
    enviar: dados => new Promise(resolve => listener({ type: 'TERMO_MUNICAO', dados }, {}, resolve)),
  };
}

const dados = { nome: 'POLICIAL TESTE', posto: 'SD PM', rg: '81631', lotacao: 'BPCHQ', loteAntigo: 'ANT01', quantidadeAntiga: 48, loteNovo: 'NOV02', quantidadeNova: 50 };

test('Troca de Munição abre o termo no domínio siga01.com.br com os dados preservados', async () => {
  const env = ambiente('troca');
  const response = await env.enviar(dados);
  assert.equal(response.ok, true);
  assert.equal(response.modo, 'troca');
  assert.equal(env.opened.length, 1);
  const url = new URL(env.opened[0].url);
  assert.equal(url.origin, 'https://siga01.com.br');
  assert.equal(url.pathname, '/termo-municao');
  assert.equal(url.searchParams.get('auto'), '1');
  for (const [key, value] of Object.entries(dados)) assert.equal(url.searchParams.get(key), String(value));
});

test('sem modo salvo, mantém o comportamento atual de Troca de Munição', async () => {
  const env = ambiente();
  const response = await env.enviar(dados);
  assert.equal(response.ok, true);
  assert.equal(response.modo, 'troca');
  assert.equal(env.opened.length, 1);
});

test('Acautelamento Individual nunca abre o termo, mesmo sem dados completos', async () => {
  const env = ambiente('individual');
  const response = await env.enviar({});
  assert.equal(response.ok, true);
  assert.equal(response.ignorado, true);
  assert.equal(response.modo, 'individual');
  assert.equal(env.opened.length, 0);
});

test('Troca de Munição sem RG não abre um termo vazio', async () => {
  const env = ambiente('troca');
  const response = await env.enviar({ ...dados, rg: '' });
  assert.equal(response.ok, false);
  assert.match(response.error, /RG/);
  assert.equal(env.opened.length, 0);
});

test('o domínio novo, o www e o endereço antigo podem sincronizar com a extensão', () => {
  const origens = manifest.externally_connectable.matches;
  assert.ok(origens.includes('https://siga01.com.br/*'));
  assert.ok(origens.includes('https://www.siga01.com.br/*'));
  assert.ok(origens.includes('https://*.lovable.app/*'));
});
