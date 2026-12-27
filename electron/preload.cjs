const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('billsCaveDesktop', {
  alarmRing: () => ipcRenderer.send('bills-cave:alarm-ring'),
  alarmStop: () => ipcRenderer.send('bills-cave:alarm-stop'),
});
