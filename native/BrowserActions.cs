using System;
using System.Linq;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using System.Collections.Generic;

static partial class Desktop {
    static bool InChrome(AutomationElement root){
        using(var process=Process.GetProcessById(root.Current.ProcessId)) return process.ProcessName=="chrome";
    }
    static Condition Role(ControlType type){return new PropertyCondition(AutomationElement.ControlTypeProperty,type);}
    static bool ToolbarControl(AutomationElement el,AutomationElement root){
        var walker=TreeWalker.ControlViewWalker;
        for(int i=0;i<24 && el!=null;i++,el=walker.GetParent(el)){
            if(el.Current.ControlType==ControlType.Document) return false;
            if(Automation.Compare(el,root)) return true;
        }
        return false;
    }
    static List<AutomationElement> Tabs(AutomationElement root){
        return root.FindAll(TreeScope.Descendants,Role(ControlType.TabItem)).Cast<AutomationElement>()
            .Where(el=>ToolbarControl(el,root)).ToList();
    }
    static string TabButton(IntPtr hwnd,AutomationElement root,string expected){
        if(!InChrome(root)) return "browser";
        var matches=root.FindAll(TreeScope.Descendants,Role(ControlType.Button)).Cast<AutomationElement>()
            .Where(el=>!el.Current.IsOffscreen && el.Current.IsEnabled &&
                Regex.IsMatch(Norm(el.Current.Name),@"^new tab( ctrl t)?$") && ToolbarControl(el,root)).Take(2).ToList();
        if(matches.Count!=1) return matches.Count==0?"missing":"ambiguous";
        var target=matches[0];
        var rect=target.Current.BoundingRectangle;
        if(rect.IsEmpty || hwnd!=GetForegroundWindow()) return "changed";
        string id=hwnd+"|"+string.Join(".",target.GetRuntimeId())+"|"+rect;
        using(var hash=System.Security.Cryptography.SHA256.Create()){
            string key=Convert.ToBase64String(hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(id)));
            if(expected==null) return "found "+key+" "+(int)(rect.Left+rect.Width/2)+" "+(int)(rect.Top+rect.Height/2);
            return key==expected?Invoke(hwnd,target):"changed";
        }
    }
    static bool Shortcut(IntPtr hwnd,ushort key){
        return Send(hwnd,new[]{new Input{type=1,key=17},new Input{type=1,key=key},
            new Input{type=1,key=key,keyFlags=2},new Input{type=1,key=17,keyFlags=2}});
    }
    static bool Selected(AutomationElement el){
        object pattern;
        return el.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern) && ((SelectionItemPattern)pattern).Current.IsSelected;
    }
    static string BrowserAction(IntPtr hwnd,AutomationElement root,string cmd,string text){
        if(!InChrome(root)) return "browser";
        if(cmd=="seek" || cmd=="relative"){
            int seconds;
            if(!int.TryParse(text,out seconds) || seconds>86400 || seconds< -86400 || (cmd=="seek" && seconds<0)) return "invalid";
            return Seek(hwnd,root,seconds,cmd=="relative");
        }
        var tabs=Tabs(root);
        int count=tabs.Count;
        if(count==0) return "browser";
        if(cmd=="tabs") return "tabs "+count+" "+tabs.FindIndex(Selected);
        if(cmd=="sitetab") return SiteTab(hwnd,root,tabs,text);
        if(cmd=="newtab"){
            if(!Shortcut(hwnd,0x54)) return "changed";
            for(int i=0;i<12 && hwnd==GetForegroundWindow();i++){
                Thread.Sleep(80);
                if(Tabs(root).Count>count) return "opened";
            }
            return "unchecked";
        }
        int at=tabs.FindIndex(Selected),index;
        if(at<0) return "missing";
        if(text=="next") index=(at+1)%count;
        else if(text=="previous") index=(at+count-1)%count;
        else if(text=="last") index=count-1;
        else if(!int.TryParse(text,out index) || --index<0 || index>=count) return "shorttab";
        if(index==at) return "switched";
        var outcome=Invoke(hwnd,tabs[index]);
        if(outcome!="clicked") return outcome;
        for(int i=0;i<10;i++){
            Thread.Sleep(55);
            if(Selected(tabs[index])) return "switched";
        }
        return "unchecked";
    }
    static string SiteTab(IntPtr hwnd,AutomationElement root,List<AutomationElement> before,string site){
        string address=site=="open"?"https://www.youtube.com/":site=="google"?"https://www.google.com/":null;
        if(address==null) return "invalid";
        if(!Shortcut(hwnd,0x54)) return "changed";
        // Require a new, selected tab and its empty toolbar field. Never send
        // text to a web form or reuse the tab the user was looking at.
        AutomationElement tab=null;
        for(int i=0;i<15;i++){
            Thread.Sleep(90);
            if(hwnd!=GetForegroundWindow()) return "changed";
            var now=Tabs(root);
            if(now.Count!=before.Count+1) continue;
            tab=now.Find(Selected);
            if(tab==null || before.Any(old=>Automation.Compare(old,tab))) continue;
            var bar=AutomationElement.FocusedElement;
            object raw;
            if(bar==null || bar.Current.ControlType!=ControlType.Edit || bar.Current.Name!="Address and search bar" ||
               !ToolbarControl(bar,root) || !bar.TryGetCurrentPattern(ValuePattern.Pattern,out raw)) continue;
            var field=(ValuePattern)raw;
            if(hwnd!=GetForegroundWindow() || !bar.Current.HasKeyboardFocus || !Selected(tab)) return "changed";
            if(!String.IsNullOrWhiteSpace(field.Current.Value)) return "occupied";
            field.SetValue(address);
            Thread.Sleep(80);
            if(field.Current.Value!=address) return "edited";
            if(!bar.Current.HasKeyboardFocus || !Selected(tab) ||
                !Send(hwnd,new[]{new Input{type=1,key=13},new Input{type=1,key=13,keyFlags=2}})) return "changed";
            for(int j=0;j<24;j++){
                Thread.Sleep(160);
                if(hwnd!=GetForegroundWindow() || !Selected(tab)) return "unchecked";
                try{
                    var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
                    if(doc!=null && Value(doc).StartsWith(address,StringComparison.Ordinal)) return "opened";
                }catch(ElementNotAvailableException){}
            }
            return "unchecked";
        }
        return "unchecked";
    }
    static string Seek(IntPtr hwnd,AutomationElement root,int seconds,bool relative){
        var doc=root.FindFirst(TreeScope.Descendants,Role(ControlType.Document));
        if(doc==null) return "player";
        string url=Value(doc);
        var watch=Regex.Match(url,@"^https://www\.youtube\.com/watch\?v=([A-Za-z0-9_-]{11})(?:&|$)");
        var sliders=doc.FindAll(TreeScope.Descendants,Role(ControlType.Slider)).Cast<AutomationElement>()
            .Where(el=>el.Current.IsEnabled && Regex.IsMatch(Norm(el.Current.Name),
                @"^(seek|seek slider|seek bar|video progress|media timeline|timeline|playback position|audio time scrubber|video time scrubber|time scrubber|video seek slider)$")).ToList();
        if(sliders.Count>1) return "players";
        if(sliders.Count==0) return "player";
        var slider=sliders[0];
        object raw;
        if(!slider.TryGetCurrentPattern(RangeValuePattern.Pattern,out raw)) return "player";
        var range=(RangeValuePattern)raw;
        var state=range.Current;
        if(state.Minimum!=0 || state.Maximum<=0 || double.IsNaN(state.Maximum) || double.IsInfinity(state.Maximum)) return "player";
        double goal=relative?Math.Max(0,state.Value+seconds):seconds;
        if(goal>state.Maximum) return "pastend";
        if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
        // YouTube's custom ARIA slider acknowledges SetValue without seeking.
        // Address the actual scrubber in this document, never the URL bar.
        if(watch.Success){
            string status=Scrub(hwnd,doc,url,slider,goal/state.Maximum);
            if(status!="sent") return status;
        }else{
            if(state.IsReadOnly) return "player";
            try{range.SetValue(goal);}
            catch(InvalidOperationException){return "player";}
        }
        for(int i=0;i<22;i++){
            Thread.Sleep(75);
            if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
            var actual=range.Current;
            if(actual.Maximum!=state.Maximum) return "changed";
            if(Math.Abs(actual.Value-goal)<1.5) return "time "+(int)Math.Round(goal);
            if(i%7==0 && Environment.GetEnvironmentVariable("MISO_SEEK_TEST")=="1")
                Console.Error.WriteLine("Before="+state.Value+" now="+actual.Value+" goal="+goal+" max="+state.Maximum+" bounds="+slider.Current.BoundingRectangle);
        }
        return "unchecked";
    }
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr hwnd,uint msg,IntPtr flags,IntPtr point);
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool ScreenToClient(IntPtr hwnd,ref System.Drawing.Point point);
    static string Scrub(IntPtr hwnd,AutomationElement doc,string url,AutomationElement slider,double fraction){
        var b=slider.Current.BoundingRectangle;
        if(b.IsEmpty || b.Width<80 || b.Height<1 || b.Height>90) return "player";
        int x=(int)Math.Round(b.Left+Math.Max(1,Math.Min(b.Width-2,b.Width*fraction)));
        int y=(int)(b.Top+b.Height*.5);
        if(!doc.Current.BoundingRectangle.Contains(x,y)) return "hidden";
        var p=new System.Drawing.Point(x,y);
        if(hwnd!=GetForegroundWindow() || !ScreenToClient(hwnd,ref p)) return "changed";
        var pos=new IntPtr((p.Y<<16)|(p.X&65535));
        if(!PostMessage(hwnd,0x200,IntPtr.Zero,pos)) return "player";
        for(int attempt=0;attempt<8;attempt++){
            Thread.Sleep(70);
            if(hwnd!=GetForegroundWindow() || Value(doc)!=url) return "changed";
            // Controls can expand vertically on hover. Allow this animation
            // but never chase a moved or resized player across the screen.
            var hover=slider.Current.BoundingRectangle;
            if(hover.IsEmpty || Math.Abs(hover.Top-b.Top)>32 || Math.Abs(hover.Left-b.Left)>24 ||
               Math.Abs(hover.Width-b.Width)>48) return "changed";
            x=(int)Math.Round(hover.Left+Math.Max(1,Math.Min(hover.Width-2,hover.Width*fraction)));
            y=(int)(hover.Top+hover.Height*.5);
            p=new System.Drawing.Point(x,y);
            if(!ScreenToClient(hwnd,ref p)) return "changed";
            pos=new IntPtr((p.Y<<16)|(p.X&65535));
            var hit=AutomationElement.FromPoint(new System.Windows.Point(x,y));
            for(int i=0;i<6 && hit!=null;i++,hit=TreeWalker.RawViewWalker.GetParent(hit)){
                if(!Automation.Compare(hit,slider)) continue;
                var now=slider.Current.BoundingRectangle;
                if(!now.Contains(x,y) || now.Width!=hover.Width || now.Left!=hover.Left ||
                   hwnd!=GetForegroundWindow() || Value(doc)!=url ||
                   new[]{1,2,16,17,18,91,92}.Any(k=>GetAsyncKeyState(k)<0)) return "changed";
                if(!PostMessage(hwnd,0x201,new IntPtr(1),pos)) return "unchecked";
                return PostMessage(hwnd,0x202,IntPtr.Zero,pos)?"sent":"unchecked";
            }
        }
        return "hidden";
    }
}
