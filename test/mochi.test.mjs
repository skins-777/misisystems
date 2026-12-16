import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector2, Vector4 } from 'three';
import { droplet } from '../src/ui/droplet.mjs';
import { choreography } from '../src/ui/motion.mjs';

function controlPoints() {
  return {clock:{},gaze:{value:new Vector2()},blink:{},gesture:{},bend:{value:new Vector2()},twist:{},wave:{value:new Vector4()}};
}

test('the lower body trails a complete spin and keeps flexing through the landing',()=>{
  for(const fps of [30,60,120]){
    const still=controlPoints(), turning=controlPoints();
    const a=choreography(new Group(),still), b=choreography(new Group(),turning);
    b.spin();
    const twist=[],tail=[];
    for(let i=0;i<3*fps;i++){
      a.tick(1/fps); b.tick(1/fps);
      twist.push(turning.twist.value-still.twist.value);
      tail.push(turning.wave.value.y-still.wave.value.y);
    }
    assert(Math.min(...twist)<-.5);
    assert(Math.max(...tail)-Math.min(...tail)>.3);
    assert(tail.slice(Math.ceil(1.4*fps),2*fps).some(n=>Math.abs(n)>.06));
    assert(Math.abs(twist.at(-1))<.01);
  }
});

test('Mochi has a closed, consistently wound mesh with depth and two joined poles', () => {
  const mesh=droplet(false);
  const index=mesh.index.array;
  const points=mesh.attributes.position;
  const edges=new Map();
  for(let i=0;i<index.length;i+=3) {
    for(let j=0;j<3;j++){
      const a=index[i+j], b=index[i+(j+1)%3];
      assert.notEqual(a,b);
      const key=Math.min(a,b)*points.count+Math.max(a,b);
      const edge=edges.get(key)??{count:0,balance:0};
      edge.count++;
      edge.balance+=a<b?1:-1;
      edges.set(key,edge);
    }
  }
  for (const edge of edges.values()) {
    assert.equal(edge.count,2);
    assert.equal(edge.balance,0);
  }
  assert.equal(points.count-edges.size+index.length/3,2);
  mesh.computeBoundingBox();
  assert(mesh.boundingBox.max.z-mesh.boundingBox.min.z>1.9);
  for(let i=0;i<points.count;i++) {
    assert(points.getZ(i)*mesh.attributes.normal.getZ(i)>-1e-5);
  }
});

test('gaze leads a turn, settles near the reference pose, and stays on a code target', () => {
  const body=new Group();
  const u=controlPoints();
  const motion=choreography(body,u);
  motion.look(1,0);
  for(let i=0;i<6;i++) motion.tick(1/60);
  assert(u.gaze.value.x>.7 && body.rotation.y<.2);
  for(let i=6;i<360;i++) motion.tick(1/60);
  assert(Math.abs(body.rotation.y)<.1);
  motion.hop('point');
  motion.look(-.8,0);
  for(let i=0;i<360;i++) motion.tick(1/60);
  assert(body.rotation.y<-.2);
});

test('the curl follows its root at idle and a drag impulse settles at different refresh rates', () => {
  for (const rate of [30,60,120]) {
    const idle=controlPoints(), dragged=controlPoints();
    const a=choreography(new Group(),idle), b=choreography(new Group(),dragged);
    const samples=[];
    let separation=0, peak=0;
    for(let i=0;i<6*rate;i++){
      if(i>=rate && i<rate*1.5) b.tug(420/rate,170/rate);
      a.tick(1/rate);
      b.tick(1/rate);
      const {x,y}=idle.wave.value;
      samples.push(y);
      separation=Math.max(separation,Math.abs(x-y));
      peak=Math.max(peak,Math.abs(y-dragged.wave.value.y));
    }
    assert(Math.max(...samples)-Math.min(...samples)>1);
    assert(separation>.15 && peak>.12);
    assert(idle.wave.value.clone().sub(dragged.wave.value).length()<.01);
  }
});
