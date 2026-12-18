const assets = import.meta.glob<string>(['/node_modules/pdfjs-dist/cmaps/*.bcmap', '/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}'], { eager: true, query: '?url', import: 'default' });

async function load(path: string) {
  const url = assets[`/node_modules/pdfjs-dist/${path}`];
  if (!url) throw new Error('缺少 PDF 字符映射文件');
  const response = await fetch(url);
  if (!response.ok) throw new Error('PDF 字符映射文件读取失败');
  return new Uint8Array(await response.arrayBuffer());
}

export class CMapReaderFactory {
  async fetch({ name }: { name: string }) {
    return { cMapData: await load(`cmaps/${name}.bcmap`), isCompressed: true };
  }
}

export class StandardFontDataFactory {
  fetch({ filename }: { filename: string }) {
    return load(`standard_fonts/${filename}`);
  }
}
