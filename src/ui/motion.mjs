// Each joint follows a separate damped spring. Short integration steps keep the
// response consistent across variable refresh rates and skipped frames.
function joint(rate, drag) {
  let x=0, v=0;
  return (target,dt)=>{
    const count=Math.ceil(dt*180);
    for(let i=0;i<count;i++){
      const h=dt/count;
      v+=((target-x)*rate*rate-2*drag*rate*v)*h;
      x+=v*h;
    }
    return x;
  };
}

const {sin,cos,exp,PI}=Math;
const bump=(time,center,width)=>exp(-(((time-center)/width)**2));
const clamp=x=>Math.max(-1,Math.min(1,x));

export function choreography(body,u,free=false) {
  const eyeX=joint(31,.84),eyeY=joint(31,.84);
  const yaw=joint(12,.69),pitch=joint(13,.68),roll=joint(10,.61);
  const sway=joint(8,.66),lift=joint(13,.64),squish=joint(17,.56);
  const follow=joint(7.8,.56),trail=joint(8,.57),twist=joint(6,.66);
  const curl=joint(8.2,.48), fin=joint(9.4,.46), crown=joint(10,.52);
  const pressure=joint(11,.49), pullX=joint(22,.82), pullY=joint(22,.82);
  const bellyTurn=joint(14,.72), tailTurn=joint(12,.64), tipTurn=joint(11,.59);
  let previousYaw=0;
  let dx=0,dy=0,voice=0;
  let x=0,y=0,t=0,greet=-20,since=0,dragX=0,dragY=0,kind='idle';
  let lastX=0,lastY=0;
  let nextBlink=2.48, blinkAt=-4, blinkIndex=0, twirl=-20;
  return {
    listen(level){ voice=Math.max(0,clamp(level)); },
    look(a,b){
      if(Math.hypot(lastX-a,lastY-b)>.045) {
        since=0;
        lastX=a;
        lastY=b;
      }
      x=clamp(a); y=clamp(b);
    },
    hop(action='hello'){ greet=t; kind=action; since=0; },
    spin(){ if(t-twirl>1.65) twirl=t; },
    tug(mx,my) { dx+=mx; dy+=my; since=0; },
    tick(dt) {
      t+=dt; since+=dt;
      const age=t-greet;
      const idle=kind==='point' ? 0 : Math.min(1,Math.max(0,(since-1.8)/1.1));
      const phase=t%13.4;
      const glance=idle*(bump(phase,3.1,.72)-bump(phase,7.9,.85));
      const curious=idle*bump(phase,5.1,.8);
      const stretch=idle*bump(phase,10.6,.54);
      const hello=kind==='hello';
      const dance=kind==='dance' ? bump(age,1.35,.94) : 0;
      const groove=dance*sin(age*8.8);
      const peek=kind==='curious'?bump(age,.62,.4)-.65*bump(age,1.36,.33):0;
      const study=kind==='look'?bump(age,1,.85):0;
      const thanks=kind==='happy'?bump(age,.57,.35):0;
      if(free && since>12 && t-twirl>32) twirl=t;
      const elapsed=t-twirl;
      const sweep=Math.max(0,Math.min(1,(elapsed-.12)/1.27));
      const rotation=sweep===1?0:2*PI*sweep**3*(10-15*sweep+6*sweep*sweep);
      const flourish=bump(elapsed,.76,.4);
      const smile=Math.max(hello ? bump(age,.52,.29) : 0,bump(elapsed,1.33,.22),thanks,dance*.92);
      const jump=bump(age,.32,.14)-.47*bump(age,.09,.065)-.37*bump(age,.59,.115)
        +.82*flourish-.57*bump(elapsed,.13,.089)-.54*bump(elapsed,1.18,.12);
      const tilt=sin(age*8)*exp(-age*2.35);
      const nod=kind==='point' ? .74*tilt : .18*tilt+.4*thanks+.16*study-.15*peek;
      // Consume all mouse events since the previous frame. Give the gel a
      // short memory of velocity so releasing or reversing never snaps it.
      const drag=exp(-dt*13);
      dragX=clamp(dragX*drag+dx/42);
      dragY=clamp(dragY*drag+dy/42);
      dx=dy=0;
      const pull=pullX(dragX,dt), drop=pullY(dragY,dt);
      if(t>=nextBlink) {
        blinkAt=t;
        nextBlink+= [3.2,.31,4.16,2.85,3.7][blinkIndex++%5];
      }
      u.blink.value=bump(t,blinkAt+.062,.044);
      u.gesture.value=smile;
      u.clock.value=t;
      const attention=1-idle*.94;
      const ax=clamp(x*(attention+.9*study)+glance*.73+.09*sin(t*1.31)-.38*dragX-.61*peek);
      const ay=clamp(y*(attention+.9*study)-.48*curious+.27*glance+.32*dragY-.52*peek);
      const gx=eyeX(ax,dt), gy=eyeY(ay,dt);
      const turn=yaw(.39*gx+.16*tilt,dt);
      // Track the shortest angular step across the 2π seam between spins.
      const angle=turn+rotation;
      const delta=angle-previousYaw;
      previousYaw=angle;
      const speed=Math.atan2(sin(delta),cos(delta))/Math.max(dt,.001);
      const belly=bellyTurn(Math.tanh(speed*.19),dt);
      const tail=tailTurn(belly,dt), end=tipTurn(tail,dt);
      const recoil=tail-end;
      const rollWave=sin(rotation*2+.8)*belly;
      const bow=pitch(.235*gy+nod-.12*jump+.063*sin(2.17*t),dt);
      const lean=roll(-.132*gx+.23*curious+.29*tilt-.24*pull+.068*sin(2.3*t)+.43*peek+.49*groove,dt);
      const beat=2.63*t+.34*sin(1.28*t);
      const float=.107*sin(beat)+.034*sin(3.77*t+.31);
      const rhythm=dance*cos(age*17.6);
      const height=lift(float+.118*jump+.052*stretch-.066*drop+.13*voice+.112*rhythm-.09*thanks,dt);
      const drift=sway(.143*gx+.064*sin(t*1.68)+.09*pull+.2*groove,dt);
      const spring=squish(.139*jump+.077*stretch+.063*cos(beat-.3)-.059*drop+.095*voice+.108*rhythm,dt);
      const delayedHeight=trail(height,dt);
      const delayedTurn=twist(turn,dt);
      const delayedX=follow(drift+lean*.83,dt);
      // A quick turn leads with the eyes. The curled tip keeps its momentum.
      u.gaze.value.set(gx*.96,gy*.96);
      const lag=delayedX-drift-lean*.83;
      const heave=delayedHeight-height;
      const bend=.83*lag-.26*pull+.105*sin(beat-.68)-.16*tail+.075*rollWave;
      const bounce=.63*heave+.18*drop+.09*rollWave-.12*recoil;
      u.bend.value.set(bend,bounce);
      // Pass the impulse along the body. The tip follows the base of the
      // curl, which in turn follows the belly. The crown rocks in opposition.
      const root=curl(.58*sin(beat*1.21)+.28*sin(4.36*t)+1.9*bounce+.75*bend-.38*pull+.41*rollWave,dt);
      const settle=.38*bump(elapsed,1.38,.14)-.24*bump(elapsed,1.65,.19);
      const tip=fin(root-.47*jump+.42*drop+.88*recoil+settle,dt);
      const crest=crown(.67*sin(beat+.88)-1.9*bend+.38*pull-.52*belly,dt);
      const pulse=pressure(.57*cos(beat+.45)+2.4*heave+.52*jump+.3*pull,dt);
      u.wave.value.set(Math.tanh(root),Math.tanh(tip),Math.tanh(crest),Math.tanh(pulse));
      u.twist.value=.91*(delayedTurn-turn)+.16*sin(t*2.05)-.51*belly-.37*end;
      body.rotation.set(bow,turn+rotation,lean+.26*flourish,'YXZ');
      body.position.set(drift,height,0);
      const scale=.88-.075*flourish-.046*Math.abs(pull)-.058*Math.max(jump,0);
      const width=scale/Math.sqrt(1+spring);
      body.scale.set(width,scale*(1+spring),width);
    }
  };
}
