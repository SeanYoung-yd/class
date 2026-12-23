import JSZip from 'jszip';
import { getSession } from '@/api/session';
import { detectionCharacterCount, MAX_SOURCE_CHARACTERS } from './model';

const maxBytes = 50 * 1024 * 1024;
export const detectionFormats = '.txt,.doc,.docx,.pdf,.zip,.rar';

export async function parseDocx(file: File): Promise<string> {
  if (!/\.docx$/i.test(file.name)) throw new Error('请选择 DOCX 文档');
  const text = await extractDocx(await file.arrayBuffer());
  if (!text.trim()) throw new Error('Word 文档没有可读取的文字');
  return text;
}

export async function readDetectionFile(file: File, maxChars = MAX_SOURCE_CHARACTERS): Promise<string> {
  if (!file.size || file.size > maxBytes) throw new Error('请选择 50 MB 以内的非空文件');
  const text = (await extract(file.name, await file.arrayBuffer(), maxChars)).trim();
  if (!text) throw new Error('文件中没有可读取的文字');
  if (detectionCharacterCount(text) > maxChars) throw new Error(`正文超过 ${maxChars} 字，请拆成多份处理`);
  return text;
}

async function extract(name: string, bytes: ArrayBuffer, maxChars: number): Promise<string> {
  const format = name.split('.').at(-1)?.toLowerCase();
  if (format === 'txt') return decode(bytes);
  if (format === 'docx') return extractDocx(bytes);
  if (format === 'pdf') return extractPdf(bytes, maxChars);
  if (format === 'zip') return extractZip(bytes, maxChars);
  if (format === 'doc') {
    const source = decode(bytes).trim();
    if (/^\{\\rtf\d/i.test(source)) return extractRtf(source);
    if (/^(?:<!doctype\s+html|<html\b)/i.test(source)) {
      const dom = new DOMParser().parseFromString(source, 'text/html');
      dom.querySelectorAll('script,style').forEach((node) => node.remove());
      return dom.body.textContent ?? '';
    }
    return new TextDecoder().decode(await convertLegacy(bytes, 'doc'));
  }
  if (format === 'rar') return extractZip(await convertLegacy(bytes, 'rar'), maxChars);
  throw new Error('文件格式不受支持');
}

async function convertLegacy(bytes: ArrayBuffer, format: 'doc' | 'rar') {
  const token = getSession()?.token;
  if (!token) throw new Error(`请通过本机课程服务读取 ${format.toUpperCase()} 文件，或转换为 DOCX 或 ZIP`);
  const result = await fetch(`/api/files/extract?format=${format}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' }, body: bytes
  });
  if (!result.ok) {
    const failure = await result.json().catch(() => null);
    throw new Error(failure?.error?.message ?? '本地文件转换服务暂时不可用');
  }
  return result.arrayBuffer();
}
async function loadZip(bytes: ArrayBuffer) {
  try { return await JSZip.loadAsync(bytes); }
  catch { throw new Error('压缩文件无法读取，请检查文件是否损坏或设置了密码'); }
}

async function extractDocx(bytes: ArrayBuffer) {
  const zip = await loadZip(bytes);
  const doc = zip.file('word/document.xml');
  if (!doc) throw new Error('Word 文件缺少正文，请重新另存后上传');
  const dom = new DOMParser().parseFromString(await doc.async('string'), 'application/xml');
  if (dom.querySelector('parsererror')) throw new Error('Word 正文结构无法读取');
  const paragraphs = Array.from(dom.getElementsByTagNameNS('*', 'p'));
  return paragraphs.map((paragraph) => Array.from(paragraph.getElementsByTagNameNS('*', 't')).map((node) => node.textContent).join('')).filter(Boolean).join('\n');
}

async function extractZip(bytes: ArrayBuffer, maxChars: number) {
  const zip = await loadZip(bytes);
  const docs = Object.values(zip.files).filter((entry) => !entry.dir && !entry.name.startsWith('__MACOSX/') && /\.(txt|docx|doc|pdf)$/i.test(entry.name));
  if (!docs.length) throw new Error('ZIP 中没有可读取的 TXT、DOC、DOCX 或 PDF 文件');
  if (docs.length > 30) throw new Error('压缩包请保留 30 份以内的文档');
  const contents: string[] = [];
  let size = 0;
  let characters = 0;
  for (const entry of docs) {
    const data = await entry.async('arraybuffer');
    size += data.byteLength;
    if (size > maxBytes) throw new Error('压缩包展开后的文档超过 50 MB，请拆成多份');
    const text = (await extract(entry.name, data, maxChars)).trim();
    if (!text) continue;
    characters += detectionCharacterCount(text) + (contents.length ? 1 : 0);
    if (characters > maxChars) throw new Error(`压缩包正文超过 ${maxChars} 字，请拆成多份`);
    contents.push(text);
  }
  return contents.join('\n');
}

async function extractPdf(bytes: ArrayBuffer, maxChars: number) {
  const [{ getDocument, GlobalWorkerOptions }, worker, resources] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), import('./pdf-resources')
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: bytes, isEvalSupported: false, useWorkerFetch: false, cMapPacked: true, CMapReaderFactory: resources.CMapReaderFactory, StandardFontDataFactory: resources.StandardFontDataFactory });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    let characters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
      if (!pageText) continue;
      characters += detectionCharacterCount(pageText) + (pages.length ? 1 : 0);
      if (characters > maxChars) throw new Error(`PDF 正文超过 ${maxChars} 字，请拆成多份`);
      pages.push(pageText);
    }
    const text = pages.join('\n').trim();
    if (!text) throw new Error('PDF 没有文字层，请先进行 OCR 识别');
    return text;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('PDF ')) throw error;
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('PDF 需要密码，请移除保护后上传');
    throw new Error('PDF 无法读取，请检查文件完整性');
  } finally { await task.destroy(); }
}

function decode(bytes: ArrayBuffer) {
  const data = new Uint8Array(bytes);
  if (data[0] === 255 && data[1] === 254) return new TextDecoder('utf-16le').decode(data);
  if (data[0] === 254 && data[1] === 255) return new TextDecoder('utf-16be').decode(data);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); }
  catch { return new TextDecoder('gb18030').decode(data); }
}

function extractRtf(source: string) {
  return source.replace(/\\u(-?\d+)\??/g, (_, value: string) => String.fromCharCode(Number(value) & 65535))
    .replace(/\\'(\w{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\(?:par|line)\b\s*/g, '\n')
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '').trim();
}
