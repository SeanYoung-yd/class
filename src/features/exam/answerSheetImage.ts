import { ANSWER_SHEET_IMAGE_LIMIT } from '@/domain/grading';

const MAX_INPUT_SIZE = 20 * 1024 * 1024;
export const ANSWER_SHEET_UPLOAD_HINT = '支持 20 MB 以内的 JPG、PNG 或 WebP 图片，大图自动压缩。';

export async function prepareAnswerSheetImage(file: File): Promise<string> {
  if (!file.size || file.size > MAX_INPUT_SIZE) throw new Error(ANSWER_SHEET_UPLOAD_HINT);
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...header);
  const type = signature.startsWith('\xFF\xD8\xFF') ? 'image/jpeg'
    : signature.startsWith('\x89PNG\r\n\x1A\n') ? 'image/png'
    : signature.startsWith('RIFF') && signature.slice(8) === 'WEBP' ? 'image/webp'
    : null;
  if (!type) throw new Error('请选择 JPG、PNG 或 WebP 格式的答卷图片');
  const source = file.slice(0, file.size, type);
  const image = await createImageBitmap(source).catch(() => { throw new Error('无法打开答卷图片，请检查文件后重试'); });
  try {
    if (source.size <= ANSWER_SHEET_IMAGE_LIMIT) return await readAsDataUrl(source);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('当前浏览器无法压缩答卷图片');
    for (const maxSide of [2560, 1920, 1440, 1080]) {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', .86));
      if (compressed && compressed.size <= ANSWER_SHEET_IMAGE_LIMIT) return await readAsDataUrl(compressed);
    }
    throw new Error('答卷图片压缩后仍过大，请缩小图片后重试');
  } finally {
    image.close();
  }
}

function readAsDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    const fail = () => reject(new Error('无法读取答卷图片'));
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : fail();
    reader.onerror = fail;
    reader.onabort = fail;
    reader.readAsDataURL(blob);
  });
}
