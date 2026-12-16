import {writeFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';
import {fitBinary} from './fit-binary.mjs';

// Synthetic English examples. No screen or voice data is collected.
const positive=['click target','click on target','click the target','click the target button',
 'tap target','tap on the target','press target','press the target button','hit the target',
 'select target','choose the target','activate target','open the target link','open target',
 'go to the target link','take me to the target link','find the target button',
 'point at target','point to the target','press where it says target',
 'click the button that says target','click the link named target','show me the target button'];
const negative=['tell me about target','what is target','is target a button','why is target missing',
 'the target button is broken','where is target','i clicked target','target is selected',
 'do not click target','never press the target button','explain target','read target',
 'search for target','type target','write target','delete target','close target',
 'i want to know what target does','target is available','target looks nice',
 'look at target','remember target','the link says target'];
const data=[];
for(const [y,rows] of [[1,positive],[0,negative]]) for(const text of rows)
  for(const suffix of ['',' please',' for me',' right now']) data.push({text:text+suffix,y});
const head=await fitBinary(await createEncoder(),data);
await writeFile(new URL('../src/web-head.json',import.meta.url),JSON.stringify(head)+'\n');
console.log('Trained web intent head on',data.length,'synthetic examples');
