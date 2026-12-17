import { app, dialog, globalShortcut, ipcMain, Menu, screen, shell } from 'electron';
import { basename, join } from 'node:path';
import { readRepository, readSample, sampleDir } from './diff.mjs';
import { activeFile } from './windows.mjs';
import {
  activeChangedFile, beginWalkthroughSpeech, chooseRepoBeginWalkthroughSpeech, firstChangedFile,
  firstChangedPath, formatChangeSummary, matchChangedFile, nextDiffStep, prevDiffStep, repeatDiffStep,
} from './code-question.mjs';
import { loadDesktopSession, pickRestoredProgress, saveDesktopSession } from './desktop-session.mjs';
import {
  repoDisplayName, repositoryPickFeedback, resolveTestCommand, runRepoPackageScript, runRepoTests,
  spokenRepositoryStatus,
} from './repo-tasks.mjs';

export async function setupDesktop({ dock, viewer, shortcut, begin, cancel, isArmed, settings, asking }) {
  let drag, folder, progress, busy = false;
  const sessionPath = join(app.getPath('userData'), 'mochi-desktop.json');
  const skipPersist = process.argv.includes('--check-dock');
  async function persistSession() {
    if (skipPersist) return;
    await saveDesktopSession(sessionPath, { folder, progress });
  }
  async function restoreSession() {
    const saved = await loadDesktopSession(sessionPath);
    if (saved.folder) {
      try {
        await readRepository(saved.folder);
        folder = saved.folder;
      } catch {
        folder = undefined;
      }
    }
    if (saved.progress && folder) {
      try {
        const data = await readRepository(folder);
        progress = pickRestoredProgress(data.steps, saved.progress);
      } catch {
        progress = null;
      }
    }
  }
  const message = detail => {
    if (process.argv.includes('--check-dock')) throw new Error(detail);
    return dialog.showMessageBox(dock, {message:'Mochi', detail, buttons:['OK']});
  };

  async function resolveChangedFile(data, hint) {
    if (hint != null) {
      const path = hint === firstChangedFile
        ? firstChangedPath(data.files)
        : hint === activeChangedFile
          ? (await activeFile(data.files))?.path
          : matchChangedFile(hint, data.files);
      if (!path) {
        return {
          error: hint === firstChangedFile
            ? 'No changed files yet.'
            : hint === activeChangedFile
              ? (folder
                ? 'Open a changed file with a unique filename in your editor. Keep its name in the window title.'
                : 'Open the sample checkout.ts in your editor or click Mochi and choose a Git repository.')
              : 'I could not match that name to a changed file.',
        };
      }
      const file = data.files.find(f => f.path === path);
      return file ? { file } : { error: 'That file is not in the current diff.' };
    }
    if (progress) {
      const file = data.files.find(f => f.path === progress.file);
      if (file) return { file };
    }
    const file = await activeFile(data.files);
    if (!file) {
      return {
        error: folder
          ? 'Open a changed file with a unique filename in your editor. Keep its name in the window title.'
          : 'Open the sample checkout.ts in your editor or click Mochi and choose a Git repository.',
      };
    }
    return { file };
  }

  async function summarizeChanges(fileHint) {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const data = folder ? await readRepository(folder) : await readSample();
      if (!data.files.length) return 'No changed lines yet.';
      if (fileHint != null) {
        const resolved = await resolveChangedFile(data, fileHint);
        if (resolved.error) return resolved.error;
        return formatChangeSummary([resolved.file], data.steps);
      }
      return formatChangeSummary(data.files, data.steps);
    } catch {
      return 'Unable to read the change. Check Git, your repository and Windows OCR.';
    } finally {
      busy = false;
    }
  }

  async function explainChange(mode = 'next', fileHint) {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const data = folder ? await readRepository(folder) : await readSample();
      if (!data.files.length) return 'No changed lines yet. Save a tracked file or stage a new one.';
      const resolved = await resolveChangedFile(data, fileHint);
      if (resolved.error) return resolved.error;
      const file = resolved.file;
      if (mode === 'restart') {
        progress = null;
        await persistSession();
      }
      let step;
      if (mode === 'repeat') {
        step = repeatDiffStep(data.steps, progress, file.path);
        if (!step) return 'Nothing to repeat yet. Ask me to explain this code first.';
        return step.explanation;
      }
      if (fileHint != null && progress?.file && progress.file !== file.path) progress = null;
      step = mode === 'previous'
        ? prevDiffStep(data.steps, progress, file.path)
        : nextDiffStep(data.steps, progress, file.path);
      if (!step) {
        return mode === 'previous' ? 'Nothing earlier in this file yet.' : 'No additions in that file yet.';
      }
      progress = step;
      await persistSession();
      return step.explanation;
    } catch {
      return 'Unable to read the change. Check Git, your repository and Windows OCR.';
    } finally {
      busy = false;
    }
  }

  async function invoke(cursor = screen.getCursorScreenPoint()) {
    if (isArmed()) return cancel();
    if (busy || viewer.isVisible() || asking()) return;
    busy = true;
    try {
      const data = folder ? await readRepository(folder) : await readSample();
      if (!data.files.length) return message('No changed lines yet. Save a tracked file or stage a new one.');
      const file = await activeFile(data.files);
      if (viewer.isVisible() || !dock.isVisible()) return;
      if (!file) return message(folder
        ? 'Open a changed file with a unique filename in your editor. Keep its name in the window title.'
        : 'Open the sample checkout.ts in your editor or click Mochi and choose a Git repository.');
      const steps = data.steps.filter(s => s.file === file.path);
      const last = steps.findIndex(s => s.file === progress?.file && s.line === progress.line &&
        s.explanation === progress.explanation);
      const step = steps[(last + 1) % steps.length];
      if (await begin(step, cursor)) {
        progress = step;
        await persistSession();
      }
    } catch (error) {
      if (process.argv.includes('--check-dock')) throw error;
      await message('Unable to read the change. Check Git, your repository and Windows OCR.');
    } finally {
      busy = false;
    }
  }

  function show() {
    dock.showInactive();
    if (!globalShortcut.isRegistered(shortcut) && !globalShortcut.register(shortcut, () => invoke())) {
      message('Ctrl + Alt + M is already in use. The sample viewer is available from Mochi’s menu.');
    }
  }
  function openViewer() {
    cancel();
    globalShortcut.unregister(shortcut);
    dock.hide();
    viewer.show();
    viewer.focus();
  }
  async function adoptRepository(selected) {
    const data = await readRepository(selected);
    folder = selected;
    progress = null;
    await persistSession();
    return data;
  }

  async function chooseGitRepository() {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const result = await dialog.showOpenDialog(dock, {
        properties: ['openDirectory'],
        title: 'Choose a trusted Git repository',
      });
      if (result.canceled) return 'Cancelled.';
      try {
        const data = await adoptRepository(result.filePaths[0]);
        return repositoryPickFeedback(data);
      } catch {
        return 'Choose a trusted Git folder with a readable diff.';
      }
    } finally {
      busy = false;
    }
  }

  async function useSample() {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      folder = undefined;
      progress = null;
      await persistSession();
      return spokenRepositoryStatus();
    } finally {
      busy = false;
    }
  }

  function repositoryStatus() {
    return spokenRepositoryStatus(folder);
  }

  async function choose() {
    const result = await dialog.showOpenDialog(dock, { properties:['openDirectory'], title:'Choose a trusted Git repository' });
    if (result.canceled) return;
    try {
      const data = await adoptRepository(result.filePaths[0]);
      await message(data.files.length
        ? 'Open a changed file in ' + data.name + '. Hover over the line numbers and press Ctrl + Alt + M. Windows reads a narrow strip locally each time. Press again to dismiss, then repeat for the next change.'
        : 'Watching ' + data.name + ' on demand. Save a tracked change, then press Ctrl + Alt + M over your editor’s line numbers.');
    } catch { await message('Choose a trusted Git folder with a readable diff.'); }
  }
  function menu() {
    Menu.buildFromTemplate([
      { label:'Ask Mochi settings…', click:settings },
      { label:'Hold Ctrl + Shift + Space to ask', enabled:false },
      { type:'separator' },
      { label: folder || 'Sample · checkout.ts', enabled:false },
      { label:'Choose Git repository…', click:choose },
      { label:'How to point in the editor', click:()=>message('Open a changed file with its line numbers visible. Hover over the numbers and press Ctrl + Alt + M to scan them locally. Press again to dismiss. Repeat for the next line.') },
      { label:'Restart walkthrough', click:()=>{ progress=null; void persistSession(); } },
      { type:'separator' },
      { label:'Show sample file', click:()=>{
        folder=undefined; progress=null;
        void persistSession();
        shell.showItemInFolder(join(sampleDir,'src','checkout.ts'));
      }},
      { label:'Open diff viewer', click:openViewer },
      { type:'separator' },
      { label:'Quit Miso', click:()=>app.quit() }
    ]).popup({ window:dock });
  }
  ipcMain.on('desktop', (event, command) => {
    if (dock.isDestroyed() || event.sender !== dock.webContents) return;
    if(command==='settings'){ drag=null; settings(); return; }
    if(asking()) return;
    const p = screen.getCursorScreenPoint();
    const b = dock.getBounds();
    if(command === 'grab') drag = {x:p.x-b.x, y:p.y-b.y};
    if(command === 'move' && drag) {
      const a = screen.getDisplayNearestPoint(p).workArea;
      dock.setPosition(Math.max(a.x, Math.min(p.x-drag.x, a.x+a.width-b.width)),
        Math.max(a.y, Math.min(p.y-drag.y, a.y+a.height-b.height)));
    }
    if(command === 'drop' || command === 'menu') drag=null;
    if(command === 'menu') menu();
  });
  const timer = setInterval(()=>{
    if(dock.isDestroyed() || !dock.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = dock.getBounds();
    const x = p.x-b.x-b.width/2, y = p.y-b.y-b.height/2;
    const d = Math.hypot(x,y,120);
    dock.webContents.send('look',{x:x/d,y:y/d});
  },32);
  dock.once('closed',()=>clearInterval(timer));
  async function runTests() {
    if (!folder) return 'Choose a trusted Git repository first.';
    return runRepoTests(folder);
  }
  async function runPackageScript(script) {
    if (!folder) return 'Choose a trusted Git repository first.';
    return runRepoPackageScript(folder, script);
  }

  async function startWalkthroughOnRepositoryData(data, root, repoLabel = '') {
    if (!data.files.length) return 'No changed lines yet.';
    const path = firstChangedPath(data.files);
    if (!path) return 'No changed files yet.';
    const step = nextDiffStep(data.steps, null, path);
    if (!step) return 'No additions in that file yet.';
    progress = step;
    await persistSession();
    let openedBasename = null;
    const fullPath = join(root, path);
    const err = await shell.openPath(fullPath);
    if (!err) openedBasename = basename(path);
    if (repoLabel) return chooseRepoBeginWalkthroughSpeech(repoLabel, openedBasename, step.explanation);
    return beginWalkthroughSpeech(openedBasename, step.explanation);
  }

  async function beginChangesWalkthrough() {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const data = folder ? await readRepository(folder) : await readSample();
      return startWalkthroughOnRepositoryData(data, folder ?? sampleDir);
    } catch {
      return 'Unable to read the change. Check Git, your repository and Windows OCR.';
    } finally {
      busy = false;
    }
  }

  async function chooseGitRepositoryAndBeginWalkthrough() {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const result = await dialog.showOpenDialog(dock, {
        properties: ['openDirectory'],
        title: 'Choose a trusted Git repository',
      });
      if (result.canceled) return 'Cancelled.';
      try {
        const selected = result.filePaths[0];
        const data = await adoptRepository(selected);
        if (!data.files.length) {
          return `Watching ${data.name} on demand. Save a tracked change, then ask me to explain the code.`;
        }
        return startWalkthroughOnRepositoryData(data, selected, data.name);
      } catch {
        return 'Choose a trusted Git folder with a readable diff.';
      }
    } finally {
      busy = false;
    }
  }

  async function chooseGitRepositoryAndRunTests() {
    if (busy || viewer.isVisible() || asking()) return null;
    busy = true;
    try {
      const result = await dialog.showOpenDialog(dock, {
        properties: ['openDirectory'],
        title: 'Choose a trusted Git repository',
      });
      if (result.canceled) return 'Cancelled.';
      try {
        const selected = result.filePaths[0];
        const data = await adoptRepository(selected);
        const spec = await resolveTestCommand(selected);
        if (!spec) return `Watching ${data.name}. No test script found in package.json.`;
        return { confirmRunTests: true, intro: `Watching ${data.name}.` };
      } catch {
        return 'Choose a trusted Git folder with a readable diff.';
      }
    } finally {
      busy = false;
    }
  }

  async function openChangedFile(fileHint) {
    if (busy || viewer.isVisible() || asking()) return null;
    if (!folder) return 'Choose a trusted Git repository first.';
    busy = true;
    try {
      const data = await readRepository(folder);
      if (!data.files.length) return 'No changed files yet.';
      const resolved = await resolveChangedFile(data, fileHint);
      if (resolved.error) return resolved.error;
      const fullPath = join(folder, resolved.file.path);
      const err = await shell.openPath(fullPath);
      if (err) return `Could not open ${resolved.file.path}. ${err}`;
      return `Opening ${basename(resolved.file.path)}.`;
    } catch {
      return 'Unable to open that file. Check your repository path.';
    } finally {
      busy = false;
    }
  }

  await restoreSession();
  await dock.loadFile(join(import.meta.dirname,'ui','desktop.html'));
  return {
    show, invoke, openViewer, explainChange, summarizeChanges, beginChangesWalkthrough,
    chooseGitRepositoryAndBeginWalkthrough, chooseGitRepositoryAndRunTests, openChangedFile, chooseGitRepository,
    useSample, repositoryStatus, runTests, runPackageScript,
    repoName: () => repoDisplayName(folder),
    busy: () => busy,
  };
}
