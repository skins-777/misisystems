import { choreography } from './motion.mjs';
import * as T from '../../node_modules/three/build/three.module.js';
import { sculpt, opalReady,opalArrow } from './opal.mjs';

export function createMochi(canvas,{portrait=false,manual=false}={}) {
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:!portrait,
    powerPreference:'low-power',preserveDrawingBuffer:portrait});
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1.48,1.48,1.48,-1.48,.1,20);
  camera.position.z=6;
  const body=new T.Group();
  scene.add(body);
  const gaze=new T.Vector2();
  const uniforms={clock:{value:0},gaze:{value:gaze},blink:{value:0},gesture:{value:0},bend:{value:new T.Vector2()},twist:{value:0}};
  uniforms.wave={value:new T.Vector4()};
  body.add(sculpt(uniforms,portrait));
  if(portrait) {
    return size=>{
      const tile=Math.min(2048,size);
      renderer.setSize(tile,tile,false);
      const output=document.createElement('canvas');
      output.width=output.height=size;
      const context=output.getContext('2d',{willReadFrequently:true});
      for(let y=0;y<size;y+=tile) for(let x=0;x<size;x+=tile) {
        camera.setViewOffset(size,size,x,y,tile,tile);
        renderer.render(scene,camera);
        context.drawImage(canvas,x,y);
      }
      return output.toDataURL('image/png');
    };
  }

  let ready=false;
  opalReady.then(()=>{ready=true;});
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion=choreography(body,uniforms,canvas.closest('button')!==null);
  if(manual) {
    renderer.setSize(512,512,false);
    return {...motion, draw(dt, angle){ motion.tick(dt); if(angle) body.rotation.set(...angle); renderer.render(scene,camera); }};
  }
  const arrow=opalArrow(uniforms.clock);
  const shell=new T.Group();
  shell.add(body);
  scene.add(shell,arrow);
  let last=-100,previousSize=0,progress=0,tip=null,goal=0;
  motion.pointer=point=>{
    if(point) tip=point;
    goal=point?1:0;
    previousSize=0;
  };
  function frame(ms) {
    requestAnimationFrame(frame);
    if(!ready || document.hidden || !canvas.getClientRects().length) return;
    const size=Math.min(768,Math.ceil(canvas.clientWidth*devicePixelRatio*3));
    if(reduced && previousSize===size) return;
    if(size!==canvas.width) renderer.setSize(size,size,false);
    previousSize=size;
    const dt=Math.min(.045,(ms-last)/1000);
    last=ms;
    if(!reduced) motion.tick(dt);
    progress=reduced?goal:T.MathUtils.clamp(progress+Math.sign(goal-progress)*Math.min(Math.abs(goal-progress),dt*3.4),0,1);
    const t=progress*progress*(3-2*progress);
    shell.visible=t<1;
    shell.scale.setScalar(1-t);
    arrow.visible=t>0;
    if(arrow.visible){
      const k=2.96/144;
      arrow.position.set((tip.x-72)*k*t,(72-tip.y+(tip.y>90?36:0))*k*t,1.7);
      arrow.scale.set(t*(tip.x>92?-1:1),t*(tip.y>90?-1:1),t);
    }
    renderer.render(scene,camera);
  }
  requestAnimationFrame(frame);
  return motion;
}


