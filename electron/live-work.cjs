// Describes Bebo's worker in the few words that the voice and the floating Bebo need.
// A spoken yes can be misheard, so it is not enough for commands, files or closing windows.
const BY_VOICE = new Set(['click', 'double_click', 'scroll', 'type']), TOOLS_BY_VOICE = new Set(['inspect_computer', 'find_apps', 'open_app', 'list_files', 'file_info', 'read_file', 'open_path', 'open_url', 'observe_screen']);
const NEEDS_CLICK = new Set(['ALT+F4', 'CTRL+W', 'DELETE']);

// With looking turned off, a task that was asked for here may take a picture only after a yes.
const asksToLook = ({ source, looking }, tool) => source === 'live' && !looking && tool === 'observe_screen';
const LOOK = 'Take a picture of this screen and send it to OpenAI for this task.';

function workState({ prompt = '', busy, message = '', hasError, pending }, tool = '') {
  if (busy) return { phase: 'working', id: prompt, title: prompt, text: message };
  if (pending) {
    const { type, reason, text } = pending.action, base = { id: pending.id, title: prompt, text: reason };
    if (type === 'ask') return { phase: 'question', ...base };
    if (type === 'done' || type === 'blocked') return { phase: type, ...base };
    return { phase: 'approval', ...base, detail: type === 'tool' && tool === 'observe_screen' ? LOOK : ['tool', 'type', 'key'].includes(type) ? text : '', spoken: BY_VOICE.has(type) || (type === 'key' && !NEEDS_CLICK.has(text)) || (type === 'tool' && TOOLS_BY_VOICE.has(tool)) };
  }
  return hasError ? { phase: 'problem', id: message, title: prompt, text: message } : { phase: 'idle' };
}
module.exports = { workState, asksToLook };
