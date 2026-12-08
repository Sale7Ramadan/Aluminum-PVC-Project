// الهدف: اختبار الحفظ والاسترجاع وتأكيد المغادرة وتمييز المسودة في قائمة القطع.
// Purpose: Exercise draft storage, recovery, navigation confirmation, and draft row presentation.

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const browserFiles = path.resolve(__dirname, '../dist/workshop/browser');
const chromePath = process.env.CHROME_PATH ?? (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const totals = { costTotal: 67, baseSellTotal: 95, itemTotal: 95, projectMarkup: 0,
  discountApplied: 0, finalPrice: 95, netProfit: 28, paidTotal: 0, remaining: 95 };
const item = { id: 1, itemName: 'باب الورشة', quantity: 1, widthCm: 125, heightCm: 200,
  lineFinalPrice: 95, layoutJson: { verticalDividers: [50], horizontalDividers: [] } };
const apiWrites = [];
let apiUnavailable = false;

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === '/api/auth/session') return response.writeHead(204).end();
  if (pathname.startsWith('/api/')) {
    if (request.method !== 'GET') apiWrites.push(request.method);
    if (apiUnavailable) return response.writeHead(503).end();
    const projectMatch = /^\/api\/projects\/(42|43)$/.exec(pathname);
    const data = projectMatch ? {
      project: { id: Number(projectMatch[1]), title: 'مشروع الاختبار', status: 'draft',
        customerName: 'زبون تجريبي', createdAt: '2026-12-01', totals },
      items: [item], payments: [],
    } : [];
    return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  }
  const file = path.join(browserFiles, /^\/projects(?:\/|$)/.test(pathname) ? 'index.html' : pathname.slice(1));
  const types = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css',
    '.woff2': 'font/woff2', '.woff': 'font/woff' };
  try {
    const contents = await readFile(file);
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }).end(contents);
  } catch {
    response.writeHead(404).end();
  }
});

async function waitFor(predicate, description) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await predicate();
    if (result) return result;
    await delay(50);
  }
  throw new Error('Timed out waiting for ' + description);
}

async function connect(debugPort) {
  const endpoint = 'http://127.0.0.1:' + debugPort + '/json/version';
  const meta = await waitFor(() => fetch(endpoint).then(response => response.json()).catch(() => null), 'Chrome debugger');
  const socket = new WebSocket(meta.webSocketDebuggerUrl);
  await once(socket, 'open');
  const callbacks = new Map();
  let nextId = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const pending = callbacks.get(message.id);
    if (!pending) return;
    callbacks.delete(message.id);
    if (message.error) pending.reject(new Error(message.error.message));
    else pending.resolve(message.result);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    callbacks.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { send, close: () => socket.close() };
}

async function openPage(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const evaluate = async (code, ...args) => {
    const expression = '(' + code + ')(...' + JSON.stringify(args) + ')';
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? expression);
    return result.result.value;
  };
  const click = async selector => {
    await waitFor(() => evaluate(selector => !!document.querySelector(selector), selector), selector);
    await evaluate(selector => {
      const element = document.querySelector(selector);
      if (element instanceof HTMLElement) element.click();
      else element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, selector);
  };
  const text = selector => evaluate(selector => document.querySelector(selector)?.textContent.trim(), selector);
  await send('Page.enable');
  await send('Page.navigate', { url });
  return { send, evaluate, click, text };
}

const frameWidth = '[data-drawing-measure="frame-width"]';
const widthInput = '#drawing-inline-measurement-width';
const modalApply = 'dialog[open] .modal-action button';
const draftLinks = 'a[href*="/drawing/drafts/"]';
const leaveDialog = '.draft-leave-dialog dialog[open]';
const confirmLeave = leaveDialog + ' .btn-primary';
const stayInEditor = leaveDialog + ' .btn-outline';

async function expectWidth(page, width) {
  await waitFor(() => page.evaluate((selector, value) =>
    document.querySelector(selector)?.getAttribute('aria-label').endsWith(' ' + value + ' سم'), frameWidth, width),
  'width ' + width);
}

async function editWidth(page, width) {
  await page.click(frameWidth);
  await waitFor(() => page.evaluate(selector => !!document.querySelector(selector), widthInput), 'width input');
  await page.evaluate((selector, value) => {
    const input = document.querySelector(selector);
    input.value = String(value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, widthInput, width);
  await page.click(modalApply);
  await expectWidth(page, width);
}

async function expectNotice(page, text) {
  await waitFor(async () => (await page.text('.draft-notice p'))?.includes(text), text);
}

async function verifyDrafts(browser, origin) {
  const projectUrl = origin + '/projects/42';
  const editor = await openPage(browser, projectUrl);
  await editor.click('a[href$="/drawing/new"]');
  await expectWidth(editor, 100);
  const draftUrl = await editor.evaluate(() => location.href);
  assert.match(draftUrl, /\/drawing\/drafts\/[0-9a-f]{32}$/);
  const secondTab = await openPage(browser, draftUrl);
  await expectWidth(secondTab, 100);

  await editWidth(editor, 123.45);
  await expectNotice(editor, 'المسودة محفوظة');
  await editor.click('button[aria-keyshortcuts="Control+Z Meta+Z"]');
  await expectWidth(editor, 100);
  await expectNotice(editor, 'المسودة محفوظة');
  await editor.click('button[aria-keyshortcuts*="Control+Shift+Z"]');
  await expectWidth(editor, 123.45);
  await expectNotice(editor, 'المسودة محفوظة');
  await editor.click('main .back-link');
  await waitFor(async () => (await editor.text(leaveDialog))?.includes('تعديلاتك رح تنحفظ كمسودة'), 'save and leave confirmation');
  assert.equal(await editor.evaluate(() => location.href), draftUrl);
  await editor.click(stayInEditor);
  await waitFor(() => editor.evaluate(selector => !document.querySelector(selector), leaveDialog), 'confirmation closed');
  assert.equal(await editor.evaluate(() => location.href), draftUrl);
  await expectWidth(editor, 123.45);

  await editWidth(secondTab, 131.23);
  await expectNotice(secondTab, 'تغيّرت المسودة بتبويب ثاني');
  await secondTab.click('.draft-notice button');
  await expectNotice(secondTab, 'انحفظت نسخة مستقلة');
  await secondTab.click('.draft-notice a');
  await waitFor(() => secondTab.evaluate(source => location.href !== source, draftUrl), 'independent draft route');
  await expectWidth(secondTab, 131.23);
  await editor.send('Page.reload');
  await expectWidth(editor, 123.45);
  await expectNotice(editor, 'المسودة محفوظة');

  apiUnavailable = true;
  await editWidth(editor, 142.89);
  await editWidth(editor, 153.67);
  await expectNotice(editor, 'المسودة محفوظة');
  await editor.send('Page.reload');
  await expectWidth(editor, 153.67);
  await expectNotice(editor, 'المسودة محفوظة');
  apiUnavailable = false;

  await editor.evaluate(() => {
    window.originalDraftOpen = indexedDB.open;
    indexedDB.open = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
  });
  await editWidth(editor, 160.01);
  await expectNotice(editor, 'تعذّر حفظ التعديلات');
  await editor.click('main .back-link');
  await editor.click(confirmLeave);
  await waitFor(async () => (await editor.text(leaveDialog + ' [role="alert"]'))?.includes('تعذّر حفظ آخر التعديلات'), 'save failure in leave confirmation');
  assert.equal(await editor.evaluate(() => location.href), draftUrl);
  await editor.evaluate(() => { indexedDB.open = window.originalDraftOpen; });
  await editor.click(confirmLeave);
  await waitFor(() => editor.evaluate(selector => document.querySelectorAll(selector).length === 2, draftLinks), 'both draft links');
  assert.ok(await editor.evaluate(() => {
    const draftCell = document.querySelector('.drawing-draft-row td');
    const approvedCell = document.querySelector('tbody tr:not(.drawing-draft-row) td');
    return getComputedStyle(draftCell).backgroundColor !== getComputedStyle(approvedCell).backgroundColor &&
      getComputedStyle(draftCell).borderInlineStartWidth === '4px' &&
      !!document.querySelector('.drawing-draft-icon svg') && !!document.querySelector('.drawing-draft-resume svg');
  }), 'draft rows are visually distinct');
  await editor.click('a[href="' + new URL(draftUrl).pathname + '"]');
  await expectWidth(editor, 160.01);
  await editor.click('main .back-link');
  await waitFor(() => editor.evaluate(selector => document.querySelectorAll(selector).length === 2, draftLinks), 'untouched draft closes without a prompt');
  await editor.click('a[href$="/drawing/1"]');
  await expectWidth(editor, 125);
  assert.match(await editor.text('main h1'), /مسودة تعديل رسم باب الورشة/);
  await editWidth(editor, 129.87);
  await expectNotice(editor, 'المسودة محفوظة');
  assert.equal(await editor.text('.save-draft'), 'حفظ المسودة');
  await editor.click('.save-draft');
  await expectNotice(editor, 'تم حفظ المسودة');
  await editor.click('main .back-link');
  await waitFor(() => editor.evaluate(selector => document.querySelectorAll(selector).length === 3, draftLinks), 'item draft and new drafts');
  assert.match(await editor.text('.detail-metrics'), /\$95\.00/);
  assert.match(await editor.text('tbody tr'), /125 × 200/);
  assert.equal(await editor.evaluate(() => document.querySelectorAll('.drawing-draft-row').length), 2);
  assert.match(await editor.text('tbody tr .attached-draft'), /استئناف التعديل/);
  assert.equal(await editor.evaluate(() => !!document.querySelector('a[href$="/drawing/1"]')), false);

  await editor.click('a[href$="/drawing/1/approved"]');
  await waitFor(async () => (await editor.text('main h1'))?.includes('الرسم المعتمد'), 'approved drawing heading');
  assert.match(await editor.text('.draft-notice'), /125 × 200/);
  assert.match(await editor.text('.approved-drawing .drawing-dimension text'), /125 سم/);
  assert.equal(await editor.evaluate(() => !!document.querySelector('workshop-drawing-workspace, .save-draft')), false);
  await editor.click('main .back-link');
  await editor.click('a[href$="/drawing/drafts/item-1"]');
  await expectWidth(editor, 129.87);
  assert.match(await editor.text('main h1'), /مسودة تعديل رسم باب الورشة/);
  await editWidth(editor, 130.12);
  await editor.click('main .back-link');
  await editor.click(stayInEditor);
  await expectWidth(editor, 130.12);

  const otherProject = await openPage(browser, origin + '/projects/43');
  await otherProject.click('a[href$="/drawing/1"]');
  await expectWidth(otherProject, 125);
  assert.deepEqual(apiWrites, []);
}

async function main() {
  const tempRoot = path.resolve(tmpdir());
  const profile = await mkdtemp(path.join(tempRoot, 'workshop-draft-check-'));
  let browser;
  let chrome;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--disable-background-networking',
      '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    await once(chrome, 'spawn');
    const debugPort = await waitFor(async () => {
      const file = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
      return Number(file.split('\n')[0]);
    }, 'Chrome port');
    browser = await connect(debugPort);
    await verifyDrafts(browser, 'http://127.0.0.1:' + server.address().port);
    console.log('Passed browser draft recovery, manual and exit save, approved drawing isolation, and view grouping.');
  } finally {
    browser?.close();
    if (chrome && chrome.exitCode === null && chrome.pid) {
      const exited = once(chrome, 'exit');
      chrome.kill();
      await exited;
    }
    server.close();
    if (path.dirname(path.resolve(profile)) === tempRoot && path.basename(profile).startsWith('workshop-draft-check-')) {
      await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
