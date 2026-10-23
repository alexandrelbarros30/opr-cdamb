const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/sei.js`, 'utf8');

// Extrai o corpo de rgDoProcesso e o testa com uma árvore de documentos simulada.
function rgDe(docs) {
  const elementos = docs.map((doc) => ({
    innerText: doc.texto,
    getAttribute: (nome) => (nome === 'title' || nome === 'aria-label' ? doc.titulo || null : null),
  }));
  const context = vm.createContext({
    document: { querySelectorAll: (sel) => (sel === 'a,span,td' ? elementos : []) },
  });
  const corpo = source.match(/function rgDoProcesso\(\) \{[\s\S]*?\n  \}/)[0];
  vm.runInContext(`
    const limpo = (v) => String(v ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/\\s+/g, " ").trim();
    ${corpo}
  `, context);
  return vm.runInContext('rgDoProcesso()', context);
}

test('RG vem do Requerimento quando presente', () => {
  assert.equal(rgDe([
    { texto: 'Despacho SEPM/CDAMB (142462951)' },
    { texto: 'Requerimento CAUTELA AL CFP 112.996 (142462900)' },
  ]), '112996');
});

test('RG sem ponto também é lido', () => {
  assert.equal(rgDe([{ texto: 'Requerimento CAUTELA AL CFP 111222' }]), '111222');
});

test('RG é buscado em outro documento (PDF) quando o Requerimento não traz o número', () => {
  assert.equal(rgDe([
    { texto: 'Despacho SEPM/CDAMB (142462951)' },
    { texto: 'Requerimento CAUTELA AL CFP' },
    { texto: 'Comprovante 111.933.pdf' },
  ]), '111933');
});

test('número do documento entre parênteses nunca vira RG', () => {
  assert.equal(rgDe([{ texto: 'Requerimento CAUTELA (142462900)' }]), '');
  assert.equal(rgDe([]), '');
});

test('prefixo 350007 do processo nunca vira RG; RG vem do Anexo', () => {
  assert.equal(rgDe([
    { texto: 'SEI-350007/026758/2026' },
    { texto: 'Parecer 1658 (143837305) SEPM/CFAP' },
    { texto: 'Anexo S/N 113.301 (143837405)' },
  ]), '113301');
});
