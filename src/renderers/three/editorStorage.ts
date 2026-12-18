import { httpMode, request } from '@/api/client';

const prefix = 'educourse.editor.v3';

export function readEditor<T>(key: string, initial: T): T {
  try {
    return (JSON.parse(localStorage.getItem(`${prefix}.${key}`) ?? 'null') as T) ?? initial;
  } catch {
    return initial;
  }
}

export async function loadEditor<T>(cid: string, key: string, initial: T): Promise<T> {
  if (httpMode !== 'http') return readEditor(key, initial);
  const result = await request<T | null>('GET', `/courses/${cid}/editor`, undefined, { query: { key } });
  return result ?? readEditor(key, initial);
}

export async function saveEditor<T>(cid: string, key: string, value: T): Promise<void> {
  if (httpMode === 'http') {
    await request('PUT', `/courses/${cid}/editor`, { key, value });
    return;
  }
  try {
    localStorage.setItem(`${prefix}.${key}`, JSON.stringify(value));
  } catch {
    throw new Error('浏览器存储空间不足，当前设置未保存。');
  }
}

export function safeMediaUrl(value?: string) {
  const url = value?.trim() ?? '';
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.href);
    if (['http:', 'https:', 'blob:'].includes(parsed.protocol)) return parsed.href;
  } catch {
    /* ignore invalid URLs */
  }
  return '';
}

export function newEditorId() {
  const values = crypto.getRandomValues(new Uint32Array(3));
  return Array.from(values, (value) => value.toString(36)).join('-');
}
