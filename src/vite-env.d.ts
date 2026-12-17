/// <reference types="vite/client" />

export interface DeskPilotDesktopBridge {
  getPlatformInfo: () => Promise<{
    platform: string;
    arch: string;
    app: string;
    version: string;
    packaged: boolean;
    port: number;
    dataDir: string;
  }>;
  emergencyStop: () => Promise<{ stopped: boolean; platform: string }>;
  onFocusVoice: (callback: () => void) => () => void;
  onKilled: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    deskpilotDesktop?: DeskPilotDesktopBridge;
  }
}
