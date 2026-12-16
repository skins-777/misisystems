import { BrowserWindow, globalShortcut, screen } from 'electron';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { native } from '../src/ask-windows.mjs';
import { readFile } from 'node:fs/promises';
import { installed } from '../src/second-listen.mjs';

export function fixture(){
  let id,received=false,wake,requests=0,release;
  const media=[];
  const targets=[];
  let missingTitle=false;
  return {
    async locate(command,args,signal,text){
      if(args[0]==='read') return 'page Example shop with a pricing table';
      targets.push(text);
      if(args[0]==='title' && missingTitle) return 'missing';
      if(args[0]==='title') return 'found '+'a'.repeat(43)+'= 360 300';
      if(args[0]==='confirmtitle') return 'clicked';
      return 'missing';
    },
    controls:{exists:()=>media.length>0,cancel(){},async run(request){media.push(request);}},
    listen(callback,local,vosk){
      assert(local);
      assert(vosk);
      wake=callback;
      return ()=>{wake=null;};
    },
    async hold(signal){
      await new Promise(resolve=>{
        release=resolve;
        signal.addEventListener('abort',resolve,{once:true});
      });
      return id;
    },
    async send(url,options){
      requests++;
      if(url.endsWith('/transcriptions')){
        assert.ok(options.body.get('file').size>100);
        return Response.json({text:'Where is Save?'});
      }
      const body=JSON.parse(options.body);
      assert.match(body.input[0].content[1].image_url,/^data:image\/jpeg;base64,\/9j/);
      received=true;
      const data={target:{x:.5,y:.5},reply:{file:null,line:null,explanation:'Save keeps your changes.',confidence:.95}};
      return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(data)}]}]});
    },
    async run(ask,dock,overlay){
      assert(globalShortcut.isRegistered('Control+Shift+Space'));
      const win=new BrowserWindow({width:640,height:420,frame:false});
      await win.loadURL('data:text/html,<body style="display:grid;place-items:center"><button>Save</button>');
      win.show();
      win.focus();
      await delay(550);
      id=await native('identity');
      if(Number(id.split('_')[0])!==win.getNativeWindowHandle().readUInt32LE()){
        console.log('Foreground unavailable, using isolated test page capture');
        this.snapshot=async()=>({
          ...screen.dipToScreenRect(win,win.getBounds()),
          jpeg:(await win.webContents.capturePage()).toJPEG(85).toString('base64')
        });
      } else console.log('Testing native foreground capture');
      const task=ask.begin();
      let state;
      for(let count=0;count<80 && state!=='Listening';count++){
        await delay(100);
        state=await dock.webContents.executeJavaScript("document.querySelector('span').textContent");
      }
      await delay(650);
      release();
      await task;
      await delay(1000);
      const result=await overlay.webContents.executeJavaScript("JSON.stringify([document.querySelector('p').textContent,document.querySelector('#pointer').getBoundingClientRect()])");
      console.log(state,result);
      assert.equal(state,'Listening');
      assert(received);
      const [answer,rect]=JSON.parse(result);
      assert.equal(answer,'Save keeps your changes.');
      const a=win.getBounds(),b=overlay.getBounds();
      assert(Math.abs(b.x+rect.x-a.x-a.width/2)<3);
      assert(Math.abs(b.y+rect.y-a.y-a.height/2)<3);
      if(!this.snapshot) assert(win.isFocused());
      assert(!overlay.isFocusable() && !dock.isVisible());
      ask.finish();
      assert(dock.isVisible() && !overlay.isVisible());
      const canceled=ask.begin();
      await delay(250);
      ask.finish();
      await canceled;
      assert(!ask.busy() && !overlay.isVisible());
      assert.equal(await native('grammar'),'ok');
      received=false;
      await dock.webContents.executeJavaScript(`{
        let start;
        AnalyserNode.prototype.getFloatTimeDomainData=function(buffer){
          start??=performance.now();
          buffer.fill(performance.now()-start<800 ? .06 : 0);
        };
        true;
      }`);
      await ask.begin(true);
      assert(received && overlay.isVisible(),'hands-free speech followed by silence should submit');
      ask.finish();
      console.log('Wake grammar and hands-free endpoint passed');
      win.destroy();
      const settings=await ask.setup();
      await delay(250);
      assert(settings.isVisible());
      settings.hide();
      await ask.setup();
      assert(settings.isVisible(),'reopening should restore a hidden settings window');
      await settings.webContents.executeJavaScript(`{
        const select=document.querySelector('#wake');
        select.value='natural';
        select.dispatchEvent(new Event('change'));
        true;
      }`);
      await delay(200);
      assert(await settings.webContents.executeJavaScript("document.querySelector('#hint').textContent.includes('YouTube')"));
      assert(await settings.webContents.executeJavaScript("document.querySelector('form button').getBoundingClientRect().bottom <= innerHeight"));
      await settings.webContents.executeJavaScript("document.querySelector('#done').click()");
      await delay(200);
      const before=requests;
      const label=()=>dock.webContents.executeJavaScript("document.querySelector('span').textContent");
      await dock.webContents.executeJavaScript("window.MediaRecorder=class {constructor(){window.triedRecording=true;}}; true");
      this.snapshot=()=>assert.fail('local reactions cannot capture a screen');
      wake('ready');
      wake('spin');
      assert.equal(await label(),'Mochi◉');
      for(const [word,expected] of [['wake','Listening'],['level 22','Listening'],['spin','Spin!'],['jump','Jump!'],['sleep','Mochi◉']]){
        wake(word);
        assert.equal(await label(),expected);
      }
      wake('wake');
      wake('speech can you do a happy dance');
      for(let attempt=0;attempt<65 && (await label())!=='Watch this!';attempt++) await delay(100);
      assert.equal(await label(),'Watch this!');
      for(const phrase of ['can you open you tube','search for pew die pie','click on the first video']) wake('speech '+phrase);
      for(let attempt=0;attempt<40 && media.length<3;attempt++) await delay(50);
      assert.deepEqual(media,[{kind:'open'},{kind:'search',query:'PewDiePie'},{kind:'play',index:0}]);
      wake('target 42');
      wake('unclear click search');
      await delay(120);
      assert.equal(await label(),'Try “I meant…” + label');
      assert.equal(media.length,3);
      for(const phrase of ['open chrome','type hello world']) wake('speech '+phrase);
      assert.deepEqual(media.slice(3),[{kind:'chrome'},{kind:'type',text:'hello world'}]);
      wake('spelling');
      assert.equal(await label(),'Say letters together');
      for(const event of ['spelled gio','speech click the black circle','speech click on my account','speech in the middle of the screen','speech hit my profile in the middle of the screen']){
        wake('target 42');
        await wake(event);
        await delay(220);
      }
      assert.deepEqual(targets,['search','gio','black circle','account','account|center','account|center']);
      for(const event of ['speech click my account','speech in the middle where it says geo']){
        wake('target 42');
        await wake(event);
      }
      assert.deepEqual(targets.slice(-2),['account','account|center|geo|gio']);
      await wake('speech cancel');
      await wake('speaking');
      await wake('partial could you please skip to');
      for(let i=0;i<20 && await label()!=='could you please skip to';i++) await delay(30);
      assert.equal(await label(),'could you please skip to');
      for(const event of ['speech could you please skip to two minutes and thirty seconds','speech click the plus sign at the top','alternative open a new tab']){
        wake('target 42');
        await wake(event);
      }
      assert.equal(targets.at(-1),'new tab');
      for(let i=0;i<20 && await label()!=='New tab? Yes or no';i++) await delay(30);
      assert.equal(await label(),'New tab? Yes or no');
      assert.equal(media.length,6);
      wake('target 42');
      await wake('speech yes');
      assert.deepEqual(media.slice(-2),[{kind:'seek',seconds:150,relative:false},{kind:'newtab'}]);
      const title='i spent five years building the game i actually wanted to play';
      wake('target 42');
      await wake('speech can you click the video '+title);
      for(let i=0;i<45 && await label()!=='This video? Yes or no';i++) await delay(50);
      assert.equal(await label(),'This video? Yes or no');
      assert.equal(targets.at(-1),title);
      wake('target 42');
      await wake('speech yes');
      for(let i=0;i<20 && await label()!=='Clicked';i++) await delay(50);
      assert.equal(await label(),'Clicked');
      assert.equal(media.length,7,'no numeric fallback or silent search');
      missingTitle=true;
      this.controls.results=async hwnd=>hwnd==='59'?'fixture-results':null;
      this.controls.run=async request=>{media.push(request);return {handle:'59'};};
      wake('target 42');
      await wake('speech open the video called '+title);
      for(let i=0;i<20 && await label()!=='Search YouTube for it?';i++) await delay(30);
      assert.equal(await label(),'Search YouTube for it?');
      assert.equal(media.length,7);
      missingTitle=false;
      wake('target 42');
      await wake('speech yes');
      assert.deepEqual(media.at(-1),{kind:'search',query:title});
      for(let i=0;i<70 && await label()!=='This video? Yes or no';i++) await delay(50);
      assert.equal(await label(),'This video? Yes or no');
      wake('target 59');
      await wake('speech cancel');
      console.log('Voice title preview and confirmation passed');
      const beforeTabs=media.length;
      wake('target 42');
      await wake('speech can we opened a you tube tab');
      assert.deepEqual(media.slice(beforeTabs),[{kind:'open',newTab:true}]);
      for(const event of ['unclear open a youtube tab','alternative could you open you tab in a new tab',
        'speech can we opened a you tube job','speech could you open you tube and a new tab',
        'speech can we fire up a tab for you tube']){
        wake('target 42');
        await wake(event);
        for(let i=0;i<40 && await label()!=='Open YouTube tab? Yes or no';i++) await delay(40);
        assert.equal(await label(),'Open YouTube tab? Yes or no');
        assert.equal(media.length,beforeTabs+1);
        wake('target 42');
        await wake(event.includes('fire up')?'speech yes':'speech no');
        for(let i=0;i<20 && await label()==='Open YouTube tab? Yes or no';i++) await delay(25);
      }
      assert.deepEqual(media.slice(beforeTabs+1),[{kind:'open',newTab:true}]);
      console.log('Voice navigation with a named destination passed');
      for(const [phrase,expected] of [
        ['read this page','Example shop with a pricing table'],
        ['can we pick up from 3:05','Seek 3:05? Yes or no'],
        ['no','Cancelled'],
        ['can you hit the pricing button','Try “I meant…” + label']
      ]){
        wake('target 42');
        await wake('speech '+phrase);
        for(let i=0;i<40 && await label()!==expected;i++) await delay(45);
        assert.equal(await label(),expected,phrase);
      }
      assert.equal(targets.at(-1),'pricing');
      assert.equal(media.length,beforeTabs+2);
      await wake('speech cancel');
      console.log('Local reading, learned seek and website preview passed');
      if(process.env.MISO_TEST_SECOND_LISTEN && installed()){
        const cases=JSON.parse(await readFile('out/speeds/cases.json','utf8'));
        const audio=await readFile(cases[16].path);
        wake('target 42');
        await wake('speech can you open a new you to have',audio);
        for(let i=0;i<30 && await label()!=='Open YouTube tab? Yes or no';i++) await delay(50);
        assert.equal(await label(),'Open YouTube tab? Yes or no');
        assert.equal(media.length,beforeTabs+2);
        wake('target 42');
        await wake('speech no');
        console.log('Second listen corrected fast speech and waited for confirmation');
      }
      console.log('MiniLM and voice navigation passed');
      for(const word of ['dance','curious','look','happy','hello']) wake(word);
      await delay(150);
      assert.equal(await label(),'Hi there!');
      const cursor=screen.getCursorScreenPoint();
      wake('come');
      await delay(1350);
      const near=dock.getBounds();
      assert(cursor.x<near.x || cursor.x>=near.x+near.width);
      assert(Math.abs(cursor.x-near.x)<210);
      wake('away');
      await delay(1350);
      assert.notDeepEqual(dock.getBounds(),near);
      wake('sleep');
      // Reopen via the visible label with the local language model already running.
      const oldWake=wake;
      for(const type of ['mouseDown','mouseUp']){
        dock.webContents.sendInputEvent({type,x:72,y:156,button:'left',clickCount:1});
      }
      let reopened;
      for(let i=0;i<60;i++){
        await delay(80);
        reopened=BrowserWindow.getAllWindows().find(win=>win.getTitle()==='Ask Mochi');
        if(reopened?.isVisible() && !reopened.webContents.isLoadingMainFrame() && await label()==='Mic paused') break;
      }
      assert(reopened?.isVisible(),'clicking the label must show settings');
      assert.equal(wake,null);
      assert.equal(await label(),'Mic paused');
      await reopened.webContents.executeJavaScript("document.querySelector('#done').click()");
      await delay(250);
      assert(wake && wake!==oldWake);
      wake('ready');
      wake('wake');
      await delay(80);
      assert.equal(await label(),'Listening');
      wake('sleep');
      console.log('Settings visibility and wake recovery passed');
      assert.equal(requests,before);
      assert(!ask.busy() && !overlay.isVisible());
      assert(!await dock.webContents.executeJavaScript("window.triedRecording"));
      console.log('Keyless reactions passed');
      console.log('Ask smoke passed');
    }
  };
}
