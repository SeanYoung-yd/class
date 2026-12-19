import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import JSZip from 'jszip';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { request } from '@/api/client';
import { PageHeader, Card, Loading, StateView, StatCard, DataTable, Field, FileDropzone, Modal, Progress, useToast } from '@/components/ui';
import type { Assignment, DedupHit, DedupReport } from '@/types/domain';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { buildDedupParagraphs } from './highlight';
import { detectionFormats, readDetectionFile } from './parseDocx';

const LIB_LABEL: Record<string, string> = { ALL: '全部全文库', BOOK: '图书全文库', NON_BOOK: '非图书全文库', LAW: '法律法规库', SELF: '自建库' };
const SOURCE_TYPES = ['图书', '报纸', '期刊', '网络文档', '法律法规', '自建库'];
type Report = DedupReport & { characterCount?: number; elapsedMs?: number };
type ReportEntry = { report: Report; assignment: Assignment };
type AssignmentRow = Assignment & { report: Report | null };
type FormMode = 'assignment' | 'source' | 'compare';
type Density = 'all' | 'highest' | 'high' | 'low';

function LibrarySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <Field label="比对库"><select className="select" value={LIB_LABEL[value]} onChange={(event) => onChange(Object.keys(LIB_LABEL).find((key) => LIB_LABEL[key] === event.target.value) ?? 'ALL')}>{Object.values(LIB_LABEL).map((label) => <option key={label}>{label}</option>)}</select></Field>;
}

export function DedupListPage() {
  const cid = useCid();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['assignments', cid], queryFn: () => api.dedup.assignments(cid) });
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [dialog, setDialog] = useState<FormMode | null>(null);
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [library, setLibrary] = useState('ALL');
  const [studentId, setStudentId] = useState('STU-01');
  const [sourceType, setSourceType] = useState('图书');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [comparison, setComparison] = useState<{ left: Assignment; right: Assignment; hits: DedupHit[]; overallRate: number } | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const rows: AssignmentRow[] = q.data?.items ?? [];
  const checked = rows.filter((row) => selected.includes(row.id) && row.report);
  function open(next: FormMode) {
    setDialog(next); setError(''); setContent(''); setTitle(''); setFileName(''); setComparison(null);
  }
  async function pick(file: File) {
    setError(''); setContent(''); setFileName(file.name); setTitle(file.name.replace(/\.[^.]+$/, '')); setReading(true);
    try { setContent(await readDetectionFile(file)); }
    catch (e) { setError(e instanceof Error ? e.message : '文件无法读取'); }
    finally { setReading(false); }
  }
  async function detect() {
    const maxLength = mode === 'file' || dialog === 'source' ? 50000 : 10000;
    if (content.trim().length < 50 || content.trim().length > maxLength) { setError(`正文应为 50–${maxLength} 字`); return; }
    if (!title.trim()) { setError('请输入标题'); return; }
    if (dialog === 'source') {
      const result = await run(() => request('POST', `/courses/${cid}/dedup/sources`, { title, sourceType, text: content }), '全文已入库');
      if (result) setDialog(null);
      return;
    }
    const result = await run(() => api.dedup.detect(cid, { content, title, studentId, library, inputMode: mode }), '查重已完成');
    if (result) { setDialog(null); nav(`/c/${cid}/assessment/dedup/${result.assignment.id}`); }
  }
  async function batch(pdfOnly: boolean) {
    setExporting(true);
    try {
      const zip = new JSZip();
      for (const [index, row] of checked.entries()) {
        const entry = { assignment: row, report: row.report! };
        const prefix = `${index + 1}-${safeName(row.title)}`;
        const pdf = await reportPdf(entry, true);
        zip.file(`${prefix}-全文.pdf`, await pdf.arrayBuffer());
        if (!pdfOnly) {
          const brief = await reportPdf(entry, false);
          zip.file(`${prefix}-简洁.pdf`, await brief.arrayBuffer());
          zip.file(`${prefix}.html`, reportHtml(entry));
        }
      }
      downloadBlob(await zip.generateAsync({ type: 'blob' }), pdfOnly ? 'PDF查重报告.zip' : '全部查重报告.zip');
      push('success', '批量报告已下载');
    } catch { push('error', '报告打包失败，请减少选中数量后重试'); }
    finally { setExporting(false); }
  }
  async function compare() {
    const result = await run(() => request<NonNullable<typeof comparison>>('POST', `/courses/${cid}/dedup/compare`, { leftId: selected[0], rightId: selected[1] }));
    if (result) { setComparison(result); setDialog('compare'); }
  }
  return <div>
    <PageHeader title="作业查重" sub="上传作业，按所选全文库比对并生成查重报告。" actions={<><button className="btn" onClick={() => open('source')}>导入比对全文</button><button className="btn btn-primary" onClick={() => open('assignment')}>上传或粘贴作业</button></>} />
    <Card title="作业与查重结果" meta={`${q.data?.total ?? 0} 份作业`} actions={<div className="btn-row">
      <button className="btn btn-sm" disabled={selected.length !== 2 || busy} onClick={compare}>比对两份作业</button>
      <button className="btn btn-sm" disabled={!checked.length || exporting} onClick={() => batch(false)}>{exporting ? '打包中…' : '下载全部报告'}</button>
      <button className="btn btn-sm" disabled={!checked.length || exporting} onClick={() => batch(true)}>批量下载 PDF</button>
    </div>}>
      <DataTable rows={rows} columns={[
        { key: 'selected', title: '选择', render: (row) => <input type="checkbox" aria-label={`选择${row.title}`} checked={selected.includes(row.id)} onChange={(event) => setSelected((items) => event.target.checked ? [...items, row.id] : items.filter((id) => id !== row.id))} /> },
        { key: 'title', title: '标题' }, { key: 'studentName', title: '学生' },
        { key: 'overallRate', title: '总体相似度', kind: 'number', render: (row) => row.report ? `${row.report.overallRate.toFixed(1)}%` : '待检测' },
        { key: 'library', title: '比对范围', render: (row) => row.report ? LIB_LABEL[row.report.library] : '—' },
        { key: 'hits', title: '相似段', kind: 'number', render: (row) => row.report?.hits.length ?? 0 },
        { key: 'actions', title: '操作', render: (row) => row.report && <Link className="link-btn" to={`/c/${cid}/assessment/dedup/${row.id}`}>查看报告</Link> }
      ]} />
    </Card>
    <Modal open={dialog === 'assignment' || dialog === 'source'} title={dialog === 'source' ? '导入比对全文' : '上传或粘贴作业'} onClose={() => !busy && !reading && setDialog(null)} wide footer={<>
      <button className="btn" disabled={busy || reading} onClick={() => setDialog(null)}>取消</button>
      <button className="btn btn-primary" disabled={busy || reading || content.trim().length < 50} onClick={detect}>{busy ? '处理中…' : dialog === 'source' ? '保存至全文库' : '开始查重'}</button>
    </>}>
      <div className="stack">
        <div className="grid grid-2"><Field label="标题"><input className="input" name="assignmentTitle" required placeholder="输入标题，如 现场保护课程作业" value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
          {dialog === 'source' ? <Field label="来源类别"><select className="select" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>{SOURCE_TYPES.map((label) => <option key={label}>{label}</option>)}</select></Field> :
            <Field label="提交学生"><select className="select" value={studentId} onChange={(event) => setStudentId(event.target.value)}>{[...new Map(rows.map((row) => [row.studentId, row.studentName]))].map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></Field>}
        </div>
        {dialog === 'assignment' && <LibrarySelect value={library} onChange={setLibrary} />}
        <div className="pill-tabs"><button className={mode === 'file' ? 'active' : ''} disabled={reading} onClick={() => { setMode('file'); setError(''); setContent(''); }}>上传文件</button><button className={mode === 'text' ? 'active' : ''} disabled={reading} onClick={() => { setMode('text'); setError(''); setContent(''); }}>粘贴文本</button></div>
        {mode === 'file' ? <FileDropzone accept={detectionFormats} maxSize={50 * 1024 * 1024} label="拖入文档或点击选择" hint="TXT、DOC、DOCX、文字型 PDF、ZIP、RAR · 单个文件不超过 50 MB" onFile={pick} progress={content ? 100 : undefined} error={error} /> :
          <Field label="正文" error={error}><textarea className="textarea" name="assignmentText" required placeholder="粘贴作业或比对文献的全文，至少 50 字" rows={10} value={content} maxLength={dialog === 'source' ? 50000 : 10000} onChange={(event) => setContent(event.target.value)} /></Field>}
        {reading ? <Progress value={35} label="读取正文中" /> : <div className="caption">{mode === 'file' && fileName ? `${fileName} · ` : ''}{content.length} 字</div>}
      </div>
    </Modal>
    <Modal open={dialog === 'compare' && !!comparison} title="两份作业比对" onClose={() => setDialog(null)} wide>
      {comparison && <div className="stack"><b>{comparison.left.title} ↔ {comparison.right.title} · 相似度 {comparison.overallRate.toFixed(1)}%</b>
        <div className="grid grid-2"><HighlightedAssignment assignment={comparison.left} hits={comparison.hits} /><article style={{ whiteSpace: 'pre-wrap' }}>{comparison.right.content}</article></div>
        <SourceList hits={comparison.hits} />
      </div>}
    </Modal>
  </div>;
}

export function DedupReportPage() {
  const cid = useCid();
  const { aid = '' } = useParams();
  const [library, setLibrary] = useState('ALL');
  const [density, setDensity] = useState<Density>('all');
  const [category, setCategory] = useState('');
  const [exporting, setExporting] = useState(false);
  const q = useQuery({ queryKey: ['dedup', cid, aid, library], queryFn: () => api.dedup.get(cid, aid, library) });
  const { push } = useToast();
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={'/c/' + cid + '/assessment/dedup'}>返回查重列表</Link>} />;
  const { assignment, report }: ReportEntry = q.data;
  const filtered = report.hits.filter((hit) => (!category || category === hit.sourceType) && (density === 'all' || density === densityOf(hit)));
  async function exportPdf(full: boolean) {
    setExporting(true);
    try { downloadBlob(await reportPdf({ assignment, report }, full), `${safeName(assignment.title)}-${full ? '全文' : '简洁'}报告.pdf`); }
    catch { push('error', 'PDF 无法生成，请重试'); }
    finally { setExporting(false); }
  }
  return <div>
    <PageHeader title={assignment.title} sub={`${assignment.studentName} · ${LIB_LABEL[report.library]} · 报告第 ${report.version} 版`} actions={<>
      <button className="btn" onClick={() => downloadBlob(new Blob([reportHtml({ assignment, report })], { type: 'text/html;charset=utf-8' }), `${safeName(assignment.title)}-查重报告.html`)}>下载 HTML</button>
      <button className="btn" disabled={exporting} onClick={() => exportPdf(false)}>简洁 PDF</button><button className="btn" disabled={exporting} onClick={() => exportPdf(true)}>全文 PDF</button>
      <Link className="btn" to={`/c/${cid}/assessment/dedup`}>返回列表</Link>
    </>} />
    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="总体相似度" value={report.overallRate.toFixed(1)} unit="%" accent />
      <StatCard label="正文" value={report.characterCount ?? assignment.content.length} unit="字" />
      <StatCard label="相似段" value={report.hits.length} unit="处" />
      <StatCard label="检测用时" value={report.elapsedMs == null ? '—' : report.elapsedMs} unit={report.elapsedMs == null ? undefined : '毫秒'} />
    </div>
    <div className="stack">
      <Card title="比对范围"><div className="row" style={{ alignItems: 'end', flexWrap: 'wrap' }}>
        <LibrarySelect value={library} onChange={setLibrary} />
        <button className="btn btn-primary" disabled={busy} onClick={async () => { const result = await run(() => api.dedup.recheck(cid, assignment.id, library), '已生成新报告'); if (result) q.refetch(); }}>按所选库检测</button>
        {report.library !== library && <span className="caption">当前显示最近报告。检测后将显示{LIB_LABEL[library]}的结果。</span>}
      </div></Card>
      <Card title="正文与相似来源" actions={<div className="btn-row">
        {([['all', '全部'], ['highest', '最密集'], ['high', '密集'], ['low', '非密集']] as const).map(([key, label]) => <button key={key} className={`btn btn-sm ${density === key ? 'btn-primary' : ''}`} onClick={() => setDensity(key)}>{label}</button>)}
      </div>}>
        <HighlightedAssignment assignment={assignment} hits={filtered} />
        <div className="divider" />
        <Field label="来源类别"><select className="select" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">全部类别</option>{SOURCE_TYPES.map((label) => <option key={label}>{label}</option>)}</select></Field>
        <SourceList hits={filtered} />
      </Card>
    </div>
  </div>;
}

function densityOf(hit: DedupHit): Density { return hit.similarity >= .9 ? 'highest' : hit.similarity >= .75 ? 'high' : 'low'; }

function SourceList({ hits }: { hits: DedupHit[] }) {
  return hits.length ? <div className="stack" style={{ marginTop: 12 }}>{hits.map((hit) => <details key={hit.id}>
    <summary>{hit.sourceType} · {hit.sourceTitle} · {(hit.similarity * 100).toFixed(0)}%</summary>
    <p>{hit.sentence}</p><blockquote>{hit.sourceSnippet}</blockquote>
  </details>)}</div> : <p className="muted">此范围内没有相似来源。</p>;
}

function HighlightedAssignment({ assignment, hits }: { assignment: Assignment; hits: DedupHit[] }) {
  const paragraphs = buildDedupParagraphs(assignment.content, hits);
  return <article style={{ lineHeight: 1.9, overflowWrap: 'anywhere' }}>{paragraphs.map((paragraph, index) => <p key={index}>{paragraph.tokens.map((token, position) => token.hit
    ? <mark key={position} title={token.hit.label} style={{ backgroundColor: token.hit.rate >= .9 ? '#FFE0DC' : token.hit.rate >= .75 ? '#FFF0D0' : '#E5F0FF', color: '#202A39' }}>{token.text}</mark>
    : <span key={position}>{token.text}</span>)}</p>)}</article>;
}

function reportHtml({ assignment, report }: ReportEntry) {
  const paragraphs = buildDedupParagraphs(assignment.content, report.hits);
  const body = paragraphs.map((paragraph) => '<p>' + paragraph.tokens.map((part) => part.hit ? `<mark>${escapeHtml(part.text)}</mark>` : escapeHtml(part.text)).join('') + '</p>').join('');
  const hits = report.hits.map((hit) => `<tr><td>${escapeHtml(hit.sentence)}</td><td>${escapeHtml(hit.sourceType)} · ${escapeHtml(hit.sourceTitle)}</td><td>${escapeHtml(hit.sourceSnippet)}</td><td>${(hit.similarity * 100).toFixed(0)}%</td></tr>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(assignment.title)} · 查重报告</title><style>body{font:15px/1.7 "Microsoft YaHei",sans-serif;color:#1F2937;max-width:1060px;margin:32px auto;padding:0 20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #D9D9D9;padding:8px}th{background:#F5F7FA}mark{background:#FFE4AF}.stamp{display:inline-block;border:2px solid #AA261E;border-radius:12px;padding:12px 20px;color:#AA261E;font-weight:bold}</style></head><body>
    <h1>${escapeHtml(assignment.title)} · 查重报告</h1>
    <p>学生 ${escapeHtml(assignment.studentName)} · ${LIB_LABEL[report.library]} · 总体相似度 ${report.overallRate.toFixed(1)}%</p>
    <h2>全文</h2>${body}
    <h2>相似来源</h2><table><thead><tr><th>相似段</th><th>来源</th><th>引用片段</th><th>相似度</th></tr></thead><tbody>${hits || '<tr><td colspan="4">未发现相似内容</td></tr>'}</tbody></table>
    <p class="stamp">智慧课程平台 · 检测专用章</p><p>编号 ${escapeHtml(report.id)} · ${escapeHtml(fmtDate(report.createdAt))}</p>
    </body></html>`;
}

async function reportPdf({ assignment, report }: ReportEntry, full: boolean) {
  const pages = [{ pageNo: 1, title: `${assignment.title} · 查重报告`, paragraphs: [
    `学生 ${assignment.studentName}`, `比对库 ${LIB_LABEL[report.library]}`, `总体相似度 ${report.overallRate.toFixed(1)}%`,
    `相似段 ${report.hits.length} 处 · 正文 ${assignment.content.length} 字`, `报告编号 ${report.id}`, `检测时间 ${fmtDate(report.createdAt)}`
  ] }];
  const paginate = (title: string, lines: string[]) => {
    const blocks = lines.flatMap((line) => line.match(/[\s\S]{1,125}/g) ?? []);
    for (let i = 0; i < blocks.length; i += 9) pages.push({ pageNo: pages.length + 1, title, paragraphs: blocks.slice(i, i + 9) });
  };
  paginate('相似段与来源', (full ? report.hits : report.hits.slice(0, 5)).map((hit) => `${hit.sourceType} · ${hit.sourceTitle} · ${(hit.similarity * 100).toFixed(0)}%\n${hit.sentence}${full ? `\n来源片段 ${hit.sourceSnippet}` : ''}`));
  if (full) paginate('作业全文', assignment.content.split('\n'));
  const document = await generatePdf(pages, '查重报告.pdf', '作业查重报告');
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.load(await document.blob.arrayBuffer());
  const canvas = window.document.createElement('canvas');
  canvas.width = 540; canvas.height = 165;
  const drawing = canvas.getContext('2d');
  if (!drawing) throw new Error('浏览器无法绘制检测章');
  drawing.strokeStyle = '#AA261E'; drawing.lineWidth = 6;
  drawing.strokeRect(8, 8, 524, 149);
  drawing.fillStyle = '#AA261E'; drawing.textAlign = 'center'; drawing.font = 'bold 43px sans-serif';
  drawing.fillText('检测专用章', 270, 78);
  drawing.font = '28px sans-serif'; drawing.fillText('智慧课程平台', 270, 125);
  const seal = await pdf.embedPng(canvas.toDataURL('image/png'));
  pdf.getPage(0).drawImage(seal, { x: 43, y: 440, width: 170, height: 52 });
  return new Blob([await pdf.save() as unknown as BlobPart], { type: 'application/pdf' });
}

function safeName(value: string) { return value.replace(/[\\/:*?"<>|]/g, '_').slice(0, 100); }
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] ?? char)); }
