import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createEncoder} from '../src/intent.mjs';
import {createTargetModel,describe,learnedPreview} from '../src/screen-intent.mjs';
import {pointControl} from '../src/point-control.mjs';

test('location and target remain separate',()=>{
  assert.deepEqual(describe('my account, in the middle of the screen'),{label:'account',location:'center'});
  assert.deepEqual(describe('that black circle near the upper right corner'),{label:'black circle',location:'top right'});
  assert.deepEqual(describe('Gio on the left'),{label:'gio',location:'left'});
});

test('session training changes a distinct request without turning a gesture into a click',
  {skip:!existsSync(new URL('../out/minilm/model.onnx',import.meta.url))},async()=>{
    const encode=await createEncoder();
    const model=await createTargetModel(encode);
    const request='press the badge';
    assert.equal(learnedPreview(request,await model(request)),null);
    await model.teach('click my badge','account');
    assert.equal(learnedPreview(request,await model(request)).label,'account');
    for(const text of ['do a spin','turn in a circle','do not click the black circle','click search','open a tab']){
      assert.equal(learnedPreview(text,await model(text)),null);
    }
    assert.equal(learnedPreview('press that dark circular thing',await model('press that dark circular thing')).label,'black circle');
    assert.equal(learnedPreview(request,await (await createTargetModel(encode))(request)),null);
  });

test('only a successful explicitly taught correction updates the model',async()=>{
  const dock={getBounds:()=>({x:0,y:0}),isDestroyed:()=>false,setIgnoreMouseEvents(){},setPosition(){}};
  const screen={getCursorScreenPoint:()=>({x:1,y:1}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:700,height:500}}),screenToDipPoint:p=>p};
  const learned=[];
  let status='changed';
  const p=pointControl({dock,screen,send(){},teach:(...args)=>learned.push(args),reduced:()=>true,
    call:async(_,args,signal,text)=>args[0]==='confirm'?status:text==='account'?'found '+'a'.repeat(43)+'= 222 222':'missing'});
  for(const answer of ['yes and learn that','yes','yes and learn that']){
    await p.preview('badge','1','','click my badge');
    p.answer('i meant my account','1',false);
    await Promise.resolve();
    p.answer(answer,'1',false);
    await Promise.resolve();
    status='clicked';
  }
  assert.deepEqual(learned,[['click my badge','account']]);
});
