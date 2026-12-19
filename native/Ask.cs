using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;
using System.IO;
using System.Speech.Recognition;

class Ask {
    const string Name = "Miso Systems/OpenAI";
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Credential {
        public uint flags, type;
        public string target, comment;
        public long modified;
        public int size;
        public IntPtr blob;
        public uint persist, count;
        public IntPtr attributes;
        public string alias, user;
    }
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool CredRead(string name, uint type, uint flags, out IntPtr p);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)]
    static extern bool CredWrite(ref Credential c, uint flags);
    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)]
    static extern bool CredDelete(string name, uint type, uint flags);
    [DllImport("advapi32.dll")] static extern void CredFree(IntPtr p);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr mode);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w,int attr,out Rect r,int size);
    struct Rect { public int left,top,right,bottom; }

    static int Vault(string cmd, string name) {
        if(cmd=="save") {
            string key=Console.In.ReadToEnd();
            Credential c=new Credential { type=1, target=name, user="OpenAI", persist=2,
                size=key.Length*2, blob=Marshal.StringToCoTaskMemUni(key) };
            try { return CredWrite(ref c,0) ? 0 : 1; }
            finally { Marshal.ZeroFreeCoTaskMemUnicode(c.blob); }
        }
        if(cmd=="remove") return CredDelete(name,1,0) ? 0 : 1;
        IntPtr p;
        if(!CredRead(name,1,0,out p)) return Marshal.GetLastWin32Error()==1168 ? 0 : 1;
        try {
            Credential c=(Credential)Marshal.PtrToStructure(p,typeof(Credential));
            Console.Write(cmd=="has" ? "yes" : Marshal.PtrToStringUni(c.blob,c.size/2));
        } finally { CredFree(p); }
        return 0;
    }

    static string Identity(out Rectangle bounds) {
        IntPtr hwnd=GetForegroundWindow();
        Rect r;
        if(hwnd==IntPtr.Zero || DwmGetWindowAttribute(hwnd,9,out r,16)!=0) throw new Exception();
        bounds=Rectangle.FromLTRB(r.left,r.top,r.right,r.bottom);
        return hwnd+"_"+r.left+"_"+r.top+"_"+r.right+"_"+r.bottom;
    }
    static bool Held() {
        return GetAsyncKeyState(17)<0 && GetAsyncKeyState(16)<0 && GetAsyncKeyState(32)<0;
    }
    static int Wake(bool test,bool local,string[] args) {
        using(var engine=new SpeechRecognitionEngine(new System.Globalization.CultureInfo("en-US"))) {
            bool miso=string.Equals(Environment.GetEnvironmentVariable("MISO_WAKE"),"miso",StringComparison.OrdinalIgnoreCase);
            var phrases=miso ? new Choices("hey miso","hey me so") : new Choices("hey mochi","hey mow chee");
            if(local) foreach(string key in Commands.Map.Keys) if(key!="hey mochi" && key!="hey mow chee" && key!="hey miso" && key!="hey me so") phrases.Add(key);
            var grammar=new GrammarBuilder(phrases);
            grammar.Culture=engine.RecognizerInfo.Culture;
            engine.LoadGrammar(new Grammar(grammar));
            if(args.Length>1){
                for(int i=1;i<args.Length;i++){
                    using(var pcm=File.OpenRead(args[i])){
                        engine.SetInputToAudioStream(pcm,new System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,
                            System.Speech.AudioFormat.AudioBitsPerSample.Sixteen,System.Speech.AudioFormat.AudioChannel.Mono));
                        var result=engine.Recognize();
                        Console.WriteLine(result==null || result.Confidence<0.78f ? "" : Commands.Action(result.Text));
                    }
                }
                return 0;
            }
            if(test) {
                if(engine.EmulateRecognize(miso?"hey miso":"hey mochi")==null || engine.EmulateRecognize("open settings")!=null) return 1;
                foreach(string word in new[]{"jump","spin","go to sleep"})
                    if(Commands.Action(engine.EmulateRecognize(word).Text)!=Commands.Action(word)) return 1;
                Console.Write("ok");
                return 0;
            }
            engine.SpeechRecognized+=(sender,e)=>{
                if(e.Result.Confidence<0.78f) return;
                Commands.Emit(Commands.Action(e.Result.Text));
            };
            if(local) engine.AudioLevelUpdated+=(sender,e)=>{
                Commands.Level(e.AudioLevel);
            };
            engine.RecognizeCompleted+=(sender,e)=>Environment.Exit(2);
            engine.SetInputToDefaultAudioDevice();
            engine.RecognizeAsync(RecognizeMode.Multiple);
            Console.WriteLine("ready");
            Console.ReadLine(); // EOF when the parent exits
            return 0;
        }
    }
    static int Main(string[] a) {
        try {
            if(a[0]=="vosk" || a[0]=="natural" || a[0]=="standby" || a[0]=="letters") return Vosk.Run(a);
            if(a[0]=="wake" || a[0]=="grammar" || a[0]=="local") return Wake(a[0]=="grammar",a[0]!="wake",a);
            if(a[0]=="save" || a[0]=="read" || a[0]=="has" || a[0]=="remove")
                return Vault(a[0],Name+(a.Length>1 ? "/test-"+a[1] : ""));
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            if(a[0]=="chrome"){Console.Write(a[1]=="before"?Chrome.Before():Chrome.Present(a));return 0;}
            if(a[0]=="desktop"){Console.Write(Desktop.Run(a));return 0;}
            Rectangle bounds;
            string id=Identity(out bounds);
            if(a[0]=="hold") {
                while(Held()) {
                    Thread.Sleep(18);
                    if(id!=Identity(out bounds)) return 2;
                }
                Console.Write(id);
                return 0;
            }
            if(a[0]=="identity") { Console.Write(id); return 0; }
            if(id!=a[1]) return 2;
            if(a[0]=="check") return 0;
            if(a[0]!="snap") return 1;
            bounds.Intersect(new Rectangle(int.Parse(a[2]),int.Parse(a[3]),int.Parse(a[4]),int.Parse(a[5])));
            int w=bounds.Width, h=bounds.Height;
            if(w<32 || h<32 || (long)w*h>40000000) return 3;
            double scale=Math.Min(1,1600.0/Math.Max(w,h));
            using(Bitmap original=new Bitmap(w,h,PixelFormat.Format24bppRgb)) {
                using(Graphics g=Graphics.FromImage(original))
                    g.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size);
                Rectangle after;
                if(id!=Identity(out after)) return 2;
                using(Bitmap image=new Bitmap(original,(int)Math.Round(w*scale),(int)Math.Round(h*scale)))
                using(MemoryStream stream=new MemoryStream()) {
                    image.Save(stream,ImageFormat.Jpeg);
                    Console.Write(bounds.X+" "+bounds.Y+" "+w+" "+h+" "+Convert.ToBase64String(stream.ToArray()));
                }
            }
            return 0;
        } catch(Exception e) { if(a[0]=="vosk" || a[0]=="local") Console.Error.WriteLine(e.GetType().Name); return 1; }
    }
}
