const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/certificado-sei.js`, 'utf8');
const URL_SEI = 'https://sei.rj.gov.br/sei/controlador.php';

function ambiente({ url = URL_SEI, frames = [], falhas = [], vazio = false } = {}) {
  const chamadas = [];
  const context = vm.createContext({ URL, setTimeout, chrome: {
    tabs: { get: async () => ({ url }) },
    webNavigation: { getAllFrames: async () => frames },
    scripting: { executeScript: async ({ target }) => {
      assert.equal(target.allFrames, undefined);
      assert.equal(target.frameIds.length, 1);
      const id = target.frameIds[0];
      chamadas.push(id);
      if (falhas.includes(id)) throw new Error('Cannot access contents of the page');
      return vazio ? [] : [{ frameId: id, result: { quadro: id } }];
    } },
  } });
  vm.runInContext(source, context);
  return { chamadas, executar: () => vm.runInContext('certSeiExecutar(1, () => true)', context) };
}

test('certificados leem somente SEI da mesma origem, excluindo PDF e sites externos', async () => {
  const a = ambiente({ frames: [
    { frameId: 0, url: URL_SEI }, { frameId: 1, url: `${URL_SEI}?acao=arvore` },
    { frameId: 2, url: 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html' },
    { frameId: 3, url: 'https://externo.example/documento' },
    { frameId: 4, url: 'http://sei.rj.gov.br/sei/controlador.php' },
    { frameId: 5, url: 'https://sei.rj.gov.br.externo.example/' },
  ] });
  const respostas = await a.executar();
  assert.deepEqual(a.chamadas, [0, 1]);
  assert.equal(respostas.length, 2);
});

test('quadro que navega ou perde permissão não descarta a árvore acessível', async () => {
  const a = ambiente({ frames: [{ frameId: 0, url: URL_SEI }, { frameId: 1, url: URL_SEI }], falhas: [1] });
  const respostas = await a.executar();
  assert.equal(respostas.length, 1);
  assert.equal(respostas[0].quadro, 0);
});

test('ausência total de permissão informa o operador, nunca confirma sucesso', async () => {
  await assert.rejects(ambiente({ falhas: [0] }).executar(), /Chrome bloqueou o acesso ao SEI/);
});

test('nenhuma resposta nunca confirma uma etapa', async () => {
  await assert.rejects(ambiente({ vazio: true }).executar(), /Nenhuma etapa foi confirmada/);
});

test('aba fora do SEI não recebe scripts nem os dados do certificado', async () => {
  const a = ambiente({ url: 'https://externo.example/' });
  await assert.rejects(a.executar(), /não está no SEI/);
  assert.deepEqual(a.chamadas, []);
});

test('permissão HTTP/HTTPS permanece restrita ao domínio exato usado pela automação', () => {
  const manifest = JSON.parse(readFileSync(`${__dirname}/manifest.json`, 'utf8'));
  assert.ok(manifest.host_permissions.includes('*://sei.rj.gov.br/*'));
  assert.ok(!manifest.host_permissions.includes('<all_urls>'));
  assert.ok(!manifest.host_permissions.includes('*://*.rj.gov.br/*'));
});