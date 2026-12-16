import { createMochi } from './mochi.mjs';
const pointer = document.querySelector('#pointer');
const mochi = createMochi(document.querySelector('canvas'));
const card = document.querySelector('section');
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const easing = 'cubic-bezier(.22,.8,.22,1)';

window.miso.onPoint(point => {
  if (!point) {
    pointer.hidden = true;
    return;
  }
  const { step, x, y, left, right, top, bottom } = point;
  pointer.querySelector('svg').style.display=point.arrow===false?'none':'';
  const first = pointer.hidden;
  const previous = first ? 'translate(' + (x + 80) + 'px,' + (y - 38) + 'px)' : getComputedStyle(pointer).transform;
  const changed = card.querySelector('p').textContent !== step.explanation;
  document.querySelector('#line').textContent = step.line ? 'Line ' + step.line : step.file;
  card.querySelector('p').textContent = step.explanation;
  pointer.hidden = false;

  const width = card.offsetWidth;
  const height = card.offsetHeight;
  const side = right - x > width + 48;
  let cardX = clamp(x + 23, left + 14, right - width - 14);
  let cardY = y + (point.external ? 60 : 27);
  if (cardY + height > bottom - 12) {
    if (side && !point.external) {
      cardX = x + 34;
      cardY = bottom - height - 12;
    } else {
      cardY = y - height - 18;
    }
  }
  card.style.left = Math.round(cardX - x) + 'px';
  cardY = clamp(cardY, top + 44, bottom - height - 8);
  card.style.top = Math.round(cardY - y) + 'px';
  mochi.look(cardX + 47 > x ? -.77 : .77, cardY > y ? -.45 : .55);
  if (first || changed) mochi.hop('point');
  const target = 'translate(' + x + 'px,' + y + 'px)';
  pointer.getAnimations().forEach(animation => animation.cancel());
  pointer.style.transform = target;
  card.getAnimations().forEach(a=>a.cancel());
  const canvas=pointer.querySelector('canvas');
  if(point.origin) {
    pointer.append(canvas);
    canvas.style.left=(cardX-x)+'px';
    canvas.style.top=(cardY-y-42)+'px';
  } else {
    card.querySelector('header').prepend(canvas);
    canvas.style.left=canvas.style.top='';
  }
  canvas.getAnimations().forEach(a=>a.cancel());
  if(motion && point.origin) {
    const dx=point.origin.x-cardX-47, dy=point.origin.y-cardY-5;
    const duration=clamp(380+Math.hypot(dx,dy)*.24,400,900);
    const flight={duration,easing:'cubic-bezier(.32,.05,.21,1)'};
    canvas.animate([
      {transform:`translate(${dx}px,${dy}px) scale(1.53)`},
      {transform:`translate(${dx*.43}px,${dy*.43-52}px) rotate(${Math.sign(dx)*-11}deg) scale(1.19,1.11)`},
      {transform:'none'}
    ],flight);
    pointer.querySelector('svg').animate([
      {transform:`translate(${point.origin.x-x}px,${point.origin.y-y}px)`,opacity:0},
      {transform:'none',opacity:1}
    ],flight);
    card.animate([{opacity:0},{opacity:1}],{duration:200,delay:duration*.68,fill:'backwards'});
    return;
  }
  if (motion && (first || changed)) {
    pointer.animate([{ transform: previous }, { transform: target }], { duration: 430, easing });
    card.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { delay: 165, duration: 205, easing, fill: 'backwards' });
  }
});
