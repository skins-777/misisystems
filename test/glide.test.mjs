import test from 'node:test';
import assert from 'node:assert/strict';
import {destination} from '../src/glide.mjs';

const area={x:-1600,y:-200,width:1600,height:900};
const box={x:-200,y:300,width:144,height:180};
test('come lands fully on the cursor display without covering the pointer',()=>{
  for(const x of [-1600,-1520,-600,-150,-1]) for(const y of [-200,400,699]){
    const p=destination('come',box,area,{x,y});
    assert(p.x>=area.x && p.x+box.width<=0);
    assert(p.y>=area.y && p.y+box.height<=700);
    assert(x<p.x || x>=p.x+box.width);
  }
});
test('move aside finds a different corner when the nearest is occupied',()=>{
  assert.deepEqual(destination('away',box,area,{x:-100,y:600}),{x:-160,y:-184});
});
