const { ipcRenderer } = require('electron');
// One way only: this window shows what it is given and cannot answer or ask for anything.
ipcRenderer.on('bebo:guide-scene', (_event, scene) => { window.dispatchEvent(new CustomEvent('bebo-guide-scene', { detail: scene })); });
