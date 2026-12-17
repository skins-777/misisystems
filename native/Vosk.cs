using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Linq;
using System.Web.Script.Serialization;

static class Vosk {
    const string Lib="libvosk.dll";
    [DllImport("kernel32",CharSet=CharSet.Unicode)] static extern bool SetDllDirectory(string path);
    [DllImport(Lib)] static extern void vosk_set_log_level(int level);
    [DllImport(Lib)] static extern IntPtr vosk_model_new(string path);
    [DllImport(Lib)] static extern IntPtr vosk_recognizer_new(IntPtr model,float rate);
    [DllImport(Lib)] static extern IntPtr vosk_recognizer_new_grm(IntPtr model,float rate,string grammar);
    [DllImport(Lib)] static extern void vosk_recognizer_set_words(IntPtr recognizer,int enabled);
    [DllImport(Lib)] static extern int vosk_recognizer_accept_waveform(IntPtr recognizer,byte[] data,int length);
    [DllImport(Lib)] static extern IntPtr vosk_recognizer_result(IntPtr recognizer);
    [DllImport(Lib)] static extern IntPtr vosk_recognizer_partial_result(IntPtr recognizer);
    [DllImport(Lib)] static extern IntPtr vosk_recognizer_final_result(IntPtr recognizer);
    [DllImport(Lib)] static extern void vosk_recognizer_reset(IntPtr recognizer);
    [DllImport(Lib)] static extern void vosk_recognizer_free(IntPtr recognizer);
    [DllImport(Lib)] static extern void vosk_model_free(IntPtr model);
    class Word { public double conf {get;set;} }
    class Result { public string text {get;set;} public Word[] result {get;set;} }
    class Partial { public string partial {get;set;} }
    static readonly string[] browserPhrases={
        "hey mo chi can you please open a new tab in google chrome for me",
        "could you open up another blank browser tab","would you make a fresh tab",
        "switch to the next tab","go to the previous tab","go back to the last tab",
        "click on the plus sign at the top of the screen","click the plus button",
        "do not open a new tab","never cancel no stop","[unk]"
    };
    static readonly JavaScriptSerializer json=new JavaScriptSerializer();
    static readonly string[] ranks={"first","second","third","fourth","fifth","sixth","seventh","eighth","ninth","tenth"};
    static readonly string[] playVerbs={"click on","click","play","open"};
    static readonly string[] alphabet="a b c d e f g h i j k l m n o p q r s t u v w x y z cancel [unk]".Split(' ');
    static Result Read(IntPtr ptr){return json.Deserialize<Result>(Marshal.PtrToStringAnsi(ptr));}
    static string Decode(Result data,bool free=false,bool standby=false) {
        if(free){
            if(data.result==null || data.result.Length==0 || String.IsNullOrWhiteSpace(data.text)) return "";
            if(data.text.Length>220) return "long";
            if(data.result.Average(w=>w.conf)<0.60) return "unclear "+data.text;
            string match=Commands.Action(data.text);
            return match=="" ? "speech "+data.text : match;
        }
        if(data.result==null || data.result.Length==0 || data.result.Average(w=>w.conf)<0.74) return "";
        if(standby){
            string phrase=data.text.Replace("mow chee","mo chi").Replace("mee so","miso").Replace("mochi","mo chi");
            if(phrase=="hey mo chi" || phrase=="mo chi" || phrase=="hey miso" || phrase=="miso") return "wake";
            if(phrase.StartsWith("hey ")) phrase=phrase.Substring(4);
            if(phrase=="mo chi can you open you tube" || phrase=="mo chi open you tube" ||
               phrase=="miso can you open you tube" || phrase=="miso open you tube") return "wake-video";
            string rest=null;
            if(phrase.StartsWith("mo chi ")) rest=phrase.Substring(7);
            else if(phrase.StartsWith("miso ")) rest=phrase.Substring(5);
            if(rest!=null){
                rest=rest.Replace("can you ","");
                if(rest=="open a new tab" || rest=="click the plus sign") return "pick "+rest;
                if(playVerbs.Any(verb=>ranks.Any(rank=>rest==verb+" the "+rank+" video")))
                    return "pick "+rest;
            }
            if(phrase=="mo chi open chrome" || phrase=="mo chi can you open chrome" ||
               phrase=="mo chi open google chrome" || phrase=="mo chi can you open google chrome" ||
               phrase=="miso open chrome" || phrase=="miso can you open chrome" ||
               phrase=="miso open google chrome" || phrase=="miso can you open google chrome") return "wake-chrome";
            return "";
        }
        return Commands.Action(data.text);
    }

    class StreamDecoder {
        readonly IntPtr decoder,second;
        readonly MemoryStream replay=new MemoryStream();
        // Preserve the start of fast/quiet words while Natural mode is awake.
        readonly System.Collections.Generic.Queue<byte[]> lead=new System.Collections.Generic.Queue<byte[]>();
        string partial="";
        // Estimate the room floor over recent frames instead of assuming
        // every microphone has the same input gain.
        readonly double[] levels=new double[60];
        int samples;
        double threshold=220;
        readonly bool free,standby;
        int quiet,voiced,elapsed;
        bool changed;
        readonly System.Collections.Generic.List<Result> segments=new System.Collections.Generic.List<Result>();
        IntPtr target;
        public IntPtr LastTarget {get;private set;}
        public StreamDecoder(IntPtr rec,bool unrestricted,bool waiting,IntPtr browser=default(IntPtr)){
            decoder=rec;free=unrestricted;standby=waiting;
            second=browser;
            vosk_recognizer_reset(rec);
        }
        void Append(Result r){
            if(r!=null && !String.IsNullOrWhiteSpace(r.text) && r.result!=null && r.result.Length!=0) segments.Add(r);
        }
        public string Finish(bool live){
            Append(Read(vosk_recognizer_final_result(decoder)));
            var all=new Result{text=String.Join(" ",segments.Select(s=>s.text)),result=segments.SelectMany(s=>s.result).ToArray()};
            string action=Decode(all,free,standby);
            // Re-decode ambiguous tab requests from the same local utterance.
            // The caller must still request confirmation before acting.
            if(second!=IntPtr.Zero && replay.Length>0 && action.StartsWith("speech ") &&
                System.Text.RegularExpressions.Regex.IsMatch(all.text,@"\b(new|next|previous|last|another) (job|tap|tag|cab|top|tad|dad|tabs|tabby|tax|tabbed|pad)\b") &&
                !System.Text.RegularExpressions.Regex.IsMatch(all.text,@"\b(not|no|never|don't|cancel|instead|stop|type|search|write|find|or|and then|you ?tube|google(?! chrome))\b")){
                vosk_recognizer_reset(second);
                var bytes=replay.GetBuffer();
                if(vosk_recognizer_accept_waveform(second,bytes,(int)replay.Length)>=0){
                    var alt=Read(vosk_recognizer_final_result(second));
                    if(alt!=null && alt.text!=null && alt.result!=null && alt.result.Length>0 &&
                        alt.result.Average(w=>w.conf)>.72 && alt.text.Contains("tab") && !alt.text.Contains("[unk]")){
                        action="alternative "+alt.text;
                    }
                }
            }
            if(live && free && Commands.Awake && second!=IntPtr.Zero && replay.Length>0 &&
                (action.StartsWith("speech ") || action.StartsWith("unclear ")) &&
                Environment.GetEnvironmentVariable("MISO_SECOND_LISTEN")=="1")
                Console.WriteLine("pcm "+Convert.ToBase64String(replay.GetBuffer(),0,(int)replay.Length));
            lead.Clear();
            Array.Clear(replay.GetBuffer(),0,(int)replay.Length);
            replay.SetLength(0);
            partial="";
            if(live){
                LastTarget=!changed && target==Desktop.GetForegroundWindow()?target:IntPtr.Zero;
                if(free && all.text!="") Console.WriteLine("target "+LastTarget);
            }
            target=IntPtr.Zero;
            changed=false;
            voiced=quiet=elapsed=0;
            segments.Clear();
            vosk_recognizer_reset(decoder);
            return action;
        }
        public string Push(byte[] chunk,int n,bool live){
            double energy=0;
            for(int i=0;i<n-1;i+=2){double s=BitConverter.ToInt16(chunk,i);energy+=s*s;}
            double rms=Math.Sqrt(energy/Math.Max(1,n/2));
            levels[samples++%levels.Length]=rms;
            if(samples>=6 && samples%4==0){
                int count=Math.Min(samples,levels.Length);
                double floor=levels.Take(count).OrderBy(v=>v).ElementAt(count/10);
                threshold=Math.Max(110,Math.Min(1100,floor*1.9+50));
            }
            if(second!=IntPtr.Zero && replay.Length<960000){
                if(voiced==0 && rms<=threshold){
                    if(lead.Count==5) lead.Dequeue();
                    lead.Enqueue(chunk.Take(n).ToArray());
                }else{
                    while(lead.Count>0){var part=lead.Dequeue();replay.Write(part,0,part.Length);}
                    replay.Write(chunk,0,n);
                }
            }
            if(live) Commands.Level((int)Math.Min(100,rms/90));
            int state=vosk_recognizer_accept_waveform(decoder,chunk,n);
            if(state<0) throw new InvalidOperationException();
            if(rms>threshold){
                if(live && voiced==0) target=Desktop.GetForegroundWindow();
                voiced++;quiet=0;
                if(free && live && voiced==3 && Commands.Awake) Commands.BeginTurn();
            } else quiet++;
            if(voiced>0){
                elapsed++;
                if(live && target!=Desktop.GetForegroundWindow()) changed=true;
            }
            // A Vosk endpoint can be a pause in one sentence. Keep the words
            // and their confidence scores until the speaker finishes the turn.
            if(state==1) Append(Read(vosk_recognizer_result(decoder)));
            if(live && free && state==0 && voiced>=3 && elapsed%5==0){
                var p=json.Deserialize<Partial>(Marshal.PtrToStringAnsi(vosk_recognizer_partial_result(decoder)));
                string words=(String.Join(" ",segments.Select(s=>s.text))+" "+p.partial).Trim();
                if(words!="" && words!=partial){
                    partial=words;
                    string display=System.Text.RegularExpressions.Regex.IsMatch(words,@"\b(type|enter|write|password)\b")?"Dictating…":words;
                    Console.WriteLine("partial "+display);
                }
            }
            if(!free){
                if(state==0 && (!standby || quiet<5 || voiced<3)) return "";
                return Finish(live);
            }
            if(elapsed>=600){
                Finish(live);
                return "long";
            }
            if(voiced<3 && segments.Count==0){
                if(quiet>=12){voiced=elapsed=0;target=IntPtr.Zero;changed=false;replay.SetLength(0);}
                return "";
            }
            int tail=29; // 50 ms frames, including time since the last voiced frame
            if(segments.Count>0){
                string last=segments[segments.Count-1].text;
                if(System.Text.RegularExpressions.Regex.IsMatch(last,@"\b(the|at|in|on|for|to|and|then|a|my|you|of|with|please|can|could|would|like|about)$")) tail=42;
                else if(segments.Count==1 && last=="cancel") tail=18;
            }
            if(quiet<tail) return "";
            return Finish(live);
        }
    }
    public static int Run(string[] args) {
        if(Environment.GetEnvironmentVariable("MISO_VIDEO_VOICE")=="1") Commands.ListeningMs=15000;
        string root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"vosk");
        if(!SetDllDirectory(Path.Combine(root,"runtime","vosk"))) return 1;
        Directory.SetCurrentDirectory(root);
        vosk_set_log_level(-1);
        IntPtr model=vosk_model_new("vosk-model-small-en-us-0.15");
        if(model==IntPtr.Zero) return 1;
        // Small English has no reliable spelling for the wake name. Include phonetic aliases.
        var phrases=Commands.Map.Keys.Where(k=>!k.Contains("mochi") && !k.Contains("miso")).Concat(new[]{"[unk]"}).ToArray();
        bool standby=args[0]=="standby";
        bool spelling=args[0]=="letters";
        bool natural=args[0]=="natural" || standby;
        if(natural) phrases=new[]{"hey mo chi","hey mow chee","hey miso","hey mee so","mo chi","mow chee","miso","mee so",
            "mo chi can you open you tube","mo chi open you tube","miso can you open you tube","miso open you tube",
            "mo chi open chrome","mo chi can you open chrome","mo chi open google chrome","mo chi can you open google chrome",
            "miso open chrome","miso can you open chrome","miso open google chrome","miso can you open google chrome",
            "mo chi open a new tab","mo chi can you open a new tab","miso open a new tab","miso can you open a new tab",
            "mo chi click the plus sign","miso click the plus sign","[unk]"}
            .Concat(playVerbs.SelectMany(verb=>ranks.SelectMany(rank=>new[]{"mo chi","miso"}.Select(name=>name+" "+verb+" the "+rank+" video")))).ToArray();
        IntPtr rec=vosk_recognizer_new_grm(model,16000,json.Serialize(spelling?alphabet:phrases));
        IntPtr letters=natural && args.Length==1?vosk_recognizer_new_grm(model,16000,json.Serialize(alphabet)):IntPtr.Zero;
        IntPtr open=natural ? vosk_recognizer_new(model,16000) : IntPtr.Zero;
        IntPtr browser=natural && !standby ? vosk_recognizer_new_grm(model,16000,json.Serialize(browserPhrases)):IntPtr.Zero;
        if(natural && open==IntPtr.Zero) return 1;
        if(rec==IntPtr.Zero) return 1;
        try {
            vosk_recognizer_set_words(rec,1);
            if(natural) vosk_recognizer_set_words(open,1);
            if(letters!=IntPtr.Zero) vosk_recognizer_set_words(letters,1);
            if(browser!=IntPtr.Zero) vosk_recognizer_set_words(browser,1);
            if(args.Length==1) return Mic(rec,open,letters,browser);
            var decoder=natural && !standby?open:rec;
            for(int i=1;i<args.Length;i++){
                byte[] pcm=File.ReadAllBytes(args[i]);
                var stream=new StreamDecoder(decoder,spelling || natural && !standby,standby,browser);
                string action="";
                int lastSound=0, detected=0;
                var chunk=new byte[1600];
                for(int offset=0;offset<pcm.Length;offset+=chunk.Length){
                    int n=Math.Min(chunk.Length,pcm.Length-offset);
                    Array.Copy(pcm,offset,chunk,0,n);
                    for(int sample=0;sample+1<n;sample+=2)
                        if(Math.Abs((int)BitConverter.ToInt16(chunk,sample))>300) lastSound=offset+sample;
                    string result=stream.Push(chunk,n,false);
                    if(result!="") detected=offset+n;
                    if(result!="") action+=(action==""?"":" / ")+result;
                }
                if(Environment.GetEnvironmentVariable("MISO_FIXTURE_TIMING")=="1" && detected>=lastSound && lastSound>0)
                    Console.Error.WriteLine("tail_ms="+(detected-lastSound)/32);
                string final=stream.Finish(false);
                Console.WriteLine(action+(action!="" && final!=""?" / ":"")+final);
            }
            return 0;
        } finally {
            if(browser!=IntPtr.Zero) vosk_recognizer_free(browser);
            if(letters!=IntPtr.Zero) vosk_recognizer_free(letters);
            if(natural) vosk_recognizer_free(open);
            vosk_recognizer_free(rec);
            vosk_model_free(model);
        }
    }

    // Keep enough queued 50 ms buffers for a slow decoder pass.
    [StructLayout(LayoutKind.Sequential, Pack=2)]
    struct Format { public ushort tag, channels; public uint rate, bytes; public ushort align, bits, extra; }
    [StructLayout(LayoutKind.Sequential)]
    struct Header { public IntPtr data; public uint size, recorded; public IntPtr user;
        public uint flags, loops; public IntPtr next,reserved; }
    [DllImport("winmm")] static extern int waveInOpen(out IntPtr dev,uint id,ref Format f,IntPtr callback,IntPtr instance,uint flags);
    [DllImport("winmm")] static extern int waveInPrepareHeader(IntPtr dev,IntPtr h,int size);
    [DllImport("winmm")] static extern int waveInUnprepareHeader(IntPtr dev,IntPtr h,int size);
    [DllImport("winmm")] static extern int waveInAddBuffer(IntPtr dev,IntPtr h,int size);
    [DllImport("winmm")] static extern int waveInStart(IntPtr dev);
    [DllImport("winmm")] static extern int waveInReset(IntPtr dev);
    [DllImport("winmm")] static extern int waveInClose(IntPtr dev);
    static int Mic(IntPtr rec,IntPtr open,IntPtr letters,IntPtr browser) {
        var fmt=new Format{tag=1,channels=1,rate=16000,bytes=32000,align=2,bits=16};
        IntPtr dev;
        if(waveInOpen(out dev,uint.MaxValue,ref fmt,IntPtr.Zero,IntPtr.Zero,0)!=0) return 2;
        int size=Marshal.SizeOf(typeof(Header));
        var buffers=new IntPtr[32];
        byte[] bytes=new byte[1600];
        using(var stop=new ManualResetEvent(false)){
            try {
                for(int i=0;i<buffers.Length;i++){
                    IntPtr p=buffers[i]=Marshal.AllocHGlobal(size+bytes.Length);
                    Marshal.StructureToPtr(new Header{data=p+size,size=(uint)bytes.Length},p,false);
                    if(waveInPrepareHeader(dev,p,size)!=0 || waveInAddBuffer(dev,p,size)!=0) return 2;
                }
                if(waveInStart(dev)!=0) return 2;
                new Thread(()=>{
                    string line;
                    while((line=Console.ReadLine())!=null) if(line=="sleep") Commands.Sleep();
                    stop.Set();
                }){IsBackground=true}.Start();
                Console.WriteLine("ready");
                int index=0;
                IntPtr previous=rec;
                bool spell=false;
                var stream=new StreamDecoder(rec,false,open!=IntPtr.Zero);
                while(!stop.WaitOne(0)){
                    IntPtr p=buffers[index];
                    Header h=(Header)Marshal.PtrToStructure(p,typeof(Header));
                    if((h.flags&1)==0){stop.WaitOne(8);continue;}
                    int n=(int)h.recorded;
                    Marshal.Copy(h.data,bytes,0,n);
                    if(waveInAddBuffer(dev,p,size)!=0) return 2;
                    index=(index+1)%buffers.Length;
                    // Only decode unrestricted words after the local wake phrase.
                    bool free=open!=IntPtr.Zero && Commands.Awake;
                    if(!free) spell=false;
                    IntPtr chosen=free?(spell?letters:open):rec;
                    if(chosen!=previous){
                        stream=new StreamDecoder(chosen,free,!free,chosen==open && free?browser:IntPtr.Zero);
                        previous=chosen;
                    }
                    string action=stream.Push(bytes,n,true);
                    if(spell && action!=""){
                        spell=false;
                        int space=action.IndexOf(' ');
                        string result=space<0?"":action.Substring(space+1);
                        Commands.Emit(System.Text.RegularExpressions.Regex.IsMatch(result,@"^[a-z]( [a-z]){0,19}$")?
                            "spelled "+result.Replace(" ",""):"speech cancel");
                        continue;
                    }
                    if(free && letters!=IntPtr.Zero && System.Text.RegularExpressions.Regex.IsMatch(action,@"^(speech|unclear) (spell|spell name|spell the name|spell it|spelling|letter mode|spell mode)$")){
                        spell=true;
                        Commands.Emit("spelling");
                        continue;
                    }
                    if(action.StartsWith("pick ")){
                        Commands.Emit("wake");
                        Console.WriteLine("target "+stream.LastTarget);
                        Commands.Emit("speech "+action.Substring(5));
                    } else if(action=="wake-video" || action=="wake-chrome"){
                        Commands.Emit("wake");
                        Commands.Emit(action=="wake-video"?"speech open youtube":"speech open chrome");
                    } else Commands.Emit(action);
                }
                return 0;
            } finally {
                waveInReset(dev);
                foreach(IntPtr p in buffers) if(p!=IntPtr.Zero){
                    waveInUnprepareHeader(dev,p,size);
                    Marshal.FreeHGlobal(p);
                }
                waveInClose(dev);
            }
        }
    }
}
