import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, InfoNote, StatCard, DataTable, StatusTag, cx, useToast, Field, FileDropzone, Modal } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { buildDedupParagraphs } from './highlight';
import { parseDocx, readTextFile } from './parseDocx';
import { downloadBlob, exportFileName, generatePdf } from '@/lib/pdf';

const LIB_LABEL: Record<string, string> = { ALL: '全部库', BOOK: '图书库', NON_BOOK: '非图书库', LAW: '法律法规库', SELF: '自建库' };

export function DedupListPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['assignments', cid], queryFn: () => api.dedup.assignments(cid) });
  const libs = useQuery({ queryKey: ['dedup-libs', cid], queryFn: () => api.dedup.libraries(cid) });
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [open, setOpen] = useState(false); const [mode, setMode] = useState<'file' | 'text'>('file');
  const [studentId, setStudentId] = useState('STU-01'); const [title, setTitle] = useState('现场保护与访问作业'); const [content, setContent] = useState(''); const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  async function pick(file?: File) {
    if (!file) return;
    setError(''); setFileName(file.name); setTitle(file.name.replace(/\.[^.]+$/, ''));
    try {
      const text = /\.docx$/i.test(file.name) ? await parseDocx(file) : /\.txt$/i.test(file.name) ? await readTextFile(file) : (() => { throw new Error('仅支持 DOCX 或 TXT 文件，也可以直接粘贴文本'); })();
      setContent(text);
    } catch (e: any) { setError(e?.message ?? '文件解析失败'); }
  }
  async function detect() {
    setError('');
    if (content.trim().length < 30) { setError('检测内容至少 30 字，请检查文件或粘贴文本'); return; }
    const created: any = await run(() => api.dedup.createAssignment(cid, { content, title, studentId }), '作业已导入，正在检测');
    if (!created) return;
    const detected: any = await run(() => api.dedup.detect(cid, { assignmentId: created.assignment.id, library: 'ALL' }), '查重完成');
    if (detected) { setOpen(false); q.refetch(); push('success', `查重完成，总体相似度 ${detected.report.overallRate}%`); window.location.hash = `#/c/${cid}/assessment/dedup/${created.assignment.id}`; }
  }
  return <div>
    <PageHeader eyebrow="考核评价 · 作业智能查重" title="作业智能查重" sub="上传 DOCX/TXT 或粘贴文本，检测总体与分段相似度、命中句与来源，可下载 PDF 与 HTML 报告。" actions={<><button className="btn btn-primary" onClick={() => setOpen(true)}>上传或粘贴作业</button><span className="tag blue">5 库</span></>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="作业" value={q.data?.total ?? 0} unit="份" /><StatCard label="查重库" value={libs.data?.length ?? 5} unit="个" /><StatCard label="有命中" value={q.data?.items?.filter((a: any) => a.report?.overallRate > 0).length ?? 0} unit="份" /><StatCard label="无命中" value={q.data?.items?.filter((a: any) => (a.report?.overallRate ?? 0) === 0).length ?? 0} unit="份" note="显示 0.0%，不报错" /></div>
    <Card title="作业与查重结果" meta="点击进入报告；切库生成新报告版本，旧报告保留">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '作业编号', render: (r: any) => <Link className="mono" to={`/c/${cid}/assessment/dedup/${r.id}`}>{r.id}</Link> },
        { key: 'studentName', title: '学生' }, { key: 'title', title: '标题' },
        { key: 'overallRate', title: '总体相似度', kind: 'number', render: (r: any) => <b>{r.report?.overallRate?.toFixed(1) ?? '0.0'}%</b> },
        { key: 'library', title: '库', render: (r: any) => <span className="tag">{LIB_LABEL[r.report?.library ?? 'ALL']}</span> },
        { key: 'hits', title: '命中句', kind: 'number', render: (r: any) => r.report?.hits?.length ?? 0 },
        { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.report ? '已完成' : '未开始'} /> },
        { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/assessment/dedup/${r.id}`}>查看报告</Link> }
      ]} empty={<StateView kind="empty" title="暂无作业" description="上传 DOCX/TXT 或粘贴文本开始查重。" actions={<button className="btn btn-primary" onClick={() => setOpen(true)}>上传或粘贴作业</button>} />} />
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>总体相似度按命中相似度复算；按库重检生成新版本，不就地改写；无命中时显示 0.0% 空态。</InfoNote></div>
    <Modal open={open} title="上传或粘贴作业" onClose={() => setOpen(false)} wide footer={<><button className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy || content.trim().length < 30} onClick={detect}>{busy ? '检测中…' : '开始查重'}</button></>}>
      <div className="stack">
        <div className="grid grid-2"><Field label="提交学生"><select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="STU-01">陈雨</option><option value="STU-02">李明</option><option value="STU-31">萧然</option></select></Field><Field label="作业标题"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field></div>
        <div className="pill-tabs"><button className={mode === 'file' ? 'active' : ''} onClick={() => setMode('file')}>上传文件</button><button className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>粘贴文本</button></div>
        {mode === 'file' ? <FileDropzone accept=".docx,.txt" maxSize={20 * 1024 * 1024} label="拖拽 DOCX/TXT 到此处，或点击选择" hint="支持 DOCX/TXT，不超过 20MB" onFile={pick} progress={content ? 100 : undefined} error={error} /> : <Field label="作业正文" error={error}><textarea className="textarea" style={{ minHeight: 180 }} value={content} onChange={(e) => setContent(e.target.value)} placeholder="粘贴作业正文，至少 30 字" /></Field>}
        {mode === 'file' && content && <div className="notice success">{fileName} 已解析，共 {content.length} 字。可以开始查重。</div>}
        <InfoNote>自动检测全部五个库；报告生成后可切换单库重检。DOCX 仅提取文字，图片与批注不参与检测。</InfoNote>
      </div>
    </Modal>
  </div>;
}

export function DedupReportPage() {
  const cid = useCid(); const { aid = '' } = useParams(); const qc = useQueryClient();
  const { push } = useToast();
  const [lib, setLib] = useState('ALL');
  const q = useQuery({ queryKey: ['dedup', cid, aid, lib], queryFn: () => api.dedup.get(cid, aid, lib) });
  const { run, busy, error } = useAsyncAction();
  const [current, setCurrent] = useState<any>(null);
  useEffect(() => { setCurrent(null); }, [lib, aid]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = current ?? q.data; const report = d.report; const assignment = d.assignment;
  const mismatched = report.library !== lib;
  const paragraphs = buildDedupParagraphs(assignment.content, report.hits);
  function reportHtml() {
    const rows = report.hits.map((h: any) => `<tr><td>${escapeHtml(h.sentence)}</td><td>${h.sourceType}</td><td>${escapeHtml(h.sourceTitle)}</td><td>${(h.similarity * 100).toFixed(0)}%</td></tr>`).join('');
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(assignment.title)} · 查重报告</title><style>body{font-family:"Microsoft YaHei",sans-serif;font-size:14px;color:#1F2937;line-height:1.6;padding:32px}h1{font-size:24px}h2{font-size:18px;margin-top:24px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #E5E8EE;padding:8px;text-align:left}th{background:#F2F2F2}.mark{color:#C0392B;font-weight:600}.stamp{margin-top:24px;border:1px dashed #C0392B;padding:12px;color:#C0392B}</style></head><body>
      <h1>${escapeHtml(assignment.title)} · 查重报告</h1>
      <p>学生：${escapeHtml(assignment.studentName)} · 库：${LIB_LABEL[report.library] ?? report.library} · 总体相似度：<b>${report.overallRate.toFixed(1)}%</b> · 版本 v${report.version}</p>
      <p class="mark">AI 生成内容</p>
      <h2>分段相似度</h2><table><thead><tr><th>分段</th><th>相似度</th></tr></thead><tbody>${report.segmentRates.map((s: any) => `<tr><td>${escapeHtml(s.label)}</td><td>${s.rate}%</td></tr>`).join('')}</tbody></table>
      <h2>命中句与来源</h2><table><thead><tr><th>命中句</th><th>来源类型</th><th>来源标题</th><th>相似度</th></tr></thead><tbody>${rows || '<tr><td colspan="4">未发现相似内容</td></tr>'}</tbody></table>
      <div class="stamp">检测章位：${report.id}<br>检测时间：${escapeHtml(fmtDate(report.createdAt))}<br>检测人：教师<br>状态：检测完成</div>
      </body></html>`;
  }
  function exportHtml() {
    downloadBlob(new Blob([reportHtml()], { type: 'text/html;charset=utf-8' }), exportFileName('刑事侦查学', '查重报告', 'html'));
    push('success', 'HTML 报告已生成');
  }
  async function exportPdf() {
    try {
      const info = await api.dedup.exportReport(cid, report.id);
      const pages = [
        { pageNo: 1, title: `${info.assignment?.title ?? assignment.title} · 查重报告`, paragraphs: [`学生：${info.assignment?.studentName ?? assignment.studentName}`, `查重库：${LIB_LABEL[report.library] ?? report.library}`, `总体相似度：${report.overallRate.toFixed(1)}%`, `报告编号：${info.stamp.reportNo}`, `检测时间：${fmtDate(info.stamp.checkedAt)}`, 'AI 生成内容'] },
        { pageNo: 2, title: '命中句与来源', paragraphs: report.hits.length ? report.hits.map((h: any) => `${h.sentence}｜${h.sourceType}｜${h.sourceTitle}｜相似度 ${(h.similarity * 100).toFixed(0)}%`) : ['未发现相似内容，总体相似度 0.0%。'] }
      ];
      const doc = await generatePdf(pages, info.fileName.endsWith('.pdf') ? info.fileName : `${info.fileName}.pdf`, '查重报告');
      downloadBlob(doc.blob, doc.fileName);
      push('success', 'PDF 报告已生成');
    } catch (e: any) { push('error', e?.message ?? 'PDF 生成失败，请重试或使用打印'); }
  }
  return <div>
    <PageHeader eyebrow="作业查重 · 报告" title={assignment.title} id={assignment.id} sub={`${assignment.studentName} · ${LIB_LABEL[report.library] ?? report.library} · 总体 ${report.overallRate.toFixed(1)}% · 版本 v${report.version}`} actions={<><button className="btn" onClick={exportHtml}>下载 HTML</button><button className="btn" onClick={exportPdf}>下载 PDF</button><Link className="btn" to={`/c/${cid}/assessment/dedup`}>返回列表</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {mismatched && <div className="notice warn" style={{ marginBottom: 12 }}>当前选择 {LIB_LABEL[lib] ?? lib}；该库尚无报告，先展示最近版本 {LIB_LABEL[report.library] ?? report.library}。点击“按所选库重检”生成新报告。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="总体与分段相似度" meta="总体 = 命中相似度复算；分段可核">
          <div className="grid grid-3" style={{ marginBottom: 10 }}><StatCard label="总体相似度" value={report.overallRate.toFixed(1)} unit="%" accent /><StatCard label="命中句" value={report.hits.length} unit="句" /><StatCard label="查重库" value={LIB_LABEL[report.library] ?? report.library} /></div>
          {report.segmentRates.map((s: any) => <div key={s.label} className="meter-row" style={{ marginBottom: 6 }}><span>{s.label}</span><div className="bar"><span style={{ width: `${s.rate}%` }} /></div><span className="mono">{s.rate}%</span></div>)}
        </Card>
        <Card title="逐句比对与来源" meta="命中句高亮；来源类型 + 标题 + 原文片段">
          <article style={{ fontSize: 14, lineHeight: 1.95 }}>{paragraphs.map((p, i) => <p key={i} style={{ margin: '0 0 10px' }}>{p.tokens.map((t, j) => t.hit
            ? <mark key={j} data-hit-id={t.hit.id} data-rate={t.hit.rate} title={`命中 ${t.hit.id} · ${t.hit.label}`} style={{ background: '#FFF3D6', borderBottom: '2px solid #C9A227', borderRadius: 3, padding: '0 2px', color: 'inherit' }}>{t.text}<span className="tag orange" style={{ marginLeft: 6 }}>{t.hit.label}</span></mark>
            : <span key={j}>{t.text}</span>)}</p>)}</article>
          {report.hits.length === 0 ? <StateView kind="empty" title="未发现重复片段" description="总体相似度 0.0%，无来源。" /> : <div className="stack" style={{ marginTop: 10 }}>{report.hits.map((h: any) => <div key={h.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10 }}><div className="between"><b style={{ fontSize: 13 }}>{h.sentence}</b><span className="tag blue">{h.sourceType}</span></div><div className="caption" style={{ marginTop: 4 }}>来源：{h.sourceTitle} · 相似度 {(h.similarity * 100).toFixed(0)}%</div><div className="notice" style={{ marginTop: 6 }}>{h.sourceSnippet}</div></div>)}</div>}
        </Card>
      </div>
      <div className="stack">
        <Card title="切库重检" meta="按所选库过滤索引重算；生成新报告版本">
          <div className="stack" style={{ gap: 6 }}>{d.libraries.map((l: any) => <button key={l.key} className={cx('hotspot-item', lib === l.key && 'active')} onClick={() => setLib(l.key)}><div className="between"><b>{LIB_LABEL[l.key] ?? l.name}</b></div><div className="caption">{l.note}</div></button>)}</div>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const r = await run(() => api.dedup.recheck(cid, assignment.id, lib), '已按库重检，生成新报告版本'); if (r) { const next = { ...d, report: r.report }; setCurrent(next); qc.setQueryData(['dedup', cid, assignment.id, lib], next); } }}>{busy ? '重检中…' : `按${LIB_LABEL[lib] ?? lib}重检`}</button>
          <div className="caption" style={{ marginTop: 8 }}>旧报告保留；重复提交幂等。</div>
        </Card>
        <Card title="来源分布"><div className="rp-stat"><span>图书</span><b>{report.hits.filter((h: any) => h.sourceType === '图书').length}</b></div><div className="rp-stat"><span>期刊/报纸/网络</span><b>{report.hits.filter((h: any) => h.sourceType === '期刊').length}</b></div><div className="rp-stat"><span>法律法规</span><b>{report.hits.filter((h: any) => h.sourceType === '法律法规').length}</b></div><div className="rp-stat"><span>自建库</span><b>{report.hits.filter((h: any) => h.sourceType === '自建库').length}</b></div></Card>
        <Card title="版本与标识"><div className="rp-stat"><span>当前版本</span><b>v{report.version}</b></div><div className="rp-stat"><span>生成时间</span><b>{fmtDate(report.createdAt)}</b></div><div className="caption">导出件带“AI 生成内容”标识与检测章位。</div></Card>
      </div>
    </div>
  </div>;
}

function escapeHtml(s: string) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)); }
