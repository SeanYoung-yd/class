import JSZip from 'jszip';
import type { PptxSlide, PptxSlideBlock } from '@/types/domain';

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;

function textOf(el: Element | null): string { return (el?.textContent ?? '').replace(/\s+/g, ' ').trim(); }

function pptPath(target: string): string {
  const clean = target.replace(/^\.\.\//, 'ppt/').replace(/^\//, '');
  return clean.startsWith('ppt/') ? clean : `ppt/${clean}`;
}

async function mediaUrl(zip: JSZip, path: string): Promise<string | null> {
  const file = zip.file(pptPath(path));
  if (!file) return null;
  const blob = await file.async('blob');
  return URL.createObjectURL(blob);
}

export async function parsePptx(file: File): Promise<{ slides: PptxSlide[]; limitations: string[] }> {
  if (!/\.pptx$/i.test(file.name)) throw new Error('仅支持 .pptx 文件；.ppt 请先另存为 .pptx');
  if (file.size > 150 * 1024 * 1024) throw new Error('课件不能超过 150MB');
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new Error('文件无法解包，可能已损坏或设置了密码'); }
  const slideFiles = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => Number(a.match(/slide(\d+)/)![1]) - Number(b.match(/slide(\d+)/)![1]));
  if (!slideFiles.length) throw new Error('文件中没有可读取的幻灯片页');
  if (slideFiles.length > 100) throw new Error('单个课件最多 100 页，请拆分后上传');
  const parser = new DOMParser();
  const slides: PptxSlide[] = [];
  for (let index = 0; index < slideFiles.length; index += 1) {
    const path = slideFiles[index];
    const xml = await zip.file(path)!.async('string');
    const doc = parser.parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error(`第 ${index + 1} 页结构无法解析`);
    const blocks: PptxSlideBlock[] = [];
    const title = textOf(doc.querySelector('p\\:sp a\\:t, sp a\\:t'));
    // 表格
    doc.querySelectorAll('a\\:tbl, tbl').forEach((tbl) => {
      const rows: string[][] = [];
      tbl.querySelectorAll('a\\:tr, tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('a\\:tc, tc').forEach((tc) => cells.push(textOf(tc)));
        if (cells.some(Boolean)) rows.push(cells);
      });
      if (rows.length) blocks.push({ type: 'table', rows });
    });
    // 图片
    const relPath = path.replace('slides/', 'slides/_rels/') + '.rels';
    const relFile = zip.file(relPath);
    if (relFile) {
      const relDoc = parser.parseFromString(await relFile.async('string'), 'application/xml');
      const rels = Array.from(relDoc.querySelectorAll('Relationship'));
      for (const rel of rels) {
        const target = rel.getAttribute('Target') ?? '';
        const type = rel.getAttribute('Type') ?? '';
        if (type.includes('/image') && IMAGE_EXT.test(target)) {
          const src = await mediaUrl(zip, target);
          if (src) blocks.push({ type: 'image', src, alt: `第 ${index + 1} 页图片` });
        }
        if (type.includes('/chart')) {
          const chartPath = pptPath(target);
          const chartFile = zip.file(chartPath);
          if (chartFile) {
            const chartDoc = parser.parseFromString(await chartFile.async('string'), 'application/xml');
            const series = Array.from(chartDoc.querySelectorAll('c\\:ser, ser')).slice(0, 4);
            if (series.length) {
              const names = series.map((ser, i) => textOf(ser.querySelector('c\\:tx c\\:v, tx v')) || `系列 ${i + 1}`);
              const labels = Array.from(series[0].querySelectorAll('c\\:cat c\\:pt c\\:v, cat pt v')).map((x) => textOf(x)).filter(Boolean);
              const values = series.map((ser) => Array.from(ser.querySelectorAll('c\\:val c\\:pt c\\:v, val pt v')).map((x) => textOf(x)).filter(Boolean));
              const rows: string[][] = [['类别', ...names]];
              labels.forEach((label, i) => rows.push([label, ...values.map((v) => v[i] ?? '')]));
              if (rows.length > 1) blocks.push({ type: 'table', rows });
            } else {
              const values = Array.from(chartDoc.querySelectorAll('c\\:pt, pt')).map((pt) => textOf(pt)).filter(Boolean).slice(0, 12);
              if (values.length) blocks.push({ type: 'table', rows: [['项目', '数值'], ...values.map((v, i) => [`数据点 ${i + 1}`, v])] });
            }
          }
        }
      }
    }
    // 正文段落（排除表格内文本）
    const paragraphs: string[] = [];
    doc.querySelectorAll('a\\:p, p').forEach((p) => {
      if (p.closest('a\\:tbl, tbl')) return;
      const text = textOf(p);
      if (text && text !== title) paragraphs.push(text);
    });
    paragraphs.slice(0, 24).forEach((text, i) => blocks.push({ type: 'text', text, ...(i === 0 ? {} : {}) }));
    slides.push({ pageNo: index + 1, title: title || `第 ${index + 1} 页`, blocks });
  }
  return {
    slides,
    limitations: [
      '动画、SmartArt、嵌入视频、艺术字与公式按近似文本/图片显示',
      '字体替换可能造成排版差异，像素级一致以实际课件与字体验收为准'
    ]
  };
}

export function revokePptxUrls(slides: PptxSlide[]) {
  slides.forEach((s) => s.blocks.forEach((b) => { if (b.type === 'image' && b.src?.startsWith('blob:')) URL.revokeObjectURL(b.src); }));
}
