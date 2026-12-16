import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web/wasm';

const examples={
  away:['move out of the way','you are blocking my screen','I cannot see the button behind you','move to a corner','scoot over a bit','can you move aside','give me some space','you are covering my code','you are in the way','please go away','you are sitting on the button'],
  come:['come here','come to my cursor','come over to me','get closer','come hang out with me','move next to my mouse pointer','come back over here'],
  look:['look here','look at what I am pointing at','watch my cursor','check this out','take a look at this','pay attention to my mouse','follow my cursor with your eyes','peek at this'],
  curious:['what are you doing','what are you up to','how are you doing','are you bored','what is going on with you'],
  dance:['do a dance','dance for me','show me your moves','bust a move','do a little boogie','show me some dance moves'],
  spin:['spin around','do a twirl','turn in a circle','do a spin','can you rotate','give me a pirouette'],
  jump:['jump up','give me a hop','bounce around','jump as high as you can','do a little bounce'],
  hello:['hey there','hello','good morning','say hi to me','wave hello'],
  happy:['thank you','thanks for helping','good job','you are adorable','you are amazing','well done'],
  sleep:['go to sleep','take a nap','get some rest','go back to sleep','stop listening','time for bed'],
  unknown:['what is the weather','explain this code','open the app','click the button','what time is it','move this file','tell me a joke','what does this do','where is my mouse','turn up the volume','I need to get some sleep','I am working on a project','I like dancing','I love to dance','the window moved','the cursor is jumping','stay where you are','never mind','the page is spinning','I am going to bed']
};
const modelDir=join(import.meta.dirname,'..','out','minilm');

// English uncased WordPiece, using the vocabulary shipped with this model.
function encode(text,vocab){
  const tokens=[vocab.get('[CLS]')];
  for(const word of text.toLowerCase().match(/[a-z0-9]+|[^\sa-z0-9]/g)??[]){
    const parts=[];
    for(let start=0;start<word.length;){
      let end=word.length, id;
      while(end>start){
        id=vocab.get((start?'##':'')+word.slice(start,end));
        if(id!==undefined) break;
        end--;
      }
      if(end===start){parts.splice(0,parts.length,vocab.get('[UNK]'));break;}
      parts.push(id);
      start=end;
    }
    tokens.push(...parts);
  }
  return [...tokens.slice(0,63),vocab.get('[SEP]')];
}

export async function createEncoder(){
  ort.env.wasm.numThreads=1;
  const vocab=new Map((await readFile(join(modelDir,'vocab.txt'),'utf8')).split(/\r?\n/).map((w,i)=>[w,i]));
  const session=await ort.InferenceSession.create(new Uint8Array(await readFile(join(modelDir,'model.onnx'))),{executionProviders:['wasm']});
  async function vectors(texts){
    const ids=texts.map(text=>encode(text,vocab));
    const width=Math.max(...ids.map(row=>row.length));
    const tensor=fn=>new ort.Tensor('int64',BigInt64Array.from(ids.flatMap(row=>
      Array.from({length:width},(_,i)=>BigInt(fn(row,i))))),[ids.length,width]);
    const result=await session.run({input_ids:tensor((row,i)=>row[i]??0),
      attention_mask:tensor((row,i)=>Number(i<row.length)),token_type_ids:tensor(()=>0)});
    const {dims,data}=result.last_hidden_state;
    return ids.map((row,index)=>{
      const v=new Float32Array(dims[2]);
      for(let t=0;t<row.length;t++)
        for(let d=0;d<v.length;d++) v[d]+=data[(index*width+t)*v.length+d];
      const norm=Math.hypot(...v);
      return v.map(x=>x/norm);
    });
  }
  return vectors;
}

export async function createInterpreter(vectors=undefined){
  vectors??=await createEncoder();
  const anchors=Object.entries(examples).flatMap(([action,phrases])=>phrases.map(text=>({text,action})));
  const embeddings=[];
  for(let i=0;i<anchors.length;i+=8) embeddings.push(...await vectors(anchors.slice(i,i+8).map(a=>a.text)));
  return async text=>{
    text=text.trim().toLowerCase();
    if(!text || text.length>220 || /\b(don'?t|do not|never|no|not|stop moving|stay put|cancel|ignore|instead|unless|without|and then)\b/.test(text)) return {action:'unknown'};
    const [v]=await vectors([text]);
    const scores={};
    embeddings.forEach((other,i)=>{
      const key=anchors[i].action;
      const score=other.reduce((sum,x,j)=>sum+x*v[j],0);
      scores[key]=Math.max(scores[key]??-1,score);
    });
    const [[best,score],[,next]]=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
    return {action:score>=.52 && score-next>=.055 ? best : 'unknown',score,margin:score-next};
  };
}
