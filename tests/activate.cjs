// Windows keeps the program that the person used last as the active one, so a test that starts by
// itself often cannot make its invented page active. This clicks an empty place on the page, as a
// person would. It clicks only when that place really belongs to the page, never on another program.
const { execFileSync } = require('node:child_process');
const NATIVE = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public static class A{[StructLayout(LayoutKind.Sequential)]public struct P{public int x,y;}
[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr v);[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(P p);[DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]public static extern bool GetCursorPos(out P p);[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);[DllImport("user32.dll")]public static extern void mouse_event(uint f,uint x,uint y,uint d,UIntPtr e);}'`;

// name: the global in the main program that holds the page's window. x, y: an empty place on the main screen.
module.exports = async function activate(app, name, { x, y }) {
  const at = await app.evaluate(({ screen }, { name, x, y }) => { const win = globalThis[name], area = screen.getPrimaryDisplay().bounds, handle = win.getNativeWindowHandle(); win.show(); win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop(); win.focus(); return { ...screen.dipToScreenPoint({ x: area.x + x, y: area.y + y }), hwnd: String(handle.length === 8 ? handle.readBigInt64LE() : handle.readInt32LE()) }; }, { name, x, y });
  const result = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${NATIVE}
[void][A]::SetProcessDpiAwarenessContext([IntPtr]::new(-4)); $page=[IntPtr]::new([long]${at.hwnd}); $spot=New-Object A+P; $spot.x=${Math.round(at.x)}; $spot.y=${Math.round(at.y)}
for($i=0;$i -lt 5 -and [A]::GetForegroundWindow() -ne $page;$i++){ $top=[A]::GetAncestor([A]::WindowFromPoint($spot),2)
 if($top -ne $page){ $id=[uint32]0; [void][A]::GetWindowThreadProcessId($top,[ref]$id); "covered by "+(Get-Process -Id $id).ProcessName; exit }
 $old=New-Object A+P; [void][A]::GetCursorPos([ref]$old); [void][A]::SetCursorPos($spot.x,$spot.y); [A]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [A]::mouse_event(4,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 250; [void][A]::SetCursorPos($old.x,$old.y) }
if([A]::GetForegroundWindow() -eq $page){'active'}else{'not active'}`], { encoding: 'utf8', windowsHide: true }).trim();
  await app.evaluate((_electron, name) => { globalThis[name].setAlwaysOnTop(false); globalThis[name].moveTop(); }, name);   // From here on an ordinary window, with Bebo above it.
  if (result !== 'active') throw Error(`The invented page is ${result}. Leave the mouse and keyboard alone and run this again.`);
};
