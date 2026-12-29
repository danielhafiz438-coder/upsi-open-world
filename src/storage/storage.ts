/** Local-only persistence: settings in localStorage, named sessions in IndexedDB. */

export interface SavedSession {
  name: string;
  savedAt: number;
  mode: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  vehicle?: { x: number; z: number; heading: number } | null;
  timeMode: string;
  customTime: string;
  weather: unknown;
  waypoints: { name: string; x: number; z: number }[];
}

const DB = 'upsi-openworld';
const STORE = 'sessions';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'name' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSession(s: SavedSession): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(s);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadSession(name: string): Promise<SavedSession | null> {
  const db = await openDb();
  const out = await new Promise<SavedSession | null>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(name);
    req.onsuccess = () => resolve((req.result as SavedSession) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return out;
}

export async function listSessions(): Promise<SavedSession[]> {
  try {
    const db = await openDb();
    const out = await new Promise<SavedSession[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as SavedSession[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return out.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function deleteSession(name: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(name);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Request persistent storage so the browser is less likely to evict offline packs. */
export async function requestPersistent(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* unsupported */ }
  return false;
}

export async function storageEstimate(): Promise<{ usageMb: number; quotaMb: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const e = await navigator.storage.estimate();
      return { usageMb: Math.round((e.usage ?? 0) / 1048576 * 10) / 10, quotaMb: Math.round((e.quota ?? 0) / 1048576) };
    }
  } catch { /* unsupported */ }
  return null;
}
