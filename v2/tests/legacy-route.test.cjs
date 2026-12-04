'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {after, before, test} = require('node:test');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '../..');
const base = 'https://pages.invalid/Plataforma-ensino-Mateus/';
const route = base + 'teste-migracao.html';
const sdk = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
const sdkV2 = sdk.replace('@2/', '@2.120.0/');
const guestClient = `window.supabase = {createClient: () => ({auth: {
  getUser: async () => ({data: {user: null}, error: null}),
  onAuthStateChange() {}
}})};`;
const pages = {
  [base]: 'index.html',
  [base + 'v2/']: 'v2/index.html',
  [route]: 'teste-migracao.html',
};

let browser;
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium',
    headless: true,
    args: ['--disable-background-networking', '--no-sandbox', '--no-proxy-server'],
  });
});
after(() => browser?.close());

async function openIsolated(t) {
  const context = await browser.newContext({offline: true, serviceWorkers: 'block'});
  t.after(() => context.close());
  const seen = [], unexpected = [], errors = [];
  await context.route('**/*', request => {
    const url = new URL(request.request().url());
    seen.push(url.href);
    url.search = '';
    url.hash = '';
    if (Object.hasOwn(pages, url.href)) {
      return request.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: readFileSync(path.join(root, pages[url.href]), 'utf8').replace(/ integrity="[^"]+"/, ''),
      });
    }
    if ([base + 'v2/content-validation.js', base + 'v2/auth-security.js'].includes(url.href)) {
      return request.fulfill({
        contentType: 'application/javascript',
        body: readFileSync(path.join(root, 'v2', path.basename(url.pathname))),
      });
    }
    if (url.href.startsWith(base + 'v2/') && /^progress-(?:backup|identity|state|sync)[.]js$/.test(path.basename(url.pathname))) {
      return request.fulfill({
        contentType: 'application/javascript',
        body: readFileSync(path.join(root, 'v2', path.basename(url.pathname))),
      });
    }
    if (url.href === sdk || url.href === sdkV2) {
      return request.fulfill({contentType: 'application/javascript', body: guestClient});
    }
    unexpected.push(url.href);
    return request.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  t.after(() => {
    assert.deepEqual(unexpected, []);
    assert.deepEqual(errors, []);
  });
  return {page, seen};
}

test('a rota retirada é um aviso estático que não carrega o SDK nem navega sozinha', async t => {
  const {page, seen} = await openIsolated(t);
  const oldLink = route + '?origem=favorito#marcador';
  await page.goto(oldLink);
  await page.getByRole('heading', {name: 'Página de teste desativada'}).waitFor();
  assert.equal(page.url(), oldLink);
  assert.deepEqual(seen, [route + '?origem=favorito']);
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  assert.equal(policy, "default-src 'none'; base-uri 'none'; form-action 'none'");
  const passive = await page.evaluate(() => {
    const allowed = new Set(['html', 'head', 'meta', 'title', 'body', 'main', 'h1', 'p', 'a']);
    return [...document.querySelectorAll('*')].every(el =>
      allowed.has(el.localName) && el.getAttributeNames().every(name => !name.startsWith('on')));
  });
  assert.equal(passive, true);
  assert.equal(await page.locator('meta[http-equiv="refresh" i]').count(), 0);
  assert.equal(await page.getByRole('link').count(), 1);
});

test('o link abre a V2 no prefixo do Pages sem repassar consulta, fragmento ou referrer', async t => {
  const {page, seen} = await openIsolated(t);
  await page.goto(route + '?origem=favorito#marcador');
  const link = page.getByRole('link', {name: 'Abrir a Central de Estudos Mateus V2'});
  assert.equal(await link.getAttribute('href'), './v2/');
  await link.click();
  await page.waitForURL(base + 'v2/');
  await page.getByRole('heading', {name: 'Entrar na plataforma'}).waitFor();
  assert.equal(await page.evaluate(() => document.referrer), '');
  assert.deepEqual(new Set(seen.slice(1)), new Set([base + 'v2/', base + 'v2/content-validation.js', base + 'v2/progress-backup.js', base + 'v2/progress-identity.js', base + 'v2/progress-state.js', base + 'v2/progress-sync.js', base + 'v2/auth-security.js', sdkV2]));
});

test('a V1 abre diretamente e o aviso preserva o armazenamento do navegador', async t => {
  const {page} = await openIsolated(t);
  const key = 'mateus-disciplina:disciplina:estudante';
  const selection = 'mateus-selected-discipline-v48:estudante';
  await page.goto(base);
  await page.getByRole('heading', {name: 'Entrar na plataforma'}).waitFor();
  await page.evaluate(([local, session]) => {
    localStorage.setItem(local, '{"index":3}');
    sessionStorage.setItem(session, 'disciplina');
  }, [key, selection]);
  await page.goto(route);
  const preserved = await page.evaluate(([local, session]) => [
    localStorage.getItem(local), sessionStorage.getItem(session),
  ], [key, selection]);
  assert.deepEqual(preserved, ['{"index":3}', 'disciplina']);
});
