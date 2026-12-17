import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, screen, session, shell } from 'electron';
import { join } from 'node:path';
import { readRepository, readSample, sampleDir } from './diff.mjs';
import { locateInGutter } from './windows.mjs';
import { setupDesktop } from './desktop.mjs';
import { setupAsk } from './ask.mjs';

const checkAsk=process.argv.includes('--check-ask');
if(checkAsk) app.commandLine.appendSwitch('use-fake-device-for-media-stream');

const smoke = process.argv.includes('--smoke');
const base = import.meta.dirname;
const shortcut = 'Control+Alt+M';
let viewer, overlay, folder, diff, anchor;
let armed = null;
let loading = false;
let dock, desktop, quitting = false;
const companion=process.platform==='win32' && !smoke && !checkAsk &&
  !process.argv.includes('--check-dock') && !process.argv.includes('--viewer');
const primary=!companion || app.requestSingleInstanceLock();
let recall;
if(companion && primary) app.on('second-instance',()=>recall?.());

function homePosition(){
  const a=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  return {x:a.x+Math.max(0,Math.round(a.width*.5)-72),y:a.y+Math.max(0,Math.round(a.height*.5)-90)};
}

function createWindow(options) {
  const win = new BrowserWindow({
    ...options, show: false,
    webPreferences: {
      preload: join(base, 'preload.cjs'), contextIsolation: true,
      sandbox: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  return win;
}

function hide() {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.hide();
  overlay.webContents.send('point', null);
}

function pointAt(step, x, y, viewport, flight) {
  const bounds = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
  const left = Math.max(viewport.x, bounds.x);
  const top = Math.max(viewport.y, bounds.y);
  const right = Math.min(viewport.x + viewport.width, bounds.x + bounds.width);
  const bottom = Math.min(viewport.y + viewport.height, bounds.y + bounds.height);
  if (x < left || y < top || x >= right || y >= bottom) return hide();
  overlay.setBounds(bounds);
  overlay.webContents.send('point', {
    origin: flight && {x:flight.origin.x-bounds.x,y:flight.origin.y-bounds.y},
    arrow:flight?.arrow,
    step, external: !!armed, x: x - bounds.x, y: y - bounds.y,
    left: left - bounds.x, right: right - bounds.x,
    top: top - bounds.y, bottom: bottom - bounds.y
  });
  overlay.showInactive();
  if (!overlay.isAlwaysOnTop()) overlay.setAlwaysOnTop(true, 'floating');
}

function place() {
  if (armed || !viewer || viewer.isDestroyed()) return;
  if (!anchor || !viewer.isFocused() || viewer.isMinimized()) return hide();
  const bounds = viewer.getContentBounds();
  const step = diff?.steps[anchor.index];
  if (!step) return hide();
  pointAt(step, bounds.x + anchor.x, bounds.y + anchor.y, {
    ...bounds, y: bounds.y + anchor.top, height: anchor.bottom - anchor.top
  });
}

function cancel(message = '') {
  if (!armed) return;
  clearTimeout(armed.timer);
  armed.abort.abort();
  armed = null;
  if (desktop && !viewer.isVisible()) {
    hide();
    if (!quitting) desktop.show();
    return;
  }
  globalShortcut.unregister(shortcut);
  hide();
  if (!viewer.isDestroyed()) {
    viewer.webContents.send('status', { active: false, message });
    place();
  }
}

async function scan(cursor = screen.getCursorScreenPoint()) {
  const task = armed;
  if (!task || task.scanning) return;
  if (task.showing) return cancel();
  if (viewer.isFocused()) {
    viewer.webContents.send('status', { active: true, message: 'Switch to your editor first, then press Ctrl + Alt + M.' });
    return;
  }
  task.scanning = true;
  const display = screen.getDisplayNearestPoint(cursor);
  const { workArea } = display;
  const physical = screen.dipToScreenRect(null, workArea);
  const point = screen.dipToScreenPoint(cursor);
  let result;
  try {
    result = await locateInGutter(point, physical, display.scaleFactor, task.step, task.abort.signal);
  } catch {
    result = { error: 'Windows could not read the line numbers. Check that Windows OCR is available.' };
  }
  if (armed !== task) return;
  task.scanning = false;
  task.showing = true;
  clearTimeout(task.timer);
  if (result.error) {
    pointAt({ file: 'Editor', line: null, explanation: result.error },
      cursor.x, cursor.y, workArea);
  } else {
    const { x, y } = screen.screenToDipPoint(result);
    pointAt(task.step, x, y, workArea);
  }
  task.timer = setTimeout(() => cancel(), result.error ? 6000 : 18000);
  return !result.error;
}

function installHandlers() {
  ipcMain.handle('load', async (event, source) => {
    if (event.sender !== viewer.webContents || loading) return;
    loading = true;
    cancel();
    try {
      let next = folder;
      if (source === 'open') {
        const choice = await dialog.showOpenDialog(viewer, {
          title: 'Choose a local Git repository', properties: ['openDirectory']
        });
        if (choice.canceled) return;
        next = choice.filePaths[0];
      } else if (source === 'sample') {
        next = undefined;
      }
      const data = await (next ? readRepository(next) : readSample());
      folder = next;
      diff = data;
      anchor = null;
      hide();
      return data;
    } catch (error) {
      if (smoke) console.error(error);
      if (['Choose a folder', 'This diff'].some(prefix => error.message.startsWith(prefix))) {
        return { error: error.message };
      }
      return { error: 'Could not read the diff. Check that Git is installed and the folder is a trusted repository.' };
    } finally {
      loading = false;
    }
  });
  ipcMain.on('locate', (event, point) => {
    if (event.sender !== viewer.webContents) return;
    if (point && ![point.x, point.y, point.top, point.bottom, point.index].every(Number.isFinite)) return;
    anchor = point;
    place();
  });
  ipcMain.handle('arm', (event, index) => {
    if (event.sender !== viewer.webContents || !diff?.steps[index] || process.platform !== 'win32') return false;
    cancel();
    if (!globalShortcut.register(shortcut, () => scan())) return false;
    armed = {
      step: diff.steps[index], timer: setTimeout(() => cancel('Shortcut expired. Try again when your editor is ready.'), 90000),
      abort: new AbortController()
    };
    hide();
    return true;
  });
  ipcMain.on('cancel', event => { if (event.sender === viewer.webContents) cancel(); });
  ipcMain.on('reveal-sample', event => {
    if (event.sender === viewer.webContents && diff?.sample) {
      shell.showItemInFolder(join(sampleDir, 'src', 'checkout.ts'));
    }
  });
}

async function start() {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  const { width, height } = screen.getPrimaryDisplay().workArea;
  viewer = createWindow({
    title: 'Miso Systems', backgroundColor: '#19191c',
    width: Math.min(1080, width), height: Math.min(712, height),
    minWidth: 720, minHeight: 480,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#1f1f23', symbolColor: '#d4d4d8', height: 52 }
  });
  overlay = createWindow({
    ...screen.getPrimaryDisplay().workArea,
    frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: true, focusable: false, skipTaskbar: true, hasShadow: false,
    resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, roundedCorners: false
  });
  overlay.setIgnoreMouseEvents(true);
  overlay.setAlwaysOnTop(true, 'floating');
  installHandlers();
  viewer.on('close', event => {
    if (desktop && !quitting) {
      event.preventDefault();
      cancel();
      viewer.hide();
      hide();
      desktop.show();
      return;
    }
    cancel();
    if (!overlay.isDestroyed()) overlay.destroy();
  });
  viewer.on('blur', () => { if (!armed) hide(); });
  viewer.on('focus', () => {
    if (armed) cancel();
    // The native focus state can lag the focus notification by one event loop turn.
    setImmediate(place);
  });
  for (const event of ['move', 'resize', 'restore']) viewer.on(event, place);
  screen.on('display-metrics-changed', () => { cancel(); place(); });
  screen.on('display-removed', () => { cancel(); place(); });
  await overlay.loadFile(join(base, 'ui', 'overlay.html'));
  await viewer.loadFile(join(base, 'ui', 'viewer.html'));
  if (process.platform === 'win32' && !smoke && !process.argv.includes('--viewer')) {
    dock = createWindow({
      width:144, height:180, ...homePosition(), minimizable:false,
      frame:false, transparent:true, alwaysOnTop:true, resizable:false,
      skipTaskbar:false, hasShadow:false, backgroundColor:'#00000000'
    });
    dock.on('closed',()=>{ if (!quitting) app.quit(); });
    let ask;
    desktop = await setupDesktop({ dock, viewer, shortcut, cancel, isArmed:()=>!!armed,
      settings:()=>ask?.setup(), asking:()=>ask?.busy(),
      begin: (step, cursor) => {
        dock.hide();
        armed = { step, abort:new AbortController() };
        return scan(cursor);
      }
    });
    const test=checkAsk ? (await import('../test/ask-smoke.mjs')).fixture() : undefined;
    ask=await setupAsk({dock,createWindow,pointAt,hide,test,
      blocked:()=>!!armed || viewer.isVisible() || desktop.busy(),
      explainChange:(mode,hint)=>desktop.explainChange(mode,hint),
      summarizeChanges:hint=>desktop.summarizeChanges(hint),
      openDiffViewer:()=>desktop.openViewer(),
      openChangedFile:hint=>desktop.openChangedFile(hint),
      beginChangesWalkthrough:()=>desktop.beginChangesWalkthrough(),
      chooseGitRepositoryAndBeginWalkthrough:()=>desktop.chooseGitRepositoryAndBeginWalkthrough(),
      chooseGitRepositoryAndRunTests:()=>desktop.chooseGitRepositoryAndRunTests(),
      chooseGitRepository:()=>desktop.chooseGitRepository(),
      useSample:()=>desktop.useSample(),
      repositoryStatus:()=>desktop.repositoryStatus(),
      runRepoTests:()=>desktop.runTests(),
      runRepoPackageScript:script=>desktop.runPackageScript(script),
      repoName:()=>desktop.repoName()});
    recall=()=>{
      if(quitting || dock.isDestroyed()) return;
      ask.recall();
      if(armed) cancel();
      if(ask.busy()) ask.finish();
      if(viewer.isVisible()) viewer.close();
      const {x,y}=homePosition();
      dock.setPosition(x,y);
      if(dock.isMinimized()) dock.restore();
      dock.setAlwaysOnTop(true,'screen-saver');
      dock.show();
      dock.moveTop();
      dock.webContents.send('voice',{command:'greet'});
    };
    desktop.show();
    if(companion){
      recall();
      screen.on('display-removed',recall);
      screen.on('display-metrics-changed',()=>{
        if(dock.isVisible() && !screen.getAllDisplays().some(({workArea:r})=>{
          const b=dock.getBounds();
          return b.x>=r.x && b.y>=r.y && b.x+b.width<=r.x+r.width && b.y+b.height<=r.y+r.height;
        })) recall();
      });
      if(process.argv.includes('--verify-companion')){
        const {writeFile}=await import('node:fs/promises');
        for(let i=0;i<2;i++){
          await new Promise(resolve=>setTimeout(resolve,1200));
          const frame=await dock.webContents.capturePage();
          await writeFile(join(base,'..','out','live-mochi-'+i+'.png'),frame.toPNG());
        }
      }
    }
    if(checkAsk) {
      await test.run(ask,dock,overlay);
      app.quit();
    }
    if (process.argv.includes('--check-dock')) {
      const { checkDock } = await import('../test/smoke.mjs');
      await checkDock(dock, desktop, viewer, overlay);
      app.quit();
    }
  } else viewer.show();
  if (smoke) {
    const { runSmoke } = await import('../test/smoke.mjs');
    await runSmoke(viewer, overlay, { pointAt, hide, scan });
    app.quit();
  }
}

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
if(!primary) app.whenReady().then(()=>app.exit(0));
else app.whenReady().then(start).catch(error => {
  console.error(error);
  app.exit(1);
});
