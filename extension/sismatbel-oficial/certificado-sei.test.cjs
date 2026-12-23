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
      get: async () => ({ id: 99, status: 'complete' }),
      remove: async (id) => { removidas.push(id); },
    },
    scripting: {
      registerContentScripts: async () => { alertasAtivos = true; eventos.push('registrar-alertas'); },
      unregisterContentScripts: async () => {
        if (alertasAtivos) { alertasAtivos = false; eventos.push('encerrar-alertas'); }
      },
      executeScript: async (comando) => {
        chamadas.push(comando);
        assert.ok(respostas.length, 'a automação executou uma etapa além do esperado');
        return respostas.shift();
      },
    },
  };
  const contexto = vm.createContext({ chrome, URL, setTimeout: (fn) => setTimeout(fn, 0), clearTimeout });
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
    [{ result: { nomes: [] } }], // árvore sem Anexo do RG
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

test('colete com Anexo anterior segue para formulário e confirma especificamente II', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar' } }],
    [{ result: { ok: true, processo } }],
    [{ result: { nomes: ['Anexo 101540 Colete', 'Anexo 101540', 'Anexo 101540 Troca de Munições IV'] } }],
    [{ result: { ok: true } }], // tipos
    [{ result: { ok: true } }], // formulário
    [{ result: { pronto: true } }],
    [{ result: { pronto: true } }],
    [{ result: { ok: true } }], // arquivo
    [{ result: { ok: true } }], // lista
    [{ result: { ok: true } }], // salvar
    [{ result: { ok: true, processo } }], // novo nome confirmado
  ];
  const { chamadas, removidas, executar } = harness(respostas);
  const resultado = await executar({ ...payload, grupo: 'colete' });
  assert.equal(resultado.jaIncluido, false);
  assert.equal(resultado.grupo, 'colete');
  assert.equal(resultado.nomeArvore, '101540 Colete II');
  assert.equal(resultado.nomeArquivo, '101540 Colete II.pdf');
  assert.equal(chamadas[6].args[0].nomeArvore, '101540 Colete II');
  assert.equal(chamadas[8].args[0].nomeArquivo, '101540 Colete II.pdf');
  assert.equal(chamadas[11].args[0], '101540 Colete II');
  assert.deepEqual(removidas, [99]);
  assert.equal(respostas.length, 0);
});

test('após o Anexo, conclui com Salvar e fecha a aba somente com a confirmação', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }],
    [{ result: { ok: true, processo } }],
    [{ result: { nomes: [] } }],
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

test('sem resposta da árvore não envia PDF, não informa sucesso e mantém a aba aberta', async () => {
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar' } }],
    [{ result: { ok: true, processo } }],
    [],
  ];
  const { chamadas, removidas, executar } = harness(respostas);
  await assert.rejects(executar(payload), /Não consegui ler os anexos/);
  assert.equal(chamadas.length, 4);
  assert.deepEqual(removidas, []);
});

test('reconhece processo no formato antigo SEI-35/063/001223/2019 e reabre', async () => {
  const antigo = 'SEI-35/063/001223/2019';
  const respostas = [
    [{ result: { ok: true } }],
    [{ result: { antiga: false, pronta: true, href: 'https://sei.rj.gov.br/sei/controlador.php?acao=procedimento_trabalhar', texto: '' } }], // tela trocou após a pesquisa
    [{ result: { ok: true, processo: antigo } }],
    [{ result: { nomes: [] } }],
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
    [{ result: { nomes: [] } }],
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

const nomesContexto = vm.createContext({});
vm.runInContext(source, nomesContexto);
for (const [titulo, nomes, esperado] of [
  ['primeiro certificado', [], '91179'],
  ['anexo do RG existente', ['Anexo 91179'], '91179 II'],
  ['segundo anexo existente', ['Anexo 91179', 'Anexo 91179 II'], '91179 III'],
  ['terceiro anexo existente', ['Anexo 91179 III'], '91179 IV'],
  ['lacuna não reutiliza nomes anteriores', ['Anexo 91179 IV'], '91179 V'],
  ['continua além de IX', ['Anexo 91179 IX'], '91179 X'],
  ['outro RG e devolução não contam', ['Anexo 911790', 'Anexo devolucaocautela 91179', '91179'], '91179'],
  ['ignora numeral inválido', ['Anexo 91179 IIII'], '91179'],
]) {
  test(titulo, () => assert.equal(nomesContexto.certSeiProximoNome('91179', nomes), esperado));
}

for (const [grupo, sufixo] of [
  ['colete', 'Colete'],
  ['municoes', 'Troca de Munições'],
  ['arma', 'Acautelamento de Arma'],
]) {
  test(`o grupo ${grupo} recebe o nome completo definido`, () => {
    assert.equal(nomesContexto.certSeiNomeBase('101540', grupo), `101540 ${sufixo}`);
    assert.equal(nomesContexto.certSeiProximoNome(`101540 ${sufixo}`, []), `101540 ${sufixo}`);
  });
}

test('a numeração romana é independente por RG e grupo', () => {
  const nomes = [
    'Anexo 101540',
    'Anexo devolucaocautela 101540',
    'Anexo 101540 Colete',
    'Anexo 101540 Colete II',
    'Anexo 101540 Troca de Munições IV',
    'Anexo 101540 Acautelamento de Arma IX',
    'Anexo 101541 Colete VIII',
  ];
  assert.equal(nomesContexto.certSeiProximoNome('101540 Colete', nomes), '101540 Colete III');
  assert.equal(nomesContexto.certSeiProximoNome('101540 Troca de Munições', nomes), '101540 Troca de Munições V');
  assert.equal(nomesContexto.certSeiProximoNome('101540 Acautelamento de Arma', nomes), '101540 Acautelamento de Arma X');
});

test('numeral inválido e outro grupo não alteram a sequência', () => {
  assert.equal(nomesContexto.certSeiProximoNome('101540 Colete', [
    'Anexo 101540 Colete IIII',
    'Anexo 101540 Troca de Munições VI',
  ]), '101540 Colete');
  assert.throws(() => nomesContexto.certSeiNomeBase('101540', 'invalido'), /Grupo de certificado inválido/);
});

test('um Anexo antigo não confirma o salvamento do novo nome', async () => {
  let leituras = 0;
  const contexto = vm.createContext({
    chrome: { scripting: { executeScript: async ({ func, args }) => {
      if (!args.length) return [{ result: { ok: true } }]; // único clique Salvar
      const pagina = vm.createContext({
        location: { href: 'https://sei.rj.gov.br/sei/controlador.php?acao=arvore' },
        document: { body: { innerText: `${processo} Anexo 91179 (37244336)` }, querySelectorAll: () => [
          { textContent: 'Anexo 91179 (37244336)', getAttribute: () => null },
        ] },
      });
      const resultado = vm.runInContext(`(${func.toString()})(${JSON.stringify(args[0])})`, pagina);
      assert.equal(resultado, null, 'o anexo antigo não é prova do novo envio');
      leituras++;
      return [{ result: resultado }];
    } } },
    Date: { now: (() => { let n = 0; return () => [0, 0, 100000][Math.min(n++, 2)]; })() },
    setTimeout: (fn) => fn(),
  });
  vm.runInContext(source, contexto);
  await assert.rejects(contexto.certSeiSalvar(99, '91179 II'), /não confirmou o novo Anexo 91179 II/);
  assert.equal(leituras, 1);
});
