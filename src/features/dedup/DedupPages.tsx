import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Progress, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { buildDedupParagraphs } from './highlight';

export function DedupListPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['assignments', cid], queryFn: () => api.dedup.assignments(cid) });
  const libs = useQuery({ queryKey: ['dedup-libs', cid], queryFn: () => api.dedup.libraries(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="考核评价 · ● 演示项 12" title="作业智能查重" sub="3 份作业 · 5 库切换 · 总体/分段相似度 · 逐句高亮 + 来源类型/原文片段；无命中 0.0%。" actions={<><DemoBadge type="演示查重库" /><span className="tag blue">5 库</span></>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="作业" value={q.data?.total ?? 3} unit="份" /><StatCard label="查重库" value={libs.data?.length ?? 5} unit="个" note="ALL/BOOK/NON_BOOK/LAW/SELF" /><StatCard label="有命中" value={q.data?.items?.filter((a: any) => a.report?.overallRate > 0).length ?? 2} unit="份" /><StatCard label="无命中" value={q.data?.items?.filter((a: any) => (a.report?.overallRate ?? 0) === 0).length ?? 1} unit="份" note="显示 0.0%，不报错" /></div>
    <Card title="作业与查重结果" meta="点击进入报告；切库生成新报告版本，旧报告保留">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '作业 ID', render: (r: any) => <Link className="mono" to={`/c/${cid}/assessment/dedup/${r.id}`}>{r.id}</Link> },
        { key: 'studentName', title: '学生' }, { key: 'title', title: '标题' },
        { key: 'overallRate', title: '总体相似度', align: 'right', render: (r: any) => <b>{r.report?.overallRate?.toFixed(1) ?? '0.0'}%</b> },
        { key: 'library', title: '库', render: (r: any) => <span className="tag">{r.report?.library ?? 'ALL'}</span> },
        { key: 'hits', title: '命中句', align: 'right', render: (r: any) => r.report?.hits?.length ?? 0 },
        { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.report ? '已完成' : '待检测'} /> },
        { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/assessment/dedup/${r.id}`}>查看报告</Link> }
      ]} />
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>总体相似度按命中相似度复算；按库重检生成新版本，不就地改写；库不可用时标注降级。</InfoNote></div>
  </div>;
}

export function DedupReportPage() {
  const cid = useCid(); const { aid = '' } = useParams(); const qc = useQueryClient();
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
  return <div>
    <PageHeader eyebrow="作业查重 · 报告" title={assignment.title} id={assignment.id} sub={`${assignment.studentName} · ${report.library} 库 · 总体 ${report.overallRate.toFixed(1)}% · 版本 v${report.version}`} actions={<><DemoBadge type="演示查重" /><Link className="btn" to={`/c/${cid}/assessment/dedup`}>返回列表</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {mismatched && <div className="notice warn" style={{ marginBottom: 12 }}>当前选择 {lib} 库；该库尚无报告，先展示最近版本 {report.library}。点击“按所选库重检”生成 {lib} 库报告。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="总体与分段相似度" meta="总体=命中相似度复算 / 分段可核">
          <div className="grid grid-3" style={{ marginBottom: 10 }}><StatCard label="总体相似度" value={report.overallRate.toFixed(1)} unit="%" accent /><StatCard label="命中句" value={report.hits.length} unit="句" /><StatCard label="库" value={report.library} /></div>
          {report.segmentRates.map((s: any) => <div key={s.label} className="meter-row" style={{ marginBottom: 6 }}><span>{s.label}</span><div className="bar"><span style={{ width: `${s.rate}%` }} /></div><span className="mono">{s.rate}%</span></div>)}
        </Card>
        <Card title="逐句比对与来源" meta="命中句高亮；来源类型 + 标题 + 原文片段；无命中显示空列表">
          <article style={{ fontSize: 14, lineHeight: 1.95 }}>{paragraphs.map((p, i) => <p key={i} style={{ margin: '0 0 10px' }}>{p.tokens.map((t, j) => t.hit
            ? <mark key={j} data-hit-id={t.hit.id} data-rate={t.hit.rate} title={`命中 ${t.hit.id} · ${t.hit.label}`} style={{ background: '#FFF3D6', borderBottom: '2px solid #C9A227', borderRadius: 3, padding: '0 2px', color: 'inherit' }}>{t.text}<span className="tag orange" style={{ marginLeft: 6 }}>{t.hit.label}</span></mark>
            : <span key={j}>{t.text}</span>)}</p>)}</article>
          {report.hits.length === 0 ? <StateView kind="empty" title="未发现重复片段" description="总体相似度 0.0%，无来源；不报错。" /> : <div className="stack" style={{ marginTop: 10 }}>{report.hits.map((h: any) => <div key={h.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 10 }}><div className="between"><b style={{ fontSize: 12.5 }}>{h.sentence}</b><span className="tag blue">{h.sourceType}</span></div><div className="caption" style={{ marginTop: 4 }}>来源：{h.sourceTitle} · 相似度 {(h.similarity * 100).toFixed(0)}%</div><div className="notice" style={{ marginTop: 6 }}>{h.sourceSnippet}</div></div>)}</div>}
        </Card>
      </div>
      <div className="stack">
        <Card title="切库重检" meta="按所选库过滤索引重算；生成新报告版本">
          <div className="stack" style={{ gap: 6 }}>{d.libraries.map((l: any) => <button key={l.key} className={cx('hotspot-item', lib === l.key && 'active')} onClick={() => setLib(l.key)}><div className="between"><b>{l.name}</b><span className="mono caption">{l.key}</span></div><div className="caption">{l.note}</div></button>)}</div>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const r = await run(() => api.dedup.recheck(cid, assignment.id, lib), '已按库重检，生成新报告版本'); if (r) { const next = { ...d, report: r.report }; setCurrent(next); qc.setQueryData(['dedup', cid, assignment.id, lib], next); } }}>{busy ? '重检中…' : `按 ${lib} 库重检`}</button>
          <div className="caption" style={{ marginTop: 8 }}>旧报告保留；重复提交幂等；库不可用显示降级。</div>
        </Card>
        <Card title="来源分布"><div className="rp-stat"><span>图书</span><b>{report.hits.filter((h: any) => h.sourceType === '图书').length}</b></div><div className="rp-stat"><span>期刊/报纸/网络</span><b>{report.hits.filter((h: any) => h.sourceType === '期刊').length}</b></div><div className="rp-stat"><span>法律法规</span><b>{report.hits.filter((h: any) => h.sourceType === '法律法规').length}</b></div><div className="rp-stat"><span>自建库</span><b>{report.hits.filter((h: any) => h.sourceType === '自建库').length}</b></div></Card>
        <Card title="版本"><div className="rp-stat"><span>当前版本</span><b>v{report.version}</b></div><div className="rp-stat"><span>生成时间</span><b>{fmtDate(report.createdAt)}</b></div><div className="caption">按库重检不就地改写；旧报告可追溯。</div></Card>
      </div>
    </div>
  </div>;
}
