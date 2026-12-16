const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/certificado-sei.js`, 'utf8');
const ANTIGO = 'SEI-350006/013787/2026';
const NOVO = 'SEI-35/063/001223/2019';

// Simula a aba duplicada do SEI: quadro principal + árvore do processo.
function ambiente(depoisDaPesquisa) {
  const tela = (href, texto, quadros = []) => ({ window: {}, href, texto, quadros });
  let atual = tela('https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar&id_procedimento=1', 'Pesquisar', [
    { href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_visualizar&acao_origem=procedimento_trabalhar', texto: ANTIGO },
  ]);
  let leiturasAteTrocar = -1;
  const context = vm.createContext({ URL, Date, Math, setTimeout, Promise, String, RegExp, Event: class {}, KeyboardEvent: class {} });
  const quadro = (janela, href, texto, principal) => {
    context.window = janela;
    context.location = { href };
    const campo = {
      focus() {}, dispatchEvent() {}, parentElement: null,
      form: { querySelector: () => null, requestSubmit() { leiturasAteTrocar = 3; }, submit() { leiturasAteTrocar = 3; } },
      closest() { return this.form; },
    };
    context.document = {
      readyState: 'complete',
      body: { innerText: texto },
      querySelector: (s) => (principal && /PesquisaRapida/.test(s) ? campo : null),
      querySelectorAll: () => [],
    };
  };
  context.chrome = {
    tabs: { get: async () => ({ url: atual.href }) },
    webNavigation: { getAllFrames: async () => [
      { frameId: 0, url: atual.href },
      ...atual.quadros.map((q, i) => ({ frameId: i + 1, url: q.href })),
    ] },
    scripting: { executeScript: async ({ target, func, args = [] }) => {
    // A tela só troca algumas leituras depois do envio, como no SEI real.
    if (leiturasAteTrocar > 0 && --leiturasAteTrocar === 0) atual = depoisDaPesquisa(tela);
    const saida = [];
    const id = target.frameIds?.[0] || 0;
    const q = id ? atual.quadros[id - 1] : null;
    quadro(q ? {} : atual.window, q?.href || atual.href, q?.texto || atual.texto, !id);
    saida.push({ result: func(...args) });
    return saida;
  } } };
  vm.runInContext(source, context);
  return context;
}

test('não aceita o processo que já estava aberto antes da pesquisa da autorização', async () => {
  const context = ambiente((tela) => tela('https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar&acao_origem=protocolo_pesquisa_rapida&id_protocolo=2', 'Pesquisar', [
    { href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_visualizar&acao_origem=procedimento_trabalhar', texto: NOVO },
  ]));
  const processo = await vm.runInContext('certSeiPesquisar(1, "1674342")', context);
  assert.equal(processo, NOVO);
});

test('autorização sem resultado gera erro em vez de herdar o processo anterior', async () => {
  const context = ambiente((tela) => tela('https://sei.rj.gov.br/sei/controlador.php?acao=protocolo_pesquisar', 'Nenhum resultado encontrado.'));
  await assert.rejects(vm.runInContext('certSeiPesquisar(1, "1674342")', context), /Autorização 1674342 não localizada no SEI/);
});
