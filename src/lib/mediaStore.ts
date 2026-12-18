const DB_NAME = 'educourse-media-v2';
const STORE = 'files';
const memory = new Map<string, Blob>();
let unavailable = false;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('当前浏览器不支持本地文件存储')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('本地文件存储不可用'));
  });
}

export async function putMedia(key: string, blob: Blob): Promise<{ storageKey: string; persisted: boolean }> {
  memory.set(key, blob);
  if (unavailable) return { storageKey: key, persisted: false };
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    });
    db.close();
    return { storageKey: key, persisted: true };
  } catch { unavailable = true; return { storageKey: key, persisted: false }; }
}

export async function getMedia(key: string): Promise<Blob | null> {
  if (memory.has(key)) return memory.get(key)!;
  if (unavailable) return null;
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (blob) memory.set(key, blob);
    return blob;
  } catch { unavailable = true; return null; }
}

export async function sha256(blob: Blob): Promise<string | null> {
  try {
    if (!crypto?.subtle) return null;
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}
