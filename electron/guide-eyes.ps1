# Reads the screen for the on-screen guide: a picture, a tiny grey copy for noticing
# changes, and the names and positions of visible controls. It never clicks, types or
# changes anything, and never reads what is typed into a field.
# One JSON request per line on stdin, one JSON reply per line on stdout.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes, WindowsBase
$references = @([System.Drawing.Bitmap], [System.Windows.Automation.AutomationElement], [System.Windows.Automation.ControlType], [System.Windows.Rect]) | ForEach-Object { $_.Assembly.Location }
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class GuideEyes {
  delegate bool EnumProc(IntPtr window, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
  [DllImport("user32.dll")] static extern bool GetWindowDisplayAffinity(IntPtr window, out uint value);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int name, out int value, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int name, out Box value, int size);
  static Thread reader;
  // The last look in grey, kept only in this process, so that single rows can be compared later.
  static byte[] seen; static Size seenSize;
  static readonly ControlType[] Kinds = { ControlType.Button, ControlType.Hyperlink, ControlType.Edit, ControlType.MenuItem, ControlType.TabItem, ControlType.CheckBox, ControlType.RadioButton, ControlType.ComboBox, ControlType.ListItem, ControlType.TreeItem, ControlType.SplitButton, ControlType.Slider };

  // Same pixel units as the display rectangles Bebo sends, on every monitor.
  public static void Prepare() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }

  static ImageCodecInfo Jpeg() { foreach (ImageCodecInfo codec in ImageCodecInfo.GetImageEncoders()) if (codec.MimeType == "image/jpeg") return codec; throw new InvalidOperationException("No JPEG encoder"); }

  static byte[] Gray(Bitmap picture, Rectangle part) {
    BitmapData data = picture.LockBits(part, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb); byte[] gray = new byte[part.Width * part.Height];
    try { byte[] row = new byte[part.Width * 3]; for (int j = 0; j < part.Height; j++) { Marshal.Copy(new IntPtr(data.Scan0.ToInt64() + (long)j * data.Stride), row, 0, row.Length); for (int i = 0; i < part.Width; i++) gray[j * part.Width + i] = (byte)((row[i * 3] * 29 + row[i * 3 + 1] * 150 + row[i * 3 + 2] * 77) >> 8); } } finally { picture.UnlockBits(data); }
    return gray;
  }

  // 0 when a row looks exactly as it did, both versions when it does not, null when that cannot be told.
  static string Strip(Bitmap full, Rectangle part) {
    if (seen == null || seenSize != full.Size || part.Width < 1 || part.Height < 1 || !new Rectangle(Point.Empty, full.Size).Contains(part)) return "null";
    byte[] after = Gray(full, part), before = new byte[after.Length]; for (int j = 0; j < part.Height; j++) Buffer.BlockCopy(seen, (part.Y + j) * seenSize.Width + part.X, before, j * part.Width, part.Width);
    bool same = true; for (int i = 0; i < after.Length && same; i++) same = before[i] == after[i];
    return same ? "0" : "{\"before\":\"" + Convert.ToBase64String(before) + "\",\"after\":\"" + Convert.ToBase64String(after) + "\"}";
  }

  public static string Picture(int x, int y, int width, int height, int pictureWidth, int pictureHeight, int smallWidth, int smallHeight, int[] strips) {
    StringBuilder reply = new StringBuilder();
    using (Bitmap full = new Bitmap(width, height, PixelFormat.Format24bppRgb)) {
      using (Graphics g = Graphics.FromImage(full)) g.CopyFromScreen(x, y, 0, 0, new Size(width, height));
      if (pictureWidth > 0) {
        seen = Gray(full, new Rectangle(0, 0, width, height)); seenSize = full.Size;
        Bitmap sent = full;
        try {
          if (pictureWidth != width || pictureHeight != height) { sent = new Bitmap(pictureWidth, pictureHeight, PixelFormat.Format24bppRgb); using (Graphics g = Graphics.FromImage(sent)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(full, new Rectangle(0, 0, pictureWidth, pictureHeight)); } }
          using (MemoryStream stream = new MemoryStream()) using (EncoderParameters options = new EncoderParameters(1)) { options.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L); sent.Save(stream, Jpeg(), options); reply.Append(",\"image\":\"").Append(Convert.ToBase64String(stream.ToArray())).Append('"'); }
        } finally { if (sent != full) sent.Dispose(); }
      }
      using (Bitmap small = new Bitmap(smallWidth, smallHeight, PixelFormat.Format24bppRgb)) {
        using (Graphics g = Graphics.FromImage(small)) { g.InterpolationMode = InterpolationMode.HighQualityBilinear; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.DrawImage(full, new Rectangle(0, 0, smallWidth, smallHeight)); }
        reply.Append(",\"gray\":\"").Append(Convert.ToBase64String(Gray(small, new Rectangle(0, 0, smallWidth, smallHeight)))).Append('"');
      }
      reply.Append(",\"strips\":["); for (int i = 0; i + 3 < strips.Length; i += 4) reply.Append(i > 0 ? "," : "").Append(Strip(full, new Rectangle(strips[i], strips[i + 1], strips[i + 2], strips[i + 3]))); reply.Append(']');
    }
    return reply.ToString();
  }

  // One smaller picture for a spoken question, made to fit a size limit. The picture that
  // drawings are compared with stays as it is.
  public static string Snap(int x, int y, int width, int height, int pictureWidth, int pictureHeight, int limit) {
    using (Bitmap full = new Bitmap(width, height, PixelFormat.Format24bppRgb)) {
      using (Graphics g = Graphics.FromImage(full)) g.CopyFromScreen(x, y, 0, 0, new Size(width, height));
      for (int step = 0; ; step++) {
        double scale = step < 4 ? 1 : 1 - (step - 3) * .15; int w = (int)(pictureWidth * scale), h = (int)(pictureHeight * scale); if (scale < .3) throw new InvalidOperationException("Too large");
        using (Bitmap sent = new Bitmap(w, h, PixelFormat.Format24bppRgb)) using (MemoryStream stream = new MemoryStream()) using (EncoderParameters options = new EncoderParameters(1)) {
          using (Graphics g = Graphics.FromImage(sent)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(full, new Rectangle(0, 0, w, h)); }
          options.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, new long[] { 82, 68, 54, 42 }[Math.Min(step, 3)]); sent.Save(stream, Jpeg(), options);
          if ((stream.Length + 2) / 3 * 4 <= limit) return ",\"image\":\"" + Convert.ToBase64String(stream.ToArray()) + "\"";
        }
      }
    }
  }

  // Front to back. Bebo's own windows are skipped because they are not in the picture either.
  static List<KeyValuePair<IntPtr, Rectangle>> Windows(Rectangle area, HashSet<long> skip) {
    List<KeyValuePair<IntPtr, Rectangle>> found = new List<KeyValuePair<IntPtr, Rectangle>>();
    EnumWindows(delegate(IntPtr window, IntPtr data) {
      if (skip.Contains(window.ToInt64()) || !IsWindowVisible(window) || IsIconic(window) || (GetWindowLong(window, -20) & 0x20) != 0) return true;
      int cloaked; if (DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      Box box; if (DwmGetWindowAttribute(window, 9, out box, 16) != 0 && !GetWindowRect(window, out box)) return true;
      Rectangle bounds = Rectangle.Intersect(area, Rectangle.FromLTRB(box.Left, box.Top, Math.Max(box.Left, box.Right), Math.Max(box.Top, box.Bottom)));
      if (bounds.Width < 24 || bounds.Height < 24) return true;
      foreach (KeyValuePair<IntPtr, Rectangle> above in found) if (above.Value.Contains(bounds)) return true;
      found.Add(new KeyValuePair<IntPtr, Rectangle>(window, bounds)); return found.Count < 6;
    }, IntPtr.Zero);
    return found;
  }

  // Windows are listed from front to back, so the first ordinary one was used last. Bebo's own
  // windows stay on top of others and are passed over. Only acts while Bebo still has the keyboard.
  public static string Back(long from) {
    if (from == 0) return ",\"back\":false";
    if (GetForegroundWindow().ToInt64() != from) return ",\"back\":true";   // The person is already somewhere else.
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr window, IntPtr data) {
      Box box; int cloaked = 0; if (!IsWindowVisible(window) || IsIconic(window)) return true;
      if ((GetWindowLong(window, -20) & (0x8 | 0x80 | 0x20 | 0x08000000)) != 0) return true;
      if (DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      if (!GetWindowRect(window, out box) || box.Right - box.Left < 40 || box.Bottom - box.Top < 40) return true;
      found = window; return false;
    }, IntPtr.Zero);
    return ",\"back\":" + (found != IntPtr.Zero && SetForegroundWindow(found) ? "true" : "false");
  }

  static string Quote(string value) {
    StringBuilder text = new StringBuilder("\""); if (value.Length > 120) value = value.Substring(0, 120);
    foreach (char c in value) { if (c == '"' || c == '\\') text.Append('\\').Append(c); else if (c < 32 || c == 0x2028 || c == 0x2029 || char.IsSurrogate(c)) text.Append(' '); else text.Append(c); }
    return text.Append('"').ToString();
  }

  static void Read(Rectangle area, HashSet<long> skip, List<string> list) {
    Condition[] kinds = Array.ConvertAll<ControlType, Condition>(Kinds, delegate(ControlType kind) { return new PropertyCondition(AutomationElement.ControlTypeProperty, kind); });
    Condition wanted = new AndCondition(new OrCondition(kinds), new PropertyCondition(AutomationElement.IsOffscreenProperty, false));
    CacheRequest cache = new CacheRequest(); cache.AutomationElementMode = AutomationElementMode.None;
    cache.Add(AutomationElement.NameProperty); cache.Add(AutomationElement.ControlTypeProperty); cache.Add(AutomationElement.BoundingRectangleProperty); cache.Add(AutomationElement.IsPasswordProperty);
    List<Rectangle> above = new List<Rectangle>();
    foreach (KeyValuePair<IntPtr, Rectangle> window in Windows(area, skip)) {
      // An app that keeps its window out of pictures, such as a password manager, is not read either.
      uint shield; if (GetWindowDisplayAffinity(window.Key, out shield) && shield != 0) { above.Add(window.Value); continue; }
      try {
        // Fetch the window before the cache is active: a cached-only element cannot be searched.
        AutomationElement root = AutomationElement.FromHandle(window.Key);
        AutomationElementCollection items; using (cache.Activate()) items = root.FindAll(TreeScope.Descendants, wanted);
        int kept = 0;
        foreach (AutomationElement item in items) {
          System.Windows.Rect r = item.Cached.BoundingRectangle; if (r.IsEmpty || double.IsInfinity(r.Width) || r.Width < 6 || r.Height < 6) continue;
          Point middle = new Point((int)(r.X + r.Width / 2), (int)(r.Y + r.Height / 2)); if (!window.Value.Contains(middle)) continue;
          bool covered = false; foreach (Rectangle front in above) if (front.Contains(middle)) { covered = true; break; } if (covered) continue;
          string name = item.Cached.IsPassword ? "Password box" : item.Cached.Name; if (string.IsNullOrWhiteSpace(name)) continue;
          string kind = item.Cached.ControlType.ProgrammaticName.Replace("ControlType.", "");
          lock (list) list.Add(string.Format(CultureInfo.InvariantCulture, "{{\"kind\":{0},\"name\":{1},\"x\":{2:0},\"y\":{3:0},\"w\":{4:0},\"h\":{5:0}}}", Quote(kind), Quote(name), r.X, r.Y, r.Width, r.Height));
          if (++kept >= 110) break;
        }
      } catch (Exception) { /* This window closed or refused. The picture still shows it. */ }
      above.Add(window.Value);
    }
  }

  // Some apps answer slowly, so take what is ready when the time is up.
  public static string Controls(int x, int y, int width, int height, long[] skip, int limit) {
    List<string> list = new List<string>();
    if (reader == null || !reader.IsAlive) { reader = new Thread(delegate() { try { Read(new Rectangle(x, y, width, height), new HashSet<long>(skip), list); } catch (Exception) { } }); reader.IsBackground = true; reader.Start(); reader.Join(limit); }
    lock (list) return ",\"controls\":[" + string.Join(",", list.ToArray()) + "]";
  }
}
'@
[GuideEyes]::Prepare()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $id = 0
  try {
    $request = ConvertFrom-Json $line; $id = [int]$request.id; $a = $request.area; $skip = [long[]]@($request.skip | Where-Object { $_ })
    if ($request.op -eq 'list') { $reply = [GuideEyes]::Controls($a.x, $a.y, $a.width, $a.height, $skip, 4000) }
    elseif ($request.op -eq 'look') { $reply = [GuideEyes]::Picture($a.x, $a.y, $a.width, $a.height, $request.picture.width, $request.picture.height, $request.small.width, $request.small.height, [int[]]@()) + [GuideEyes]::Controls($a.x, $a.y, $a.width, $a.height, $skip, 1500) }
    elseif ($request.op -eq 'snap') { $reply = [GuideEyes]::Snap($a.x, $a.y, $a.width, $a.height, $request.picture.width, $request.picture.height, $request.limit) }
    elseif ($request.op -eq 'glance') { $reply = [GuideEyes]::Picture($a.x, $a.y, $a.width, $a.height, 0, 0, $request.small.width, $request.small.height, [int[]]@($request.strips | Where-Object { $null -ne $_ })) }
    # Too late means that the person may already be somewhere else.
    elseif ($request.op -eq 'back') { $reply = if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -gt $request.until) { ',"back":false' } else { [GuideEyes]::Back([long]$request.from) } }
    else { throw 'Unknown request' }
    [Console]::Out.WriteLine('{"id":' + $id + $reply + '}')
  } catch { [Console]::Out.WriteLine('{"id":' + $id + ',"error":"failed"}') }
  [Console]::Out.Flush()
}
