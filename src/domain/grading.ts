export const ANSWER_SHEET_IMAGE_LIMIT = 2 * 1024 * 1024;
export const ANSWER_SHEET_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const ANSWER_SHEET_IMAGE_HINT = '请选择 2 MB 以内的 JPG、PNG 或 WebP 图片';

export function validAnswerSheetImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > Math.ceil(ANSWER_SHEET_IMAGE_LIMIT / 3) * 4 + 32) return false;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const [, type, body] = match;
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  if (body.length < 16 || body.length % 4 || body.length * 3 / 4 - padding > ANSWER_SHEET_IMAGE_LIMIT) return false;
  const header = atob(body.slice(0, 16));
  if (type === 'jpeg') return header.startsWith('\xFF\xD8\xFF');
  if (type === 'png') return header.startsWith('\x89PNG\r\n\x1A\n');
  return header.startsWith('RIFF') && header.slice(8) === 'WEBP';
}
