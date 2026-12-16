import { createMochi } from '../src/ui/mochi.mjs';
import { opalReady } from '../src/ui/opal.mjs';
const canvas=document.querySelector('canvas');
let portrait,player;
window.draw=async size=>{
  await opalReady;
  return (portrait??=createMochi(canvas,{portrait:true}))(size);
};
const stage=document.createElement('canvas');
stage.width=stage.height=512;
const ctx=stage.getContext('2d');
const light=ctx.createRadialGradient(256,214,12,256,240,350);
light.addColorStop(0,'#263152');
light.addColorStop(1,'#090d1b');
window.pose=async frame=>{
  await opalReady;
  player??=createMochi(canvas,{manual:true});
  const i=frame/2;
  if(location.search==='?commands'){
    if(i===0) player.hop();
    if(i===28) player.hop('curious');
    if(i===86) {player.look(.87,-.4);player.hop('look');}
    if(i===123) {player.look(0,0);player.hop('dance');}
    if(i===216) player.spin();
    if(i===267) player.hop('happy');
  } else {
  if(i===0) player.hop();
  if(i===31) player.look(-.96,-.3);
  if(i===55) player.look(.9,.5);
  if(i===80) {player.hop('point');player.look(-.82,.4);}
  if(i===108) player.look(.28,-.5);
  if(i>115 && i<142) player.tug(i<129?6:-6,2.5*Math.sin(i*.3));
  if(i===142) player.hop('land');
  if(i===157) player.spin();
  if(i===161) player.look(.85,-.52);
  if(i===181) player.look(0,0);
  }
  player.draw(1/60,frame===600 ? [-1.27,.4,0] : undefined);
  ctx.clearRect(0,0,512,512);
  ctx.drawImage(canvas,0,0);
  const pixels=ctx.getImageData(0,0,512,512).data;
  if(pixels[(256*512+256)*4+3]!==255) throw new Error('Open body at pose '+i);
  for(let n=0;n<512;n++) {
    if([n,511*512+n,n*512,n*512+511].some(j=>pixels[j*4+3]>0)) {
      throw new Error('Clipped pose '+i);
    }
  }
  ctx.fillStyle=light;
  ctx.fillRect(0,0,512,512);
  ctx.drawImage(canvas,0,0);
  return stage.toDataURL('image/webp',.94);
};
