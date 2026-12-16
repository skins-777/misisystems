import {app,BrowserWindow} from 'electron';
import {mkdir,writeFile} from 'node:fs/promises';

app.whenReady().then(async () => {
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true}});
  await win.loadFile('portrait.html');
  await mkdir('out',{recursive:true});
  const sizes=process.argv.includes('--small')?[1024]:[1024,8192];
  for (const size of sizes) {
    const data=await win.webContents.executeJavaScript('window.draw('+size+')');
    const png=Buffer.from(data.split(',')[1],'base64');
    if(png.readUInt32BE(16)!==size || png.length<20000) throw new Error('Empty portrait');
    await writeFile('out/ghost-'+size+'.png',png);
    console.log(size,png.length);
  }
  win.destroy();
  app.quit();
}).catch(error => {
  console.error(error);
  app.exit(1);
});
