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

test('Despacho com anexo não conclui o processo nem fecha a guia do SEI', () => {
  assert.doesNotMatch(despSource, /procedimento_concluir|Somente concluir|tabs\.remove/);
  assert.match(despSource, /DESP_ANEXO_SEI_MODELO = "139255239"/);
});

test('Despacho com anexo: após o Anexo existente, não duplica Despacho já presente depois dele', async () => {
  const chamadas = [];
  const sandbox = {
    chrome: {
      tabs: {
        query: async () => [{ id: 1, url: 'https://sei.rj.gov.br/sei/', active: true }],
        duplicate: async () => ({ id: 2 }),
        get: async () => ({ status: 'complete' }),
        remove: async () => { chamadas.push('remove'); },
      },
      scripting: {
        unregisterContentScripts: async () => {},
        registerContentScripts: async () => {},
        executeScript: async () => [],
      },
    },
    URL, setTimeout, clearTimeout, Date, Math, console,
  };
  vm.createContext(sandbox);
  vm.runInContext(despSource, sandbox);
  vm.runInContext(`
    despAnexoSeiPesquisar = async () => 'SEI-350013/038446/2026';
    despAnexoSeiAnexoExistente = async () => true;
    despAnexoSeiDespachosNaArvore = async () => ({ total: 3, depoisDoAnexo: true });
    despAnexoSeiAbrirTipos = async () => { throw new Error('não deveria abrir Incluir Documento'); };
  `, sandbox);
  const r = await sandbox.despachoComAnexoSei({ rg: '106137', autorizacao: '1674342', base64: 'AA==' });
  assert.equal(r.jaIncluido, true);
  assert.equal(r.despachoJaExistia, true);
  assert.equal(r.despachoCriado, false);
  assert.deepEqual(chamadas, []);
});
