import { z } from 'zod';

export const portalPlanSchema = z.object({
  intro: z.string().trim().min(30).max(1200),
  cover: z.object({ headline: z.string().trim().min(2).max(30), tagline: z.string().trim().min(2).max(75) }),
  scenes: z.array(z.object({ title: z.string().trim().min(2).max(25), caption: z.string().trim().min(2).max(95) })).min(3).max(5)
});

export type PortalPlan = z.infer<typeof portalPlanSchema>;

export function portalMaterialKey(courseId: string, id: string, kind: 'cover' | 'promo') {
  return `portal/${courseId}/${id}/${kind}`;
}

export function isPortalMaterialKey(value: string, courseId: string, kind: 'cover' | 'promo') {
  const parts = value.split('/');
  return parts.length === 4 && parts[0] === 'portal' && parts[1] === courseId && /^[\da-f-]{36}$/.test(parts[2]) && parts[3] === kind;
}
