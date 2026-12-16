const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/certificado-sei.js`, 'utf8');
const PROCESSO = 'SEI-350070/002309/2020';

function ambiente({ salvarConfirma = true, processoNaTela = PROCESSO, comecarNaConclusao = false, cliquesPerdidos = 0 } = {}) {
  let tela = comecarNaConclusao ? 'conclusao' : 'processo';
  let agora = 0;
  const cliques = { concluir: 0, salvar: 0 };
  const janela = {
    __certSeiConclusao: comecarNaConclusao ? { concluirEnviado: true } : {},
    alert() {}, confirm() { return true; },
  };
  janela.top = janela;
  janela.parent = janela;

  const radio = { checked: true, click() { this.checked = true; } };
  const controle = (propriedades, aoClicar) => ({
    disabled: false,
    offsetParent: {},
    textContent: '', value: '', title: '', alt: '',
    ...propriedades,
    getAttribute(nome) { return this[nome] || null; },
    getClientRects() { return [{}]; },
    closest() { return null; },
    querySelector() { return null; },
    click: aoClicar,
  });
  const concluir = controle({ title: 'Concluir Processo' }, () => { cliques.concluir += 1; if (cliques.concluir > cliquesPerdidos) tela = 'conclusao'; });
  const salvar = controle({ textContent: 'Salvar' }, () => {
    cliques.salvar += 1;
    if (salvarConfirma) tela = 'concluido';
  });
  const reabrir = controle({ title: 'Reabrir Processo' }, () => {});
  const label = { textContent: 'Somente concluir', htmlFor: 'somente', querySelector: () => radio };

  const document = {
    readyState: 'complete',
    get body() {
      const texto = tela === 'conclusao'
        ? `Conclusão de Processo Processos: ${processoNaTela} Somente concluir Concluir e agendar reabertura na unidade Salvar`
        : tela === 'concluido' ? `${PROCESSO} Reabrir Processo` : `${PROCESSO} Anexo 101540`;
      return { innerText: texto };
    },
    querySelector: () => null,
    querySelectorAll: (seletor) => {
      if (seletor === 'label') return tela === 'conclusao' ? [label] : [];
      if (seletor.includes('input[type=button]')) {
        if (tela === 'conclusao') return [salvar];
        if (tela === 'concluido') return [reabrir];
        return [concluir];
      }
      return [];
    },
    getElementById: (id) => id === 'somente' && tela === 'conclusao' ? radio : null,
  };
  const location = { get href() { return tela === 'conclusao' ? 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_concluir' : 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar'; } };
  const context = vm.createContext({
    window: janela, document, location, URL,
    Date: { now: () => agora },
    setTimeout: (funcao) => { funcao(); return 0; }, clearTimeout() {},
  });
  context.chrome = {
    tabs: { get: async () => ({ url: location.href }) },
    webNavigation: { getAllFrames: async () => [{ frameId: 0, url: location.href }] },
    scripting: { executeScript: async ({ func, args }) => {
    context.__funcao = func.toString();
    context.__argumentos = args;
    const result = vm.runInContext(`(${context.__funcao})(...__argumentos)`, context);
    agora += 20000;
    return [{ result }];
  } } };
  vm.runInContext(source, context);
  return { cliques, radio, concluir: () => vm.runInContext(`certSeiConcluir(1, "${PROCESSO}")`, context) };
}

test('concluir abre a tela, seleciona Somente concluir, salva e confirma Reabrir Processo', async () => {
  const amb = ambiente();
  assert.equal(await amb.concluir(), true);
  assert.deepEqual(amb.cliques, { concluir: 1, salvar: 1 });
  assert.equal(amb.radio.checked, true);
});

test('sem confirmação do SEI, conclusão falha sem repetir Salvar', async () => {
  const amb = ambiente({ salvarConfirma: false, comecarNaConclusao: true });
  assert.equal(await amb.concluir(), false);
  assert.deepEqual(amb.cliques, { concluir: 0, salvar: 1 });
});

test('tela de conclusão de outro processo não é salva', async () => {
  const amb = ambiente({ processoNaTela: 'SEI-350006/013787/2026', comecarNaConclusao: true });
  assert.equal(await amb.concluir(), false);
  assert.deepEqual(amb.cliques, { concluir: 0, salvar: 0 });
});

test('clique em Concluir Processo descartado pelo SEI é repetido até a tela de conclusão abrir', async () => {
  const amb = ambiente({ cliquesPerdidos: 1 });
  assert.equal(await amb.concluir(), true);
  assert.deepEqual(amb.cliques, { concluir: 2, salvar: 1 });
});
