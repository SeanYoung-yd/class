import { getSession } from '@/api/session';

const DB_NAME = 'educourse-media-v2';
const STORE = 'files';
const memory = new Map<string, Blob>();
let unavailable = false;

function serviceToken() {
  return typeof document !== 'undefined' && document.querySelector('meta[name="educourse-api"][content="http"]')
    ? getSession()?.token : undefined;
}

export async function getMediaPlaybackPath(signal: AbortSignal) {
  const token = serviceToken();
  if (!token) return undefined;
  const response = await fetch('/api/files/playback', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal
  });
  if (!response.ok) throw new Error('无法连接视频素材，请重新加载或登录后重试');
  const { data } = await response.json();
  if (!/^\/api\/files\/playback\/[a-f0-9]{32}$/.test(data?.pathname ?? '')) throw new Error('视频播放地址无效');
  return data.pathname as string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('当前浏览器不支持本地文件存储')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    let blocked = false;
    req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE); };
    req.onblocked = () => { blocked = true; reject(new Error('本地文件存储正被其他标签页使用')); };
    req.onsuccess = () => { if (blocked) req.result.close(); else resolve(req.result); };
    req.onerror = () => reject(req.error ?? new Error('本地文件存储不可用'));
  });
}

export async function putMedia(key: string, blob: Blob, onUpload?: (percent: number) => void, signal?: AbortSignal): Promise<{ storageKey: string; persisted: boolean }> {
  signal?.throwIfAborted();
  const token = serviceToken();
  if (token) {
    const path = `/api/files/media?key=${encodeURIComponent(key)}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': blob.type || 'application/octet-stream' };
    if (onUpload) {
      await uploadMediaWithProgress(path, blob, headers, onUpload, signal);
    } else {
      const response = await fetch(path, { method: 'PUT', headers, body: blob }).catch(() => null);
      if (!response?.ok) return { storageKey: key, persisted: false };
    }
    memory.set(key, blob);
    return { storageKey: key, persisted: true };
  }
  if (!signal) memory.set(key, blob);
  if (unavailable) return { storageKey: key, persisted: false };
  try {
    const db = await openDb();
    try {
      signal?.throwIfAborted();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const abort = () => { try { tx.abort(); } catch {} };
        const clear = () => signal?.removeEventListener('abort', abort);
        tx.oncomplete = () => { clear(); resolve(); };
        tx.onabort = () => { clear(); reject(signal?.aborted ? signal.reason : tx.error); };
        tx.objectStore(STORE).put(blob, key);
        signal?.addEventListener('abort', abort, { once: true });
      });
    } finally {
      db.close();
    }
    signal?.throwIfAborted();
    memory.set(key, blob);
    return { storageKey: key, persisted: true };
  } catch {
    signal?.throwIfAborted();
    unavailable = true;
    return { storageKey: key, persisted: false };
  }
}

function uploadMediaWithProgress(path: string, blob: Blob, headers: Record<string, string>, onUpload: (percent: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal?.throwIfAborted();
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    function watchProgress() {
      clearTimeout(timer);
      timer = setTimeout(() => request.abort(), 60000);
    }
    request.upload.onprogress = (event) => {
      watchProgress();
      onUpload(Math.min(99, Math.floor(event.loaded / (event.lengthComputable ? event.total : blob.size) * 100)));
    };
    request.upload.onload = () => { watchProgress(); onUpload(100); };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(request.response?.error?.message ?? `视频上传失败（${request.status}），请重试`));
    };
    request.onerror = () => reject(new Error('视频上传连接中断，请检查网络后重试'));
    const abort = () => request.abort();
    request.onabort = () => reject(signal?.aborted ? signal.reason : new Error('视频上传超过 60 秒没有进展，请重试'));
    request.onloadend = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    };
    request.open('PUT', path);
    request.responseType = 'json';
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.send(blob);
    signal?.addEventListener('abort', abort, { once: true });
    watchProgress();
  });
}

export function bundledMediaPath(key?: string): string | undefined {
  return key?.match(/^public-media:(course-media\/[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i)?.[1];
}

export async function getMedia(key: string): Promise<Blob | null> {
  if (memory.has(key)) return memory.get(key)!;
  if (key.startsWith('public-media:')) {
    const path = bundledMediaPath(key);
    if (!path) return null;
    const response = await fetch(`${import.meta.env.BASE_URL}${path}`).catch(() => null);
    return response?.ok ? response.blob() : null;
  }
  const token = serviceToken();
  if (token) {
    const response = await fetch(`/api/files/media?key=${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    if (response?.ok) {
      const blob = await response.blob();
      memory.set(key, blob);
      return blob;
    }
  }
  return getLocalMedia(key);
}

export async function getLocalMedia(key: string): Promise<Blob | null> {
  if (memory.has(key)) return memory.get(key)!;
  if (unavailable) return null;
  try {
    const db = await openDb();
    try {
      const blob = await new Promise<Blob | null>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(key);
        req.onsuccess = () => resolve((req.result as Blob) ?? null);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error);
      });
      if (blob) memory.set(key, blob);
      return blob;
    } finally {
      db.close();
    }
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
