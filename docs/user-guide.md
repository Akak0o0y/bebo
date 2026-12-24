# Using Bebo

## Connect and speak

Open the Windows app, choose **Connect**, and enter a key with access to the
configured Luna model. Bebo validates the connection and encrypts the key in
your Windows profile using Electron safeStorage. It returns connection status,
not the key, to the UI and phone. A failed replacement preserves the previous
connection. **Forget saved key** removes that credential only.

On the desktop, click the avatar or microphone to start enhanced recording,
then click again to submit. Stop discards a recording. On the phone, press and
hold the avatar, speak, then release to submit; an interrupted gesture discards
the recording. A typed request is always available.

**Settings → Understand my voice** offers provider transcription and device
recognition. Enhanced recordings are bounded to one minute and 12 MB, held
in memory, and sent to OpenAI for transcription using the desktop connection.
Desktop transcription selects English; the phone also offers Arabic.
Device recognition depends on Windows/browser support and may use the browser
vendor's recognition service.

## Talk with Bebo on your screen

Bebo waits in the top left corner of your screen. Click him, press
**Ctrl + Alt + J** in any app, or choose **Call Bebo** on Home, and talk. If
another app already uses the shortcut, Bebo tries Ctrl + Alt + B and then
Ctrl + Alt + G. Home shows the one that works. The first time, he asks whether he
may listen; **Just type** works without a microphone.

- **Ask** about anything on the screen: "What is this?", "Where do I crop this?"
  To show you something, he draws beside the real button and flies over to it.
- **Tell him to do something:** "Open Notepad and write my list." His worker does
  it with the same permissions as every other task. You can correct him while he
  works, and he waits while you use the mouse or keyboard. If you worked on for
  more than a few seconds, he looks again before he acts.
- **Allow a step** with the Allow button, or by saying "yes" when the card offers
  that. Your "yes" counts only for the step he has just asked about out loud. A cough
  or a "thank you" after it changes nothing, but other words may mean you changed your
  mind, so then he asks again. Commands, saving files, closing windows, and deleting
  always need a click.
- **Stop** by saying "stop", with the Stop button, or with Ctrl + Alt + Escape. The
  spoken word ends the task and the answer, and he keeps listening. The button and
  the shortcut also turn the microphone off. **Don’t** and **Stop the task** on a
  card end only that task.
- **Send him away:** say goodbye, press the shortcut again, use the arrow button,
  or drag him into the corner. He can also be dropped anywhere else on the screen.
  **Call Bebo** on Home only brings him; it never sends him away. After a goodbye the
  microphone goes off, even when a task still runs. Its questions and its result then
  wait on his card. To keep talking, ask him something before he has finished his
  goodbye.
- **Type instead** opens a box with the same abilities. While you are typing in it, he
  holds back the next click or key press, so your words do not land in another app. He
  waits up to 20 seconds after your last letter. When you allow a step, he waits only
  for a short pause. After a step, click the box to go on typing.

He stops listening after ten quiet minutes, and when you use the microphone button
in the Bebo window. **More** has the choice of voice, a
better and more expensive voice model, looking at the screen, and hiding him.

**What is sent to OpenAI:** while he listens, your voice, and one picture of that
screen each time you finish speaking. The older picture is then removed from the
conversation. When he points something out, or when you type a question, the names
and positions of visible buttons, links, tabs, menu and list items, and fields are
sent too. A name can be longer than what you see, such as the full title of a
narrow browser tab. Bebo and his drawings are left out of the picture. Windows that
block screenshots, such as some password managers, are left out of the picture and
are not read. Text typed into fields is not read from the controls, but anything
visible on the screen is in the picture, so close what you do not want to share.
Everyone near the microphone is heard, so press Mute or say goodbye before a call.
Turn off **Look at my screen** to send no pictures and no names while you talk or
type with him. If a task then needs to see the screen, he asks first, each time. If
you turn it off during a task he started from here, no picture of that task is sent
any more, and a task that works only from pictures stops. A task you start in the Bebo
window follows the settings there.

**Cost:** talking uses your own OpenAI credit. Expect roughly 3 cents a minute with
the standard voice and 10 with the better one; these are estimates. Tasks he does for
you cost extra, as in the Bebo window. Usage lists the talking as "Live conversation".

Drawings disappear when the thing they point at moves, changes its name, or goes
away, usually within a few seconds, and after five minutes at most. In a table or
list, a drawing also goes away when the rest of its row changes. While drawings are
shown, Bebo compares grey copies of the screen on your computer to notice changes;
these are not sent or saved.

Bebo can be wrong about what he sees or hears. Check before you confirm something
important. Windows older than Windows 10 version 2004 get answers without looking.

## Permissions and work

Adaptive mode provides file, app, window, terminal, and visual tools. Settings
also offers the earlier Screen only mode. Set allowed folders for file tools
and choose off/ask/automatic permissions for the supported actions.

File tools reject secret files, unsupported paths and symlink escapes, bound
searches, validate text encoding, and require an observed hash before editing
existing text. Writes are staged and read back. These checks are not a
transactional lock against another process editing the same file.

PowerShell defaults to **ask**, showing the exact command and working directory.
An approved command runs with your Windows account's access. Folder grants
constrain file tools and the shell's initial directory, not arbitrary shell
access. Stop and timeouts cancel the owned process tree. Work already issued
to another application or external service may have lasting effects.

Tasks default to 40 model steps, ten minutes, and a $0.50 estimated model
budget. Settings can change these limits. A call in flight can exceed an
estimated budget, and unreported usage stays unknown. Repeated failures and
identical tool calls are bounded. Completed work cites observed evidence;
the model can still misunderstand your goal.

Approvals expire after two minutes. Questions accept one answer and expire
after fifteen minutes. Both appear in the dashboard, floating question cloud,
and paired phone. Answering a question resumes the same request; it does not
itself approve a desktop action. Windows UAC and microphone permissions still
apply.

## Avatar, cursor, and Stop

**Meet desktop Bebo** opens the floating companion. Drag its grip to move it;
click the avatar to listen in place. Right-click for effects, Stop, Hide Bebo,
and Open Bebo app. **Personalize** controls appearance, voice, dust, cursor,
edge effects, and Calm mode. System reduced-motion preferences are respected.

The cursor uses black and white flowing waves with dust. During computer work,
edge particles and a top-center Cancel tab appear. They hide when work finishes
or pauses for a question/approval. Decorative effects can be disabled while
the Cancel control remains available. The preview playground performs no
desktop actions.

Cancel with the tab, app/phone Stop, or **Ctrl + Alt + Escape** on Windows.
Cancellation stops continued work where supported; it cannot undo an effect
already sent. Visual targeting uses the primary display. Dragging, background
scheduling, elevated/UAC control, and remote wake/unlock are not implemented.

## Phone controller

1. On the desktop, open **Phone → Create phone link**.
2. Scan the QR code and open the controller in your phone browser.
3. Compare the six-digit code on both screens and confirm on the desktop.
4. Hold the avatar to talk; release to send. Type instead, answer questions,
   approve a step, or Stop from the same controller.
5. Keep the laptop awake, unlocked, online, and running Bebo. Capture requires
   the phone controller to remain in the foreground.

Registration is remembered in the desktop profile and phone storage. The
temporary Cloudflare URL changes when the tunnel restarts; reopen the current
link rather than an old URL. Private browsing, cleared storage, or revocation
can require pairing again. **Forget this phone** revokes its access.

Safari can add the controller to the Home Screen from its Share menu. Physical
iPhone/Safari microphone, backgrounding, storage, and network transitions remain
acceptance checks; Chrome fixtures and HTTPS API tests do not prove them.

The link works across Wi-Fi/cellular without router configuration. Cloudflare
relays the traffic and terminates HTTPS. Authenticated phone traffic can include
requests, transcripts, task summaries, approval text, registration credentials,
and enhanced audio before transcription. The API key and desktop screenshots
are not sent to the phone server. Screenshots selected for planning go from
the desktop to the model provider. Treat pairing links and session credentials
as private.

## Voice replies

Choose **Personalize → A voice of his own** for Puck, Heart, or George. The
bundled Kokoro English model runs in a local CPU worker, requires no voice API
key, and needs no runtime model download. First synthesis takes longer while
the worker loads. Stop or a new request interrupts speech.

For Arabic, use an available device voice. On the phone, **Hear reply** requests
desktop-generated English audio over the authenticated connection; a browser
may require a user tap before playback. These are synthesized voices, not a
human operator or a clone of the user's voice.

## Activity, usage, and saved data

Activity shows plans, observed results, live command output, questions, and
task status. Thirty bounded task summaries persist; detailed raw tool output
and file contents stay in the active session. Interrupted work is marked and
is never automatically replayed. Clearing Activity does not clear Usage.

Usage shows reported input/output tokens, cached usage, transcription duration,
and estimated USD across desktop, avatar, and phone requests. Tracking starts
with versions that include the ledger; earlier spending cannot be reconstructed.
Rates are recorded per attempt. Failures, interruption, unsupported pricing,
or missing usage stay unconfirmed rather than silently free. Provider billing
remains the source for final charges, credits, taxes, and other applications.

Relevant task files, tool output, application metadata and screenshots can be
sent to OpenAI for a submitted request. Requests specify `store: false`, but
provider retention policies still apply. Credentials are encrypted locally;
task summaries and accounting remain in the Windows app profile. Avoid sharing
profile files, private transcripts, credentials, or screenshots in bug reports.
