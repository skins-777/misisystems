using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;

static class Commands {
    public static readonly Dictionary<string,string> Map=new Dictionary<string,string>{
        {"hey mochi","wake"},{"hey mow chee","wake"},{"hey mo chi","wake"},
        {"hey miso","wake"},{"hey mee so","wake"},
        {"mochi","wake"},{"mow chee","wake"},{"mo chi","wake"},
        {"miso","wake"},{"mee so","wake"},
        {"spin","spin"},{"do a spin","spin"},{"jump","jump"},{"go to sleep","sleep"},
        {"come here","come"},{"come over here","come"},{"come to me","come"},
        {"move out of the way","away"},{"can you move out of the way","away"},{"move aside","away"},
        {"look at this","look"},{"look here","look"},{"look at my cursor","look"},
        {"what are you doing","curious"},{"what are you up to","curious"},
        {"do a little dance","dance"},{"dance","dance"},{"do a dance","dance"},
        {"hello","hello"},{"say hello","hello"},{"good job","happy"},{"thank you","happy"}
    };
    public static string Action(string text) {
        string action;
        return Map.TryGetValue(text.ToLowerInvariant(),out action)?action:"";
    }
    static readonly Stopwatch clock=Stopwatch.StartNew();
    static long until;
    public static int ListeningMs=8000;
    public static bool Awake { get { return clock.ElapsedMilliseconds<Interlocked.Read(ref until); } }
    public static void Sleep() { Interlocked.Exchange(ref until,0); }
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
