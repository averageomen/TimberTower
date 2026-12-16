import { ReplayFile, ReplayMetadata } from './replayTypes';

interface ElectronReplayBridge {
  listReplays?: () => Promise<ReplayMetadata[]>;
  saveReplay?: (meta: ReplayMetadata, payloadJson: string) => Promise<boolean>;
  loadReplay?: (id: string) => Promise<string | null>;
  renameReplay?: (id: string, newName: string) => Promise<boolean>;
  deleteReplay?: (id: string) => Promise<boolean>;
}

function getElectronBridge(): ElectronReplayBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { jengaUpdater?: ElectronReplayBridge };
  if (
    w.jengaUpdater &&
    typeof w.jengaUpdater.listReplays === 'function' &&
    typeof w.jengaUpdater.saveReplay === 'function'
  ) {
    return w.jengaUpdater;
  }
  return null;
}

const IDB_NAME = 'timber_stack_replays_db';
const IDB_VERSION = 1;
const STORE_META = 'meta';
const STORE_DATA = 'data';

function openReplayDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DATA)) {
          db.createObjectStore(STORE_DATA, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listSavedReplays(): Promise<ReplayMetadata[]> {
  const bridge = getElectronBridge();
  if (bridge?.listReplays) {
    try {
      const list = await bridge.listReplays();
      return Array.isArray(list)
        ? [...list].sort((a, b) => (b.recordedAt ?? 0) - (a.recordedAt ?? 0))
        : [];
    } catch {
      return [];
    }
  }

  const db = await openReplayDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as ReplayMetadata[]) : [];
        items.sort((a, b) => (b.recordedAt ?? 0) - (a.recordedAt ?? 0));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveReplayFile(replay: ReplayFile): Promise<boolean> {
  const bridge = getElectronBridge();
  if (bridge?.saveReplay) {
    try {
      const json = JSON.stringify(replay);
      return await bridge.saveReplay(replay.meta, json);
    } catch {
      return false;
    }
  }

  const db = await openReplayDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_META, STORE_DATA], 'readwrite');
      tx.objectStore(STORE_META).put(replay.meta);
      tx.objectStore(STORE_DATA).put({ id: replay.meta.id, payload: replay });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadReplayFile(id: string): Promise<ReplayFile | null> {
  const bridge = getElectronBridge();
  if (bridge?.loadReplay) {
    try {
      const raw = await bridge.loadReplay(id);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ReplayFile;
      if (!parsed || !parsed.meta || !Array.isArray(parsed.frames)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  const db = await openReplayDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readonly');
      const req = tx.objectStore(STORE_DATA).get(id);
      req.onsuccess = () => {
        const rec = req.result as { id: string; payload?: ReplayFile } | undefined;
        resolve(rec?.payload ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function renameSavedReplay(id: string, newName: string): Promise<boolean> {
  const trimmed = newName.trim().slice(0, 80);
  if (!trimmed) return false;
  const bridge = getElectronBridge();
  if (bridge?.renameReplay) {
    try {
      return await bridge.renameReplay(id, trimmed);
    } catch {
      return false;
    }
  }

  const db = await openReplayDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_META, STORE_DATA], 'readwrite');
      const metaStore = tx.objectStore(STORE_META);
      const dataStore = tx.objectStore(STORE_DATA);
      const getMeta = metaStore.get(id);
      getMeta.onsuccess = () => {
        const meta = getMeta.result as ReplayMetadata | undefined;
        if (meta) {
          meta.name = trimmed;
          metaStore.put(meta);
        }
      };
      const getData = dataStore.get(id);
      getData.onsuccess = () => {
        const rec = getData.result as { id: string; payload?: ReplayFile } | undefined;
        if (rec?.payload?.meta) {
          rec.payload.meta.name = trimmed;
          dataStore.put(rec);
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteSavedReplay(id: string): Promise<boolean> {
  const bridge = getElectronBridge();
  if (bridge?.deleteReplay) {
    try {
      return await bridge.deleteReplay(id);
    } catch {
      return false;
    }
  }

  const db = await openReplayDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_META, STORE_DATA], 'readwrite');
      tx.objectStore(STORE_META).delete(id);
      tx.objectStore(STORE_DATA).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
