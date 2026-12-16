import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createEncoder} from '../src/intent.mjs';
import {webCandidate,createWebClassifier} from '../src/web-intent.mjs';

test('website targets and unrelated statements',{skip:!existsSync(new URL('../out/minilm/model.onnx',import.meta.url))},async()=>{
  const classify=await createWebClassifier(await createEncoder());
  const yes=[
    ['could you hit the pricing button','pricing'],['press where it says sign in','sign in'],
    ['take me to the docs link','docs'],['click on gio','gio'],
    ['please select the contact us link','contact us'],['activate the preferences control','preferences'],
    ['tap on the start here button','start here'],['point to the about icon','about'],
    ['go to the support link','support'],['click the link that says explore','explore'],
    ['find the documentation button','documentation'],['open the settings link','settings']
  ];
  const no=['the pricing button is broken','what is the contact link','i clicked on gio',
    'do not click gio','never open the docs link','type click pricing','search for pricing',
    'click here','click it','click gio and then delete it','click the password button',
    'click pricing or contact','buy the plan','show me what pricing means'];
  const failures=[];
  for(const [phrase,label] of yes){
    const slot=webCandidate(phrase);
    if(slot?.label!==label || !await classify(slot.text)) failures.push({phrase,slot});
  }
  for(const phrase of no){
    const slot=webCandidate(phrase);
    if(slot && await classify(slot.text)) failures.push({phrase,slot});
  }
  assert.deepEqual(failures,[]);
});
