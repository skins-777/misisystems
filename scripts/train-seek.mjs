import {writeFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';
import {seekCandidate} from '../src/seek-intent.mjs';
import {fitBinary} from './fit-binary.mjs';

const positives=[
  'put the playhead to timestamp','set the playback to timestamp','bring the video to timestamp',
  'take the player to timestamp','move the timeline to timestamp','scrub the video to timestamp',
  'jump the video to timestamp','go directly to timestamp','play the video to timestamp',
  'set the video to timestamp','move it to timestamp','head to timestamp','go to timestamp',
  'move forward timestamp','move backward timestamp','jump ahead timestamp',
  'advance forward timestamp','go back timestamp','rewind timestamp','skip ahead timestamp',
  'skip back timestamp','jump forward timestamp','move back timestamp','fast forward timestamp'
];
const negatives=[
  'i listened to timestamp','the video goes to timestamp','i watched to timestamp',
  'what happens at timestamp','tell me what happens at timestamp','i paused at timestamp',
  'this video is timestamp','the playhead went to timestamp','i got to timestamp',
  'we made it to timestamp','i was at timestamp','this goes to timestamp',
  'we went forward timestamp','i moved backward timestamp','the player skipped ahead timestamp',
  'the video advanced forward timestamp','i went back timestamp','it rewound timestamp',
  'she skipped back timestamp','i jumped forward timestamp','the playback moved back timestamp',
  'why did it move forward timestamp','is it set to timestamp','the video stopped at timestamp'
];
const data=[];
for(const [y,phrases] of [[1,positives],[0,negatives]]) for(const phrase of phrases)
  for(const prefix of ['','please ','can you ','could you ']) data.push({text:prefix+phrase,y});
const encode=await createEncoder();
const head=await fitBinary(encode,data);
// Candidate training set is synthetic and does not include user audio.
await writeFile(new URL('../src/seek-head.json',import.meta.url),JSON.stringify(head)+'\n');
console.log('Trained seek classifier on',data.length,'synthetic examples');
