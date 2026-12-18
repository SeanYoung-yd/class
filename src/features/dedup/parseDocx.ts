import JSZip from 'jszip';

export async function parseDocx(file: File): Promise<string> {
  if (!/\.docx$/i.test(file.name)) throw new Error('仅支持 .docx 或 .txt 文件；旧版 Word 文档请先另存为 .docx');
  if (file.size > 20 * 1024 * 1024) throw new Error('文件不能超过 20MB');
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new Error('文件无法解包，可能已损坏或设置了密码'); }
  const doc = zip.file('word/document.xml');
  if (!doc) throw new Error('文件中没有可读取的正文');
  const xml = await doc.async('string');
  const parser = new DOMParser();
  const dom = parser.parseFromString(xml, 'application/xml');
  if (dom.querySelector('parsererror')) throw new Error('正文结构无法解析，请另存后重试');
  const paragraphs = Array.from(dom.querySelectorAll('w\\:p, p')).map((p) => Array.from(p.querySelectorAll('w\\:t, t')).map((t) => t.textContent ?? '').join('')).filter(Boolean);
  const text = paragraphs.join('\n').trim();
  if (!text) throw new Error('文件中没有可识别的文字，请检查是否为扫描件');
  return text;
}

export function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('文件读取失败，请重试'));
    reader.readAsText(file, 'utf-8');
  });
}
