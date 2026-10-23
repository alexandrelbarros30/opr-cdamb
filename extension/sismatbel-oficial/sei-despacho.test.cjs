const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/sei.js`, 'utf8');
const body = source.match(/function despachoCdamb\([^\n]*\) \{[\s\S]*?\n  \}/)[0];
function extract(rows) {
  const links = rows.map(([texto, unidade]) => ({
    innerText: texto, getAttribute: () => '',
    nextElementSibling: unidade ? { innerText: unidade, getAttribute: () => '', nextElementSibling: null } : null,
    parentElement: {innerText: `${texto} ${unidade || ''}`},
  }));
  const context = vm.createContext({ documentos: [{querySelectorAll: () => links}] });
  vm.runInContext(`const limpo = v => String(v ?? '').trim(); const docsTodos = () => documentos; ${body}`, context);
  return vm.runInContext('despachoCdamb()', context);
}
test('selects Despacho 144779726 from SEPM/CDAMB, not the CFAP dispatch', () => {
  const result = extract([['Despacho 141503382', 'SEPM/CFAP'], ['Despacho 144779726', 'SEPM/CDAMB']]);
  assert.equal(result.numero, '144779726');
  assert.equal(result.unidade, 'SEPM/CDAMB');
});
test('missing CDAMB unit is not authorization success', () => {
  assert.equal(extract([['Despacho 144779726', 'SEPM/CFAP']]), null);
  assert.equal(extract([['Despacho 144779726', '']]), null);
  assert.equal(extract([['Parecer 144779726', 'SEPM/CDAMB']]), null);
});