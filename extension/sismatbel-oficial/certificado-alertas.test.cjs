const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/certificado-alertas.js`, 'utf8');

test('Processo já está aberto recebe OK automático e outros alertas continuam nativos', () => {
  const nativos = [];
  const window = {
    alert: (mensagem) => { nativos.push(mensagem); return 'nativo'; },
  };
  window.top = window;
  const context = vm.createContext({ window });
  vm.runInContext(source, context);

  assert.equal(window.alert('Processo já está aberto na unidade atual.'), undefined);
  assert.equal(window.__certSeiUltimoAlerta, 'Processo já está aberto na unidade atual.');
  assert.deepEqual(nativos, []);

  assert.equal(window.alert('Outra mensagem importante'), 'nativo');
  assert.deepEqual(nativos, ['Outra mensagem importante']);
});

test('o aviso é reconhecido com acentos e espaços diferentes, sem bloquear o fluxo', () => {
  const window = { alert: () => { throw new Error('o alerta nativo bloquearia'); } };
  window.top = window;
  vm.runInContext(source, vm.createContext({ window }));
  assert.doesNotThrow(() => window.alert('  Processo   já está aberto na unidade atual.  '));
  assert.equal(window.__certSeiAlertaAbertoInstalado, true);
});
