import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('deskpilotDesktop', {
  getPlatformInfo: () => ipcRenderer.invoke('deskpilot:platform'),
  emergencyStop: () => ipcRenderer.invoke('deskpilot:kill'),
  onFocusVoice: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('deskpilot:focus-voice', handler);
    return () => {
      ipcRenderer.removeListener('deskpilot:focus-voice', handler);
    };
  },
  onKilled: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('deskpilot:killed', handler);
    return () => {
      ipcRenderer.removeListener('deskpilot:killed', handler);
    };
  },
});
