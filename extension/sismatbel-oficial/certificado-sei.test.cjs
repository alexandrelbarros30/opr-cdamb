const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/certificado-sei.js`, 'utf8');

function harness(respostas) {
  const chamadas = [];
  const removidas = [];
  const eventos = [];
  let alertasAtivos = false;
  const chrome = {
    tabs: {
      query: async () => [{ id: 1, active: true, url: 'https://sei.rj.gov.br/sei/controlador.php?acao=home' }],
      duplicate: async () => { eventos.push(`duplicar:${alertasAtivos}`); return { id: 99 }; },
      get: async () => ({ id: 99, status: 'complete', url: 'https://sei.rj.gov.br/sei/controlador.php' }),
      remove: async (id) => { removidas.push(id); },
    },
    webNavigation: { getAllFrames: async () => [{ frameId: 0, url: 'https://sei.rj.gov.br/sei/controlador.php' }] },
    scripting: {
      registerContentScripts: async () => { alertasAtivos = true; eventos.push('registrar-alertas'); },
      unregisterContentScripts: async () => {
        if (alertasAtivos) { alertasAtivos = false; eventos.push('encerrar-alertas'); }
      },
      executeScript: async (comando) => {
        chamadas.push(comando);
        assert.ok(respostas.length, 'a automação executou uma etapa além do esperado');
        const resposta = respostas.shift();
        // executeScript responde por quadro mesmo quando a função devolve null.
        return resposta.length ? resposta : [{ result: null }];
      },
    },
  };
  const contexto = vm.createContext({ chrome, URL, setTimeout, clearTimeout });
  vm.runInContext(`${source}\nglobalThis.executarTeste = anexarCertificadoSei;`, contexto);
  return { chamadas, removidas, eventos, executar: contexto.executarTeste };
}

const payload = { rg: '101540', autorizacao: '45440879', base64: 'JVBERi0xLjQ=' };
const processo = 'SEI-350034/003342/2022';

test('só salva depois da confirmação do PDF na Lista de Anexos', async () => {
  const respostas = [
    [{ result: { ok: true } }], // pesquisa rápida
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }], // tela trocou após a pesquisa
    [{ result: { ok: true, processo } }], // processo aberto
    [], // ainda não existe anexo para o RG
    [], // tela de tipos ainda não aberta
    [{ result: { ok: true, acao: 'reabrir' } }],
    [], // processo reaberto, tela ainda não aberta
    [{ result: { ok: true, acao: 'incluir' } }],
    [{ result: { ok: true } }], // tela de tipos confirmada
    [], // formulário ainda não aberto
    [{ result: { ok: true } }], // externo
    [{ result: { ok: true } }], // formulário
    [{ result: { pendente: 'selecionando Anexo em Tipo do Documento' } }], // campos ainda sendo preenchidos
    [{ result: { pronto: true } }], // campos conferidos
    [{ result: { pronto: true } }], // campos continuam certos
    [{ result: { ok: true } }], // arquivo
    [{ result: { ok: true } }], // PDF confirmado na lista
    [{ result: { ok: true } }], // Salvar
    [{ result: { ok: true, processo } }], // Anexo confirmado na árvore
  ];
  const { chamadas, removidas, eventos, executar } = harness(respostas);
  const resultado = await executar(payload);
  assert.equal(resultado.jaIncluido, false);
  assert.equal(chamadas.length, 19);
  assert.deepEqual(eventos.slice(0, 2), ['registrar-alertas', 'duplicar:true']);
  assert.equal(eventos.at(-1), 'encerrar-alertas');
  assert.match(chamadas[16].func.toString(), /Lista de Anexos/);
  assert.match(chamadas[17].func.toString(), /Salvar/);
  assert.deepEqual(removidas, [99]);
  assert.equal(respostas.length, 0);
});

test('anexo existente para o RG não abre formulário nem salva duplicado', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }], // tela trocou após a pesquisa
    [{ result: { ok: true, processo } }],
    [{ result: { ok: true } }], // Anexo do RG já presente
  ];
  const { chamadas, removidas, executar } = harness(respostas);
  const resultado = await executar(payload);
  assert.equal(resultado.jaIncluido, true);
  assert.equal(chamadas.length, 4);
  assert.deepEqual(removidas, [99]);
});

test('após o Anexo, conclui com Salvar e fecha a aba somente com a confirmação', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }],
    [{ result: { ok: true, processo } }],
    [],
    [],
    [{ result: { ok: true, acao: 'reabrir' } }],
    [],
    [{ result: { ok: true, acao: 'incluir' } }],
    [{ result: { ok: true } }],
    [],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { pronto: true } }],
    [{ result: { pronto: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true, processo } }],
    [{ result: { ok: true, concluirEnviado: true, salvarEnviado: false } }],
    [{ result: { ok: true, concluirEnviado: true, salvarEnviado: true } }],
    [{ result: { ok: true, concluido: true, concluirEnviado: true, salvarEnviado: true } }],
  ];
  const { chamadas, removidas, executar } = harness(respostas);
  const resultado = await executar({ ...payload, concluir: true });
  assert.equal(resultado.concluido, true);
  assert.equal(chamadas.length, 21);
  assert.equal(chamadas[18].args[0].processo, processo);
  assert.match(chamadas[18].func.toString(), /Somente concluir/);
  assert.deepEqual(removidas, [99]);
  assert.equal(respostas.length, 0);
});

test('falha na conclusão mantém a aba aberta para conferência', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }],
    [{ result: { ok: true, processo } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true, concluirEnviado: true } }],
    [{ result: { ok: false, error: 'A tela de conclusão mostrou um processo diferente; nada foi salvo.' } }],
  ];
  const { removidas, executar } = harness(respostas);
  const resultado = await executar({ ...payload, concluir: true });
  assert.equal(resultado.jaIncluido, true);
  assert.equal(resultado.concluido, false);
  assert.deepEqual(removidas, []);
});

test('reconhece processo no formato antigo SEI-35/063/001223/2019 e reabre', async () => {
  const antigo = 'SEI-35/063/001223/2019';
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }], // tela trocou após a pesquisa
    [{ result: { ok: true, processo: antigo } }],
    [],
    [],
    [{ result: { ok: true, acao: 'reabrir' } }],
    [],
    [{ result: { ok: true, acao: 'incluir' } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { pronto: true } }],
    [{ result: { pronto: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true } }],
    [{ result: { ok: true, processo: antigo } }],
  ];
  const { chamadas, executar } = harness(respostas);
  const resultado = await executar(payload);
  assert.equal(resultado.processo, antigo);
  assert.match(chamadas[2].func.toString(), /\\d\{2,7\}/);
});

test('campos que não ficam preenchidos geram erro com a etapa e não anexam nem salvam', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }],
    [{ result: { ok: true, processo } }],
    [],
    [{ result: { ok: true } }], // tela de tipos já aberta
    [{ result: { ok: true } }], // formulário aberto
    [{ result: { pendente: 'digitando o RG em Nome na Árvore' } }],
    ...Array.from({ length: 25 }, () => []), // o formulário sumiu
  ];
  const { chamadas, removidas, executar } = harness(respostas);
  await assert.rejects(executar(payload), /saiu antes de terminar o preenchimento \(parou em: digitando o RG em Nome na Árvore\)/);
  assert.ok(!chamadas.some((c) => /Lista de Anexos/.test(c.func.toString())));
  assert.deepEqual(removidas, []);
});
