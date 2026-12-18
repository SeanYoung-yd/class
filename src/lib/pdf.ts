import { PDFDocument } from 'pdf-lib';
import type { LiteraturePage } from '@/types/domain';

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines = 12): number {
  let line = ''; let row = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + row * lineHeight); line = ch; row += 1;
      if (row >= maxLines) return y + row * lineHeight;
    } else line = test;
  }
  if (line) { ctx.fillText(line, x, y + row * lineHeight); row += 1; }
  return y + row * lineHeight;
}

function drawPage(page: LiteraturePage, total: number): string {
  const W = 1240, H = 1754;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1F4E8C'; ctx.fillRect(0, 0, W, 18);
  ctx.fillStyle = '#1F2937'; ctx.font = '600 44px "Microsoft YaHei", "PingFang SC", sans-serif';
  let y = 130;
  y = wrap(ctx, page.title, 88, y, W - 176, 58, 3);
  ctx.strokeStyle = '#E5E8EE'; ctx.beginPath(); ctx.moveTo(88, y + 12); ctx.lineTo(W - 88, y + 12); ctx.stroke();
  y += 60;
  ctx.fillStyle = '#1F2937'; ctx.font = '28px "Microsoft YaHei", "PingFang SC", sans-serif';
  for (const para of page.paragraphs) { y = wrap(ctx, para, 88, y, W - 176, 48, 12) + 24; }
  const figure = page.figure;
  if (figure) {
    y = Math.max(y, 520);
    ctx.fillStyle = '#F5F7FA'; ctx.fillRect(88, y, W - 176, 560);
    ctx.fillStyle = '#1F4E8C'; ctx.font = '600 26px "Microsoft YaHei", sans-serif'; ctx.fillText(figure.title, 116, y + 44);
    const areaX = 116, areaY = y + 84, areaW = W - 232, areaH = 430;
    if (figure.kind === 'bar' && figure.data) {
      const max = Math.max(1, ...figure.data.map((d) => d.value));
      const bw = areaW / figure.data.length;
      figure.data.forEach((d, i) => {
        const h = (d.value / max) * (areaH - 80);
        ctx.fillStyle = i % 2 === 0 ? '#1F4E8C' : '#2E7DD1';
        ctx.fillRect(areaX + i * bw + bw * 0.2, areaY + areaH - 50 - h, bw * 0.6, h);
        ctx.fillStyle = '#1F2937'; ctx.font = '22px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(d.value), areaX + i * bw + bw / 2, areaY + areaH - 60 - h);
        ctx.fillStyle = '#6B7280'; ctx.font = '20px "Microsoft YaHei", sans-serif'; ctx.fillText(d.label, areaX + i * bw + bw / 2, areaY + areaH - 20);
      });
      ctx.textAlign = 'left';
      if (figure.unit) { ctx.fillStyle = '#6B7280'; ctx.font = '20px "Microsoft YaHei", sans-serif'; ctx.fillText(`单位：${figure.unit}`, areaX, areaY + 20); }
    } else if (figure.kind === 'table' && figure.columns) {
      const colW = areaW / figure.columns.length;
      ctx.font = '600 22px "Microsoft YaHei", sans-serif'; ctx.fillStyle = '#1F2937';
      figure.columns.forEach((c, i) => ctx.fillText(c, areaX + i * colW + 12, areaY + 24));
      ctx.strokeStyle = '#D9DEE6'; ctx.beginPath(); ctx.moveTo(areaX, areaY + 40); ctx.lineTo(areaX + areaW, areaY + 40); ctx.stroke();
      ctx.font = '21px "Microsoft YaHei", sans-serif';
      (figure.rows ?? []).forEach((row, ri) => row.forEach((cell, ci) => { ctx.fillStyle = '#374151'; wrap(ctx, cell, areaX + ci * colW + 12, areaY + 78 + ri * 70, colW - 24, 28, 2); }));
    } else if (figure.kind === 'flow' && figure.steps) {
      const stepW = areaW / figure.steps.length;
      figure.steps.forEach((step, i) => {
        ctx.fillStyle = i === 0 ? '#1F4E8C' : '#EAF2FB'; ctx.fillRect(areaX + i * stepW + 8, areaY + 150, stepW - 16, 110);
        ctx.fillStyle = i === 0 ? '#FFFFFF' : '#1F4E8C'; ctx.font = '22px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
        wrap(ctx, step, areaX + i * stepW + 20, areaY + 195, stepW - 40, 28, 2);
        if (i < figure.steps!.length - 1) { ctx.fillStyle = '#2E7DD1'; ctx.font = '30px sans-serif'; ctx.fillText('→', areaX + (i + 1) * stepW - 4, areaY + 205); }
        ctx.textAlign = 'left';
      });
    }
  }
  ctx.fillStyle = '#6B7280'; ctx.font = '20px "Microsoft YaHei", sans-serif';
  ctx.fillText('EduCourse 智课平台 · 刑事侦查学课程讲义', 88, H - 80);
  ctx.textAlign = 'right'; ctx.fillText(`第 ${page.pageNo} / ${total} 页`, W - 88, H - 80); ctx.textAlign = 'left';
  return canvas.toDataURL('image/jpeg', 0.86);
}

/** 将 18 页讲义绘制为图片并嵌入 A4 PDF；文本不可检索，属于已知限制。 */
export async function generatePdf(pages: LiteraturePage[], fileName: string, title = '刑事侦查学课程讲义'): Promise<{ blob: Blob; fileName: string }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setProducer('EduCourse 智课平台');
  for (const page of pages) {
    const dataUrl = drawPage(page, pages.length);
    const jpg = await pdf.embedJpg(dataUrl);
    const pdfPage = pdf.addPage([595.28, 841.89]);
    pdfPage.drawImage(jpg, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  const bytes = await pdf.save();
  return { blob: new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), fileName };
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function exportFileName(courseName: string, docType: string, ext: string, date = new Date()): string {
  const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const d = String(date.getDate()).padStart(2, '0');
  return `${courseName}_${docType}_${y}${m}${d}.${ext}`.replace(/[\\/:*?"<>|]/g, '');
}
