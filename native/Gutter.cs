// One explicit scan of the editor's number column. Print numeric boxes only.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using DataWriter = Windows.Storage.Streams.DataWriter;
using Point = System.Drawing.Point;

internal static class Gutter {
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr window, StringBuilder title, int count);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out RectBounds bounds);
    [StructLayout(LayoutKind.Sequential)]
    struct RectBounds { public int Left, Top, Right, Bottom; }

    static bool HasFile(IntPtr window, string filename) {
        var title = new StringBuilder(1024);
        GetWindowText(window, title, title.Capacity);
        string text = title.ToString();
        int at = text.IndexOf(filename, StringComparison.OrdinalIgnoreCase);
        int end = at + filename.Length;
        return at >= 0 && (at == 0 || !Char.IsLetterOrDigit(text[at-1])) &&
            (end == text.Length || Char.IsWhiteSpace(text[end]) || text[end] == '•');
    }

    // Windows OCR often discards isolated digits. Repeat an isolated glyph in
    // the in-memory image (5 -> 555), keeping its right edge and row unchanged.
    static List<int> RepeatSingles(byte[] data, int width, int height, int center, int scale) {
        var repeated = new List<int>();
        int top = -1, left = width, right = 0;
        for (int row = 0; row < height; row++) {
            bool ink = false;
            for (int col = Math.Max(0, center - 18 * scale); col < Math.Min(width, center + 18 * scale); col++) {
                if (data[(row * width + col) * 4] > 160) continue;
                ink = true;
                left = Math.Min(left, col);
                right = Math.Max(right, col);
            }
            if (ink && top < 0) top = row;
            if (ink || top < 0) continue;
            int h = row - top, w = right - left + 1, pitch = w + Math.Max(2, h / 5);
            if (h >= 5 * scale && w < h && w > h / 4 && left > 2 * pitch) {
                for (int r = top; r < row; r++) {
                    int pos = (r * width + left) * 4;
                    Buffer.BlockCopy(data, pos, data, pos - pitch * 4, w * 4);
                    Buffer.BlockCopy(data, pos, data, pos - pitch * 8, w * 4);
                }
                repeated.Add((top + row) / 2);
            }
            top = -1; left = width; right = 0;
        }
        return repeated;
    }

    static int Main(string[] args) {
        SetThreadDpiAwarenessContext(new IntPtr(-4));
        IntPtr window = GetForegroundWindow();
        if (args.Length == 1 && args[0] == "--match") {
            Console.InputEncoding = Encoding.UTF8;
            int index = 0;
            string file;
            while ((file = Console.ReadLine()) != null) {
                if (file.Length > 0 && HasFile(window, file)) Console.WriteLine(index);
                index++;
            }
            return 0;
        }
        if (args.Length == 3 && args[0] == "--hit-test") {
            if (window == IntPtr.Zero) { Console.WriteLine("No foreground window"); return 1; }
            if (!HasFile(window, "Miso Systems")) { Console.WriteLine("Viewer lost focus"); return 1; }
            var point = new Point(Int32.Parse(args[1]), Int32.Parse(args[2]));
            return GetAncestor(WindowFromPoint(point), 2) == window ? 0 : 1;
        }
        if (args.Length != 8) return 1;
        var cursor = new Point(Int32.Parse(args[4]), Int32.Parse(args[5]));
        if (!HasFile(window, args[6]) || GetAncestor(WindowFromPoint(cursor), 2) != window) {
            Console.WriteLine(HasFile(window, args[6]) ? "outside" : "file");
            return 0;
        }
        int x = Int32.Parse(args[0]), y = Int32.Parse(args[1]);
        int width = Int32.Parse(args[2]), height = Int32.Parse(args[3]);
        RectBounds bounds;
        if (!GetWindowRect(window, out bounds)) return 1;
        var clip = Rectangle.Intersect(new Rectangle(x, y, width, height),
            Rectangle.FromLTRB(bounds.Left, bounds.Top, bounds.Right, bounds.Bottom));
        x = clip.X; y = clip.Y; width = clip.Width; height = clip.Height;
        var engine = OcrEngine.TryCreateFromUserProfileLanguages();
        if (engine == null || width <= 0 || height <= 0 || width > 256 || height > 2400) return 2;
        int scale = Math.Min(3, (int)OcrEngine.MaxImageDimension / height);
        using (var strip = new Bitmap(width, height))
        using (var enlarged = new Bitmap(width * scale, height * scale)) {
            using (var g = Graphics.FromImage(strip))
                g.CopyFromScreen(x, y, 0, 0, strip.Size);
            using (var g = Graphics.FromImage(enlarged))
                g.DrawImage(strip, 0, 0, enlarged.Width, enlarged.Height);
            var bits = enlarged.LockBits(new Rectangle(Point.Empty, enlarged.Size),
                ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            var data = new byte[bits.Stride * bits.Height];
            Marshal.Copy(bits.Scan0, data, 0, data.Length);
            enlarged.UnlockBits(bits);
            // Render faint line numbers as dark text on white for both editor themes.
            var histogram = new int[256];
            for (int i = 1; i < data.Length; i += 4) histogram[data[i]]++;
            int paper = Array.IndexOf(histogram, System.Linq.Enumerable.Max(histogram));
            for (int i = 0; i < data.Length; i += 4) {
                int ink = paper < 128 ? data[i+1] - paper : paper - data[i+1];
                data[i] = data[i+1] = data[i+2] = (byte)(255 - Math.Min(255, Math.Max(0, ink - 14) * 3));
                data[i+3] = 255;
            }
            var repeated = args[7] == "short"
                ? RepeatSingles(data, enlarged.Width, enlarged.Height, (cursor.X - x) * scale, scale)
                : new List<int>();
            var writer = new DataWriter();
            writer.WriteBytes(data);
            using (var pixels = SoftwareBitmap.CreateCopyFromBuffer(writer.DetachBuffer(),
                BitmapPixelFormat.Bgra8, enlarged.Width, enlarged.Height, BitmapAlphaMode.Ignore)) {
                var op = engine.RecognizeAsync(pixels);
                while (op.Status == AsyncStatus.Started) Thread.Sleep(10);
                if (op.Status != AsyncStatus.Completed) return 2;
                var result = op.GetResults();
                if (GetForegroundWindow() != window || !HasFile(window, args[6])) {
                    Console.WriteLine("changed");
                    return 0;
                }
                foreach (var line in result.Lines) {
                    foreach (var word in line.Words) {
                        int number;
                        if (!Int32.TryParse(word.Text, out number) || number < 1) continue;
                        var box = word.BoundingRect;
                        if (number <= 999 && number % 111 == 0 &&
                            repeated.Exists(r => r >= box.Y && r <= box.Y + box.Height)) number /= 111;
                        Console.WriteLine("{0} {1} {2}", number,
                            x + Math.Round((box.X + box.Width) / scale),
                            y + Math.Round((box.Y + box.Height / 2) / scale));
                    }
                }
            }
        }
        return 0;
    }
}
