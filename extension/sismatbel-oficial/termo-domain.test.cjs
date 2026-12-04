const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

test('Imprimir Carteirinha abre o termo no domínio opr-cdamb com os dados preservados', async () => {
  const source = readFileSync(`${__dirname}/background.js`, 'utf8');
  const start = source.indexOf('const PLATAFORMA =');
  const end = source.indexOf('\nchrome.runtime.onMessage.addListener', source.indexOf('return true;', start));
  let listener;
  let opened;
  const context = vm.createContext({
    URLSearchParams,
    chrome: {
      runtime: { onMessage: { addListener: fn => { listener = fn; } } },
      tabs: { create: async options => { opened = options; return { id: 1 }; } },
    },
  });
  vm.runInContext(source.slice(start, end), context);
  const dados = { nome: 'POLICIAL TESTE', posto: 'SD PM', rg: '81631', lotacao: 'BPCHQ', loteAntigo: 'ANT01', quantidadeAntiga: 48, loteNovo: 'NOV02', quantidadeNova: 50 };
  const response = await new Promise(resolve => listener({ type: 'TERMO_MUNICAO', dados }, {}, resolve));
  assert.equal(response.ok, true);
  const url = new URL(opened.url);
  assert.equal(url.origin, 'https://opr-cdamb.lovable.app');
  assert.equal(url.pathname, '/termo-municao');
  assert.equal(url.searchParams.get('auto'), '1');
  for (const [key, value] of Object.entries(dados)) assert.equal(url.searchParams.get(key), String(value));
});