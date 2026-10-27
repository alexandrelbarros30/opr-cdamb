const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/background.js`, 'utf8');

// Extrai o trecho que localiza o botão de carteirinha dentro do script injetado.
const trecho = source.match(/const norm = \(s\) =>[\s\S]*?(?=\n {8}if \(alvo\) \{)/)[0];

function no({ texto = '', onclick = '', href = '', dataUrl = '', visivel = true, filhos = [], id = '' }) {
  const node = {
    __id: id,
    value: '',
    innerText: texto,
    textContent: texto,
    title: '',
    'aria-label': '',
    getAttribute: (nome) =>
      nome === 'onclick' ? (onclick || null) : nome === 'href' ? (href || null) : nome === 'data-url' ? (dataUrl || null) : null,
    getBoundingClientRect: () => (visivel ? { width: 120, height: 30 } : { width: 0, height: 0 }),
    scrollIntoView() {},
    click() {},
    parentElement: null,
    querySelectorAll() {
      const out = [];
      const walk = (n) => { for (const c of n.__filhos || []) { out.push(c); walk(c); } };
      walk(node);
      return out;
    },
    __filhos: filhos,
  };
  for (const filho of filhos) filho.parentElement = node;
  return node;
}

// Devolve o __id do botão que a extensão escolheria (ou null).
function alvoEscolhido(clicaveis) {
  const context = vm.createContext({ document: { querySelectorAll: () => clicaveis } });
  return vm.runInContext(`${trecho}\nalvo ? alvo.__id : null`, context);
}

test('encontra o botão grafado "Imprimir Carterinha" como no SisMatBel', () => {
  const botao = no({ id: 'cart', texto: 'Imprimir Carterinha' });
  const cert = no({ id: 'cert', texto: 'Imprimir Certificado' });
  assert.equal(alvoEscolhido([cert, botao]), 'cart');
});

test('ainda encontra a grafia completa "Imprimir Carteirinha"', () => {
  const botao = no({ id: 'cart', texto: 'Imprimir Carteirinha' });
  assert.equal(alvoEscolhido([botao]), 'cart');
});

test('aceita a ação escondida no onclick quando o rótulo é só ícone', () => {
  const botao = no({ id: 'cart', texto: '', onclick: "window.open('carterinha.php?rg=83502')" });
  assert.equal(alvoEscolhido([botao]), 'cart');
});

test('usa o botão ao lado de Imprimir Certificado quando não há rótulo legível', () => {
  const vizinho = no({ id: 'cart', texto: '', href: 'cartao_impressao.php' });
  const cert = no({ id: 'cert', texto: 'Imprimir Certificado' });
  const bloco = no({ id: 'bloco', filhos: [cert, vizinho] });
  assert.equal(alvoEscolhido([cert, vizinho, bloco]), 'cart');
});

test('prefere o botão visível e nunca escolhe Imprimir Certificado', () => {
  const escondido = no({ id: 'cart-off', texto: 'Imprimir Carterinha', visivel: false });
  const visivel = no({ id: 'cart-on', texto: 'Imprimir Carterinha' });
  const cert = no({ id: 'cert', texto: 'Imprimir Certificado' });
  assert.equal(alvoEscolhido([cert, escondido, visivel]), 'cart-on');
});

test('desiste quando só existe Imprimir Certificado', () => {
  const cert = no({ id: 'cert', texto: 'Imprimir Certificado' });
  assert.equal(alvoEscolhido([cert]), null);
});
