const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(`${__dirname}/background.js`, 'utf8');
const trecho = source.slice(source.indexOf('async function salvarNoScautela'), source.indexOf('\nchrome.runtime.onMessage.addListener', source.indexOf('async function salvarNoScautela')));

function ambiente({ tabs = [{ id: 7, url: 'http://10.0.70.98:5000/cautela-individual' }], status = 200, texto = '{"success":true}', vazio = false, url = 'http://10.0.70.98:5000/salvar_guia_individual', lookup = true, serie = '461.902', renomear = {}, rotulos = [] } = {}) {
  const calls = [];
  const valores = { numero_doc_completo: '9909/2026', csrf_token: 'test-token', rg_recebido: '', posto_grad: '', nome_completo: '', opm_atual: '', cautela_num: '', nr_arma: '', fabricante_arma: '', modelo_arma: '', calibre_arma: '', serie_colete: '', tamanho_colete: '', fabricante_colete: '', lote_municao: '', quantidade_municao: '', tipo_municao: '', autorizacao_sismatbel: '' };
  const campos = Object.fromEntries(Object.entries(valores).map(([name, value]) => [name, { name, value, type: 'text', dispatchEvent() {
    if (!lookup) return;
    if (name === 'rg_recebido') { campos.posto_grad.value = 'SD PM'; campos.nome_completo.value = 'TESTE'; }
    if (name === 'nr_arma') { campos.fabricante_arma.value = 'GLOCK'; campos.modelo_arma.value = 'G22'; campos.calibre_arma.value = '.40'; }
    if (name === 'serie_colete') { campos.tamanho_colete.value = 'M'; campos.fabricante_colete.value = 'TESTE'; }
  } }]));
  for (const [de, para] of Object.entries(renomear)) { campos[para] = { ...campos[de], name: para }; delete campos[de]; }
  const form = { action: 'http://10.0.70.98:5000/salvar_guia_individual', elements: { namedItem: name => campos[name] }, querySelectorAll: sel => sel === 'label' ? rotulos : [campos.csrf_token] };
  const context = vm.createContext({
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout, Event,
    Date: lookup ? Date : { now: (() => { let t = 0; return () => (t += 16000); })() },
    FormData: class { *[Symbol.iterator]() { for (const c of Object.values(campos)) yield [c.name, c.value]; } },
    location: { origin: 'http://10.0.70.98:5000', pathname: '/cautela-individual' },
    document: { forms: [form], querySelector: () => null, querySelectorAll: () => [], getElementById: name => campos[name] },
    fetch: async (path, options) => { calls.push({ path, options }); return { ok: status === 200, status, url, text: async () => texto }; },
    chrome: { tabs: { query: async () => tabs }, scripting: { executeScript: async (options) => {
      assert.equal(options.world, 'MAIN');
      assert.deepEqual(Array.from(options.target.frameIds), [0]);
      assert.equal(options.target.tabId, 7);
      return vazio ? [] : [{ result: await options.func(...options.args) }];
    } } },
  });
  vm.runInContext(trecho, context);
  return { calls, campos, salvar: (extra = {}) => context.salvarNoScautela({ __salvarAuto: true, autorizacao: '000001', ...extra, rg_recebido: '65202', cautela_num: '35884/2026', numero_doc_completo: '35884/2026', nr_arma: 'BLMY586', lote_municao: 'EOY13', quantidade_municao: '50', serie_colete: serie, fabricante_arma: '', modelo_arma: '', calibre_arma: '', tamanho_colete: '', fabricante_colete: '' }) };
}

test('envia na aba da guia com sessão e token CSRF preservados', async () => {
  const { calls, salvar } = ambiente();
  assert.equal((await salvar()).ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/salvar_guia_individual');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.body.get('rg_recebido'), '65202');
  assert.equal(calls[0].options.body.get('csrf_token'), 'test-token');
  assert.equal(calls[0].options.headers['X-CSRFToken'], 'test-token');
});
test('sem aba da guia não grava e informa como abrir', async () => {
  const { calls, salvar } = ambiente({ tabs: [] });
  assert.match((await salvar()).error, /Abra a Guia/);
  assert.equal(calls.length, 0);
});
test('aba de outra origem não recebe dados', async () => {
  const { calls, salvar } = ambiente({ tabs: [{ id: 7, url: 'http://outro/cautela-individual' }] });
  assert.equal((await salvar()).ok, false);
  assert.equal(calls.length, 0);
});
test('403 continua como erro, sem repetir ou contornar proteção', async () => {
  const { calls, salvar } = ambiente({ status: 403, texto: 'Forbidden' });
  assert.match((await salvar()).error, /403/);
  assert.equal(calls.length, 1);
});
test('retorno ao login não é sucesso', async () => {
  assert.match((await ambiente({ url: 'http://10.0.70.98:5000/login' }).salvar()).error, /expirada/);
});
test('recusa JSON após mais de 400 caracteres não é truncada', async () => {
  assert.equal((await ambiente({ texto: JSON.stringify({ padding: 'x'.repeat(500), success: false, error: 'Recusado' }) }).salvar()).ok, false);
});
test('ausência de resposta da aba nunca confirma gravação', async () => {
  assert.equal((await ambiente({ vazio: true }).salvar()).ok, false);
});
test('resposta HTTP vazia nunca confirma gravação', async () => {
  assert.equal((await ambiente({ texto: '' }).salvar()).ok, false);
});
test('guia 9909/2026 permanece nativa; cautela 35884/2026 vai somente ao campo SisMatBel', async () => {
  const { calls, campos, salvar } = ambiente();
  assert.equal((await salvar()).ok, true);
  assert.equal(campos.numero_doc_completo.value, '9909/2026');
  assert.equal(calls[0].options.body.get('numero_doc_completo'), '9909/2026');
  assert.equal(calls[0].options.body.get('cautela_num'), '35884/2026');
});
test('arma BLMY586 envia características carregadas pelo Controle', async () => {
  const { calls, salvar } = ambiente(); await salvar();
  assert.equal(calls[0].options.body.get('nr_arma'), 'BLMY586');
  assert.equal(calls[0].options.body.get('fabricante_arma'), 'GLOCK');
  assert.equal(calls[0].options.body.get('modelo_arma'), 'G22');
});
test('munição envia lote e exatamente 50 unidades', async () => {
  const { calls, salvar } = ambiente(); await salvar();
  assert.equal(calls[0].options.body.get('lote_municao'), 'EOY13');
  assert.equal(calls[0].options.body.get('quantidade_municao'), '50');
});
for (const serie of ['461.902', '461902']) test(`colete ${serie} conserva pontuação e recebe características nativas`, async () => {
  const { calls, salvar } = ambiente({ serie }); await salvar();
  assert.equal(calls[0].options.body.get('serie_colete'), serie);
  assert.equal(calls[0].options.body.get('tamanho_colete'), 'M');
});
test('consulta nativa sem características impede qualquer gravação', async () => {
  const { calls, salvar } = ambiente({ lookup: false });
  assert.equal((await salvar()).ok, false);
  assert.equal(calls.length, 0);
});
test('HTTP 200 sem confirmação de salvamento nunca é sucesso', async () => {
  assert.equal((await ambiente({ texto: '<html>Guia individual</html>' }).salvar()).ok, false);
});
test('leitura das tabelas da ficha encontra arma BLMY586, cautela 35884/2026, 50 munições e colete 461.902', async () => {
  const leitura = source.slice(source.indexOf('async function lerMateriaisScautela'), source.indexOf('async function salvarNoScautela'));
  const row = values => `<tr>${values.map(v => `<td>${v}</td>`).join('')}</tr>`;
  const context = vm.createContext({
    URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    location: { hostname: 'sismatbel.pmerj.rj.gov.br', href: 'http://sismatbel.pmerj.rj.gov.br/rg_cautelas.php?rg=65202', search: '?rg=65202' },
    document: { querySelectorAll: () => [
      [['Cautela','Arma','Autorização','Data'], row(['35884/2026','BLMY586','000001','26-11-2026'])],
      [['Cautela','Lote','Calibre','Quantidade','Tipo','Data'], row(['35885/2026','EOY13','.40','50','DCMUN','26-11-2026'])],
      [['Cautela','Colete','Autorização','Data'], row(['35886/2026','461.902','000001','26-11-2026'])],
    ].map(([ths, tr]) => ({ querySelectorAll: () => ths.map(textContent => ({ textContent })), closest: () => null, outerHTML: `<table>${tr}</table>` })) },
    DOMParser: class { parseFromString(html) { return { querySelectorAll: () => html.startsWith('<table>') ? [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(r => ({ querySelectorAll: () => [...r[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => ({ textContent: c[1] })) })) : [] }; } },
    chrome: { scripting: { executeScript: async o => [{ result: await o.func(...o.args) }] } },
  });
  vm.runInContext(leitura, context);
  const result = await context.lerMateriaisScautela(7, { rg_recebido: '65202' });
  assert.equal(result.ok, true);
  assert.equal(result.dados.nr_arma, 'BLMY586');
  assert.equal(result.dados.cautela_num, '35884/2026');
  assert.equal(result.dados.quantidade_municao, '');
  assert.equal(result.dados.lote_municao, '');
  assert.equal(result.dados.serie_colete, '461.902');
});
test('guia nativa 9908/2026 ou anterior não é usada: contador deve continuar após 9908/2026', async () => {
  const amb = ambiente();
  amb.campos.numero_doc_completo.value = '9908/2026';
  const r = await amb.salvar();
  assert.equal(r.ok, false);
  assert.match(r.error, /9908\/2026/);
  assert.equal(amb.calls.length, 0);
});
test('guia nativa 9909/2026 continua a sequência e não é sobrescrita', async () => {
  const amb = ambiente();
  const r = await amb.salvar();
  assert.equal(r.ok, true);
  assert.equal(r.guia, '9909/2026');
  assert.equal(amb.calls[0].options.body.get('numero_doc_completo'), '9909/2026');
});
test('autorização da arma vai ao campo único AUTORIZAÇÃO (SISMATBEL)', async () => {
  const { calls, salvar } = ambiente();
  assert.equal((await salvar({ autorizacao: '000001' })).ok, true);
  assert.equal(calls[0].options.body.get('autorizacao_sismatbel'), '000001');
});
test('padrão: guia fica preenchida e pronta, sem salvar automaticamente', async () => {
  const { calls, campos, salvar } = ambiente();
  const r = await salvar({ __salvarAuto: false, autorizacao: '000001' });
  assert.equal(r.ok, true); assert.equal(r.pronto, true);
  assert.equal(calls.length, 0);
  assert.equal(campos.cautela_num.value, '35884/2026');
  assert.equal(campos.quantidade_municao.value, '50');
  assert.equal(campos.serie_colete.value, '461.902');
  assert.equal(campos.autorizacao_sismatbel.value, '000001');
  assert.equal(campos.numero_doc_completo.value, '9909/2026');
});
function leitorEtapa(tabelas, search = '') {
  const leitura = source.slice(source.indexOf('async function lerMateriaisScautela'), source.indexOf('async function salvarNoScautela'));
  const row = values => `<tr>${values.map(v => `<td>${v}</td>`).join('')}</tr>`;
  const context = vm.createContext({
    URL, URLSearchParams, Date,
    location: { hostname: 'sismatbel.pmerj.rj.gov.br', search },
    document: { querySelectorAll: () => tabelas.map(([ths, linhas]) => ({ querySelectorAll: () => ths.map(textContent => ({ textContent })), closest: () => null, outerHTML: `<table>${linhas.map(row).join('')}</table>` })) },
    DOMParser: class { parseFromString(html) { return { querySelectorAll: () => [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(r => ({ querySelectorAll: () => [...r[1].matchAll(/<td>(.*?)<\/td>/g)].map(c => ({ textContent: c[1] })) })) }; } },
    chrome: { scripting: { executeScript: async o => { assert.deepEqual(Array.from(o.target.frameIds), [3]); return [{ result: await o.func(...o.args) }]; } } },
  });
  vm.runInContext(leitura, context);
  return (dados) => context.lerMateriaisScautela(7, dados, 3);
}
test('home.php sem ?rg: arma salva pega a cautela da linha da própria arma, no quadro onde foi salva', async () => {
  const ler = leitorEtapa([[['Cautela','Arma','Autorização','Data'], [['35001/2026','OUTRA1','009','01-01-2026'], ['35884/2026','BLMY586','001','26-11-2026']]]]);
  const r = await ler({ rg_recebido: '68888', __etapa: { tipo: 'arma', nr_arma: 'BLMY586', autorizacao: '001' } });
  assert.equal(r.ok, true);
  assert.equal(r.dados.cautela_num, '35884/2026');
  assert.equal(r.dados.autorizacao, '001');
  assert.equal(r.dados.nr_arma, 'BLMY586');
});
test('munição sem tabela visível usa o lote do modal e 50 unidades', async () => {
  const r = await leitorEtapa([])({ rg_recebido: '68888', __etapa: { tipo: 'municao', lote: 'EOY13', loteDigitado: true, quantidade: '', autorizacao: '001' } });
  assert.equal(r.ok, true);
  assert.equal(r.dados.lote_municao, 'EOY13');
  assert.equal(r.dados.quantidade_municao, '50');
});
test('colete salvo mantém a série exata 461.902', async () => {
  const r = await leitorEtapa([[['Cautela','Colete','Autorização','Data'], [['35895/2026','461.902','001','26-11-2026']]]])({ rg_recebido: '68888', __etapa: { tipo: 'colete', serie_colete: '461.902' } });
  assert.equal(r.dados.serie_colete, '461.902');
  assert.equal(r.dados.cautela_num, '35895/2026');
});
test('RG da URL diferente do RG salvo não envia nada', async () => {
  const r = await leitorEtapa([], '?rg=11111')({ rg_recebido: '68888', __etapa: { tipo: 'arma', nr_arma: 'X' } });
  assert.equal(r.ok, false);
});

function rodarScautelaJs({ texto, pathname = '/sismatbel/rg_cautelas.php', search = '?rg=88876', status = { estado: 'guia' } }) {
  const enviados = [];
  const criados = [];
  const store = {};
  const body = { innerText: texto, appendChild() {} };
  const document = {
    body, hidden: false, getElementById: () => null, querySelectorAll: () => [], addEventListener() {},
    createElement: () => { const el = { style: {}, appendChild() {}, remove() {}, isConnected: true }; criados.push(el); return el; },
  };
  const ctx = {
    document, location: { pathname, search }, URLSearchParams, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {},
    sessionStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } },
    MutationObserver: class { observe() {} },
    chrome: { runtime: { lastError: null, sendMessage: (m, cb) => { enviados.push(m); if (m.type === 'SCAUTELA_SALVAR') return Promise.resolve({ ok: true, pronto: true, materiais: {} }); cb?.(status); } } },
  };
  ctx.window = ctx; ctx.window.top = ctx;
  vm.createContext(ctx);
  vm.runInContext(readFileSync(`${__dirname}/scautela.js`, 'utf8'), ctx);
  enviados.criados = criados;
  return enviados;
}
test('aviso real "Arma acautelada com sucesso." na ficha dispara o espelhamento da arma', async () => {
  const enviados = rodarScautelaJs({ texto: 'Arma acautelada com sucesso.\nCautela 36163/2026 AA0081842B 00000 30-11-2026' });
  await new Promise(r => setTimeout(r, 1000));
  const m = enviados.find(e => e.type === 'SCAUTELA_SALVAR');
  assert.ok(m, 'mensagem SCAUTELA_SALVAR não enviada');
  assert.equal(m.etapa.tipo, 'arma');
  assert.equal(m.etapa.rg, '88876');
});
test('ficha sem aviso de sucesso não espelha nada', async () => {
  const enviados = rodarScautelaJs({ texto: 'Cautela 36163/2026 AA0081842B' });
  await new Promise(r => setTimeout(r, 1000));
  assert.equal(enviados.filter(e => e.type === 'SCAUTELA_SALVAR').length, 0);
});
test('campos do Controle sem nome técnico são localizados pelo rótulo visível', async () => {
  const amb = ambiente({ renomear: { cautela_num: 'campo_x' }, rotulos: [{ textContent: 'Nº da Cautela (SisMatBel)', htmlFor: 'campo_x' }] });
  const r = await amb.salvar({ __salvarAuto: false });
  assert.equal(r.ok, true);
  assert.equal(amb.campos.campo_x.value, '35884/2026');
});
test('quantidade de munição não vai para QTD CARREGADORES / AVULSOS da arma', async () => {
  const amb = ambiente({ renomear: { quantidade_municao: 'campo_q' }, rotulos: [
    { textContent: 'QTD CARREGADORES / AVULSOS', htmlFor: 'carregadores' },
    { textContent: 'QUANTIDADE', htmlFor: 'campo_q' },
  ] });
  const r = await amb.salvar({ __salvarAuto: false, autorizacao: '00000' });
  assert.equal(r.ok, true);
  assert.equal(amb.campos.campo_q.value, '50');
});
test('o que não for lançado volta listado como falha (arma não cadastrada no Controle)', async () => {
  const amb = ambiente({ lookup: false });
  const r = await amb.salvar({ __salvarAuto: false, autorizacao: '00000' });
  assert.equal(r.ok, false);
  assert.equal(r.pronto, true);
  assert.ok(r.faltas.some((f) => /Arma BLMY586/.test(f)));
});
test('autorização ausente é avisada como não lançada', async () => {
  const r = await ambiente().salvar({ __salvarAuto: false, autorizacao: '' });
  assert.equal(r.ok, false);
  assert.ok(r.faltas.some((f) => /AUTORIZAÇÃO/.test(f)));
});
test('autorização da arma tem preferência sobre a do colete', async () => {
  const r = await leitorEtapa([
    [['Cautela','Arma','Autorização','Data'], [['36163/2026','AA0081842B','00000','30-11-2026']]],
    [['Cautela','Colete','Autorização','Data'], [['36164/2026','461.902','777','30-11-2026']]],
  ])({ rg_recebido: '88876', __etapa: { tipo: 'colete', serie_colete: '461.902' } });
  assert.equal(r.dados.autorizacao, '00000');
  assert.equal(r.dados.autorizacao_arma, '00000');
});
test('munição sem lote digitado no modal não usa lote antigo EWK94 da tabela', async () => {
  const r = await leitorEtapa([[['Cautela','Lote','Calibre','Quantidade','Tipo','Data'], [['30001/2026','EWK94','.40','50','DCMUN','01-10-2026']]], [['Cautela','Arma','Autorização','Data'], [['30000/2026','AA1','00000','01-10-2026']]]])({ rg_recebido: '68888', __etapa: { tipo: 'municao', lote: '' } });
  assert.equal(r.ok, false);
});
test('munição sem autorização da arma não é espelhada', async () => {
  const r = await leitorEtapa([])({ rg_recebido: '68888', __etapa: { tipo: 'municao', lote: 'EOY13', loteDigitado: true } });
  assert.equal(r.ok, false);
  assert.match(r.error, /autorização/);
});
test('aviso de sucesso de munição na ficha não dispara espelhamento automático', async () => {
  const enviados = rodarScautelaJs({ texto: 'Munição acautelada com sucesso.\nCautela 36164/2026 EWK94 50' });
  await new Promise(r => setTimeout(r, 1000));
  assert.equal(enviados.filter(e => e.type === 'SCAUTELA_SALVAR').length, 0);
});

test('lote EWK94 pré-carregado mas não digitado é bloqueado mesmo ao salvar munição', async () => {
  const r = await leitorEtapa([])({ rg_recebido: '68888', __etapa: { tipo: 'municao', lote: 'EWK94', autorizacao: '001' } });
  assert.equal(r.ok, false);
});

test('lote novo digitado não usa quantidade do lote antigo da tabela', async () => {
  const r = await leitorEtapa([[['Cautela','Lote','Calibre','Quantidade','Data'], [['30001/2026','EWK94','.40','30','01-10-2026']]]])({ rg_recebido: '68888', __etapa: { tipo: 'municao', lote: 'NOVO50', loteDigitado: true, autorizacao: '001' } });
  assert.equal(r.ok, true);
  assert.equal(r.dados.lote_municao, 'NOVO50');
  assert.equal(r.dados.quantidade_municao, '50');
});

for (const tipo of ['colete', null]) test(`etapa ${tipo || 'reenviar ficha'} não envia lote EWK94 guardado na sessão`, async () => {
  let enviado;
  const context = vm.createContext({
    Date, Map,
    chrome: { storage: { session: {
      get: async () => ({ scautelaEtapas: { '68888': { ts: Date.now(), dados: { rg_recebido: '68888', nr_arma: 'AA1', autorizacao: '001', cautela_num: '30000/2026', lote_municao: 'EWK94', quantidade_municao: '50' } } } }),
      set: async () => {},
    }, local: { get: async () => ({}), set: async () => {} } } },
    lerMateriaisScautela: async () => ({ ok: true, dados: { rg_recebido: '68888', serie_colete: 'OC00470570378', lote_municao: '', quantidade_municao: '' } }),
    salvarNoScautela: async d => { enviado = d; return { ok: true, pronto: true }; },
  });
  vm.runInContext(source.slice(source.indexOf('async function etapasGuardadas'), source.indexOf('const deSisMatBel')), context);
  const r = await context.processarScautela({ etapa: tipo ? { tipo } : null }, { tab: { id: 7 }, frameId: 0 });
  assert.equal(r.ok, true);
  assert.equal('lote_municao' in enviado, false);
  assert.equal('quantidade_municao' in enviado, false);
  assert.equal(enviado.autorizacao, '001');
  assert.equal(r.materiais.lote, undefined);
});

test('selo do SisMatBel identifica Acautelamento Individual sem alterar o estado do espelhamento', () => {
  const enviados = rodarScautelaJs({ texto: 'Cautela 36163/2026', status: { estado: 'guia', modo: 'individual' } });
  const selo = enviados.criados.find(el => el.id === 'scautela-selo');
  assert.ok(selo);
  assert.match(selo.textContent, /Espelhamento ativo/);
  assert.match(selo.textContent, /Modo: Acautelamento Individual/);
});

test('selo mantém Troca de Munição quando o modo ainda não foi salvo', () => {
  const enviados = rodarScautelaJs({ texto: 'Cautela 36163/2026', status: { estado: 'guia' } });
  const selo = enviados.criados.find(el => el.id === 'scautela-selo');
  assert.match(selo.textContent, /Modo: Troca de Munição/);
});
