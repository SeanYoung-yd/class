import type { PortalPlan } from '@/domain/portalMaterials';

const width = 1280;
const height = 720;

function wrap(context: CanvasRenderingContext2D, text: string, limit: number) {
  const lines: string[] = [];
  let line = '';
  for (const character of Array.from(text)) {
    if (character === '\n' || (line && context.measureText(line + character).width > limit)) {
      lines.push(line);
      line = '';
    }
    if (character !== '\n') line += character;
  }
  return [...lines, line];
}

function drawCard(context: CanvasRenderingContext2D, course: string, title: string, caption: string, index: number, count: number) {
  const gradient = context.createLinearGradient(0, height, width, 0);
  gradient.addColorStop(0, '#0a1e33');
  gradient.addColorStop(1, ['#184a73', '#245659', '#3b4d7a'][index % 3]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  context.strokeStyle = 'rgba(183, 216, 244, 0.18)';
  context.lineWidth = 2;
  for (const radius of [195, 240, 286]) {
    context.beginPath();
    context.arc(1155, 130, radius, 0, Math.PI * 2);
    context.stroke();
  }
  context.fillStyle = '#b7d8f4';
  context.font = '500 27px "Microsoft YaHei", sans-serif';
  context.fillText(course, 94, 121, 1070);
  context.fillRect(94, 169, 72, 4);
  context.fillStyle = '#ffffff';
  context.font = '700 61px "Microsoft YaHei", sans-serif';
  const heading = wrap(context, title, 1040);
  heading.forEach((line, i) => context.fillText(line, 94, 268 + i * 80));
  context.fillStyle = '#e1edf7';
  context.font = '400 32px "Microsoft YaHei", sans-serif';
  wrap(context, caption, 1010).forEach((line, i) => context.fillText(line, 94, 310 + heading.length * 70 + i * 43));
  if (count) {
    for (let i = 0; i < count; i += 1) {
      context.fillStyle = i === index ? '#b7d8f4' : '#426486';
      context.fillRect(94 + i * 36, 611, 27, 4);
    }
  }
}

export async function renderPortalMaterials(course: string, plan: PortalPlan, selection: { cover: boolean; promo: boolean }): Promise<{ cover?: Blob; promo?: Blob }> {
  const materials: { cover?: Blob; promo?: Blob } = {};
  if (!selection.cover && !selection.promo) return materials;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前浏览器无法绘制课程素材。');
  if (selection.cover) {
    drawCard(context, course, plan.cover.headline, plan.cover.tagline, 0, 0);
    materials.cover = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('课程封面生成失败。')), 'image/png'));
  }
  if (!selection.promo) return materials;

  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeVideo } = await import('mediabunny');
  const encoding = { width, height, bitrate: 450_000, frameRate: 3 };
  const codec = await canEncodeVideo('avc', encoding) ? 'avc' : await canEncodeVideo('vp8', encoding) ? 'vp8' : null;
  if (!codec) throw new Error('当前浏览器不支持片花编码，请使用新版 Chrome 或 Edge。');
  const target = new BufferTarget();
  const output = new Output({ format: codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const source = new CanvasSource(canvas, { codec, bitrate: encoding.bitrate });
  output.addVideoTrack(source, { frameRate: encoding.frameRate });
  await output.start();
  const framesPerScene = 5 * encoding.frameRate;
  try {
    for (const [index, scene] of plan.scenes.entries()) {
      drawCard(context, course, scene.title, scene.caption, index, plan.scenes.length);
      for (let frame = 0; frame < framesPerScene; frame += 1) {
        await source.add((index * framesPerScene + frame) / encoding.frameRate, 1 / encoding.frameRate, { keyFrame: frame === 0 });
      }
    }
    source.close();
    await output.finalize();
  } catch (error) {
    await output.cancel();
    throw error;
  }
  if (!target.buffer?.byteLength) throw new Error('课程片花生成失败。');
  materials.promo = new Blob([target.buffer], { type: codec === 'avc' ? 'video/mp4' : 'video/webm' });
  return materials;
}
