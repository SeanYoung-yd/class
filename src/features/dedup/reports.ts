import { PDFDocument } from 'pdf-lib';
import { generatePdf } from '@/lib/pdf';
import type { LiteraturePage } from '@/types/domain';
import { fmtDate } from '../common';
import { buildDedupParagraphs } from './highlight';
import { detectionCharacterCount, LIB_LABEL, SEAL_LABEL, SEAL_OWNER, type ReportEntry } from './model';

export function reportHtml({ assignment, report }: ReportEntry) {
  const title = escapeHtml(assignment.title);
  const reportNumber = escapeHtml(report.id);
  const library = escapeHtml(LIB_LABEL[report.library] ?? report.library);
  const seal = `<span class="seal"><strong>${SEAL_LABEL}</strong><small>${SEAL_OWNER}</small></span>`;
  const highlighted = buildDedupParagraphs(assignment.content, report.hits).map((paragraph) =>
    `<p>${paragraph.tokens.map((token) => token.hit ? `<mark title="${token.hit.label}">${escapeHtml(token.text)}</mark>` : escapeHtml(token.text)).join('')}</p>`
  ).join('');
  const sources = report.hits.map((hit) => `<li><strong>${escapeHtml(hit.sourceTitle)}</strong><blockquote>${escapeHtml(hit.sourceSnippet)}</blockquote></li>`).join('');
  const hits = report.hits.map((hit) => `<tr><td>${escapeHtml(hit.sentence)}</td><td>${escapeHtml(hit.sourceType)} · ${escapeHtml(hit.sourceTitle)}</td><td>${escapeHtml(hit.sourceSnippet)}</td><td>${(hit.similarity * 100).toFixed(0)}%</td></tr>`).join('');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · 作业查重报告</title>
<style>
body{font:15px/1.7 "Microsoft YaHei",sans-serif;color:#1f2937;max-width:1060px;margin:32px auto;padding:0 20px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px}
nav{display:flex;flex-wrap:wrap;gap:20px;margin-block:20px}a{color:#1f4e8c}
section{border-top:1px solid #d9d9d9;margin-block:24px;padding-top:10px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #d9d9d9;padding:8px;text-align:left}th{background:#f5f7fa}
mark{background:#ffe4af}blockquote{margin:4px 0 16px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:20px}.columns article{min-width:0;overflow-wrap:anywhere}.full-text{white-space:pre-wrap}
.seal{display:grid;justify-items:center;gap:3px;flex:none;border:2px solid #aa261e;border-radius:6px;padding:8px 16px;color:#aa261e}.seal strong{font-size:16px}
@media(max-width:640px){.columns{grid-template-columns:1fr}header{flex-wrap:wrap}}
@media print{nav{display:none}header,thead{break-inside:avoid}}
</style></head><body>
<h1>${title} · 作业查重报告</h1>
<nav aria-label="报告目录"><a href="#overview">综合评估</a><a href="#segments">相似片段</a><a href="#full">全文对比</a></nav>
<section id="overview"><header><h2>综合评估</h2>${seal}</header>
<p>学生 ${escapeHtml(assignment.studentName)} · ${library}</p>
<p>总体相似度 ${report.overallRate.toFixed(1)}% · 相似段 ${report.hits.length} 处 · 正文 ${report.characterCount ?? detectionCharacterCount(assignment.content)} 字</p>
<p>报告编号 ${reportNumber} · 检测时间 ${escapeHtml(fmtDate(report.createdAt))}</p></section>
<section id="segments"><header><h2>相似片段</h2>${seal}</header>
<table><thead><tr><th>相似段</th><th>来源</th><th>引用片段</th><th>相似度</th></tr></thead><tbody>${hits || '<tr><td colspan="4">未发现相似内容</td></tr>'}</tbody></table></section>
<section id="full"><header><h2>全文对比</h2>${seal}</header>
<div class="columns"><article><h3>作业全文</h3><div class="full-text">${highlighted}</div></article><article><h3>对应来源片段</h3>${sources ? `<ol>${sources}</ol>` : '<p>未发现相似内容</p>'}</article></div></section>
</body></html>`;
}

export async function reportPdf({ assignment, report }: ReportEntry, full: boolean) {
  const reportType = full ? '全文检测报告' : '简洁检测报告';
  const pages: LiteraturePage[] = [{ pageNo: 1, title: `作业查重 · ${reportType}`, paragraphs: [
    `作业 ${assignment.title}`,
    `学生 ${assignment.studentName}`,
    `比对库 ${LIB_LABEL[report.library] ?? report.library}`,
    `总体相似度 ${report.overallRate.toFixed(1)}%`,
    `相似段 ${report.hits.length} 处 · 正文 ${report.characterCount ?? detectionCharacterCount(assignment.content)} 字`,
    `报告编号 ${report.id}`,
    `检测时间 ${fmtDate(report.createdAt)}`
  ] }];
  function paginate(title: string, text: string) {
    const lines = text.split(/\r?\n/).flatMap((paragraph) => paragraph.match(/.{1,32}/gu) ?? [' ']);
    for (let i = 0; i < lines.length; i += 17) {
      pages.push({ pageNo: pages.length + 1, title, paragraphs: lines.slice(i, i + 17) });
    }
  }
  const hits = full ? report.hits : report.hits.slice(0, 5);
  paginate('相似段与来源', hits.length ? hits.map((hit) =>
    `${hit.sourceType} · ${hit.sourceTitle} · ${(hit.similarity * 100).toFixed(0)}%\n${hit.sentence}${full ? `\n来源片段 ${hit.sourceSnippet}` : ''}`
  ).join('\n\n') : '未发现相似内容');
  if (full) paginate('作业全文', assignment.content);

  const file = await generatePdf(pages, '查重报告.pdf', reportType);
  const pdf = await PDFDocument.load(await file.blob.arrayBuffer());
  const canvas = document.createElement('canvas');
  canvas.width = 620;
  canvas.height = 170;
  const drawing = canvas.getContext('2d');
  if (!drawing) throw new Error('浏览器无法绘制检测章');
  drawing.strokeStyle = '#aa261e';
  drawing.lineWidth = 6;
  drawing.strokeRect(8, 8, 604, 154);
  drawing.fillStyle = '#aa261e';
  drawing.textAlign = 'center';
  drawing.font = 'bold 43px "Microsoft YaHei", sans-serif';
  drawing.fillText(SEAL_LABEL, 310, 76);
  drawing.font = '28px "Microsoft YaHei", sans-serif';
  drawing.fillText(SEAL_OWNER, 310, 125);

  const seal = await pdf.embedPng(canvas.toDataURL('image/png'));
  pdf.getPage(0).drawImage(seal, { x: 43, y: 235, width: 184, height: 50.45 });
  return new Blob([await pdf.save() as unknown as BlobPart], { type: 'application/pdf' });
}

export function safeName(value: string) { return value.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100); }
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character)); }
