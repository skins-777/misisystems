using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Collections.Generic;

// Transient, foreground-only component detector. No screenshots leave this method.
static class Circles {
    public static List<Rectangle> Find(System.Windows.Rect window){
        var hits=new List<Rectangle>();
        if(window.IsEmpty || window.Width*window.Height>24000000) return hits;
        var area=new Rectangle((int)window.X,(int)window.Y,(int)window.Width,(int)window.Height);
        area.Intersect(new Rectangle(GetSystemMetrics(76),GetSystemMetrics(77),GetSystemMetrics(78),GetSystemMetrics(79)));
        int w=area.Width,h=area.Height;
        if(w<12 || h<12) return hits;
        int step=Math.Max(1,Math.Max(w,h)/1400);
        int cols=w/step,rows=h/step;
        var mask=new bool[cols*rows];
        using(var image=new Bitmap(w,h,PixelFormat.Format32bppRgb)){
            using(var g=Graphics.FromImage(image)) g.CopyFromScreen(area.Location,Point.Empty,area.Size);
            var bits=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,image.PixelFormat);
            try{
                var row=new byte[w*4];
                for(int y=0;y<rows;y++){
                    Marshal.Copy(IntPtr.Add(bits.Scan0,y*step*bits.Stride),row,0,row.Length);
                    for(int x=0;x<cols;x++){
                        int i=x*step*4;
                        mask[y*cols+x]=row[i]<66 && row[i+1]<66 && row[i+2]<66;
                    }
                }
            }finally{image.UnlockBits(bits);}
        }
        var queue=new int[mask.Length];
        for(int start=0;start<mask.Length;start++){
            if(!mask[start]) continue;
            int l=cols,t=rows,r=0,b=0,n=1;
            queue[0]=start;mask[start]=false;
            for(int j=0;j<n;j++){
                int p=queue[j],x=p%cols,y=p/cols;
                l=Math.Min(l,x);r=Math.Max(r,x);t=Math.Min(t,y);b=Math.Max(b,y);
                if(x>0 && mask[p-1]){mask[p-1]=false;queue[n++]=p-1;}
                if(x+1<cols && mask[p+1]){mask[p+1]=false;queue[n++]=p+1;}
                if(y>0 && mask[p-cols]){mask[p-cols]=false;queue[n++]=p-cols;}
                if(y+1<rows && mask[p+cols]){mask[p+cols]=false;queue[n++]=p+cols;}
            }
            int dx=r-l+1,dy=b-t+1;
            if(dx*step<14 || dx*step>300 || Math.Abs(dx-dy)>.14*dx || n<.43*dx*dy || n>.88*dx*dy) continue;
            int outside=0;
            for(int j=0;j<n;j++){
                double u=(2.0*(queue[j]%cols)-l-r)/dx,v=(2.0*(queue[j]/cols)-t-b)/dy;
                if(u*u+v*v>1.08) outside++;
            }
            if(outside<.025*n) hits.Add(new Rectangle(area.X+l*step,area.Y+t*step,dx*step,dy*step));
        }
        return hits;
    }
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
}
