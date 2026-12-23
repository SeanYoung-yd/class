import { z } from 'zod';
import { frontierTopics } from '@/domain/academicFrontier';

const prefsSchema = z.object({
  topics: z.array(z.enum(frontierTopics)),
  reads: z.record(z.enum(frontierTopics), z.number().int().min(0)),
  following: z.array(z.string()),
  seen: z.array(z.string()),
  ratings: z.record(z.number().int().min(1).max(5))
});
export type FrontierPreferences = z.infer<typeof prefsSchema>;

const initial: FrontierPreferences = {
  topics: ['开放科学', '人工智能'], reads: {}, following: [], seen: [], ratings: {}
};

export function readFrontierPreferences(key: string): FrontierPreferences {
  try {
    const stored = prefsSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? 'null'));
    if (stored.success) return stored.data;
  } catch { /* Browser storage can be disabled. */ }
  return initial;
}

export function saveFrontierPreferences(key: string, value: FrontierPreferences) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The active page still keeps the preferences. */ }
}