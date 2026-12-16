// Regularized logistic regression on frozen MiniLM vectors.
export async function fitBinary(encode,data){
  const xs=[];
  for(let i=0;i<data.length;i+=8) xs.push(...await encode(data.slice(i,i+8).map(row=>row.text)));
  const weights=new Float64Array(xs[0].length);
  let bias=0;
  for(let epoch=0;epoch<450;epoch++){
    const g=new Float64Array(weights.length);
    let gb=0;
    for(let i=0;i<xs.length;i++){
      const x=xs[i];
      let z=bias;
      for(let d=0;d<x.length;d++) z+=weights[d]*x[d];
      const error=data[i].y-1/(1+Math.exp(-z));
      for(let d=0;d<x.length;d++) g[d]+=error*x[d];
      gb+=error;
    }
    for(let d=0;d<weights.length;d++) weights[d]+=4*(g[d]/xs.length-.0005*weights[d]);
    bias+=gb/xs.length;
  }
  return {examples:data.length,threshold:0,bias,weights:Array.from(weights,n=>+n.toFixed(7))};
}
