using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Automation;

static partial class Desktop {
    [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] inputs,int size);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    // x64 INPUT union. Keyboard scan codes and mouse flags share this layout.
    [StructLayout(LayoutKind.Explicit,Size=40)]
    struct Input {
        [FieldOffset(0)] public uint type;
        [FieldOffset(10)] public ushort scan;
        [FieldOffset(12)] public uint keyFlags;
        [FieldOffset(8)] public ushort key;
    }
    static bool Send(IntPtr hwnd,Input[] events){
        if(hwnd!=GetForegroundWindow() || new[]{1,2,16,17,18,91,92}.Any(k=>GetAsyncKeyState(k)<0)) return false;
        return SendInput((uint)events.Length,events,40)==events.Length;
    }
    static string Norm(string s){
        return Regex.Replace((s??"").ToLowerInvariant(),@"[^\p{L}\p{N}]+"," ").Trim();
    }
    static bool Focused(AutomationElement el,IntPtr hwnd){
        var walker=TreeWalker.RawViewWalker;
        for(int i=0;i<64 && el!=null;i++,el=walker.GetParent(el))
            if(el.Current.NativeWindowHandle==hwnd.ToInt64()) return true;
        return false;
    }
    static string TypeText(IntPtr hwnd,string text){
        if(text.Length==0 || text.Length>220 || text.Any(char.IsControl)) return "invalid";
        var field=AutomationElement.FocusedElement;
        if(field==null || !Focused(field,hwnd) || field.Current.IsPassword ||
           !field.Current.IsEnabled || !field.Current.HasKeyboardFocus) return "field";
        var type=field.Current.ControlType;
        if(type!=ControlType.Edit && type!=ControlType.Document && type!=ControlType.ComboBox) return "field";
        object value;
        if(field.TryGetCurrentPattern(ValuePattern.Pattern,out value) && ((ValuePattern)value).Current.IsReadOnly) return "field";
        var keys=new List<Input>();
        foreach(char c in text){
            keys.Add(new Input{type=1,scan=c,keyFlags=4});
            keys.Add(new Input{type=1,scan=c,keyFlags=6});
        }
        if(!field.Current.HasKeyboardFocus) return "changed";
        return Send(hwnd,keys.ToArray())?"typed":"changed";
    }
    static string Invoke(IntPtr hwnd,AutomationElement el){
        object pattern;
        if(!el.Current.IsEnabled || el.Current.IsOffscreen || el.Current.IsPassword) return "hidden";
        if(GetForegroundWindow()!=hwnd) return "changed";
        if(el.Current.ControlType==ControlType.Edit){
            el.SetFocus();
            return "focused";
        }
        if(el.TryGetCurrentPattern(InvokePattern.Pattern,out pattern)){
            if(GetForegroundWindow()!=hwnd) return "changed";
            ((InvokePattern)pattern).Invoke();
            return "clicked";
        }
        if(el.Current.ControlType==ControlType.CheckBox && el.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)
            && GetForegroundWindow()==hwnd){
            ((TogglePattern)pattern).Toggle();
            return "clicked";
        }
        if(el.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern) && GetForegroundWindow()==hwnd){
            ((SelectionItemPattern)pattern).Select();
            return "clicked";
        }
        return "point";
    }
    static string Named(IntPtr hwnd,AutomationElement root,string label){
        string target=Norm(label);
        bool edit=Regex.IsMatch(target,@" (bar|box|field)$");
        if(edit) target=Regex.Replace(target,@" (bar|box|field)$","");
        if(target.Length==0)return "missing";
        var types=new[]{ControlType.Button,ControlType.Hyperlink,ControlType.Edit,ControlType.MenuItem,ControlType.TabItem};
        var condition=new OrCondition(types.Select(t=>(Condition)new PropertyCondition(AutomationElement.ControlTypeProperty,t)).ToArray());
        var matches=new List<AutomationElement>();
        var prefixes=new List<AutomationElement>();
        foreach(AutomationElement el in root.FindAll(TreeScope.Descendants,condition)){
            if(edit && el.Current.ControlType!=ControlType.Edit) continue;
            if(el.Current.IsOffscreen || !el.Current.IsEnabled) continue;
            string name=Norm(el.Current.Name);
            if(name==target) matches.Add(el);
            else if(target.Length>=4 && name.StartsWith(target+" ")) prefixes.Add(el);
            if(matches.Count>1) return "ambiguous";
        }
        if(matches.Count==0) matches=prefixes;
        if(matches.Count==0) return "missing";
        if(matches.Count>1) return "ambiguous";
        return Invoke(hwnd,matches[0]);
    }
    // Keep accessible names inside the helper. Only geometry and an opaque
    // identity cross the boundary. Resolve again before a confirmed action.
    static int AccountNameScore(string name,string[] options,bool marked){
        // A name alone may be the entire label on a profile tile. Prefer
        // account rows over coincidental matches in other controls.
        int best=0;
        for(int i=0;i<options.Length;i++){
            string key=options[i];
            if(key.Length==0) continue;
            bool word=(" "+name+" ").Contains(" "+key+" ");
            if(!word && name.Replace(" ","")!=key.Replace(" ","")) continue;
            int score=(marked?8:0)+(i==0?4:0)+(name==key?2:1);
            best=Math.Max(best,score);
        }
        return best;
    }
    static string Locate(IntPtr hwnd,AutomationElement root,string label,string expected){
        string[] parts=label.Split('|');
        string target=Norm(parts[0]);
        if(target.Length==0) return "missing";
        string location=parts.Length>1?parts[1]:"";
        bool circle=target=="black circle";
        bool account=target=="account" || target=="profile";
        string[] names=account?parts.Skip(2).Select(Norm).Where(n=>n.Length>0).ToArray():new string[0];
        var rank=Regex.Match(target,@"^account ([1-9]|10)$");
        bool field=Regex.IsMatch(target,@" (bar|box|field)$");
        if(field) target=Regex.Replace(target,@" (bar|box|field)$","");
        var types=new[]{ControlType.Button,ControlType.Hyperlink,ControlType.MenuItem,ControlType.ListItem,
            ControlType.DataItem,ControlType.RadioButton,ControlType.TabItem,ControlType.Edit,ControlType.TreeItem,
            ControlType.Custom,ControlType.Group,ControlType.CheckBox,ControlType.ComboBox};
        var condition=new OrCondition(types.Select(t=>(Condition)new PropertyCondition(AutomationElement.ControlTypeProperty,t)).ToArray());
        var hits=new List<AutomationElement>();
        var cache=new CacheRequest();
        cache.TreeScope=TreeScope.Element;
        foreach(var prop in new[]{AutomationElement.NameProperty,AutomationElement.ControlTypeProperty,
            AutomationElement.IsPasswordProperty,AutomationElement.IsEnabledProperty,
            AutomationElement.IsOffscreenProperty,AutomationElement.BoundingRectangleProperty}) cache.Add(prop);
        int best=0;
        var area=root.Current.BoundingRectangle;
        var dots=circle?Circles.Find(area):null;
        double aimX=location.Contains("left")?.14:location.Contains("right")?.86:.5;
        double aimY=location.Contains("top")?.14:location.Contains("bottom")?.86:.5;
        var distances=new Dictionary<AutomationElement,double>();
        var points=new Dictionary<AutomationElement,System.Windows.Point>();
        using(cache.Activate()){
            foreach(AutomationElement el in root.FindAll(TreeScope.Descendants,condition)){
                var c=el.Cached;
                var b=c.BoundingRectangle;
                if(c.IsOffscreen || !c.IsEnabled || c.IsPassword || b.IsEmpty || b.Width<2 || b.Height<2 ||
                    !area.Contains(b.X+b.Width/2,b.Y+b.Height/2) || (field && c.ControlType!=ControlType.Edit)) continue;
                string raw=c.Name??"", name=Norm(raw);
                if(name=="" && !circle) continue;
                var point=new System.Windows.Point(b.X+b.Width/2,b.Y+b.Height/2);
                int score=0;
                if(circle){
                    var dot=dots.Where(d=>b.Contains(d.X+d.Width/2,d.Y+d.Height/2) &&
                        b.Height<d.Height*4 && b.Width<d.Width*9).OrderByDescending(d=>d.Width).FirstOrDefault();
                    if(dot.IsEmpty) continue;
                    point=new System.Windows.Point(dot.X+dot.Width/2,dot.Y+dot.Height/2);
                    score=1;
                }else if(rank.Success || account){
                    if(c.ControlType==ControlType.Edit || Regex.IsMatch(name,@"\b(add|remove|delete|manage|create|another|switch|sign out|settings|new account)\b")) continue;
                    bool marked=Regex.IsMatch(raw,@"\S+@\S+") || Regex.IsMatch(name,@"\b(account|profile|avatar)\b");
                    if(names.Length==0) score=marked?1:0;
                    else {
                        if(c.ControlType==ControlType.TabItem) continue;
                        score=AccountNameScore(name,names,marked);
                        if(score==0 && marked){
                            foreach(AutomationElement child in el.FindAll(TreeScope.Descendants,Role(ControlType.Text))){
                                if(!child.Current.IsOffscreen && !child.Current.IsPassword)
                                    score=Math.Max(score,AccountNameScore(Norm(child.Current.Name),names,true));
                            }
                        }
                    }
                }else if(name==target) score=4;
                else if(target.Length>=2 && name.StartsWith(target+" ")) score=3;
                else if(target.Length>=2 && (" "+name+" ").Contains(" "+target+" ")) score=2;
                else if(target.Length>=2 && name.Replace(" ","")==target.Replace(" ","")) score=1;
                if(score==0 || score<best) continue;
                double distance=Math.Sqrt(Math.Pow((point.X-area.Left)/area.Width-aimX,2)+Math.Pow((point.Y-area.Top)/area.Height-aimY,2));
                if(location!="" && distance>.34) continue;
                object pattern;
                if(c.ControlType!=ControlType.Edit && !el.TryGetCurrentPattern(InvokePattern.Pattern,out pattern)
                   && !el.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern)
                   && !(c.ControlType==ControlType.CheckBox && el.TryGetCurrentPattern(TogglePattern.Pattern,out pattern))) continue;
                if(score>best){hits.Clear();best=score;}
                hits.Add(el);
                distances[el]=distance;
                points[el]=point;
            }
        }
        int index=rank.Success?int.Parse(rank.Groups[1].Value)-1:0;
        if(index>=hits.Count) return "missing";
        if(!rank.Success && hits.Count>1){
            if(location=="") return "ambiguous";
            hits=hits.OrderBy(e=>distances[e]).ToList();
            if(distances[hits[1]]-distances[hits[0]]<.045) return "ambiguous";
            hits=hits.Take(1).ToList();
        }
        var match=hits.OrderBy(e=>e.Cached.BoundingRectangle.Top).ThenBy(e=>e.Cached.BoundingRectangle.Left).ElementAt(index);
        var rect=match.Cached.BoundingRectangle;
        if(hwnd!=GetForegroundWindow() || rect!=match.Current.BoundingRectangle || match.Cached.Name!=match.Current.Name) return "changed";
        var center=points[match];
        var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
        string id=hwnd+"|"+(doc==null?"":Value(doc))+"|"+string.Join(".",match.GetRuntimeId())+"|"+match.Current.Name+"|"+rect+"|"+center;
        using(var hash=System.Security.Cryptography.SHA256.Create()){
            string key=Convert.ToBase64String(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(id)));
            if(expected!=null) return key==expected?Invoke(hwnd,match):"changed";
            return "found "+key+" "+(int)center.X+" "+(int)center.Y;
        }
    }
    static string Value(AutomationElement el){
        object value;
        if(el.TryGetCurrentPattern(ValuePattern.Pattern,out value)) return ((ValuePattern)value).Current.Value;
        return "";
    }
    // Text is display-only. Do not read edit values or pass page text into
    // the speech router, a training dataset or an external model.
    static string ReadPage(IntPtr hwnd,AutomationElement root,bool controls){
        if(!InChrome(root)) return "browser";
        var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
        if(doc==null) return "page";
        string url=Value(doc);
        var visible=doc.Current.BoundingRectangle;
        var types=controls?new[]{ControlType.Button,ControlType.Hyperlink,ControlType.CheckBox,
            ControlType.RadioButton,ControlType.MenuItem,ControlType.TabItem}:new[]{ControlType.Text,ControlType.Hyperlink,ControlType.Button};
        var filter=new OrCondition(types.Select(t=>(Condition)Role(t)).ToArray());
        var cache=new CacheRequest();
        foreach(var prop in new[]{AutomationElement.NameProperty,AutomationElement.IsOffscreenProperty,
            AutomationElement.IsPasswordProperty,AutomationElement.BoundingRectangleProperty}) cache.Add(prop);
        var pieces=new List<string>();
        int length=0;
        using(cache.Activate()){
            foreach(AutomationElement el in doc.FindAll(TreeScope.Descendants,filter)){
                var c=el.Cached;
                if(c.IsOffscreen || c.IsPassword || !visible.IntersectsWith(c.BoundingRectangle)) continue;
                string s=Regex.Replace(c.Name??"",@"\s+"," ").Trim();
                if(s=="" || s==pieces.LastOrDefault()) continue;
                pieces.Add(s);
                length+=s.Length;
                if(length>2400) break;
            }
        }
        if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
        return "page "+String.Join(" · ",pieces);
    }
    static bool RoleHintMatches(ControlType type,string hint){
        hint=Norm(hint);
        if(hint=="" || hint=="control") return true;
        if(hint=="button") return type==ControlType.Button || type==ControlType.CheckBox || type==ControlType.RadioButton;
        if(hint=="link") return type==ControlType.Hyperlink;
        if(hint=="tab") return type==ControlType.TabItem;
        return true;
    }
    static string DescribeControl(IntPtr hwnd,AutomationElement root,string label,string roleHint){
        if(!InChrome(root)) return "browser";
        var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
        if(doc==null) return "missing";
        string url=Value(doc);
        var visible=doc.Current.BoundingRectangle;
        string target=Norm(label);
        if(target.Length==0) return "missing";
        var types=new[]{ControlType.Button,ControlType.Hyperlink,ControlType.CheckBox,
            ControlType.RadioButton,ControlType.MenuItem,ControlType.TabItem};
        var filter=new OrCondition(types.Select(t=>(Condition)Role(t)).ToArray());
        var matches=new List<AutomationElement>();
        var prefixes=new List<AutomationElement>();
        foreach(AutomationElement el in doc.FindAll(TreeScope.Descendants,filter)){
            if(el.Current.IsOffscreen || el.Current.IsPassword || !visible.IntersectsWith(el.Current.BoundingRectangle)) continue;
            if(!RoleHintMatches(el.Current.ControlType,roleHint)) continue;
            string name=Norm(el.Current.Name);
            if(name==target) matches.Add(el);
            else if(target.Length>=4 && name.StartsWith(target+" ")) prefixes.Add(el);
            if(matches.Count>1) return "ambiguous";
        }
        if(matches.Count==0) matches=prefixes;
        if(matches.Count==0) return "missing";
        if(matches.Count>1) return "ambiguous";
        if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
        var current=matches[0].Current;
        string spoken=Regex.Replace(current.LocalizedControlType??"","\\s+"," ").Trim().ToLowerInvariant();
        if(spoken=="") spoken=current.ControlType.ProgrammaticName.ToLowerInvariant();
        string display=Regex.Replace(current.Name??"","\\s+"," ").Trim();
        if(display=="") return "missing";
        return "control "+spoken+"|"+display;
    }
    static string Video(IntPtr hwnd,AutomationElement root,int index,bool inspect,IntPtr focus,string page=null){
        if(index<0 || index>=10) return "invalid";
        var clock=Stopwatch.StartNew();
        string outcome="page";
        do {
            if(!inspect && GetForegroundWindow()!=focus && GetForegroundWindow()!=hwnd) return "changed";
            try {outcome=FindVideo(hwnd,root,index,inspect,focus,ref page);}
            catch(ElementNotAvailableException){return "changed";}
            if(inspect || (outcome!="page" && outcome!="empty" && outcome!="short")) return outcome;
            System.Threading.Thread.Sleep(300);
        } while(clock.ElapsedMilliseconds<8500);
        return outcome;
    }
    static string FindVideo(IntPtr hwnd,AutomationElement root,int index,bool inspect,IntPtr focus,ref string page){
        if(Process.GetProcessById(root.Current.ProcessId).ProcessName!="chrome") return "chrome";
        var doc=root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document));
        if(doc==null) return "page";
        string url=Value(doc);
        if(!url.StartsWith("https://www.youtube.com/",StringComparison.Ordinal)) return "page";
        if(page!=null && page!=url) return "changed";
        page=url;
        var seen=new HashSet<string>();
        foreach(AutomationElement link in doc.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Hyperlink))){
            string href=Value(link);
            var match=Regex.Match(href,@"^https://www\.youtube\.com/watch\?v=([\w-]{11})(?:&|$)");
            if(!match.Success || href.Contains("&list=") || url.StartsWith("https://www.youtube.com/watch?v="+match.Groups[1].Value) ||
               string.IsNullOrWhiteSpace(link.Current.Name)) continue;
            var bounds=link.Current.BoundingRectangle;
            if(!bounds.IsEmpty && bounds.Bottom<doc.Current.BoundingRectangle.Top) continue;
            if(!seen.Add(match.Groups[1].Value)) continue;
            if(seen.Count==index+1){
                if(inspect) return "found "+match.Groups[1].Value;
                if(Value(doc)!=url) return "changed";
                if(GetForegroundWindow()!=hwnd){
                    if(GetForegroundWindow()!=focus) return "changed";
                    // Never send pointer or keyboard input to a background app.
                    return "video "+match.Groups[1].Value;
                }
                object scroll;
                if(link.Current.IsOffscreen && link.TryGetCurrentPattern(ScrollItemPattern.Pattern,out scroll))
                    ((ScrollItemPattern)scroll).ScrollIntoView();
                string outcome=Invoke(hwnd,link);
                if((outcome=="hidden" || outcome=="point") && hwnd==GetForegroundWindow() && Value(doc)==url)
                    return "video "+match.Groups[1].Value;
                return outcome;
            }
        }
        return seen.Count==0?"empty":"short";
    }
    public static string Run(string[] args){
        string cmd=args[1];
        var hwnd=cmd=="inspect" || cmd=="verify"?new IntPtr(long.Parse(args[2])):GetForegroundWindow();
        if(hwnd==IntPtr.Zero || args.Length<3 || hwnd.ToString()!=args[2]) return "changed";
        string text=Console.In.ReadToEnd();
        if(cmd=="up" || cmd=="down"){
            ushort key=(ushort)(cmd=="up"?33:34);
            return Send(hwnd,new[]{new Input{type=1,key=key},new Input{type=1,key=key,keyFlags=2}})?"scrolled":"changed";
        }
        if(cmd=="type") return TypeText(hwnd,text);
        IntPtr focus=hwnd;
        if(cmd=="video" && args.Length==4) hwnd=new IntPtr(long.Parse(args[3]));
        var root=AutomationElement.FromHandle(hwnd);
        if(cmd=="read" || cmd=="controls"){
            for(int retry=0;retry<6;retry++){
                var textResult=ReadPage(hwnd,root,cmd=="controls");
                if(textResult.Trim()!="page" || retry==5) return textResult;
                System.Threading.Thread.Sleep(140);
            }
        }
        if(cmd=="control"){
            string roleHint=args.Length>3?args[3]:"";
            return DescribeControl(hwnd,root,text.Trim(),roleHint);
        }
        if(cmd=="title") return VideoTitle(hwnd,root,text.Trim(),null);
        if(cmd=="confirmtitle" && args.Length==4) return VideoTitle(hwnd,root,text.Trim(),args[3]);
        if((cmd=="locate" || cmd=="confirm") && text.Trim()=="new tab")
            return TabButton(hwnd,root,cmd=="locate"?null:args[3]);
        if(cmd=="sitetab" || cmd=="newtab" || cmd=="switchtab" || cmd=="tabs" || cmd=="seek" || cmd=="relative")
            return BrowserAction(hwnd,root,cmd,text.Trim());
        if(cmd=="locate") return Locate(hwnd,root,text,null);
        if(cmd=="confirm" && args.Length==4) return Locate(hwnd,root,text,args[3]);
        if(cmd=="results" || cmd=="pick"){
            if(Process.GetProcessById(root.Current.ProcessId).ProcessName!="chrome") return "chrome";
            var document=root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document));
            string url=document==null?"":Value(document);
            if(!url.StartsWith("https://www.youtube.com/results?",StringComparison.Ordinal)) return "page";
            using(var hash=System.Security.Cryptography.SHA256.Create()){
                string key=Convert.ToBase64String(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(url)));
                if(cmd=="results") return GetForegroundWindow()==hwnd?"results "+key:"changed";
                if(args.Length!=4 || args[3]!=key) return "changed";
                return Video(hwnd,root,int.Parse(text),false,focus,url);
            }
        }
        if(cmd=="verify"){
            var doc=root.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document));
            return doc!=null && Regex.IsMatch(text.Trim(),@"^[\w-]{11}$") && Value(doc).StartsWith("https://www.youtube.com/watch?v="+text.Trim())?"verified":"waiting";
        }
        if(cmd=="named") return Named(hwnd,root,text);
        if(cmd=="video" || cmd=="inspect") return Video(hwnd,root,int.Parse(text),cmd=="inspect",focus);
        return "invalid";
    }
}
