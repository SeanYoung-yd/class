import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import JSZip from 'jszip';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { request } from '@/api/client';
import { PageHeader, Card, Loading, StateView, StatCard, DataTable, Field, FileDropzone, Modal, Progress, useToast } from '@/components/ui';
import type { Assignment, DedupHit, DedupReport } from '@/types/domain';
import { downloadBlob } from '@/lib/pdf';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { DedupSources, DedupText } from './DedupText';
import { PairComparison } from './PairComparison';
import { detectionCharacterCount, LIB_LABEL, MAX_DETECTION_CHARACTERS, MAX_SOURCE_CHARACTERS, MIN_DETECTION_CHARACTERS, SEAL_LABEL, SEAL_OWNER, type DedupDocumentKey, type ReportEntry } from './model';
import { detectionFormats, readDetectionFile } from './parseDocx';
import { reportHtml, reportPdf, safeName } from './reports';
import './dedup.css';

const SOURCE_TYPES = ['图书', '报纸', '期刊', '网络文档', '法律法规', '自建库'];
type AssignmentRow = Assignment & { report: DedupReport | null };
type FormMode = 'assignment' | 'source';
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
  const [fileContent, setFileContent] = useState('');
  const [pastedContent, setPastedContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const content = mode === 'file' ? fileContent : pastedContent;
  const maxLength = dialog === 'source' ? MAX_SOURCE_CHARACTERS : MAX_DETECTION_CHARACTERS;
  const characters = detectionCharacterCount(content);
  const invalidLength = characters < MIN_DETECTION_CHARACTERS || characters > maxLength;
  const lengthHelp = `要求 ${MIN_DETECTION_CHARACTERS}–${maxLength} 字`;
  const lengthError = characters > maxLength
    ? `已超过上限 ${characters - maxLength} 字`
    : characters < MIN_DETECTION_CHARACTERS ? `还需 ${MIN_DETECTION_CHARACTERS - characters} 字` : '';
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const rows: AssignmentRow[] = q.data?.items ?? [];
  const checked = rows.filter((row) => selected.includes(row.id) && row.report);
  function open(next: FormMode) {
    setDialog(next);
    setMode('file');
    setError('');
    setFileContent('');
    setPastedContent('');
    setTitle('');
    setFileName('');
  }
  async function pick(file: File) {
    setError('');
    setFileContent('');
    setFileName(file.name);
    setTitle(file.name.replace(/\.[^.]+$/, ''));
    setReading(true);
    try { setFileContent(await readDetectionFile(file, maxLength)); }
    catch (e) { setError(e instanceof Error ? e.message : '文件无法读取'); }
    finally { setReading(false); }
  }
  async function detect() {
    if (invalidLength) return;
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
  return <div>
    <PageHeader title="作业查重" sub="上传作业，按所选全文库比对并生成查重报告。" actions={<><button className="btn" onClick={() => open('source')}>导入比对全文</button><button className="btn btn-primary" onClick={() => open('assignment')}>上传或粘贴作业</button></>} />
    <Card title="作业与查重结果" meta={`${q.data?.total ?? 0} 份作业`} actions={<div className="btn-row">
      <button className="btn btn-sm" onClick={() => setComparisonOpen(true)}>两两文献比对</button>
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
    <Modal open={dialog === 'assignment' || dialog === 'source'} title={dialog === 'source' ? '导入比对全文' : '上传或粘贴作业'} onClose={() => setDialog(null)} closeDisabled={busy || reading} wide footer={<>
      <button className="btn" disabled={busy || reading} onClick={() => setDialog(null)}>取消</button>
      <button className="btn btn-primary" disabled={busy || reading || invalidLength} onClick={detect}>{busy ? '处理中…' : dialog === 'source' ? '保存至全文库' : '开始查重'}</button>
    </>}>
      <div className="stack">
        <div className="grid grid-2"><Field label="标题"><input className="input" name="assignmentTitle" required placeholder="输入标题，如 现场保护课程作业" value={title} onChange={(event) => { setTitle(event.target.value); setError(''); }} /></Field>
          {dialog === 'source' ? <Field label="来源类别"><select className="select" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>{SOURCE_TYPES.map((label) => <option key={label}>{label}</option>)}</select></Field> :
            <Field label="提交学生"><select className="select" value={studentId} onChange={(event) => setStudentId(event.target.value)}>{[...new Map(rows.map((row) => [row.studentId, row.studentName]))].map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></Field>}
        </div>
        {dialog === 'assignment' && <LibrarySelect value={library} onChange={setLibrary} />}
        <div className="tabs" role="tablist" aria-label="正文输入方式">
          <button className={mode === 'file' ? 'tab active' : 'tab'} role="tab" aria-selected={mode === 'file'} disabled={busy || reading} onClick={() => { setMode('file'); setError(''); }}>上传文件</button>
          <button className={mode === 'text' ? 'tab active' : 'tab'} role="tab" aria-selected={mode === 'text'} disabled={busy || reading} onClick={() => { setMode('text'); setError(''); }}>文本粘贴</button>
        </div>
        <div role="tabpanel" aria-label={mode === 'file' ? '上传文件' : '文本粘贴'}>
          {mode === 'file' ? <FileDropzone accept={detectionFormats} maxSize={50 * 1024 * 1024} label="拖入文档或点击选择" hint="TXT、DOC、DOCX、文字型 PDF、ZIP、RAR · 单个文件不超过 50 MB" onFile={pick} disabled={busy || reading} progress={content ? 100 : undefined} error={content ? lengthError || undefined : undefined} /> :
            <Field label="正文" error={content && lengthError ? lengthError : undefined}><textarea className="textarea" name="assignmentText" required placeholder="粘贴作业或比对文献的全文" rows={10} disabled={busy} value={content} onChange={(event) => { setPastedContent(event.target.value); setError(''); }} /></Field>}
          {reading ? <Progress value={35} label="读取正文中" /> : <div className="caption dedup-character-count" aria-live="polite">
            {mode === 'file' && fileName ? `${fileName} · ` : ''}{characters} 字 · {lengthHelp}
          </div>}
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
    {comparisonOpen && <PairComparison cid={cid} initialSelection={selected.length <= 2 ? selected.map((id): DedupDocumentKey => `assignment:${id}`) : []} onClose={() => setComparisonOpen(false)} />}
  </div>;
}

export function DedupReportPage() {
  const cid = useCid();
  const { aid = '' } = useParams();
  const [library, setLibrary] = useState('ALL');
  const [density, setDensity] = useState<Density>('all');
  const [category, setCategory] = useState('');
  const [exporting, setExporting] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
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
      <button className="btn" onClick={() => setComparisonOpen(true)}>两两文献比对</button>
      <button className="btn" onClick={() => downloadBlob(new Blob([reportHtml({ assignment, report })], { type: 'text/html;charset=utf-8' }), `${safeName(assignment.title)}-查重报告.html`)}>下载 HTML</button>
      <button className="btn" disabled={exporting} onClick={() => exportPdf(false)}>简洁 PDF</button><button className="btn" disabled={exporting} onClick={() => exportPdf(true)}>全文 PDF</button>
      <Link className="btn" to={`/c/${cid}/assessment/dedup`}>返回列表</Link>
    </>} />
    <Card>
      <div className="dedup-report-heading">
        <div><h2>作业查重报告</h2><div className="caption">编号 {report.id} · 检测时间 {fmtDate(report.createdAt)}</div></div>
        <span className="dedup-seal"><strong>{SEAL_LABEL}</strong><small>{SEAL_OWNER}</small></span>
      </div>
      <div className="grid grid-4">
        <StatCard label="总体相似度" value={report.overallRate.toFixed(1)} unit="%" accent />
        <StatCard label="正文" value={report.characterCount ?? detectionCharacterCount(assignment.content)} unit="字" />
        <StatCard label="相似段" value={report.hits.length} unit="处" />
        <StatCard label="检测用时" value={report.elapsedMs == null ? '—' : report.elapsedMs} unit={report.elapsedMs == null ? undefined : '毫秒'} />
      </div>
    </Card>
    <div className="stack dedup-report-body">
      <Card title="比对范围"><div className="row" style={{ alignItems: 'end', flexWrap: 'wrap' }}>
        <LibrarySelect value={library} onChange={setLibrary} />
        <button className="btn btn-primary" disabled={busy} onClick={async () => { const result = await run(() => api.dedup.recheck(cid, assignment.id, library), '已生成新报告'); if (result) q.refetch(); }}>按所选库检测</button>
        {report.library !== library && <span className="caption">当前显示最近报告。检测后将显示{LIB_LABEL[library]}的结果。</span>}
      </div></Card>
      <Card title="正文与相似来源" actions={<div className="btn-row">
        {([['all', '全部'], ['highest', '最密集'], ['high', '密集'], ['low', '非密集']] as const).map(([key, label]) => <button key={key} className={`btn btn-sm ${density === key ? 'btn-primary' : ''}`} onClick={() => setDensity(key)}>{label}</button>)}
      </div>}>
        <DedupText content={assignment.content} hits={filtered} />
        <div className="divider" />
        <Field label="来源类别"><select className="select" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">全部类别</option>{SOURCE_TYPES.map((label) => <option key={label}>{label}</option>)}</select></Field>
        <DedupSources hits={filtered} />
      </Card>
    </div>
    {comparisonOpen && <PairComparison key={aid} cid={cid} initialSelection={[`assignment:${assignment.id}`]} onClose={() => setComparisonOpen(false)} />}
  </div>;
}

function densityOf(hit: DedupHit): Density { return hit.similarity >= .9 ? 'highest' : hit.similarity >= .75 ? 'high' : 'low'; }
