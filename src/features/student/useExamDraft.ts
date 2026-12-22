import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/api/api';
import { toMessage } from '@/api/errors';

type Answers = Record<string, string>;
type SaveState = 'ready' | 'pending' | 'saving' | 'saved' | 'failed';

function getPendingAnswers(key: string): Answers | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch { return null; }
}

function cachePendingAnswers(key: string, answers: Answers | null) {
  try {
    if (answers) sessionStorage.setItem(key, JSON.stringify(answers));
    else sessionStorage.removeItem(key);
  } catch { /* The server draft remains usable when storage is unavailable. */ }
}

export function useExamDraft(cid: string, eid: string, userId: string, draftAnswers: Answers, writable: boolean, urgent: boolean) {
  const key = `educourse.exam.pending.${cid}.${eid}.${userId}`;
  const [restored] = useState(() => writable ? getPendingAnswers(key) : null);
  const [answers, setAnswers] = useState(() => ({ ...draftAnswers, ...restored }));
  const [state, setState] = useState<SaveState>(restored ? 'pending' : 'ready');
  const [error, setError] = useState('');
  const current = useRef(answers);
  const unsaved = useRef(restored);
  const request = useRef<Promise<boolean> | null>(null);
  const canWrite = useRef(writable);

  useEffect(() => { canWrite.current = writable; }, [writable]);

  const flush = useCallback(() => {
    if (request.current) return request.current;
    if (!unsaved.current || !canWrite.current) return Promise.resolve(!unsaved.current);
    async function savePending() {
      setState('saving');
      setError('');
      try {
        while (unsaved.current && canWrite.current) {
          const snapshot = unsaved.current;
          const result = await api.assessment.saveExamDraft(cid, eid, snapshot);
          const pending = Object.fromEntries(Object.entries(unsaved.current ?? {}).filter(([id, answer]) =>
            !Object.prototype.hasOwnProperty.call(snapshot, id) || snapshot[id] !== answer));
          unsaved.current = Object.keys(pending).length ? pending : null;
          cachePendingAnswers(key, unsaved.current);
          const next = { ...result.answers, ...pending };
          current.current = next;
          setAnswers(next);
        }
        if (unsaved.current) return false;
        setState('saved');
        return true;
      } catch (failure) {
        setState('failed');
        setError(toMessage(failure));
        return false;
      } finally { request.current = null; }
    }
    request.current = savePending();
    return request.current;
  }, [cid, eid, key]);

  useEffect(() => {
    if (!writable || !unsaved.current) return;
    const timer = window.setTimeout(() => { void flush(); }, urgent ? 0 : 450);
    return () => window.clearTimeout(timer);
  }, [answers, flush, urgent, writable]);

  useEffect(() => {
    if (!writable) return;
    const saveOnHide = () => { if (document.hidden) void flush(); };
    const recoverConnection = () => { void flush(); };
    document.addEventListener('visibilitychange', saveOnHide);
    window.addEventListener('online', recoverConnection);
    return () => {
      document.removeEventListener('visibilitychange', saveOnHide);
      window.removeEventListener('online', recoverConnection);
    };
  }, [flush, writable]);

  function change(questionId: string, value: string) {
    const next = { ...current.current, [questionId]: value };
    current.current = next;
    unsaved.current = { ...unsaved.current, [questionId]: value };
    cachePendingAnswers(key, unsaved.current);
    setAnswers(next);
    setState('pending');
    setError('');
  }

  const clear = useCallback(() => {
    unsaved.current = null;
    cachePendingAnswers(key, null);
  }, [key]);

  return { answers, changes: () => unsaved.current ?? {}, change, clear, flush, state, error };
}
