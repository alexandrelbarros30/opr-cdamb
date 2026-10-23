const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/background.js`, 'utf8');

function harness(annotation) {
  const context = vm.createContext({
    chrome: { runtime: { onMessage: { addListener() {} }, onMessageExternal: { addListener() {} } } },
    URL, setTimeout, clearTimeout, annotation,
  });
  vm.runInContext(source.replace('const espera =', 'let espera ='), context);
  vm.runInContext(`
    perguntarNaAbaSei = async () => [{ processos: [{ numero: "350007/024399/2026", anotacao: annotation }] }];
  `, context);
  return context;
}
test('annotation confirmation reads exact authorization and RG from the exact row', async () => {
  const context = harness('Autorização 142462951 - RG 112.996');
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12, "SEI-350007/024399/2026", "142462951", "112996")', context), true);
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12, "SEI-350007/024400/2026", "142462951", "112996")', context), false);
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12, "SEI-350007/024399/2026", "142462950", "112996")', context), false);
});
test('an annotation dialog closing without persistence is not success', async () => {
  const context = harness('Outra observação');
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12, "350007/024399/2026", "142462951", "112996")', context), false);
});
test('annotation verifies CDAMB in the process, closes it before saving, and does not require RG', async () => {
  const context = harness('Autorização 144779726');
  vm.runInContext(`
    garantirListagemBloco = async () => ({ id: 12 });
    abrirProcessoEmAbaNova = async () => ({tabOrigemId:12, tabProcessoId:13});
    let closed = false;
    perguntarAoSei = async (_msg) => {
      if (_msg.type !== 'SEI_DESPACHO_CDAMB') throw new Error('Só deve buscar Despacho CDAMB');
      return [{numero:'144779726',unidade:'SEPM/CDAMB'}];
    };
    voltarParaListagem = async () => 12;
    abasSei = async () => [{ id: 12 }];
    chrome.tabs = { update: async () => {}, remove: async () => { closed = true; } };
    perguntarNaAbaSei = async (_tab, msg) => msg.type === "SEI_PROCESSOS"
      ? [{ processos: [{ numero: "350007/024399/2026", anotacao: annotation }] }] : [{ ok: true }];
    salvarAnotacaoDireto = async () => { if (!closed) throw new Error('Fechar processo antes de salvar'); return [{ enviado: true }]; };
    espera = async () => {};
  `, context);
  const result = await vm.runInContext('anotarBlocoSei("SEI-350007/024399/2026", "1444034", {numero:"142462951", rg:"112996"})', context);
  assert.equal(result.texto, 'Autorização 144779726');
  assert.equal(result.rg, '');
});

test('authorization-only confirmation is exact and never accepts another authorization or row', async () => {
  const context = harness('Autorização 144779726');
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12,"350007/024399/2026","144779726","")', context), true);
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12,"350007/024399/2026","14477972","")', context), false);
  assert.equal(await vm.runInContext('confirmarAnotacaoBloco(12,"350007/024400/2026","144779726","")', context), false);
});

test('clearing writes empty text, saves once, and confirms the exact row', async () => {
  const context = harness('Observação antiga\nAutorização 142462951 - RG 112996');
  vm.runInContext(`
    let saves = 0;
    const campo = { id: 'txaDescricao', value: annotation, offsetParent: {}, focus() {}, dispatchEvent() {} };
    const salvar = { innerText: 'Salvar', offsetParent: {}, getAttribute() {}, click() { saves++; annotation = campo.value; } };
    document = { querySelectorAll: (sel) => sel === 'textarea' ? [campo] : [salvar] };
    window = {}; window.top = window;
    Event = class {};
    chrome.scripting = { executeScript: async ({func, args}) => [{ result: func(...args) }] };
    perguntarNaAbaSei = async () => [{ processos: [{numero: '350007/024399/2026', anotacao: annotation, anotacaoLida: true}] }];
  `, context);
  await vm.runInContext('salvarAnotacaoDireto(12, "", true)', context);
  assert.equal(vm.runInContext('annotation', context), '');
  assert.equal(vm.runInContext('saves', context), 1);
  assert.equal(await vm.runInContext('confirmarAnotacaoVazia(12, "SEI-350007/024399/2026")', context), true);
  assert.equal(await vm.runInContext('confirmarAnotacaoVazia(12, "350007/024400/2026")', context), false);
});

test('missing annotation column, missing row, and lost response never confirm cleanup', async () => {
  const context = harness('');
  for (const response of ['[{processos:[{numero:"350007/024399/2026", anotacao:""}]}]', '[]', '[{processos:[]}]']) {
    vm.runInContext(`perguntarNaAbaSei = async () => ${response}`, context);
    assert.equal(await vm.runInContext('confirmarAnotacaoVazia(12, "350007/024399/2026")', context), false);
  }
});