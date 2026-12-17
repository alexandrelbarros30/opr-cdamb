const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const certSource = readFileSync(`${__dirname}/certificado-sei.js`, 'utf8');
const despSource = readFileSync(`${__dirname}/despacho-anexo-sei.js`, 'utf8');

test('despacho-anexo-sei.js coexiste com certificado-sei.js no service worker sem colisão de símbolos', () => {
  const sandbox = {
    chrome: { tabs: {}, scripting: {} },
    URL,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(certSource, sandbox);
  vm.runInContext(despSource, sandbox);
  assert.equal(typeof sandbox.anexarCertificadoSei, 'function');
  assert.equal(typeof sandbox.despachoComAnexoSei, 'function');
});

test('despachoComAnexoSei valida RG, autorização e PDF antes de abrir o SEI', async () => {
  const sandbox = {
    chrome: { tabs: { query: async () => [] }, scripting: {} },
    URL,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(despSource, sandbox);
  await assert.rejects(() => sandbox.despachoComAnexoSei({ rg: '123', autorizacao: '1674342', base64: 'AA==' }), /RG do certificado inválido/);
  await assert.rejects(() => sandbox.despachoComAnexoSei({ rg: '69610', autorizacao: '12', base64: 'AA==' }), /Autorização inválida/);
  await assert.rejects(() => sandbox.despachoComAnexoSei({ rg: '69610', autorizacao: '1674342', base64: '' }), /está vazio/);
});