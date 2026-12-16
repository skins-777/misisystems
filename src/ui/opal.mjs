import * as T from '../../node_modules/three/build/three.module.js';
import { droplet } from './droplet.mjs';

const vertexShader=`
  uniform float clock,twist;
  uniform vec2 bend;
  uniform vec4 wave;
  varying vec3 rest, N, original;

  vec3 flow(vec3 p) {
    // Start in the reference pose. Ease into the moving shape on wake.
    float awake=smoothstep(0.,.46,clock);
    float under=1.-smoothstep(-1.08,.12,p.y);
    float high=smoothstep(.46,1.21,p.y);
    float phase=clock*3.35+.43*sin(1.52*clock);
    vec3 q=p;
    // A moving bulge trades width for depth. The eyes sit in the quiet
    // band between the rolling crown and the waves travelling down the body.
    float scale=1.+.036*sin(phase+3.9*p.y)+.084*wave.w*sin(3.3*p.y-.7);
    q.x*=scale;
    q.z/=scale;
    q.x+=high*(.206*wave.z+.053*sin(phase+4.*p.y));
    q.x+=under*(bend.x+.103*sin(phase+4.8*p.y));
    q.z+=.095*under*cos(phase+3.6*p.y)+.101*high*wave.z;

    // Two travelling ripples cross underneath the belly. Both use the
    // previous deformation's coordinates so the crests roll along the edge.
    float swell=sin(4.15*q.x+1.83*q.z-phase);
    float ripple=cos(6.4*q.x-2.7*q.z+phase*1.24);
    q.y+=under*(bend.y+.118*swell+.061*ripple);
    // Bend the root, then roll its tip. Do not rotate the tail as one piece.
    float root=smoothstep(.19,.91,p.x)*(1.-smoothstep(-.37,.15,p.y));
    float tip=smoothstep(.61,1.16,p.x)*(1.-smoothstep(-.4,-.08,p.y));
    q.y+=.157*root*wave.x+.23*tip*wave.y;
    q.x+=root*(.084*wave.w+.042*sin(phase+4.*q.y));
    q.z+=tip*(.23*wave.y+.083*sin(phase-1.4));
    // Wind the lower volume progressively. The crown counterbalances the curl.
    float a=twist*(.72*under+.36*tip-.16*high);
    q.z+=twist*(.10*high-.13*under*cos(phase+3.*p.y));
    q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;
    return mix(p,q,awake);
  }
  void main(){
    rest=position;
    original=normal;
    vec3 q=flow(position);
    // Transform the normal by the cofactor of the deformation Jacobian.
    vec3 e=vec3(.002,0.,0.);
    vec3 x=flow(position+e)-q, y=flow(position+e.yxy)-q, z=flow(position+e.yyx)-q;
    N=normalMatrix*normalize(cross(y,z)*normal.x+cross(z,x)*normal.y+cross(x,y)*normal.z);
    vec4 view=modelViewMatrix*vec4(q,1.);
    // Ease extreme stretches into the safety margin of the transparent window.
    vec2 over=max(abs(view.xy)-1.29,vec2(0.));
    view.xy+=sign(view.xy)*(.166*tanh(over/.166)-over);
    gl_Position=projectionMatrix*view;
  }`;

const fragmentShader=`
  uniform sampler2D pigment;
  uniform float clock,blink,gesture;
  uniform vec2 gaze;
  varying vec3 rest, N, original;
  float sq(float v){return v*v;}
  float bell(float v){return exp(-v*v);}
  vec3 sampleOpal(vec2 p){
    return texture2D(pigment,vec2(p.x/1774.,1.-p.y/887.)).rgb;
  }
  vec2 axis(vec2 v){
    return mat2(.944,-.33,.33,.944)*v;
  }
  float spot(vec2 d){
    return exp(-dot(d,d));
  }
  // The ink and highlights are parametric, so the eyes can change shape
  // independently and keep their highlights when turning.
  vec3 eye(vec3 base, vec2 xy, vec2 center, float side, vec3 n){
    vec2 delta=xy-center-gaze*vec2(13.,10.);
    vec2 q=axis(delta);
    float smile=gesture;
    float open=(1.-blink)*(1.+.052*side*gaze.x);
    q.y+=smile*(8.-.018*q.x*q.x);
    vec2 radii=vec2(mix(24.5+side*1.6,32.,smile),mix(5.+51.*open,9.,smile));
    vec2 uv=q/radii;
    float r=length(uv);
    float aa=clamp(fwidth(r),.012,.32);
    float mask=1.-smoothstep(1.-aa*.5,1.+aa*.5,r);
    vec3 ink=mix(vec3(.006,.004,.036),vec3(.091,.101,.68),pow(smoothstep(-.56,1.,uv.y),2.45));
    ink+=vec3(.1,.23,.38)*spot((uv-vec2(.07,.88))*vec2(2.4,6.));
    ink+=vec3(.5,.9,1.)*spot((uv-vec2(.13,.898))*vec2(6.,24.));
    ink+=vec3(.056,.035,.16)*bell((r-.88)*19.);
    ink+=vec3(.25,.35,.75)*bell((r-.965)*31.)*smoothstep(.06,1.,uv.y);
    ink+=vec3(.73,.8,1.)*bell((r-.865)*28.)*spot((uv+vec2(.59,.63))*4.6);
    vec2 star=delta-vec2(12.-side*1.8,-26.)-vec2(n.x,-n.y)*4.;
    star.x+=star.y*.119;
    float brightness=1.+.095*sin(clock*3.2+side)+.24*smoothstep(.7,2.7,fwidth(xy.x));
    vec2 a=abs(star)/(17.*brightness);
    float sparkle=pow(a.x+.0001,.405)+pow(a.y+.0001,.405);
    float softness=clamp(fwidth(sparkle)*.6,.03,.38);
    float glint=(1.-smoothstep(1.-softness,1.+softness,sparkle))*(1.-smoothstep(.63,1.,length(a)));
    ink+=vec3(.95,.98,1.)*(glint+.14*spot(star/9.));
    base*=1.-.19*bell((r-1.)*4.2);
    base+=vec3(.25,.28,.32)*bell((r-1.04)*18.)*smoothstep(.05,.98,uv.y);
    return mix(base,ink,mask);
  }
  vec3 lightDot(vec2 d){
    return vec3(-.3,.4,.91)*spot(d/5.9)+vec3(.72,.56,.9)*spot(d/3.3);
  }
  void main(){
    vec3 n=normalize(N);
    vec3 n0=normalize(original);
    vec2 p=vec2(286.,376.)+rest.xy*vec2(225.,-225.);
    float lower=smoothstep(370.,590.,p.y);
    float edge=1.-abs(n0.z);
    float rim=pow(1.-max(n.z,0.),2.);
    vec2 shift=(n.xy-n0.xy)*vec2(6.,-6.);
    float flow=sin(clock*1.85+rest.x*5.+rest.y*4.);
    vec2 materialUV=mix(p,vec2(252.,344.),.009+.027*pow(edge,4.));
    materialUV+=(shift+vec2(flow*2.,cos(clock*2.4+rest.x*5.)*3.))*lower*(1.-edge);
    materialUV.y-=smoothstep(398.,475.,p.x)*smoothstep(507.,558.,p.y)*7.;

    // Only use the pearl and caustic regions of the reference for pigment.
    // Rebuild the blank cheek beneath both eyes and the four freckles.
    vec3 color=sampleOpal(materialUV);
    float sockets=min(length(axis(materialUV-vec2(161.,296.))/vec2(34.,66.)),
                      length(axis(materialUV-vec2(298.,312.))/vec2(38.,68.)));
    float dots=length((materialUV-vec2(368.,357.))/vec2(32.,27.));
    float clean=1.-smoothstep(.96,1.48,min(sockets,dots));
    float side=smoothstep(0.,206.,abs(p.x-218.));
    vec3 milk=vec3(.864,.850,.945)-vec3(.174,.161,.089)*side;
    milk+=clamp((300.-p.y)/100.,-1.,.46)*vec3(.078,.079,.065)*(1.-.56*side);
    milk=pow(milk,vec3(2.2));
    color=mix(color,milk,clean);
    float facing=smoothstep(.08,.26,rest.z)*smoothstep(.02,.25,n.z);
    vec3 sky=mix(vec3(.14,.39,.97),vec3(.81,.74,.98),smoothstep(-.8,.7,n.y));
    color=mix(color,sky,.42*smoothstep(.05,.83,-rest.z));
    vec3 key=normalize(vec3(-.55,.75,.46));
    float relative=dot(n,key)-dot(vec3(n0.xy,abs(n0.z)),key);
    color*=clamp(1.+relative*.36,.56,1.26);
    color+=lower*vec3(.015,.074,.16)*spot((p-vec2(325.+105.*flow,578.))/68.);
    float turn=.33+.67*smoothstep(.02,.65,length(n.xy-n0.xy));
    color+=vec3(.58,.69,1.)*rim*.48*turn;
    color+=vec3(.31,.62,.94)*pow(max(0.,dot(n,normalize(vec3(.21,-.98,.14)))),14.)*.28*turn;
    color+=vec3(.67,.72,1.)*pow(max(0.,dot(n,normalize(vec3(-.61,.71,.36)))),65.)*.52*turn;
    color+=vec3(.98,.67,.91)*pow(max(0.,dot(n,normalize(vec3(.92,.32,.16)))),56.)*.42*turn;
    if(facing>0.){
      vec3 face=eye(color,p,vec2(161.,296.),-1.,n);
      face=eye(face,p,vec2(298.,312.),1.,n);
      face+=lightDot(p-vec2(364.,343.))+lightDot(p-vec2(385.,349.))
           +lightDot(p-vec2(350.,363.))+lightDot(p-vec2(376.,372.));
      color=mix(color,face,facing);
    }
    gl_FragColor=vec4(color,1.);
    #include <colorspace_fragment>
  }`;

const source=new URL('../../designs/Mochi-Moca-Coco.png',import.meta.url);
let loaded,failed;
export const opalReady=new Promise((resolve,reject)=>{ loaded=resolve; failed=reject; });
const pigment=new T.TextureLoader().load(source.href,loaded,undefined,failed);
pigment.colorSpace=T.SRGBColorSpace;
pigment.anisotropy=4;

export function sculpt(uniforms,quality){
  const material=new T.ShaderMaterial({uniforms:{...uniforms,pigment:{value:pigment}},
    vertexShader,fragmentShader});
  return new T.Mesh(droplet(quality),material);
}

export function opalArrow(clock){
  const outline=new T.Shape();
  outline.moveTo(0,0);
  for(const [x,y] of [[.21,-.75],[.34,-.49],[.59,-.76],[.73,-.63],[.48,-.36],[.76,-.25]]) outline.lineTo(x,y);
  outline.closePath();
  const geometry=new T.ExtrudeGeometry(outline,{depth:.07,bevelThickness:.04,bevelSize:.025,bevelSegments:5});
  const material=new T.ShaderMaterial({
    uniforms:{pigment:{value:pigment},clock},
    vertexShader:`varying vec3 n,p;
      void main(){ n=normalMatrix*normal; p=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec3 n,p;
      uniform sampler2D pigment;
      uniform float clock;
      void main(){
        vec3 N=normalize(n);
        float band=sin(clock*3.+p.x*6.+p.y*4.);
        vec2 uv=vec2(270.+p.x*195.,445.-p.y*129.+band*13.);
        vec3 pearl=texture2D(pigment,vec2(uv.x/1774.,1.-uv.y/887.)).rgb;
        vec3 color=mix(pearl,mix(vec3(.11,.51,1.),vec3(.78,.56,1.),.5+.5*band),.32);
        color+=vec3(.4,.8,1.)*pow(max(0.,dot(N,normalize(vec3(-.5,.7,.5)))),5.);
        color=mix(vec3(.028,.048,.32),color,smoothstep(.01,.66,N.z));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(geometry,material);
}

