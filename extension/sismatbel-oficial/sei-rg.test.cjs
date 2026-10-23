const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/sei.js`, 'utf8');

// Extrai o corpo de rgDoProcesso e o testa com uma árvore de documentos simulada.
function rgDe(docs) {
  const elementos = docs.map((doc) => ({
    innerText: doc.texto,
    textContent: doc.conteudo,
    getAttribute: (nome) => nome === 'alt' ? doc.alt || null : (nome === 'title' || nome === 'aria-label' ? doc.titulo || null : null),
  }));
  const context = vm.createContext({
    document: { querySelectorAll: () => elementos },
  });
  const corpo = source.match(/function rgDoProcesso\([^\n]*\) \{[\s\S]*?\n  \}/)[0];
  vm.runInContext(`
    const limpo = (v) => String(v ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/\\s+/g, " ").trim();
    const docsTodos = () => [document];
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

test('RG 113301 vem do tooltip do PDF mesmo com texto truncado', () => {
  assert.equal(rgDe([{ texto: 'Anexo S/N 113...', titulo: 'Anexo S/N 113.301 (143837405)' }]), '113301');
});
test('RG de seis dígitos vem também do alt do ícone do PDF', () => {
  assert.equal(rgDe([{ alt: 'Anexo S/N 113.301 (143837405)' }]), '113301');
});
test('leitor de geração encontra Anexo em outro frame, não o prefixo do processo', () => {
  const mainSource = readFileSync(`${__dirname}/sei-main.js`, 'utf8');
  const corpo = mainSource.match(/function rg\([^\n]*\) \{[\s\S]*?\n  \}/)[0];
  const doc = (texto, titulo) => ({ querySelectorAll: () => [{ innerText: texto, getAttribute: (n) => n === 'title' ? titulo : null }] });
  const context = vm.createContext({ documentos: [doc('SEI-350007/026758/2026'), doc('', 'Anexo S/N 113.301 (143837405)')] });
  vm.runInContext(`const limpo = v => String(v ?? '').trim(); const docs = () => documentos; ${corpo}`, context);
  assert.equal(vm.runInContext('rg()', context), '113301');
});
