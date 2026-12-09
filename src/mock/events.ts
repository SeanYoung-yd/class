type Handler = (event: { type: string; entity?: string; id?: string; at: string }) => void;
let channel: BroadcastChannel | null = null;
const handlers = new Set<Handler>();
try {
  if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('educourse.demo.events.v1');
} catch { channel = null; }
if (channel) channel.onmessage = (e) => { handlers.forEach((h) => h(e.data)); };
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'educourse.demo.v1') handlers.forEach((h) => h({ type: 'storage', at: new Date().toISOString() }));
  });
}
export function broadcast(event: { type: string; entity?: string; id?: string }) {
  const payload = { ...event, at: new Date().toISOString() };
  try { channel?.postMessage(payload); } catch { /* ignore */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('educourse:datachange', { detail: payload }));
}
export function subscribe(handler: Handler) {
  handlers.add(handler);
  const local = (e: Event) => handler((e as CustomEvent).detail);
  window.addEventListener('educourse:datachange', local);
  return () => { handlers.delete(handler); window.removeEventListener('educourse:datachange', local); };
}
