const $ = id => document.getElementById(id);
const api = window.miso;
let diff, index = 0, currentFile, active, noticeTimeout;
let enabled = true, pending = false;
let avatar;
function showAvatar(parent) {
  $(parent).prepend($('avatar'));
  avatar ??= import('./mochi.mjs').then(({createMochi})=>createMochi($('avatar')));
}

function notify(message) {
  clearTimeout(noticeTimeout);
  $('notice').hidden = !message;
  $('notice').textContent = message;
  noticeTimeout = setTimeout(() => { $('notice').hidden = true; }, 4800);
}

function locate() {
  if (!enabled || !active || $('help').open || pending) return api.locate(null);
  const box = active.querySelector('.source').getBoundingClientRect();
  const view = document.querySelector('main').getBoundingClientRect();
  const y = Math.round(box.top + box.height / 2);
  if (y < view.top || y > view.bottom) return api.locate(null);
  const x = Math.min(Math.max(32, box.right + 12), view.right - 48);
  api.locate({ x, y, index, top: view.top, bottom: view.bottom });
}

function highlight(element, text) {
  const pattern = /(\/\/.*|# .*$)|("[^"]*"|'[^']*')|\b(const|let|var|type|import|from|def|if|else|throw|new|return|function|async|await|export|class|public|private|interface|for|of|in|as)\b|\b(\w+)(?=\()|\b(number|boolean|string|[A-Z]\w*)\b|\b(\d+|true|false|null|undefined)\b/g;
  const styles = ['comment', 'string', 'kw', 'fn', 'kind', 'value'];
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    element.append(text.slice(start, match.index));
    const token = document.createElement('span');
    token.className = styles[match.slice(1).findIndex(Boolean)];
    token.textContent = match[0];
    element.append(token);
    start = match.index + match[0].length;
  }
  element.append(text.slice(start));
}

function showFile(file) {
  currentFile = file;
  const parts = file.path.split('/');
  const name = parts.pop();
  $('directory').textContent = parts.length ? parts.join(' / ') + ' /' : '';
  $('filename').textContent = name;
  $('type').textContent = name.includes('.') ? name.split('.').pop().slice(0, 4).toUpperCase() : '·';
  $('files').value = file.path;
  $('plus').textContent = '+' + file.additions;
  $('minus').textContent = '−' + file.deletions;

  const rows = document.createDocumentFragment();
  for (const row of file.rows) {
    const line = document.createElement('div');
    line.className = 'row ' + row.type;
    rows.append(line);
    if (row.type === 'gap') {
      line.textContent = '•••';
      continue;
    }
    if (row.step != null) {
      line.dataset.step = row.step;
      line.title = 'Point to line ' + row.line;
    }
    for (const kind of ['num', 'sign', 'source']) {
      const cell = document.createElement('span');
      cell.className = kind;
      if (kind === 'num') cell.textContent = row.line;
      if (kind === 'sign') cell.textContent = { del: '−', add: '+', normal: ' ' }[row.type];
      if (kind === 'source') highlight(cell, row.text);
      line.append(cell);
    }
  }
  $('code').replaceChildren(rows);
  const main = document.querySelector('main');
  main.scrollTo(0, 0);
}

function toggle(value) {
  enabled = value;
  $('toggle').setAttribute('aria-pressed', String(enabled));
  $('toggle').querySelector('span').textContent = enabled ? 'Hide Mochi' : 'Show Mochi';
  locate();
}

function go(next) {
  if (!diff?.steps[next]) return;
  index = next;
  const step = diff.steps[index];
  if (currentFile?.path !== step.file) showFile(diff.files.find(f => f.path === step.file));
  active?.classList.remove('active');
  active = document.querySelector('[data-step="' + index + '"]');
  active.classList.add('active');
  const count = diff.steps.length;
  $('prev').disabled = !index;
  $('next').disabled = count === 1;
  $('next').querySelector('span').textContent = index === count - 1 ? 'Start over' : 'Next change';
  $('position').textContent = (index + 1) + ' of ' + count;
  $('dots').replaceChildren();
  if (count <= 10) {
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('i');
      dot.className = i < index ? 'done' : i === index ? 'current' : '';
      $('dots').append(dot);
    }
  }
  const box = active.getBoundingClientRect();
  const view = document.querySelector('main').getBoundingClientRect();
  if (box.top < view.top + 8 || box.bottom > view.bottom - 8) {
    active.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  toggle(true);
}

async function load(source) {
  if (pending) return;
  pending = true;
  locate();
  notify('');
  try {
    const data = await api.load(source);
    if (!data) return;
    if (data.error) return notify(data.error);
    diff = data;
    currentFile = active = null;
    $('repo').textContent = data.name;
    $('sample').hidden = data.sample;
    $('reveal').hidden = !data.sample;
    const empty = !data.steps.length;
    $('empty').hidden = !empty;
    if (empty) showAvatar('empty');
    document.querySelector('main').hidden = empty;
    for (const id of ['path', 'editor', 'next', 'prev', 'toggle', 'dots', 'position', 'plus', 'minus']) {
      $(id).hidden = empty;
    }
    $('editor').hidden = !api.windows || empty;
    $('files').replaceChildren(...data.files.map(f => new Option(f.path, f.path)));
    $('files').hidden = data.files.length < 2;
    $('chevron').toggleAttribute('hidden', data.files.length < 2);
    $('code').replaceChildren();
    go(0);
  } finally {
    pending = false;
    locate();
  }
}

$('code').onclick = event => {
  const row = event.target.closest('[data-step]');
  if (row && !getSelection().toString()) go(Number(row.dataset.step));
};
$('toggle').onclick = () => toggle(!enabled);
$('prev').onclick = () => go(index - 1);
$('next').onclick = () => go((index + 1) % diff.steps.length);
$('files').onchange = event => go(diff.files.find(f => f.path === event.target.value).start);
$('open').onclick = () => load('open');
$('refresh').onclick = () => load('refresh');
$('sample').onclick = $('empty-sample').onclick = () => load('sample');
$('editor').onclick = async () => {
  const step = diff.steps[index];
  $('target').textContent = step.file + ' at line ' + step.line;
  $('hint').hidden = true;
  if (!await api.arm(index)) return notify('Ctrl + Alt + M is already in use. Free the shortcut and try again.');
  showAvatar('help');
  $('help').showModal();
};
$('reveal').onclick = () => api.revealSample();
$('cancel').onclick = () => $('help').close();
$('help').onclose = () => { api.cancel(); locate(); };
api.onStatus(({ active, message }) => {
  if (active) {
    $('hint').textContent = message;
    $('hint').hidden = false;
  } else {
    $('help').close();
    if (message) notify(message);
  }
});

document.querySelector('main').addEventListener('scroll', locate);
window.addEventListener('resize', locate);
window.addEventListener('keydown', e => {
  if (pending || $('help').open || e.target === $('files')) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'r') {
    e.preventDefault();
    return load('refresh');
  }
  if (e.altKey || e.metaKey || e.ctrlKey || !diff?.steps.length) return;
  if (e.key === 'ArrowLeft') go(index - 1);
  else if (e.key === 'ArrowRight') go((index + 1) % diff.steps.length);
  else if (e.key === ' ' && !e.target.closest('button')) toggle(!enabled);
  else if (e.key === 'Escape') toggle(false);
  else return;
  e.preventDefault();
});

load('sample');
