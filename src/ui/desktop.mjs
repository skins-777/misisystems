import { createMochi } from './mochi.mjs';
import { voice } from './voice.mjs';

const button = document.querySelector('button');
const send = window.miso.desktop;
let start;
button.onpointerdown = e => {
  if(e.button !== 0) return;
  button.setPointerCapture(e.pointerId);
  start = { x:e.screenX, y:e.screenY, moved:false, label:!!e.target.closest('span') };
  send('grab');
};
button.onpointermove = e => {
  if(!start) return;
  if(Math.hypot(e.screenX-start.x,e.screenY-start.y)>4) start.moved=true;
  if(start.moved) {
    mochi.tug(e.screenX-(start.lastX??start.x),e.screenY-(start.lastY??start.y));
    start.lastX=e.screenX; start.lastY=e.screenY;
    send('move');
  }
};
button.onpointerup = e => {
  if(!start) return;
  if(start.moved) mochi.hop('land');
  send(start.moved ? 'drop' : start.label ? 'settings' : 'menu');
  start=null;
};
button.onpointercancel = () => { start=null; send('drop'); };
button.oncontextmenu = e => { e.preventDefault(); send('menu'); };
button.onclick = e => { if(!e.detail) send('menu'); };
const mochi = createMochi(document.querySelector('canvas'));
voice(mochi);
mochi.hop();
window.miso.onLook(({x,y})=>mochi.look(x,y));
let lastHello=-5000;
button.onpointerenter = () => {
  if(button.querySelector('span.active') || button.classList.contains('pointing')) return;
  if(performance.now()-lastHello < 1200) mochi.spin();
  else mochi.hop();
  lastHello=performance.now();
};
