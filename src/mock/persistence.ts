import type { DB, TaskPoint } from '@/types/domain';
import { createSeed, SCHEMA_VERSION, SEED_VERSION } from '@/data/seed';
import { withBundledMedia } from '@/data/course-media';
import { englishDemoTranslation } from '@/data/literatureTranslations';

export const STORAGE_KEY = 'educourse.demo.v1';
export const BACKUP_KEY = 'educourse.demo.backup';
export interface AuditEvent { id: string; at: string; actor: string; action: string; target: string; detail: string }
export interface DemoStore {
  schemaVersion: number; seedVersion: string; savedAt: string;
  overrides: {
    entities: Record<string, unknown>;
    created: Record<string, unknown[]>;
    deleted: Record<string, string[]>;
    meta?: Record<string, unknown>;
  };
  audit: AuditEvent[];
}
type Coll = Record<string, unknown[]>;

let memoryOnly = false;
let memoryStore: DemoStore | undefined;
let requireExamStorage = false;
export function isMemoryOnly() { return memoryOnly; }
export function requirePersistentExamStorage(required = true) { requireExamStorage = required; }

export function emptyStore(): DemoStore {
  return { schemaVersion: SCHEMA_VERSION, seedVersion: SEED_VERSION, savedAt: new Date().toISOString(), overrides: { entities: {}, created: {}, deleted: {} }, audit: [] };
}
export function readStore(): DemoStore {
  if (memoryOnly) return memoryStore ? structuredClone(memoryStore) : emptyStore();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as DemoStore;
    if (parsed.schemaVersion !== SCHEMA_VERSION || parsed.seedVersion !== SEED_VERSION) {
      localStorage.setItem(BACKUP_KEY, raw);
      return emptyStore();
    }
    const base = emptyStore();
    return { ...base, ...parsed, overrides: { entities: parsed.overrides?.entities ?? {}, created: parsed.overrides?.created ?? {}, deleted: parsed.overrides?.deleted ?? {}, meta: parsed.overrides?.meta } };
  } catch {
    try { localStorage.setItem(BACKUP_KEY, localStorage.getItem(STORAGE_KEY) ?? ''); } catch { /* ignore */ }
    return emptyStore();
  }
}
export function writeStore(store: DemoStore, examWrite = false) {
  store.savedAt = new Date().toISOString();
  if (examWrite && requireExamStorage) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }
    catch { throw new Error('考试数据暂时无法保存，请重试'); }
    memoryStore = store;
    memoryOnly = false;
    return;
  }
  memoryStore = store;
  if (memoryOnly) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    memoryOnly = true;
  }
}
export function taskLearningChanged(point: TaskPoint, next: Partial<TaskPoint>) {
  const fields = ['name', 'description', 'type', 'resourceId'] as const;
  return fields.some((field) => next[field] !== undefined && next[field] !== point[field]);
}
export function applyOverrides(db: DB, store: DemoStore): DB {
  const editedPoints = new Set(db.taskPoints.filter((point) => {
    const updated = store.overrides.entities[`taskPoints/${point.id}`] as TaskPoint | undefined;
    return updated && (updated.learningEdited || taskLearningChanged(point, updated));
  }).map((point) => point.id));
  db.progress = db.progress.filter((record) => !editedPoints.has(record.taskPointId));
  const collections = db as unknown as Coll;
  for (const [coll, ids] of Object.entries(store.overrides.deleted ?? {})) {
    const arr = collections[coll];
    if (Array.isArray(arr)) collections[coll] = arr.filter((x: any) => !ids.includes(x.id));
  }
  for (const [coll, items] of Object.entries(store.overrides.created ?? {})) {
    const arr = collections[coll];
    if (!Array.isArray(arr)) collections[coll] = [];
    (collections[coll] as unknown[]).push(...items);
  }
  for (const [key, item] of Object.entries(store.overrides.entities ?? {})) {
    const [coll, id] = key.split('/');
    const arr = collections[coll];
    if (!Array.isArray(arr)) continue;
    const idx = arr.findIndex((x: any) => x.id === id || x.code === id);
    if (idx >= 0) arr[idx] = item as any;
    else arr.push(item as any);
  }
  const savedDemoLiterature = db.literatures.find(({ id, language }) => id === 'LIT-002' && language === 'en');
  if (savedDemoLiterature && store.overrides.entities['literatures/LIT-002']) {
    savedDemoLiterature.translation = englishDemoTranslation(savedDemoLiterature.pages);
  }
  db.videoAssets = db.videoAssets.map((storedAsset) => {
    const asset = storedAsset.id === 'VID-002' && storedAsset.taskPointId === 'TP-003'
      ? { ...storedAsset, taskPointId: 'TP-005' }
      : storedAsset;
    if (asset.file || asset.bundledUrl) return asset;
    const bundled = withBundledMedia(asset);
    if (!bundled.bundledUrl) return asset;
    const endSec = Math.min(asset.endSec, bundled.durationSec);
    const startSec = Math.min(asset.startSec, Math.max(0, endSec - 5));
    return { ...bundled, startSec, endSec };
  });
  if (store.overrides.meta) Object.assign(db.meta, store.overrides.meta);
  return db;
}
export function buildDb(): DB {
  const store = readStore();
  return applyOverrides(createSeed(), store);
}
export function resetStore() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  memoryOnly = false;
  memoryStore = undefined;
}
export function backupRaw(): string | null { try { return localStorage.getItem(STORAGE_KEY); } catch { return null; } }
export function exportStore(): string { return JSON.stringify(readStore(), null, 2); }
export function appendAudit(store: DemoStore, ev: Omit<AuditEvent, 'id' | 'at'>) {
  store.audit = [{ id: `AUD-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, at: new Date().toISOString(), ...ev }, ...store.audit].slice(0, 500);
}
