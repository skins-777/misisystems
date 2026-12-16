import { basename, join } from 'node:path';
import { simpleGit } from 'simple-git';
import parse from 'parse-diff';

export const sampleDir = join(import.meta.dirname, '..', 'sample');
const flags = [
  '--no-ext-diff', '--no-textconv', '--no-color', '--ignore-submodules=all',
  '--src-prefix=a/', '--dst-prefix=b/', '--unified=6'
];

function gitAt(baseDir, options) {
  return simpleGit({
    baseDir, config: ['core.quotePath=false'],
    timeout: { block: 8000 }, ...options
  });
}

// simple-git calls this as (error, result). Git uses exit 1 both when
// --no-index finds a difference and when a path is missing. A patch on
// stdout is the difference. Destructuring `error` instead throws on Linux,
// where that exit has an empty stderr; Windows line-ending hints used to
// skip the throw and hide the same mistake.
export function noIndexDiffError(error, result) {
  const stdout = Buffer.concat(result.stdOut ?? []).toString('utf8');
  if (result.exitCode === 1 && stdout.startsWith('diff ')) return undefined;
  return error;
}

export async function readSample() {
  const git = gitAt(sampleDir, { errors: noIndexDiffError });
  const patch = await git.diff([...flags, '--no-index', '--', 'before/checkout.ts', 'src/checkout.ts']);
  return walkthrough(patch, 'Sample diff', true);
}

export async function readRepository(folder) {
  const git = gitAt(folder);
  if (!(await git.checkIsRepo())) throw new Error('Choose a folder inside a Git repository.');
  const root = (await git.revparse(['--show-toplevel'])).trim();
  const repo = gitAt(root);
  const head = await repo.revparse(['--verify', 'HEAD']).catch(() => null);
  // An unborn branch has no HEAD. Compare against the empty tree without writing any objects.
  const base = head ? 'HEAD' : (await gitAt(root, { input: () => Buffer.alloc(0) })
    .raw(['hash-object', '-t', 'tree', '--stdin'])).trim();
  const patch = await repo.diff([...flags, base, '--']);
  return walkthrough(patch, basename(root));
}

const sampleNotes = new Map([
  ['(sum, item) => sum + item.price * item.quantity,',
    'The old sum counted each item once. Multiplying by quantity means three $8 items now add $24 to the subtotal.'],
  ['const discount = Math.min(coupon, subtotal);',
    'The coupon stops at the subtotal. A $30 coupon on a $20 cart takes off $20, leaving shipping untouched.'],
  ['const shipping = subtotal >= 50 ? 0 : 5;',
    'Shipping is free from $50, before discounts. A $55 cart still ships free after a $10 coupon.']
]);

function describe(row, removed, sample) {
  const code = row.text.trim();
  const note = sample && sampleNotes.get(code);
  if (note) return note;
  // Only report verifiable text changes until a model is connected.
  const quote = s => '“' + (s.length > 74 ? s.slice(0, 73) + '…' : s) + '”';
  if (removed?.trim()) return 'Replaced ' + quote(removed.trim()) + ' with ' + quote(code) + '.';
  return 'Added ' + quote(code) + ' on line ' + row.line + '.';
}

export function walkthrough(patch, name, sample = false) {
  if (patch.length > 2_000_000) throw new Error('This diff is too large for the preview. Try a smaller change.');
  const files = [];
  const steps = [];
  for (const file of parse(patch)) {
    if (file.deleted || !file.to || file.to === '/dev/null') continue;
    const rows = [];
    const start = steps.length;
    for (const chunk of file.chunks) {
      if (rows.length || chunk.newStart > 1) rows.push({ type: 'gap' });
      let removed = [];
      let added = 0;
      for (const change of chunk.changes) {
        if (change.content.startsWith('\\ No newline')) continue;
        const row = {
          type: change.type,
          line: change.type === 'normal' ? change.ln2 : change.ln,
          text: change.content.slice(1).replace(/\r$/, '')
        };
        if (row.type === 'del') {
          if (added) removed = [];
          added = 0;
          removed.push(row.text);
        } else if (row.type === 'add') {
          if (row.text.trim()) {
            row.step = steps.length;
            steps.push({
              file: file.to, line: row.line,
              explanation: describe(row, removed[added], sample),
              confidence: 1
            });
          }
          added++;
        } else {
          removed = [];
          added = 0;
        }
        rows.push(row);
      }
    }
    if (steps.length > start) {
      files.push({ path: file.to, rows, start, additions: file.additions, deletions: file.deletions });
    }
  }
  return { name, sample, files, steps };
}
