import { z } from 'zod';

const number = z.number().finite();
const vector = (min: number, max: number) => {
  const coordinate = number.min(min).max(max);
  return z.tuple([coordinate, coordinate, coordinate]);
};
const title = z.string().trim().min(1).max(80);
const description = z.string().trim().min(1).max(600);

export const MODEL_IMAGE_LIMIT = 10 * 1024 * 1024;
export const MODEL_PART_LIMIT = 48;
export const modelSpecSchema = z.object({
  name: title,
  description,
  parts: z.array(z.object({
    name: title,
    intro: description,
    shape: z.enum(['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'prism']),
    size: vector(0.015, 20),
    position: vector(-20, 20),
    rotation: vector(-360, 360).optional(),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    opacity: number.min(0.08).max(1).optional()
  })).min(1).max(MODEL_PART_LIMIT)
});
export type ModelSpec = z.infer<typeof modelSpecSchema>;

export const imageDataSchema = z.string().max(Math.ceil(MODEL_IMAGE_LIMIT / 3) * 4 + 32)
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);
const prompt = z.string().trim().max(1500);
const requestId = z.string().regex(/^[a-z\d-]{8,45}$/i);
export const modelGenerationSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('text'), prompt: prompt.min(1), requestId }),
  z.object({ mode: z.literal('image'), prompt: prompt.optional(), image: imageDataSchema, requestId })
]);
export type ModelGeneration = z.infer<typeof modelGenerationSchema>;

const partId = z.string().regex(/^part-\d{1,6}$/);
export const partLabelsSchema = z.object({
  parts: z.array(z.object({ id: partId, name: title, intro: description })).max(MODEL_PART_LIMIT)
});
export const inspectModelSchema = z.object({
  parts: z.array(z.object({
    id: partId, name: z.string().max(120), size: vector(0, 50), position: vector(-50, 50)
  })).min(1).max(MODEL_PART_LIMIT),
  image: imageDataSchema.max(1_200_000).optional()
});
export type InspectModel = z.infer<typeof inspectModelSchema>;
export type ModelPartLabel = z.infer<typeof partLabelsSchema>['parts'][number];

const reference = z.string().max(2048).optional();
const mediaKey = z.string().regex(/^[A-Za-z0-9_./:-]{1,260}$/).optional();
export const modelHotspotSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(120),
  intro: z.string().max(3000),
  x: number, y: number, z: number,
  media: z.string().max(64),
  imageUrl: reference, videoUrl: reference, audioUrl: reference, linkUrl: reference,
  imageKey: mediaKey, videoKey: mediaKey, audioKey: mediaKey,
  partId: partId.optional(),
  narration: z.boolean().optional(),
  dwellSec: z.number().int().min(1).max(120).optional()
});
export type TeachingHotspot = z.infer<typeof modelHotspotSchema>;

export interface ModelEmbed { modelId: string; autoplay: boolean }
export interface ModelEmbedTarget {
  id: string;
  name: string;
  section: string;
  task: string;
  embedded?: ModelEmbed;
}
