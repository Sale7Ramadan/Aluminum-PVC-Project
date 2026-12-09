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
const savedDrafts = new Map();

function sendJson(response, status, value) {
  return response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
}

async function draftRequest(request, response, url, match) {
  const projectId = Number(match[1]);
  const draftId = match[2];
  if (request.method === 'GET' && !draftId) {
    const summaries = [...savedDrafts.values()].filter(draft => draft.projectId === projectId)
      .map(({ design: _design, ...summary }) => summary);
    return sendJson(response, 200, summaries);
  }
  if (request.method === 'GET') {
    const draft = savedDrafts.get(projectId + '/' + draftId);
    return draft ? sendJson(response, 200, draft) : response.writeHead(404).end();
  }

  if (request.method === 'DELETE') {
    const key = projectId + '/' + draftId;
    const draft = savedDrafts.get(key);
    if (!draft || draft.revision !== Number(url.searchParams.get('revision'))) return response.writeHead(409).end();
    savedDrafts.delete(key);
    return response.writeHead(204).end();
  }

  let body = '';
  for await (const chunk of request) body += chunk;
  const input = JSON.parse(body);
  const key = projectId + '/' + (draftId ?? input.draftId);
  const previous = savedDrafts.get(key);
  if ((request.method === 'POST' && previous) ||
      (request.method === 'PUT' && previous?.revision !== input.revision)) {
    return response.writeHead(409).end();
  }

  const draft = {
    projectId, draftId: draftId ?? input.draftId,
    itemId: previous ? previous.itemId : input.itemId,
    revision: (previous?.revision ?? 0) + 1,
    updatedAt: new Date().toISOString(), design: input.design,
  };
  savedDrafts.set(key, draft);
  return sendJson(response, previous ? 200 : 201, draft);
}
let apiUnavailable = false;

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const { pathname } = url;
  if (pathname === '/api/auth/session') return response.writeHead(204).end();
  if (pathname.startsWith('/api/')) {
    if (request.method !== 'GET') apiWrites.push(pathname);
    if (apiUnavailable) return response.writeHead(503).end();
    const draft = /^\/api\/projects\/(42|43)\/drawing-drafts(?:\/([^/]+))?$/.exec(pathname);
    if (draft) return draftRequest(request, response, url, draft);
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

async function openPage(browser, url, browserContextId) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId });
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

async function verifyWorkbench(page) {
  const viewport = (width, height) => page.send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  });
  const controls = '[aria-controls="drawing-tools-panel"]';
  const inspectorButton = '[aria-controls="drawing-workspace-inspector"]';
  const tools = '#drawing-tools-panel';
  const inspector = '#drawing-workspace-inspector';
  const visible = selector => page.evaluate(selector => {
    const element = document.querySelector(selector);
    return !!element?.getClientRects().length && getComputedStyle(element).visibility === 'visible';
  }, selector);
  const board = '.workspace-view .drawing-canvas';
  const catalog = '#drawing-catalog-panel';
  const library = '[data-drawing-library]';
  const templates = '[data-drawing-templates]';
  const catalogBack = catalog + ' .drawing-catalog-heading button';
  const catalogScroll = catalog + ' .drawing-catalog-scroll';
  const glass = '[data-library-preset="fixed-glass"] .library-thumbnail';
  const drawingSection = '.workspace-view .section-face';
  const assemblyDialog = 'workshop-drawing-assembly-controls dialog[open]';
  const undo = 'button[aria-keyshortcuts="Control+Z Meta+Z"]';
  const pageHeight = () => page.evaluate(() => document.documentElement.scrollHeight);
  const artwork = () => page.evaluate(selector => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x, y, width, height };
  }, board);

  async function coordinates(source, target) {
    return page.evaluate(selectors => selectors.map(selector => {
      const rect = document.querySelector(selector).getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }), [source, target]);
  }

  async function dragCard(card, target, expectedPreview) {
    const [from, to] = await coordinates(card, target);
    const beforeDrag = await artwork();
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', buttons: 0, ...from });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...from });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: from.x - 2, y: from.y });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: from.x - 22, y: from.y });
    await waitFor(() => visible('.assembly-drag-label'), 'drag started from the card thumbnail');
    assert.deepEqual(await artwork(), beforeDrag, 'starting a drag does not move the drawing');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, ...to });
    await waitFor(() => visible(expectedPreview), 'library drop preview inside the drawing');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...to });
  }

  async function verifyCatalogSize(beforeHeight) {
    assert.ok((await pageHeight()) <= beforeHeight, 'opening the catalog does not lengthen the page');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
    const bounds = await page.evaluate((catalog, board) => {
      const panel = document.querySelector(catalog).getBoundingClientRect();
      const canvas = document.querySelector(board).getBoundingClientRect();
      return { panelLeft: panel.left, canvasRight: canvas.right, panelHeight: panel.height, viewportHeight: innerHeight };
    }, catalog, board);
    assert.ok(bounds.panelLeft >= bounds.canvasRight - 1, 'the catalog stays to the right of the drawing');
    assert.ok(bounds.panelHeight <= bounds.viewportHeight * 0.7 + 1, 'the catalog is bounded by available viewport height');
  }

  await viewport(1440, 1000);
  await waitFor(() => page.evaluate(() => {
    const bounds = selector => document.querySelector(selector)?.getBoundingClientRect();
    const tools = bounds('#drawing-tools-panel');
    const board = bounds('.drawing-canvas');
    const inspector = bounds('#drawing-workspace-inspector');
    const toolbar = bounds('.viewport-toolbar');
    return !!(tools?.width && board?.width && inspector?.width && toolbar?.width &&
      tools.left >= board.right - 1 && inspector.right <= board.left + 1 &&
      toolbar.top >= board.bottom - 1);
  }), 'drawing between the desktop tools and properties, with viewport controls underneath');
  assert.equal(await visible(controls), false);
  assert.equal(await visible(inspectorButton), false);

  await page.click('[data-viewport-zoom="in"]');
  await waitFor(async () => (await page.text('.zoom-level')) !== '100%', 'zoom increased');
  await page.click('[data-viewport-pan]');
  await waitFor(() => visible('[data-viewport-direction="right"]'), 'pan arrows visible');
  const beforePan = await page.evaluate(() => document.querySelector('[data-drawing-surface]').getAttribute('viewBox'));
  await page.click('[data-viewport-direction="right"]');
  await waitFor(() => page.evaluate(previous =>
    document.querySelector('[data-drawing-surface]').getAttribute('viewBox') !== previous, beforePan), 'drawing panned');
  await page.click('[data-drawing-select-mode]');
  await waitFor(async () => !(await visible('[data-viewport-direction="right"]')), 'selection mode restored');
  await page.click('[data-viewport-reset]');
  await waitFor(async () => (await page.text('.zoom-level')) === '100%', 'fit to screen restored');

  const closeDialog = async description => {
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor(async () => !(await visible('dialog[open]')), description);
  };
  const desktopHeight = await pageHeight();
  const desktopArt = await artwork();
  await page.click(library);
  await waitFor(() => visible(glass), 'library presets visible');
  await verifyCatalogSize(desktopHeight);
  assert.deepEqual(await artwork(), desktopArt, 'opening the catalog leaves the desktop drawing in place');
  assert.equal(await visible('[data-drawing-select-mode]'), false);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#drawing-assembly-library h3')]
    .map(heading => heading.textContent.trim())), ['الألواح والدرف', 'القواطع الجزئية', 'القواطع كاملة المدى']);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.library-options')]
    .every(group => getComputedStyle(group).gridTemplateColumns.trim().split(/\s+/).length === 2)), true);
  await dragCard(glass, drawingSection, '.assembly-drop-highlight.drop-target');
  await waitFor(() => visible(assemblyDialog), 'assembly dialog after dragging from the tool rail');
  await closeDialog('assembly dialog closed');

  await page.click('[data-library-preset="fixed-glass"] button');
  const section = await page.evaluate(() => {
    const bounds = document.querySelector('.workspace-view .section-face').getBoundingClientRect();
    return { x: bounds.left + bounds.width * 0.4, y: bounds.top + bounds.height * 0.4 };
  });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...section });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...section });
  await waitFor(() => visible(assemblyDialog), 'assembly dialog after clicking a card and section');
  await closeDialog('assembly dialog closed');

  await viewport(1440, 640);
  const fullDivider = '[data-library-preset="full-vertical"] .library-thumbnail';
  await page.evaluate(selector => {
    const scroller = document.querySelector(selector);
    scroller.scrollTop = scroller.scrollHeight;
  }, catalogScroll);
  assert.ok(await page.evaluate(selector => document.querySelector(selector).scrollTop > 0, catalogScroll));
  await dragCard(fullDivider, drawingSection, '.workspace-view [data-divider-placement-guide]');
  const drawnDivider = '.workspace-view .drawing-divider';
  await waitFor(() => visible(drawnDivider), 'full-span divider inserted from the scrolled catalog');
  await page.click(undo);
  await waitFor(async () => !(await visible(drawnDivider)), 'divider insertion undone');
  await viewport(1440, 1000);

  await page.click(catalogBack);
  await waitFor(() => visible('[data-drawing-select-mode]'), 'drawing tools restored');
  assert.equal(await visible(catalog), false);
  assert.equal(await page.evaluate(selector => document.activeElement.matches(selector), library), true);

  const beforeTemplates = { height: await pageHeight(), art: await artwork() };
  await page.click(templates);
  const template = catalog + ' workshop-drawing-template-controls';
  await waitFor(() => visible(template), 'starter templates in the tool rail');
  await verifyCatalogSize(beforeTemplates.height);
  assert.deepEqual(await artwork(), beforeTemplates.art);
  assert.equal(await visible('dialog[open]'), false);
  await page.click(template + ' input[value="hinged-door"]');
  const applyTemplate = template + ' button[type="submit"]';
  assert.equal(await page.evaluate(selector => document.querySelector(selector).disabled, applyTemplate), true);
  await page.click(template + ' #drawing-template-confirm');
  await page.click(applyTemplate);
  await expectWidth(page, 90);
  await waitFor(() => visible(templates), 'drawing tools restored after applying a template');
  await page.click(undo);
  await expectWidth(page, 100);

  await viewport(390, 844);
  await waitFor(() => visible(controls), 'compact layout toggles visible');
  assert.equal(await visible(tools), false);
  assert.equal(await visible(inspector), false);
  await page.click(controls);
  await waitFor(() => visible(tools), 'compact tools opened');
  assert.equal(await visible('[data-viewport-pan]'), true);
  const compactHeight = await pageHeight();
  await page.click(library);
  await waitFor(() => visible(glass), 'library stays beside the compact drawing');
  await verifyCatalogSize(compactHeight);
  await viewport(390, 500);
  assert.deepEqual(await page.evaluate(selector => {
    const scroller = document.querySelector(selector);
    const pageScroll = window.scrollY;
    scroller.scrollTop = scroller.scrollHeight;
    const snapshot = {
      internalScroll: scroller.scrollTop > 0 && getComputedStyle(scroller).overflowY === 'auto',
      pageStayed: window.scrollY === pageScroll,
    };
    scroller.scrollTop = 0;
    return snapshot;
  }, catalogScroll), { internalScroll: true, pageStayed: true });
  await viewport(390, 844);

  await page.evaluate(selector => document.querySelector(selector).scrollIntoView({ block: 'center' }), board);
  const [touchStart, touchTarget] = await coordinates(glass, drawingSection);
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touchStart] });
  await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchStart.x - 24, y: touchStart.y }] });
  await waitFor(() => visible('.assembly-drag-label'), 'touch drag started from the card thumbnail');
  await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touchTarget] });
  await waitFor(() => visible('.assembly-drop-highlight.drop-target'), 'touch drop target beside the catalog');
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFor(() => visible(assemblyDialog), 'assembly dialog after dragging by touch');
  await closeDialog('touch assembly dialog closed');

  await page.click(catalogBack);
  await waitFor(() => visible(templates), 'compact tools restored');
  await page.click(templates);
  await waitFor(() => visible(template), 'starter templates stay beside the compact drawing');
  await verifyCatalogSize(compactHeight);
  await page.click(catalogBack);
  await page.click(controls);
  await waitFor(async () => !(await visible(tools)), 'compact tools closed');
  await page.click(inspectorButton);
  await waitFor(() => visible(inspector + ' #drawing-target'), 'compact properties opened');
  await page.click(inspectorButton);
  await waitFor(async () => !(await visible(inspector)), 'compact properties closed');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
  await viewport(1440, 1000);
}

async function verifyDrafts(browser, origin) {
  const projectUrl = origin + '/projects/42';
  const editor = await openPage(browser, projectUrl);
  await editor.click('a[href$="/drawing/new"]');
  await expectWidth(editor, 100);
  await verifyWorkbench(editor);
  const draftUrl = await editor.evaluate(() => location.href);
  const draftPath = new URL(draftUrl).pathname;
  assert.match(draftPath, /\/drawing\/drafts\/[0-9a-f]{32}$/);

  await editWidth(editor, 123.45);
  await expectNotice(editor, 'المسودة محفوظة على هالمتصفّح');
  await editor.click('button[aria-keyshortcuts="Control+Z Meta+Z"]');
  await expectWidth(editor, 100);
  await editor.click('button[aria-keyshortcuts*="Control+Shift+Z"]');
  await expectWidth(editor, 123.45);
  await editor.click('main .back-link');
  await waitFor(() => editor.text(leaveDialog), 'leave confirmation');
  await editor.click(stayInEditor);
  await expectWidth(editor, 123.45);

  apiUnavailable = true;
  await editWidth(editor, 153.67);
  await expectNotice(editor, 'المسودة محفوظة على هالمتصفّح');
  await editor.send('Page.reload');
  await expectWidth(editor, 153.67);
  await editor.click('.save-draft');
  await expectNotice(editor, 'تعذّر الاتصال بالخادم');
  apiUnavailable = false;

  const project = await openPage(browser, projectUrl);
  await waitFor(() => project.text('.drawing-draft-row .draft-upload'), 'local draft in project');
  const draftBeforeImport = await project.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('workshop-drawing-drafts', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const drafts = db.transaction('drafts', 'readwrite').objectStore('drafts');
      const cursor = drafts.openCursor();
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) {
          db.close();
          reject(new Error('legacy draft missing'));
          return;
        }
        const { projectId, draftId, itemId, updatedAt, revision, designJson } = entry.value;
        const legacy = { projectId, draftId, itemId, updatedAt, revision, designJson };
        entry.update(legacy);
        resolve(legacy);
        db.close();
      };
    };
  }));
  await project.click('.drawing-draft-row .draft-upload');
  await waitFor(async () => (await project.text('.drawing-draft-row')).includes('محفوظة على الخادم'), 'imported draft');
  const retained = await project.evaluate(id => new Promise((resolve, reject) => {
    const open = indexedDB.open('workshop-drawing-drafts', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('drafts').objectStore('drafts').get([42, id]);
      read.onsuccess = () => { resolve(read.result); db.close(); };
      read.onerror = () => reject(read.error);
    };
  }), draftBeforeImport.draftId);
  assert.equal(retained.designJson, draftBeforeImport.designJson);
  assert.equal(retained.uploaded, true);

  const { browserContextId } = await browser.send('Target.createBrowserContext');
  const second = await openPage(browser, projectUrl, browserContextId);
  const serverLink = 'a[href="' + draftPath + '?source=server"]';
  await second.click(serverLink);
  await expectWidth(second, 153.67);
  await project.click(serverLink);
  await expectWidth(project, 153.67);

  await editWidth(project, 160.01);
  await project.click('.save-draft');
  await expectNotice(project, 'المسودة محفوظة على الخادم');
  await editWidth(second, 131.23);
  await second.click('.save-draft');
  await expectNotice(second, 'المسودة تغيّرت أو انحذفت على الخادم');
  const newest = await openPage(browser, draftUrl + '?source=server');
  await expectWidth(newest, 160.01);
  await second.click('.draft-notice button:last-of-type');
  await expectNotice(second, 'المسودة محفوظة على الخادم');
  await second.click('.draft-notice a');
  await expectWidth(second, 131.23);

  const itemEditor = await openPage(browser, projectUrl);
  await itemEditor.click('a[href$="/drawing/1"]');
  await expectWidth(itemEditor, 125);
  await editWidth(itemEditor, 129.87);
  await itemEditor.click('main .back-link');
  await itemEditor.click(confirmLeave);
  await waitFor(() => itemEditor.evaluate(selector => document.querySelectorAll(selector).length === 3, draftLinks),
    'both new server drafts and the linked draft');

  assert.match(await itemEditor.text('.detail-metrics'), /\$95\.00/);
  assert.match(await itemEditor.text('.project-item-row'), /125 × 200/);
  assert.match(await itemEditor.text('.attached-draft'), /محفوظة على الخادم/);
  assert.equal(await itemEditor.evaluate(() => {
    const item = document.querySelector('.project-item-row');
    const draft = document.querySelector('.attached-draft');
    return item?.cells.length === 4 && item.nextElementSibling === draft && draft.cells[0].colSpan === 4 &&
      !!item.cells[3].querySelector('a[href$="/approved"]') && !!draft.querySelector('.drawing-draft-resume');
  }), true, 'the linked draft follows its approved item in a row spanning the table');

  const setWidth = width => itemEditor.send('Emulation.setDeviceMetricsOverride', {
    width, height: 920, deviceScaleFactor: 1, mobile: false,
  });
  await setWidth(1400);
  assert.equal(await itemEditor.evaluate(() => {
    const info = document.querySelector('.attached-draft .drawing-draft-name').getBoundingClientRect();
    const actions = document.querySelector('.attached-draft-actions').getBoundingClientRect();
    return actions.right <= info.left && Math.abs(info.top + info.height / 2 - actions.top - actions.height / 2) <= 1;
  }), true, 'the desktop draft details and actions share a line');
  await setWidth(390);
  assert.equal(await itemEditor.evaluate(() => {
    const table = document.querySelector('.project-items-table').closest('.table-scroll');
    const strip = document.querySelector('.attached-draft-strip');
    return table.scrollWidth <= table.clientWidth + 1 && strip.scrollWidth <= strip.clientWidth + 1;
  }), true, 'the project table and linked draft fit the mobile layout');
  await setWidth(1400);

  await itemEditor.click('.attached-draft .drawing-draft-resume');
  await expectWidth(itemEditor, 129.87);
  await itemEditor.click('main .back-link');
  await itemEditor.click('a[href$="/drawing/1/approved"]');
  await waitFor(async () => (await itemEditor.text('main h1'))?.includes('الرسم المعتمد'), 'approved drawing heading');
  assert.match(await itemEditor.text('.approved-drawing .drawing-dimension text'), /125 سم/);
  assert.equal(await itemEditor.evaluate(() => !!document.querySelector('workshop-drawing-workspace, .save-draft')), false);

  await itemEditor.click('main .back-link');
  await itemEditor.click('.attached-draft .danger-action');
  await itemEditor.click('dialog[open] .btn-error');
  await waitFor(() => itemEditor.text('.success-notice'), 'draft deletion');
  assert.match(await itemEditor.text('.success-notice'), /تم حذف المسودة/);
  assert.match(await itemEditor.text('.detail-metrics'), /\$95\.00/);

  const other = await openPage(browser, origin + '/projects/43');
  await other.click('a[href$="/drawing/1"]');
  await expectWidth(other, 125);
  assert.ok(apiWrites.length > 0 && apiWrites.every(path => path.includes('/drawing-drafts')));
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
    console.log('Passed desktop and compact editor layout, independent catalog scrolling, mouse and touch placement, template confirmation and undo, and draft recovery.');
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
