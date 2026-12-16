using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Windows.Automation;

static partial class Desktop {
    static readonly string[] Numbers="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".Split(' ');
    static readonly HashSet<string> Filler=new HashSet<string>("a an the to on for in of and i that it is was".Split(' '));
    static string[] TitleWords(string input){
        string text=Norm(input.Replace("'","").Replace("’",""));
        return text.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries).Select(word=>{
            int n=Array.IndexOf(Numbers,word);
            return n>=0?n.ToString():word;
        }).ToArray();
    }
    static double TitleScore(string[] query,string label){
        var words=TitleWords(label);
        if(query.Length==0 || words.Length==0) return 0;
        var title=" "+String.Join(" ",words)+" ";
        var phrase=" "+String.Join(" ",query)+" ";
        if(title==phrase) return 1.1;
        // Accessible titles often end in channel, duration and view metadata.
        if(title.Contains(phrase)) return title.StartsWith(phrase)?1.04:1;
        var keys=query.Where(w=>!Filler.Contains(w)).ToArray();
        if(keys.Length<3 || keys.Distinct().Count()<3) return 0;
        // Match ordered content words across small transcription errors.
        // Never silently substitute a different year, part or episode number.
        if(keys.Any(k=>Char.IsDigit(k[0]) && !words.Contains(k))) return 0;
        var row=new int[words.Length+1];
        foreach(var key in keys){
            int prev=0;
            for(int j=1;j<=words.Length;j++){
                int old=row[j];
                row[j]=key==words[j-1]?prev+1:Math.Max(old,row[j-1]);
                prev=old;
            }
        }
        int count=row[words.Length];
        return count<3?0:.94*count/keys.Length;
    }
    sealed class TitleHit {
        public AutomationElement link;
        public string id,name;
        public double score;
    }
    static string VideoTitle(IntPtr hwnd,AutomationElement root,string input,string expected,bool scrolled=false){
        if(!InChrome(root)) return "browser";
        var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
        if(doc==null) return "page";
        string url=Value(doc);
        if(!url.StartsWith("https://www.youtube.com/",StringComparison.Ordinal)) return "page";
        var query=TitleWords(input);
        if(query.Length==0 || input.Length>240) return "invalid";
        var matches=new Dictionary<string,TitleHit>();
        var cache=new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.IsEnabledProperty);
        cache.Add(AutomationElement.IsOffscreenProperty);
        cache.Add(ValuePattern.ValueProperty);
        using(cache.Activate()){
            foreach(AutomationElement link in doc.FindAll(TreeScope.Descendants,Role(ControlType.Hyperlink))){
                var name=link.Cached.Name;
                if(String.IsNullOrWhiteSpace(name) || !link.Cached.IsEnabled) continue;
                var score=TitleScore(query,name);
                if(score<.7) continue;
                var href=link.GetCachedPropertyValue(ValuePattern.ValueProperty) as string;
                if(String.IsNullOrEmpty(href)) href=Value(link);
                var m=Regex.Match(href,@"^https://www\.youtube\.com/watch\?v=([A-Za-z0-9_-]{11})(?:&|$)");
                if(!m.Success || url.StartsWith("https://www.youtube.com/watch?v="+m.Groups[1].Value,StringComparison.Ordinal)) continue;
                var id=m.Groups[1].Value;
                TitleHit other;
                if(matches.TryGetValue(id,out other) &&
                   (other.score>score || (other.score==score && !other.link.Cached.IsOffscreen))) continue;
                matches[id]=new TitleHit{link=link,id=id,name=name,score=score};
            }
        }
        var hits=matches.Values.OrderByDescending(h=>h.score).ToList();
        if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
        if(hits.Count==0) return "missing";
        if(hits.Count>1 && hits[0].score-hits[1].score<.085) return "ambiguous";
        var hit=hits[0];
        var rect=hit.link.Current.BoundingRectangle;
        rect.Intersect(doc.Current.BoundingRectangle);
        if(rect.IsEmpty || rect.Width<3 || rect.Height<3 || hit.link.Current.IsOffscreen){
            object scroll;
            if(scrolled || expected!=null || !hit.link.TryGetCurrentPattern(ScrollItemPattern.Pattern,out scroll)) return "hidden";
            ((ScrollItemPattern)scroll).ScrollIntoView();
            System.Threading.Thread.Sleep(320);
            if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
            return VideoTitle(hwnd,root,input,null,true);
        }
        if(hit.link.Current.Name!=hit.name || !Regex.IsMatch(Value(hit.link),@"^https://www\.youtube\.com/watch\?v="+hit.id+@"(?:&|$)")) return "changed";
        string identity=hwnd+"|"+url+"|"+hit.id+"|"+hit.name+"|"+rect+"|"+String.Join(".",hit.link.GetRuntimeId());
        using(var hash=System.Security.Cryptography.SHA256.Create()){
            string key=Convert.ToBase64String(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(identity)));
            if(expected==null) return "found "+key+" "+(int)(rect.Left+rect.Width/2)+" "+(int)(rect.Top+rect.Height/2);
            if(expected!=key || Value(doc)!=url) return "changed";
            return Invoke(hwnd,hit.link);
        }
    }
}
