// An invented page in a program of its own, as every program the person works in is. Bebo never
// chooses a window of his own program for a step, so a page inside Bebo would prove nothing.
const { execFileSync } = require('node:child_process'), path = require('node:path'), fs = require('node:fs'), os = require('node:os');
if (process.versions.electron) require('electron').app.on('window-all-closed', () => {});
else module.exports = async function openPage(html) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bebo-page-'));
  const app = await require('playwright/test')._electron.launch({ args: [__filename, `--user-data-dir=${profile}`], env, timeout: 30000 });
  // It covers the whole screen, so nothing personal is ever in a picture.
  const handle = await app.evaluate(async ({ BrowserWindow, screen }, html) => {
    const page = globalThis.page = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, show: false, backgroundColor: '#ffffff', webPreferences: { contextIsolation: true, nodeIntegration: false } });
    await page.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)); page.show(); return page.getNativeWindowHandle().readUInt32LE(0);
  }, html);
  return {
    app, handle,
    run: code => app.evaluate((_electron, text) => globalThis.page.webContents.executeJavaScript(text), code),
    // Asks Windows: a window that may not become active any more can go on saying that it is.
    active: async () => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();'; [N.W]::GetForegroundWindow().ToInt64()`], { encoding: 'utf8', windowsHide: true }).trim() === String(handle),
    close: async () => { await app.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); },
  };
};
