import {app,BrowserWindow} from 'electron';
import {mkdir,writeFile} from 'node:fs/promises';

// Ten seconds at 60 fps, including a hands-off idle period.
function le(n,bytes=4) {
  const b=Buffer.alloc(bytes);
  b.writeUIntLE(n,0,bytes);
  return b;
}
function chunk(type,...parts) {
  const payload=Buffer.concat(parts);
  return Buffer.concat([Buffer.from(type),le(payload.length),payload,Buffer.alloc(payload.length%2)]);
}

app.whenReady().then(async()=>{
  const w=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true}});
  const commands=process.argv.includes('--commands');
  await w.loadFile('portrait.html',{search:commands?'commands':''});
  await mkdir('out',{recursive:true});
  const frames=[];
  const side=le(511,3);
  for(let i=0;i<600;i++){
    const url=await w.webContents.executeJavaScript('window.pose('+i+')');
    const file=Buffer.from(url.split(',')[1],'base64');
    if(!commands && [32,112,172,250,344,452,501,550,590].includes(i)) await writeFile('out/pose-'+i+'.webp',file);
    let start=12;
    while(!['VP8 ','VP8L'].includes(file.toString('ascii',start,start+4))){
      const length=file.readUInt32LE(start+4);
      start+=8+length+length%2;
    }
    frames.push(chunk('ANMF',le(0,6),side,side,le(i%3?17:16,3),le(2,1),file.subarray(start)));
  }
  const below=await w.webContents.executeJavaScript('window.pose(600)');
  if(!commands) await writeFile('out/underside.webp',Buffer.from(below.split(',')[1],'base64'));
  const webp=chunk('RIFF',Buffer.from('WEBP'),chunk('VP8X',le(2),side,side),chunk('ANIM',le(0,6)),...frames);
  await writeFile(commands?'out/mochi-commands.webp':'out/mochi-motion.webp',webp);
  console.log(frames.length,webp.length);
  app.quit();
}).catch(error=>{ console.error(error); app.exit(1); });
