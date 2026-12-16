import { BrowserWindow, globalShortcut, screen } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildGutter } from '../src/windows.mjs';
import { checkGutter } from './matrix.mjs';

const evaluate = (win, js) => win.webContents.executeJavaScript(js);
const byId = id => 'document.getElementById("' + id + '")';

async function measure(viewer, overlay, line) {
  const row = await evaluate(viewer, `(() => {
    const row = document.querySelector('.row.active');
    if (!row) return document.querySelector('#notice').textContent || 'no selected row';
    const box = row.querySelector('.source').getBoundingClientRect();
    return { line: +row.querySelector('.num').textContent, x: box.right, y: box.top + box.height/2 };
  })()`);
  const tip = await evaluate(overlay, `(() => {
    const p = document.querySelector('#pointer');
    const box = p.getBoundingClientRect();
    return { x: box.left, y: box.top, hidden: p.hidden, line: document.querySelector('#line').textContent };
  })()`);
  console.log('Line check', row, tip, {top: overlay.isAlwaysOnTop(), visible: overlay.isVisible(), focus: viewer.isFocused()});
  assert.equal(row.line, line);
  assert.equal(tip.line, 'Line ' + line);
  assert(!tip.hidden && overlay.isVisible() && overlay.isAlwaysOnTop());
  assert(!overlay.isFocusable() && viewer.isFocused());
  const a = viewer.getContentBounds(), b = overlay.getContentBounds();
  assert(Math.abs(a.y + row.y - b.y - tip.y) <= 1.5);
  assert(Math.abs(a.x + row.x + 12 - b.x - tip.x) <= 1.5);
}

async function capture(viewer, overlay) {
  const a = viewer.getContentBounds(), b = overlay.getContentBounds();
  const frame = await viewer.webContents.capturePage();
  const layer = await overlay.webContents.capturePage({
    x: a.x - b.x, y: a.y - b.y, width: a.width, height: a.height
  });
  await mkdir('out', { recursive: true });
  // Combine captures of just the two application surfaces for a preview.
  const preview = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await preview.loadURL('about:blank');
    const png = await evaluate(preview, `(async () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const urls = ['${frame.toDataURL()}', '${layer.toDataURL()}'];
      for (const [index, url] of urls.entries()) {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (index === 0) {
          canvas.width = image.width;
          canvas.height = image.height;
        }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      }
      return canvas.toDataURL().split(',')[1];
    })()`);
    await writeFile('out/preview.png', Buffer.from(png, 'base64'));
  } finally {
    preview.destroy();
  }
}

export async function checkDock(dock, desktop, viewer, overlay) {
  await mkdir('out', { recursive:true });
  await sleep(1400);
  const image = await dock.webContents.capturePage();
  assert(image.toPNG().length > 8000);
  await writeFile('out/mochi.png', image.toPNG());
  await checkEditorMode(viewer, overlay, desktop.invoke, true);
  desktop.openViewer();
  await sleep(950);
  viewer.close();
  assert(dock.isVisible() && globalShortcut.isRegistered('Control+Alt+M'));
  console.log('Desktop companion returned from viewer');
}

async function checkEditorMode(viewer, overlay, scan, fromDock = false) {
  if (!fromDock) {
    await evaluate(viewer, byId('next') + '.click()');
    await evaluate(viewer, byId('editor') + '.click()');
    await sleep(150);
    assert(await evaluate(viewer, byId('help') + '.open'));
  }
  assert(globalShortcut.isRegistered('Control+Alt+M'));
  assert(!overlay.isVisible());
  const editor = new BrowserWindow({ width: 800, height: 520, frame: false, show: false });
  try {
    const text = await readFile('sample/src/checkout.ts', 'utf8');
    await editor.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
      '<title>checkout.ts - Miso test</title><style>body {background:#1e1e1e;color:white;font:14px/20px Consolas;margin:30px;white-space:pre}span {color:#858585;display:inline-block;width:60px;margin-right:26px;text-align:right}</style>'));
    await evaluate(editor, `document.body.replaceChildren(...${JSON.stringify(text)}.split('\\n').map((line, i) => {
      const div = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = i + 1;
      div.append(label, line);
      return div;
    }));`);
    editor.show();
    editor.focus();
    await sleep(350);
    const area = editor.getContentBounds();
    console.log('Sample editor', editor.isFocused(), editor.getTitle(), area);
    // Invoke the registered handler with a known gutter coordinate. Never move the user's mouse.
    await scan({ x: area.x + 85, y: area.y + 180 });
    await sleep(510);
    const actual = await evaluate(overlay, "document.querySelector('#pointer').getBoundingClientRect().y");
    const label = await evaluate(overlay, "document.querySelector('#line').textContent");
    assert.equal(label, 'Line 5', await evaluate(overlay, "document.querySelector('p').textContent"));
    assert(Math.abs(actual + overlay.getContentBounds().y - area.y - 120) <= 4);
    assert(editor.isFocused());
    await scan();
    assert(!overlay.isVisible() && globalShortcut.isRegistered('Control+Alt+M') === fromDock);
    console.log('Sample editor mode located line 5 and dismissed');
  } finally {
    editor.destroy();
  }
}

async function checkThrough(overlay) {
  await buildGutter();
  const corner = overlay.getContentBounds();
  const card = await evaluate(overlay, "document.querySelector('section').getBoundingClientRect().toJSON()");
  const point = screen.dipToScreenPoint({
    x: Math.round(corner.x + card.x + 45), y: Math.round(corner.y + card.y + 50)
  });
  await promisify(execFile)('out/MisoGutter.exe', ['--hit-test', String(point.x), String(point.y)], { windowsHide: true });
  console.log('OS hit test through the opaque card reached the underlying window');
}

export async function runSmoke(viewer, overlay, controls) {
  viewer.focus();
  for (let i = 0; i < 80 && !overlay.isVisible(); i++) await sleep(100);
  await sleep(650);
  await measure(viewer, overlay, 5);
  await capture(viewer, overlay);
  viewer.focus();
  await sleep(250);
  if (process.platform === 'win32') await checkThrough(overlay);
  await evaluate(viewer, byId('next') + '.click()');
  await sleep(530);
  await measure(viewer, overlay, 9);
  await evaluate(viewer, byId('next') + '.click()');
  await sleep(530);
  await measure(viewer, overlay, 11);
  await evaluate(viewer, byId('toggle') + '.click()');
  await sleep(100);
  assert(!overlay.isVisible());
  if (process.platform === 'win32') {
    await checkEditorMode(viewer, overlay, controls.scan);
    await checkGutter(overlay, controls);
  }
  console.log('Miso smoke passed');
}
