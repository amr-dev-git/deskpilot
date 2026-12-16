import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('deskpilotDesktop', {
  getPlatformInfo: () => ipcRenderer.invoke('deskpilot:platform'),
});
