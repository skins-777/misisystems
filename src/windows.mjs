import { execFile } from 'node:child_process';
import { mkdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = join(import.meta.dirname, '..');
const helper = join(root, 'out', 'MisoGutter.exe');

// Use the Windows .NET Framework compiler. No separate SDK or download.
export async function buildGutter() {
  const source = join(root, 'native', 'Gutter.cs');
  const built = await stat(helper).catch(() => null);
  if (built && built.mtimeMs >= (await stat(source)).mtimeMs) return;
  const net = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const metadata = join(process.env.SystemRoot, 'System32', 'WinMetadata');
  const refs = [
    ...['System.Runtime', 'System.Runtime.WindowsRuntime', 'System.Runtime.InteropServices.WindowsRuntime',
      'System.Threading.Tasks'].map(name => join(net, name + '.dll')),
    ...['Foundation', 'Graphics', 'Media', 'Globalization', 'Storage'].map(name =>
      join(metadata, 'Windows.' + name + '.winmd'))
  ];
  await mkdir(join(root, 'out'), { recursive: true });
  await exec(join(net, 'csc.exe'), ['/nologo', '/out:' + helper, ...refs.map(r => '/r:' + r), source],
    { windowsHide: true, timeout: 12000 });
}

// A direct hit needs two neighbors. For a missed digit, only interpolate between
// known numbers when an independent adjacent pair confirms the same line height.
export function matchNumber(words, line, cursorX, scale) {
  const near = words.filter(w => Math.abs(w.x - cursorX) <= 44 * scale &&
    Math.abs(w.line - line) <= 9).sort((a, b) => a.y - b.y);
  const column = w => near.filter(n => Math.abs(n.x - w.x) <= 5 * scale);
  const pitch = (a, b) => (b.y - a.y) / (b.line - a.line);
  const valid = h => h >= 10 * scale && h <= 45 * scale;
  const tip = (w, y) => ({ x: Math.round(w.x + 5 * scale), y: Math.round(y) });
  const hits = near.filter(w => w.line === line &&
    column(w).filter(n => valid(pitch(w, n))).length >= 2);
  if (hits.length) return hits.length === 1 ? tip(hits[0], hits[0].y) : null;

  const estimates = [];
  for (const a of near) {
    if (a.line >= line) continue;
    const group = column(a);
    const b = group.find(w => w.line > line);
    if (!b || b.line - a.line > 8) continue;
    const height = pitch(a, b);
    if (!valid(height)) continue;
    const predicted = n => a.y + (n - a.line) * height;
    const fits = n => Math.abs(predicted(n.line) - n.y) <= 2 * scale;
    if (group.some(n => n.y >= a.y && n.y <= b.y && !fits(n))) continue;
    const supporting = group.filter(fits);
    if (supporting.length < 4 || !supporting.some((n, i) => n.line + 1 === supporting[i + 1]?.line)) continue;
    estimates.push(tip(a, predicted(line)));
  }
  const first = estimates[0];
  if (!first || estimates.some(p => Math.abs(first.y - p.y) > 2 * scale)) return null;
  return first;
}

export async function locateInGutter(cursor, bounds, scale, step, signal) {
  await buildGutter();
  const half = Math.min(124, Math.round(56 * scale));
  const x = Math.max(bounds.x, cursor.x - half);
  const y = Math.max(bounds.y, cursor.y - 1200);
  const w = Math.min(bounds.x + bounds.width, cursor.x + Math.round(half / 2)) - x;
  const h = Math.min(bounds.y + bounds.height, cursor.y + 1200) - y;
  const args = [x, y, w, h, cursor.x, cursor.y, basename(step.file), step.line < 10 ? 'short' : 'normal'];
  const { stdout } = await exec(helper, args.map(String),
    { signal, timeout: 6500, windowsHide: true });
  if (stdout.trim() === 'file') {
    return { error: 'Open ' + basename(step.file) + ' in the active window and hover over its line numbers.' };
  }
  if (stdout.trim() === 'outside') return { error: 'Move your mouse over the active editor’s line numbers and try again.' };
  if (stdout.trim() === 'changed') return { error: 'The active file changed. Keep the editor in front while I check the line.' };
  const words = stdout.trim().split(/\r?\n/).filter(Boolean).map(row => {
    const [line, x, y] = row.split(' ').map(Number);
    return { line, x, y };
  });
  return matchNumber(words, step.line, cursor.x, scale) ??
    { error: 'I couldn’t verify line ' + step.line + '. Keep it and a few nearby line numbers visible, then try again.' };
}

// Only matching indices leave the helper. The foreground title stays local to it.
export async function activeFile(files) {
  await buildGutter();
  const check = exec(helper, ['--match'], { windowsHide: true, timeout: 3500 });
  check.child.stdin.on('error', () => {});
  check.child.stdin.end(files.map(f => basename(f.path)).join('\n'));
  const matches = (await check).stdout.trim().split(/\s+/).filter(Boolean);
  return matches.length === 1 ? files[Number(matches[0])] : null;
}
