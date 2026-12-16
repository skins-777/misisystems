import { BrowserWindow, screen } from 'electron';
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { simpleGit } from 'simple-git';
import { readRepository } from '../src/diff.mjs';
import { locateInGutter } from '../src/windows.mjs';

// Each case is a one-line Git change shown in a separate, controlled native window.
// Vary the scrolled range, type size, spacing and theme independently of its diff.
const lines = [5, 9, 11, 14, 20, 27, 38, 49, 68, 91, 99, 100, 113, 154, 233, 367, 421, 584, 999, 1032];
const code = n => 'const value' + n + ' = ' + n + ';';

export async function checkGutter(overlay, { pointAt, hide }) {
  await using temp = await mkdtempDisposable(join(tmpdir(), 'miso-matrix-'));
  const git = simpleGit(temp.path);
  const path = join(temp.path, 'miso-ocr-fixture.ts');
  const source = Array.from({ length: 1050 }, (_, n) => code(n + 1));
  await git.init();
  await writeFile(path, source.join('\n'));
  await git.add('miso-ocr-fixture.ts');
  await git.raw(['-c', 'user.name=Miso Test', '-c', 'user.email=test@example.invalid',
    'commit', '--no-gpg-sign', '-m', 'Screen test baseline']);

  const editor = new BrowserWindow({ width: 720, height: 590, frame: false, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  let passed = 0;
  try {
    for (const [i, line] of lines.entries()) {
      const updated = source.with(line - 1, 'const value' + line + ' = ' + (line * 2) + ';');
      await writeFile(path, updated.join('\n'));
      const { steps } = await readRepository(temp.path);
      assert.equal(steps.length, 1);
      const [step] = steps;
      assert.equal(step.line, line);
      const start = Math.max(1, line - 2 - i * 7 % 16);
      const height = [21, 25, 19, 22, 27][i % 5];
      const size = [14, 16, 13, 15, 18][i % 5];
      const dark = i % 2 === 0;
      const rows = updated.slice(start - 1, start + 19).map((text, j) =>
        '<div><span>' + (start + j) + '</span>' + text + '</div>').join('');
      await editor.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
        '<title>miso-ocr-fixture.ts - Miso test</title><style>body {margin:20px;background:' +
        (dark ? '#1f1f1f;color:white' : '#fff;color:#333') + ';font:' + size + 'px/' + height +
        'px Consolas}span {display:inline-block;text-align:right;width:80px;margin-right:30px;color:' +
        (dark ? '#999' : '#626262') + '}</style>' + rows));
      editor.show();
      editor.focus();
      await sleep(i ? 95 : 400);
      const area = editor.getContentBounds();
      const scale = screen.getDisplayMatching(area).scaleFactor;
      const cursor = screen.dipToScreenPoint({ x: area.x + 93, y: area.y + 170 });
      const target = await locateInGutter(cursor, screen.dipToScreenRect(null, area), scale, step);
      if (target.error) {
        console.log('Line', line, 'miss:', target.error);
        continue;
      }
      const { x, y } = screen.screenToDipPoint(target);
      pointAt(step, x, y, area);
      await sleep(490);
      const tipY = await overlay.webContents.executeJavaScript("document.querySelector('#pointer').getBoundingClientRect().y");
      const error = overlay.getContentBounds().y + tipY - (area.y + 20 + (line - start + 0.5) * height);
      console.log('Line', line, 'vertical error', error);
      if (Math.abs(error) <= 4 && overlay.isVisible()) passed++;
      hide();
    }
  } finally {
    editor.destroy();
  }
  console.log('Controlled screen cases:', passed, '/', lines.length);
  assert(passed >= 18, 'Fewer than 90% of controlled screen cases passed');
}
