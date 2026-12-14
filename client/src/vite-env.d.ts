/// <reference types="vite/client" />

declare const __APP_VERSION__: string;

interface JengaReleasePatchNote {
  version: string;
  title: string;
  publishedAt: string;
  body: string;
  url: string;
}

interface JengaUpdaterBridge {
  getVersion: () => Promise<string>;
  checkForUpdate: () => Promise<{
    updateAvailable: boolean;
    currentVersion: string;
    latestVersion: string;
    downloadUrl: string | null;
    releaseNotes: string;
    patchNotes?: JengaReleasePatchNote[];
    releasePageUrl: string;
  }>;
  findVersionRelease?: (targetVersion: string) => Promise<{
    found: boolean;
    version: string;
    downloadUrl: string | null;
    releaseNotes: string;
    releasePageUrl: string;
  }>;
  startUpdate: (downloadUrl: string) => Promise<void>;
  requestPointerLock?: () => Promise<boolean>;
  loadAiLearningData?: () => Promise<string | null>;
  saveAiLearningData?: (jsonStr: string) => Promise<boolean>;
  onProgress: (callback: (percent: number) => void) => () => void;
  onError: (callback: (message: string) => void) => () => void;
}

interface Window {
  jengaUpdater?: JengaUpdaterBridge;
}
