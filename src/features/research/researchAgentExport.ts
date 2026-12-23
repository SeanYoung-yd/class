import { downloadBlob, generatePdf } from '@/lib/pdf';
import type { LiteraturePage } from '@/types/domain';
import { citationLabels, referenceLabel, type Block, type Draft } from './researchAgent';

type Report = NonNullable<Draft['report']>;
export type ResearchExport = 'docx' | 'pdf' | 'md' | 'pptx' | 'html';
const fileStem = (text: string) => text.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_').trim().slice(0, 80) || '深度研究报告';

const escapeXml = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '').replace(/[&<>"']/g, (value) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[value] ?? value));

function figureRows(block: Block): string[][] {
  const figure = block.figure;
  if (figure?.kind === 'table') return [figure.columns ?? [], ...(figure.rows ?? [])];
  if (figure?.kind === 'bar') return [['来源', '引文数量'], ...(figure.data ?? []).map(({ label, value }) => [label, String(value)])];
  return [];
}

function serialize(report: Report) {
  let equation = 0;
  return report.blocks.map((block) => ({
    ...block,
    text: block.text + citationLabels(block.referenceIds, report.references) + (block.kind === 'equation' ? '　（' + ++equation + '）' : '')
  }));
}

function markdown(report: Report) {
  const body = serialize(report).map((block) => {
    if (block.kind === 'heading') return '#'.repeat(1 + (block.level ?? 1)) + ' ' + block.text;
    if (block.kind === 'list') return block.text.split('\n').map((line) => '- ' + line).join('\n');
    if (block.kind === 'figure') {
      const rows = figureRows(block);
      if (rows.length) {
        const table = [rows[0], rows[0].map(() => '---'), ...rows.slice(1)]
          .map((row) => '| ' + row.map((cell) => cell.replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ') + ' |').join('\n');
        return block.text + '\n\n' + table;
      }
    }
    const mark = block.style === 'bold' ? '**' : block.style === 'italic' ? '*' : '';
    return mark + block.text + mark;
  });
  return ['# ' + report.title, ...body, '## 参考文献', ...report.references.map((ref, i) => '[' + (i + 1) + '] ' + referenceLabel(ref) + (ref.link?.startsWith('https://') ? ' ' + ref.link : ''))].join('\n\n');
}

function html(report: Report) {
  const table = (rows: string[][]) => '<table>' + rows.map((row, i) => {
    const tag = i === 0 ? 'th' : 'td';
    return '<tr>' + row.map((cell) => '<' + tag + '>' + escapeXml(cell) + '</' + tag + '>').join('') + '</tr>';
  }).join('') + '</table>';
  const body = serialize(report).map((block) => {
    const bodyText = escapeXml(block.text);
    if (block.kind === 'heading') { const tag = 'h' + (1 + (block.level ?? 1)); return '<' + tag + '>' + bodyText + '</' + tag + '>'; }
    if (block.kind === 'list') return '<ul>' + bodyText.split('\n').map((line) => '<li>' + line + '</li>').join('') + '</ul>';
    if (block.kind === 'figure') return '<figure><figcaption>' + bodyText + '</figcaption>' + table(figureRows(block)) + '</figure>';
    const tag = block.style === 'bold' ? 'strong' : block.style === 'italic' ? 'em' : 'span';
    return '<p><' + tag + '>' + bodyText + '</' + tag + '></p>';
  }).join('\n');
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escapeXml(report.title) + '</title><style>body{max-width:880px;padding:5vw;margin:auto;font:16px/1.8 system-ui,sans-serif;color:#182638}h1,h2{color:#1c5399}p{white-space:pre-wrap}figure{margin:1.5em 0}figcaption{font-weight:600}table{border-collapse:collapse;margin:1em 0}td,th{border:1px solid #ccd4dd;padding:.3em .8em}</style>' +
    '<h1>' + escapeXml(report.title) + '</h1>' + body + '<h2>参考文献</h2><ol>' +
    report.references.map((ref) => '<li>' + escapeXml(referenceLabel(ref)) + (ref.link?.startsWith('https://') ? ' <a href="' + escapeXml(ref.link) + '">查看来源</a>' : '') + '</li>').join('') + '</ol></html>';
}

async function word(report: Report) {
  const { default: Zip } = await import('jszip');
  const zip = new Zip();
  const paragraph = (text: string, size = 23, bold = false, italic = false, level?: number) => text.split('\n').map((line) => {
    const properties = level !== undefined ? '<w:pPr><w:outlineLvl w:val="' + level + '"/></w:pPr>' : '';
    const style = '<w:rPr><w:sz w:val="' + size + '"/>' + (bold ? '<w:b/>' : '') + (italic ? '<w:i/>' : '') + '</w:rPr>';
    return '<w:p>' + properties + '<w:r>' + style + '<w:t xml:space="preserve">' + escapeXml(line) + '</w:t></w:r></w:p>';
  }).join('');
  const table = (rows: string[][]) => '<w:tbl><w:tblPr><w:tblW w:w="8400" w:type="dxa"/><w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((edge) => '<w:' + edge + ' w:val="single" w:sz="4" w:color="CCD4DD"/>').join('') +
    '</w:tblBorders></w:tblPr><w:tblGrid>' + (rows[0] ?? []).map(() => '<w:gridCol w:w="4200"/>').join('') + '</w:tblGrid>' +
    rows.map((row, index) => '<w:tr>' + row.map((cell) => '<w:tc>' + paragraph(cell, 21, index === 0) + '</w:tc>').join('') + '</w:tr>').join('') + '</w:tbl>';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const content = serialize(report).map((block) => {
    if (block.kind === 'heading') return paragraph(block.text, 34 - (block.level ?? 1) * 3, true, false, (block.level ?? 1) - 1);
    if (block.kind === 'figure') return paragraph(block.text, 23, true) + table(figureRows(block));
    if (block.kind === 'list') return paragraph(block.text.split('\n').map((line) => '• ' + line).join('\n'), 23, block.style === 'bold', block.style === 'italic');
    return paragraph(block.text, 23, block.style === 'bold', block.style === 'italic');
  }).join('');
  const references = report.references.map((ref, i) => paragraph('[' + (i + 1) + '] ' + referenceLabel(ref) + (ref.link?.startsWith('https://') ? ' ' + ref.link : ''))).join('');
  zip.file('[Content_Types].xml', head + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml', head + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    paragraph(report.title, 42, true) + content + paragraph('参考文献', 31, true, false, 0) + references +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>');
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

function printableSections(report: Report) {
  const sections = [{ title: report.title, text: [] as string[] }];
  for (const block of serialize(report)) {
    if (block.kind === 'heading') {
      sections.push({ title: block.text, text: [] });
    } else {
      sections[sections.length - 1].text.push(block.text);
      if (block.kind === 'figure') sections[sections.length - 1].text.push(...figureRows(block).map((row) => row.join('　')));
    }
  }
  sections.push({ title: '参考文献', text: report.references.map((ref, index) => '[' + (index + 1) + '] ' + referenceLabel(ref)) });
  return sections;
}

async function pdf(report: Report, fileName: string) {
  const pages: LiteraturePage[] = [];
  for (const section of printableSections(report)) {
    const lines = section.text.flatMap((line) => line.split('\n').flatMap((row) => row.match(/[\s\S]{1,245}/gu) ?? []));
    for (let index = 0; index < Math.max(1, lines.length); index += 3) {
      pages.push({ pageNo: pages.length + 1, title: section.title + (index ? '（续）' : ''), paragraphs: lines.slice(index, index + 3) });
    }
  }
  return (await generatePdf(pages, fileName, report.title)).blob;
}

async function slides(report: Report) {
  const { default: PowerPoint } = await import('pptxgenjs');
  const deck = new PowerPoint();
  deck.layout = 'LAYOUT_WIDE';
  deck.title = report.title;
  for (const { title, text } of printableSections(report)) {
    const slide = deck.addSlide();
    slide.background = { color: 'F2F6FB' };
    slide.addText(title, { x: .8, y: .7, w: 11.7, h: .6, fontSize: 28, color: '1C5399', bold: true, fontFace: 'Microsoft YaHei', fit: 'shrink' });
    const excerpt = text.flatMap((line) => line.split('\n')).filter(Boolean).slice(0, 7).map((line) => line.length > 130 ? line.slice(0, 129) + '…' : line);
    if (excerpt.length) slide.addText(excerpt.join('\n\n'), { x: .8, y: 1.7, w: 11.7, h: 5, fontSize: 18, color: '182638', fontFace: 'Microsoft YaHei', fit: 'shrink', valign: 'top' });
  }
  return deck.write({ outputType: 'blob' }) as Promise<Blob>;
}

export async function createResearchOutput(report: Report, format: ResearchExport) {
  const fileName = fileStem(report.title) + '.' + format;
  const outputs = {
    md: async () => new Blob([markdown(report)], { type: 'text/markdown;charset=utf-8' }),
    html: async () => new Blob([html(report)], { type: 'text/html;charset=utf-8' }),
    docx: () => word(report),
    pdf: () => pdf(report, fileName),
    pptx: () => slides(report)
  };
  return { blob: await outputs[format](), fileName };
}

export async function exportResearch(report: Report, format: ResearchExport) {
  const output = await createResearchOutput(report, format);
  downloadBlob(output.blob, output.fileName);
}

export function reshapeOutcome(report: Report, type: string): Report {
  const title = report.title + ' · ' + type;
  const summaries = report.blocks.filter((block) => block.kind === 'text').map((block) => block.text).slice(0, 3);
  const overview = (kind: string, text: string): Block[] => [
    { id: 'outline-heading', kind: 'heading', text: kind, level: 1 },
    { id: 'outline-body', kind: 'text', text }
  ];
  const context: Record<string, Block[]> = {
    学术论文: overview('摘要', summaries.join('\n')),
    开题报告: overview('拟研究问题与资料基础', report.title + '\n' + summaries.join('\n') + '\n后续研究工作需明确样本、方法与可复现的验证指标。'),
    行业调研: overview('调研范围与证据来源', report.title + '\n目前纳入 ' + report.references.length + ' 条资料。行业应用应进一步核验样本代表性与资料时效。'),
    博客: overview('内容导读', report.title + '\n' + summaries.join('\n')),
    AI教案: overview('学习目标与教学组织', '课前问题：' + report.title + '\n课堂任务：分组阅读参考文献，区分资料陈述与证据，按章节说明结论的适用范围。\n学习评价：引用是否完整，结论是否与证据对应。')
  };
  return { ...report, title, blocks: [...(context[type] ?? []), ...report.blocks] };
}
