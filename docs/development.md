# Developer guide

## Local setup

Windows x64 and Node 24 are the validated desktop environment. Chrome is used
by Playwright. Install dependencies from the lockfile:

```powershell
npm ci
npm run desktop:dev
```

`desktop:dev` verifies the pinned voice and phone resources, starts Vite at
`http://127.0.0.1:5173`, and launches Electron with the native bridge.
`npm run dev` starts only the browser UI. Enter a provider key through the
connection UI only when you intend to exercise a real model account.

## Source map

| Location | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/components/` | Dashboard, avatar, settings, activity, usage, voice, and questions |
| `src/phone/` | Pairing and phone controller, hold/release recording, reply playback |
| `src/vendor/aora-bot/` | Vendored avatar engine; preserve upstream notices |
| `electron/main.cjs`, `preload.cjs` | App/window lifecycle, trusted IPC, task and connection orchestration |
| `electron/agent-session.cjs`, `tool-contract.cjs`, `tool-runtime.cjs` | Bounded model loop, tool validation, permission and evidence handoffs |
| `electron/file-tools.cjs`, `terminal-runner.cjs`, `terminal.ps1`, `windows.ps1` | Scoped files, cancellable PowerShell, Windows observation and input |
| `electron/cursor-overlay.cjs`, `cursor-renderer.js`, `control-cancel.*` | Visible cursor/effects and interactive Cancel surface |
| `src/live/`, `electron/live.cjs`, `live-preload.cjs`, `guide-draw.*` | Bebo on the screen: his page and movement, his see-through window, and the click-through drawing layer |
| `electron/live-talk.cjs`, `live-contract.cjs`, `live-call.cjs`, `live-work.cjs` | Voice conversation, its tools and spoken answers, starting the call, and what the voice may do with the worker |
| `electron/give-way.cjs` | Waits while the person uses the mouse or keyboard |
| `electron/guide-session.cjs`, `guide-contract.cjs`, `guide-change.cjs`, `guide-layout.cjs` | Pointing things out: conversation and Stop, its tools, stale-drawing checks, and placement |
| `electron/guide-eyes.cjs`, `guide-eyes.ps1` | Screen helper: picture, grey copy, visible control names and positions, and giving the keyboard back to the last app |
| `electron/phone-*.cjs` | HTTP access, pairing, registration, and temporary tunnel |
| `electron/credential-store.cjs`, `usage-store.cjs`, `task-journal.cjs` | Encrypted connection, estimated accounting, and bounded history |
| `electron/voice-*`, `transcription-service.cjs` | Local synthesis and provider transcription |
| `tests/`, `tests/ui/` | Backend, browser, real Windows, and delivery fixtures |
| `public/vendor/`, `scripts/prepare-*.cjs` | Licensing, resource provenance, and pinned build-time downloads |

Read [adaptive-work.md](adaptive-work.md) for the task-loop architecture and
[reliability-audit.md](reliability-audit.md) for reproduced defects and evidence.

## Checks

```powershell
npm test
npm run build
npm run test:ui
```

Backend tests use controlled provider responses. Three native backend checks
are Windows-only; they are skipped on other platforms. Browser tests mock
the native bridge and start/reuse a Vite server. They use isolated Chrome
profiles and do not establish real iPhone or model quality.

Native smoke scripts can run against the built source app:

```powershell
node tests/desktop-smoke.cjs
node tests/adaptive-native-smoke.cjs
node tests/reliability-native-smoke.cjs
node tests/overlay-recovery-native-smoke.cjs
node tests/guide-native-smoke.cjs
node tests/live-native-smoke.cjs
```

For current React source without a production build, keep `npm run dev`
running and use `node --require ./tests/source-runtime.cjs tests/desktop-smoke.cjs`.
This preload is for source QA; do not use it for packaged checks.

Native scripts use temporary profiles. Pointer/keyboard tests act on disposable
fixtures and must run sequentially. Recording checks briefly capture a real
microphone locally; local voice checks synthesize and play audio. The opt-in
`tests/phone-live-smoke.cjs` opens a temporary public Cloudflare link, runs a
controlled test task, revokes its isolated registration, and closes the tunnel.
Mocked decisions do not incur provider charges.

`tests/live-native-smoke.cjs` talks with a pretend voice service inside the test and uses
Chromium's fake microphone. It stops with an explanation when another program is in
front of its invented page, because one step is a real mouse click.
Its page and the page of the guide test run in a program of their own (`tests/page.cjs`),
because Bebo never picks one of his own windows for a step. `tests/activate.cjs` makes that
page the active window with a real click, and only on a spot that belongs to the page.
Leave the mouse and keyboard alone while these two run.

Two things about Windows that these tests found, and that the stand-ins now copy:

- `BrowserWindow.minimize()` on a window behind another program can make a third program
  active, and the next step would go there. While Bebo works, the main window is hidden;
  `toTaskbar()` in `main.cjs` gives it its taskbar button back through `windows.ps1`.
- After `setFocusable(false)` a window goes on reporting `isFocused()` as true. Use
  `hasKeys` in `live.cjs` to ask whether Bebo has the keyboard.

`tests/whole-app.cjs` runs the real `electron/main.cjs` with stand-ins for Electron,
Windows, and OpenAI. The `whole-app-*` tests use it for situations that span the voice,
the window, and the worker, such as a correction while Bebo waits for the mouse. Nothing
is opened, clicked, or sent. `tests/helpers-native.test.cjs` starts the two PowerShell
helpers on Windows, so a mistake in their C# parts is found by `npm test`.

Each request for a spoken answer carries a mark in `response.metadata.bebo_ask`, and
`live-talk.cjs` expects the same mark in `response.created`. It ties a "yes" to the
question that was really spoken. OpenAI documents the field in both events, but not
that the value comes back. Without it Bebo uses the order of the requests, and after a
lost answer he accepts only a click for the rest of that talk.

## Packaging

```powershell
npm run package:win -- --config.directories.output=release/audited --config.win.artifactName=Bebo-1.1.1.exe
node scripts/verify-package.cjs release/audited/win-unpacked
node tests/desktop-smoke.cjs release/audited/win-unpacked/Bebo.exe
node tests/reliability-native-smoke.cjs release/audited/win-unpacked/Bebo.exe
node tests/portable-launch-smoke.cjs release/audited/Bebo-1.1.1.exe
```

The package command does not publish. Its pre-step verifies/downloads pinned
cloudflared and Kokoro resources. Generated binaries and model weights stay
out of Git. Most native automation targets `win-unpacked/Bebo.exe`; the portable
launcher test exercises the self-extracting executable itself.

In the tested electron-builder implementation, `portable.unpackDirName: true`
uses a per-launch extraction directory. Keep the actual double-launch regression:
sharing an extraction directory can delete the running session's Windows helper.

## CI and evidence

GitHub Actions runs Windows backend tests and production compilation, plus
browser fixture tests in a separate job. Pull-request jobs use read-only
repository permissions and need no provider secrets.

Keep raw local logs/profiles in ignored `artifacts/` and `test-results/`.
Publish only reviewed screenshots or aggregate evidence without private data.
The [v1.1.1 validation record](validation/v1.1.1.json) separates checked paths
from remaining real-model/device acceptance. Do not describe mocks as live
model results or an observation checklist as completed effects.
