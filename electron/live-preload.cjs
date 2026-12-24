const { contextBridge, ipcRenderer } = require('electron');
// Bebo's page can talk, ask, stop and tidy up. It never sees the key, and it has no way to
// reach files, commands, keys or the mouse. Allowing a step works only for the step shown.
const listen = channel => callback => { const listener = (_event, value) => callback(value); ipcRenderer.on(channel, listener); return () => ipcRenderer.removeListener(channel, listener); };
contextBridge.exposeInMainWorld('beboLive', Object.freeze({
  send: (action, value) => ipcRenderer.send('bebo:live', action, value),
  dial: (id, offer) => ipcRenderer.invoke('bebo:live-dial', id, offer),
  onState: listen('bebo:live-state'), onPoint: listen('bebo:live-point'), onFocus: listen('bebo:live-focus'),
  onCall: listen('bebo:live-call'), onHang: listen('bebo:live-hang'), onSend: listen('bebo:live-send'),
}));
