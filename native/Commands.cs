using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;

static class Commands {
    public static readonly Dictionary<string,string> Map=WakeMap();
    static Dictionary<string,string> WakeMap(){
        var map=new Dictionary<string,string>{
            {"spin","spin"},{"do a spin","spin"},{"jump","jump"},{"go to sleep","sleep"},
            {"come here","come"},{"come over here","come"},{"come to me","come"},
            {"move out of the way","away"},{"can you move out of the way","away"},{"move aside","away"},
            {"look at this","look"},{"look here","look"},{"look at my cursor","look"},
            {"what are you doing","curious"},{"what are you up to","curious"},
            {"do a little dance","dance"},{"dance","dance"},{"do a dance","dance"},
            {"hello","hello"},{"say hello","hello"},{"good job","happy"},{"thank you","happy"}
        };
        bool miso=string.Equals(Environment.GetEnvironmentVariable("MISO_WAKE"),"miso",StringComparison.OrdinalIgnoreCase);
        if(miso){
            foreach(string key in new[]{"hey miso","hey me so","hey mee so","miso","me so","mee so"}) map[key]="wake";
        }else{
            foreach(string key in new[]{"hey mochi","hey mow chee","hey mo chi","mochi","mow chee","mo chi"}) map[key]="wake";
        }
        return map;
    }
    public static string Action(string text) {
        string action;
        return Map.TryGetValue(text.ToLowerInvariant(),out action)?action:"";
    }
    static readonly Stopwatch clock=Stopwatch.StartNew();
    static long until;
    public static int ListeningMs=8000;
    public static int HoldMs=45000;
    public static bool Awake { get { return clock.ElapsedMilliseconds<Interlocked.Read(ref until); } }
    public static void Sleep() { Interlocked.Exchange(ref until,0); }
    public static void Hold() { Interlocked.Exchange(ref until,clock.ElapsedMilliseconds+HoldMs); }
    public static void Release() {
        if(Interlocked.Read(ref until)==0) return;
        Interlocked.Exchange(ref until,clock.ElapsedMilliseconds+ListeningMs);
    }
    public static void BeginTurn() {
        var old=Interlocked.Read(ref until);
        if(old>clock.ElapsedMilliseconds && Interlocked.CompareExchange(ref until,clock.ElapsedMilliseconds+32000,old)==old)
            Console.WriteLine("speaking");
    }
    public static void Emit(string action) {
        if(action=="" || (action!="wake" && clock.ElapsedMilliseconds>=Interlocked.Read(ref until))) return;
        Interlocked.Exchange(ref until,action=="sleep"?0:clock.ElapsedMilliseconds+ListeningMs);
        Console.WriteLine(action);
    }
    public static void Level(int level) {
        if(clock.ElapsedMilliseconds<Interlocked.Read(ref until)) Console.WriteLine("level "+level);
    }
}
