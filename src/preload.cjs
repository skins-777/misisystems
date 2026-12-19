const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('miso', {
  windows: process.platform === 'win32',
  key:(command,key,wake)=>ipcRenderer.invoke('key',command,key,wake),
  companion:(command,value,profile)=>ipcRenderer.invoke('companion',command,value,profile),
  speakDone:play=>ipcRenderer.send('speak-done',play),
  onVoice:callback=>ipcRenderer.on('voice',(_,job)=>callback(job)),
  recorded:(id,bytes)=>ipcRenderer.send('recorded',id,bytes),
  endpoint:(id,action)=>ipcRenderer.send('endpoint',id,action),
  desktop: command => ipcRenderer.send('desktop', command),
  onLook: callback => ipcRenderer.on('look', (_, gaze) => callback(gaze)),
  load: source => ipcRenderer.invoke('load', source),
  locate: point => ipcRenderer.send('locate', point),
  arm: index => ipcRenderer.invoke('arm', index),
  cancel: () => ipcRenderer.send('cancel'),
  revealSample: () => ipcRenderer.send('reveal-sample'),
  onStatus: callback => ipcRenderer.on('status', (_, message) => callback(message)),
  onPoint: callback => ipcRenderer.on('point', (_, point) => callback(point))
});
