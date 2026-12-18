import JSZip from 'jszip';
import type { PptxSlide, PptxSlideBlock } from '@/types/domain';
import { putMedia } from '@/lib/mediaStore';

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp)$/i;
const TEXT_STYLE_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PPT_NS = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CHART_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
export interface SlideBox { x: number; y: number; width: number; height: number }
export interface PositionedBlock extends PptxSlideBlock { box?: SlideBox; color?: string; fill?: string; fontSize?: number; centered?: boolean; bold?: boolean; chart?: boolean }
export interface PositionedSlide extends PptxSlide { blocks: PositionedBlock[]; aspect?: number; background?: string }
const descendants = (node: Document | Element, ns: string, name: string) => Array.from(node.getElementsByTagNameNS(ns, name));
const child = (node: Element | undefined, name: string) => Array.from(node?.children ?? []).find((e) => e.localName === name);
const textOf = (node: Element | undefined) => node?.textContent?.trim() ?? '';

function relationPath(path: string) { return path.replace(/([^/]+)$/, '_rels/$1.rels'); }
function targetPath(path: string, target: string) {
  const resolved = target.startsWith('/') ? target.slice(1).split('/') : `${path.slice(0, path.lastIndexOf('/') + 1)}${target}`.split('/');
  const parts: string[] = [];
  for (const part of resolved) { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part); }
  return parts.join('/');
}
function colorOf(node?: Element) {
  const value = child(node, 'srgbClr')?.getAttribute('val') ?? '';
  return /^[\da-f]{6}$/i.test(value) ? `#${value}` : undefined;
}
function boxOf(node: Element, width: number, height: number): SlideBox | undefined {
  const transform = child(child(node, 'spPr'), 'xfrm') ?? child(node, 'xfrm');
  const offset = child(transform, 'off'); const extent = child(transform, 'ext');
  if (!offset || !extent) return undefined;
  return { x: Number(offset.getAttribute('x')) / width * 100, y: Number(offset.getAttribute('y')) / height * 100, width: Number(extent.getAttribute('cx')) / width * 100, height: Number(extent.getAttribute('cy')) / height * 100 };
}

export async function parsePptx(file: File): Promise<{ slides: PositionedSlide[]; limitations: string[] }> {
  if (!/\.pptx$/i.test(file.name)) throw new Error('请选择 .pptx 课件');
  if (file.size > 150 * 1024 * 1024) throw new Error('课件不能超过 150MB');
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch { throw new Error('文件无法解包，可能已损坏或设置了密码'); }
  const parser = new DOMParser();
  async function xml(path: string) {
    const source = zip.file(path);
    if (!source) return undefined;
    const parsed = parser.parseFromString(await source.async('string'), 'application/xml');
    if (parsed.querySelector('parsererror')) throw new Error('课件结构无法解析');
    return parsed;
  }
  async function relations(path: string) {
    const document = await xml(relationPath(path));
    return new Map(Array.from(document?.getElementsByTagNameNS('*', 'Relationship') ?? []).filter((r) => r.getAttribute('TargetMode') !== 'External').map((r) => [r.getAttribute('Id'), targetPath(path, r.getAttribute('Target') ?? '')]));
  }
  const presentationPath = 'ppt/presentation.xml';
  const presentation = await xml(presentationPath);
  if (!presentation) throw new Error('文件中没有可读取的幻灯片页');
  const rels = await relations(presentationPath);
  const slideFiles = descendants(presentation, PPT_NS, 'sldId').map((id) => rels.get(id.getAttributeNS(REL_NS, 'id'))).filter((path): path is string => !!path);
  if (!slideFiles.length) throw new Error('文件中没有可读取的幻灯片页');
  if (slideFiles.length > 100) throw new Error('单个课件最多 100 页，请拆分后上传');
  const size = descendants(presentation, PPT_NS, 'sldSz')[0];
  const width = Number(size?.getAttribute('cx')) || 12192000;
  const height = Number(size?.getAttribute('cy')) || 6858000;
  const storedImages = new Map<string, string>();
  const slides: PositionedSlide[] = [];
  for (const [index, path] of slideFiles.entries()) {
    const doc = await xml(path);
    if (!doc) throw new Error(`课件缺少第 ${index + 1} 页`);
    const slideRels = await relations(path);
    const tree = descendants(doc, PPT_NS, 'spTree')[0];
    const nodes = Array.from(tree?.children ?? []);
    const blocks: PositionedBlock[] = [];
    let title = '';
    for (const node of nodes) {
      const box = boxOf(node, width, height);
      if (node.localName === 'sp') {
        const body = child(node, 'txBody');
        const text = body ? descendants(body, TEXT_STYLE_NS, 'p').map((p) => descendants(p, TEXT_STYLE_NS, 't').map(textOf).join('')).join('\n').trim() : '';
        if (!text) continue;
        title ||= text.split('\n')[0];
        const style = body && (descendants(body, TEXT_STYLE_NS, 'rPr')[0] ?? descendants(body, TEXT_STYLE_NS, 'defRPr')[0]);
        const fontSize = Number(style?.getAttribute('sz')) / 100 * 12700 / width * 100;
        const align = body && descendants(body, TEXT_STYLE_NS, 'pPr')[0]?.getAttribute('algn');
        blocks.push({ type: 'text', text, box, color: colorOf(child(style, 'solidFill')), fill: colorOf(child(child(node, 'spPr'), 'solidFill')), fontSize: fontSize || undefined, bold: style?.getAttribute('b') === '1', centered: align === 'ctr' });
      }
      if (node.localName === 'pic') {
        const image = descendants(node, TEXT_STYLE_NS, 'blip')[0];
        const target = slideRels.get(image?.getAttributeNS(REL_NS, 'embed'));
        const archive = target && IMAGE_EXT.test(target) ? zip.file(target) : null;
        if (!target || !archive) continue;
        if (!storedImages.has(target)) {
          const bytes = await archive.async('uint8array');
          const suffix = target.split('.').at(-1)?.toLowerCase();
          const key = `pptx-image-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
          const stored = await putMedia(key, new Blob([bytes as unknown as BlobPart], { type: `image/${suffix === 'jpg' ? 'jpeg' : suffix}` }));
          if (!stored.persisted) throw new Error('本地存储空间不足，无法保存课件图片');
          storedImages.set(target, `local-media:${key}`);
        }
        blocks.push({ type: 'image', src: storedImages.get(target), alt: `第 ${index + 1} 页图片`, box });
      }
      if (node.localName === 'graphicFrame') {
        const table = descendants(node, TEXT_STYLE_NS, 'tbl')[0];
        if (table) {
          const rows = descendants(table, TEXT_STYLE_NS, 'tr').map((row) => descendants(row, TEXT_STYLE_NS, 'tc').map((cell) => descendants(cell, TEXT_STYLE_NS, 't').map(textOf).join('')));
          blocks.push({ type: 'table', rows, box });
        }
        const chart = descendants(node, CHART_NS, 'chart')[0];
        const target = slideRels.get(chart?.getAttributeNS(REL_NS, 'id'));
        const chartDoc = target && await xml(target);
        if (!chartDoc) continue;
        const series = descendants(chartDoc, CHART_NS, 'ser');
        const names = series.map((entry, i) => textOf(descendants(child(entry, 'tx') ?? entry, CHART_NS, 'v')[0]) || `系列 ${i + 1}`);
        const data = (entry: Element, key: string) => descendants(child(entry, key) ?? entry, CHART_NS, 'pt').map((point) => textOf(child(point, 'v')));
        const categories = series[0] ? data(series[0], 'cat') : [];
        const values = series.map((entry) => data(entry, 'val'));
        if (categories.length) blocks.push({ type: 'table', chart: true, rows: [['类别', ...names], ...categories.map((category, i) => [category, ...values.map((row) => row[i] ?? '')])], box });
      }
    }
    const background = colorOf(child(descendants(doc, PPT_NS, 'bgPr')[0], 'solidFill'));
    slides.push({ pageNo: index + 1, title: title || `第 ${index + 1} 页`, blocks, aspect: width / height, background });
  }
  return { slides, limitations: ['文本、图片、表格按原位置排版，数据图表支持浏览。复杂动画、母版主题与艺术字以原文件为准。'] };
}
