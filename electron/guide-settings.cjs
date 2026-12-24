const fs = require('node:fs');
const path = require('node:path');
const { MODELS, VOICES } = require('./live-contract.cjs');

// Skydive offers Ctrl with Shift, Alt or nothing plus Space, so none of these use Space.
const SHORTCUTS = Object.freeze([
  { keys: 'Control+Alt+J', label: 'Ctrl + Alt + J' },
  { keys: 'Control+Alt+B', label: 'Ctrl + Alt + B' },
  { keys: 'Control+Alt+G', label: 'Ctrl + Alt + G' },
]);
// Returns the label of the first shortcut Windows allowed, or '' when all are taken.
function claimShortcut(register) {
  for (const { keys, label } of SHORTCUTS) { try { if (register(keys)) return label; } catch { /* Treat it as taken. */ } }
  return '';
}

const yes = value => typeof value === 'boolean';
// looking: see the screen. agreed: the person said yes to live voice. corner: rest in the
// corner when Bebo starts. quality and voice: which live voice is used.
const RULES = Object.freeze({ looking: yes, agreed: yes, corner: yes, quality: value => Object.hasOwn(MODELS, value), voice: value => VOICES.includes(value) });

class GuideSettings {
  constructor(directory) {
    this.file = path.join(directory, 'guide.json'); this.value = { looking: true, agreed: false, corner: true, quality: 'economy', voice: VOICES[0] };
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [key, allowed] of Object.entries(RULES)) if (allowed(saved?.[key])) this.value[key] = saved[key];
      this.value.looking = saved?.looking === true;
    } catch (error) { if (error.code !== 'ENOENT') this.value.looking = false; }   // Unsure means do not look.
  }
  update(patch) {
    if (!patch || typeof patch !== 'object' || Object.keys(patch).some(key => !Object.hasOwn(RULES, key) || !RULES[key](patch[key]))) throw Error('Invalid guide setting.');
    // The choice counts at once, even if it cannot be saved for next time.
    this.value = { ...this.value, ...patch };
    fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.value)); fs.renameSync(`${this.file}.tmp`, this.file);
    return { ...this.value };
  }
}
module.exports = { GuideSettings, claimShortcut, SHORTCUTS };
