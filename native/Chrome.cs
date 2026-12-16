using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class Chrome {
    delegate bool WindowCallback(IntPtr h,IntPtr ctx);
    [DllImport("user32")] static extern bool EnumWindows(WindowCallback callback,IntPtr ctx);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h,int mode);
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
    [DllImport("user32",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder name,int size);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h,int fallback);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
    [DllImport("user32")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int width,int height,uint flags);
    struct Rect { public int x,y,right,bottom; }
    struct MonitorInfo {public int size;public Rect bounds,work;public uint flags;}

    static bool Browser(IntPtr h){
        if(!IsWindowVisible(h)) return false;
        var name=new StringBuilder(64);
        GetClassName(h,name,64);
        if(name.ToString()!="Chrome_WidgetWin_1") return false;
        int pid;
        GetWindowThreadProcessId(h,out pid);
        try {using(var p=Process.GetProcessById(pid)) return p.ProcessName=="chrome";}
        catch(ArgumentException){return false;}
    }
    static List<IntPtr> Windows(){
        var list=new List<IntPtr>();
        EnumWindows((h,ctx)=>{if(Browser(h))list.Add(h);return true;},IntPtr.Zero);
        return list;
    }
    public static string Before(){
        var focus=Desktop.GetForegroundWindow();
        var monitor=MonitorFromWindow(focus,1);
        return monitor+" "+(Browser(focus)?focus:IntPtr.Zero)+" "+focus+" "+string.Join(" ",Windows());
    }
    public static string Present(string[] args){
        var monitor=new IntPtr(long.Parse(args[2]));
        var previous=new IntPtr(long.Parse(args[3]));
        var seen=new HashSet<IntPtr>();
        var requester=new IntPtr(long.Parse(args[4]));
        for(int i=5;i<args.Length;i++) seen.Add(new IntPtr(long.Parse(args[i])));
        var h=IntPtr.Zero;
        var timer=Stopwatch.StartNew();
        while(timer.ElapsedMilliseconds<5500){
            // Prefer a newly created Chrome window. A URL may also reuse
            // the Chrome window which already had focus when asked.
            h=Windows().Find(w=>!seen.Contains(w));
            if(h!=IntPtr.Zero) break;
            if(previous!=IntPtr.Zero && Desktop.GetForegroundWindow()==previous &&
               Browser(previous) && timer.ElapsedMilliseconds>250){h=previous;break;}
            Thread.Sleep(60);
        }
        if(h==IntPtr.Zero || !Browser(h)) return "missing";
        if(IsIconic(h)) ShowWindow(h,9);
        var info=new MonitorInfo{size=Marshal.SizeOf(typeof(MonitorInfo))};
        if(MonitorFromWindow(h,2)!=monitor && GetMonitorInfo(monitor,ref info)){
            if(IsZoomed(h)) ShowWindow(h,9);
            var r=info.work;
            SetWindowPos(h,IntPtr.Zero,r.x+20,r.y+20,r.right-r.x-40,r.bottom-r.y-40,0x14);
        }
        ShowWindow(h,3);
        if(Desktop.GetForegroundWindow()==requester){
            SetForegroundWindow(h);
            if(Desktop.GetForegroundWindow()==requester && requester!=h){
                try { System.Windows.Automation.AutomationElement.FromHandle(h).SetFocus(); }
                catch(InvalidOperationException) { }
            }
        }
        for(int i=0;i<12 && !IsZoomed(h);i++) Thread.Sleep(40);
        return IsZoomed(h) && MonitorFromWindow(h,2)==monitor ? h.ToString() : "unmaximized";
    }
}
