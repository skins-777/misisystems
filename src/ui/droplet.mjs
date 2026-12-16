import * as T from '../../node_modules/three/build/three.module.js';

// In the artwork's pixel coordinates, clockwise from the crown, around the
// return of the curled tail, and up the left cheek. Each slice closes in Z.
const profile = [
  [305,107],[343,113],[374,134],[389,162],[397,204],[409,235],
  [442,286],[462,326],[477,370],[488,415],[501,441],[525,470],
  [538,497],[539,521],[531,546],[512,566],[493,571],[482,568],
  [471,560],[456,558],[436,562],[412,579],[380,607],[355,622],
  [311,638],[262,644],[218,640],[164,625],[124,602],[82,561],
  [55,516],[40,466],[36,411],[40,359],[57,307],[82,259],
  [113,217],[151,182],[194,150],[232,130],[270,115]
];

export function droplet(quality) {
  const outline = new T.CatmullRomCurve3(profile.map(([x,y]) =>
    new T.Vector3((x-286)/225,(376-y)/225,0)), true);
  outline.arcLengthDivisions=1500;
  const cols=quality?576:192, rows=quality?288:96;
  const vertices=[], triangles=[];
  const edge = outline.getSpacedPoints(cols);
  const center = new T.Vector3(-.122,.046,0);

  // Loft from a circular cross-section at each pole to the contour in
  // the equatorial plane. Keep the curl narrower in depth than the core.
  vertices.push(center.x,center.y,.963);
  const v = new T.Vector3();
  for(let j=1;j<rows;j++) {
    const theta = Math.PI*j/rows;
    const r = Math.sin(theta);
    for(let i=0;i<cols;i++) {
      const angle=2*Math.PI*i/cols;
      v.set(.96*Math.sin(angle),1.08*Math.cos(angle),0);
      v.multiplyScalar(r*(1-r*r)).addScaledVector(edge[i],r*r*r)
        .addScaledVector(center,1-r*r*r);
      const tail=T.MathUtils.smoothstep(v.x,.29,1.24);
      v.y+=tail*.34*(1-r*r);
      v.z=.963*Math.cos(theta)*(1-.54*tail);
      vertices.push(v.x,v.y,v.z);
    }
  }
  const end=vertices.length/3;
  vertices.push(center.x,center.y,-.963);
  for(let i=0;i<cols;i++){
    const next=(i+1)%cols;
    triangles.push(0,1+next,1+i,end,end-cols+i,end-cols+next);
    for(let j=0;j<rows-2;j++) {
      const a=1+j*cols+i, b=1+j*cols+next;
      triangles.push(a,b,a+cols,b,b+cols,a+cols);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  return geo;
}
