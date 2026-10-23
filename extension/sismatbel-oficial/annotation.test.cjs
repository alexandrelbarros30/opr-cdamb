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
test('complete supplied pair skips process opening and still saves and reads back', async () => {
  const context = harness('Autorização 142462951 - RG 112996');
  vm.runInContext(`
    garantirListagemBloco = async () => ({ id: 12 });
    abrirProcessoEmAbaNova = async () => { throw new Error("Não deve abrir processo"); };
    voltarParaListagem = async () => 12;
    abasSei = async () => [{ id: 12 }];
    chrome.tabs = { update: async () => {}, remove: async () => {} };
    perguntarNaAbaSei = async (_tab, msg) => msg.type === "SEI_PROCESSOS"
      ? [{ processos: [{ numero: "350007/024399/2026", anotacao: annotation }] }] : [{ ok: true }];
    salvarAnotacaoDireto = async () => [{ enviado: true }];
    espera = async () => {};
  `, context);
  const result = await vm.runInContext('anotarBlocoSei("SEI-350007/024399/2026", "1444034", {numero:"142462951", rg:"112996"})', context);
  assert.equal(result.texto, 'Autorização 142462951 - RG 112996');
});