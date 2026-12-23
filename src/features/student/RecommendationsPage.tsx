import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { Card, Field, Loading, Modal, PageHeader, StateView } from '@/components/ui';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { DOCUMENT_DELIVERY_METHODS, validDeliveryEmail } from '@/domain/documentDelivery';
import type { DocumentDeliveryMethod, DocumentDeliveryReceipt, RecommendedReading } from '@/domain/documentDelivery';
import { safeUrl } from '../research/literatureTools';

interface Recommendations {
  topic: { id: string; name: string; description: string } | null;
  points: { id: string; name: string }[];
  documents: RecommendedReading[];
  tasks: { id: string; name: string }[];
}
interface Recommendation {
  category: string;
  title: string;
  reason: string;
  to?: string;
  url?: string;
  source?: RecommendedReading;
}

export function RecommendationsPage() {
  const cid = useCid();
  const base = `/courses/${cid}/student`;
  const user = useSession((state) => state.user);
  const isStudent = user?.role === 'student';
  const [kpId, setKpId] = useState('');
  const [input, setInput] = useState('');
  const [question, setQuestion] = useState('');
  const [reading, setReading] = useState<RecommendedReading | null>(null);
  const [page, setPage] = useState(0);
  const [delivery, setDelivery] = useState<RecommendedReading | null>(null);
  const { run, busy } = useAsyncAction();
  const query = useQuery({ queryKey: ['recommendations', cid, kpId, user?.userId], queryFn: () =>
    request<Recommendations>('GET', `${base}/recommendations`, undefined, { query: { kpId } })
  });
  const receipts = useQuery({
    queryKey: ['document-delivery', cid, user?.userId], enabled: isStudent,
    queryFn: () => request<DocumentDeliveryReceipt[]>('GET', `${base}/document-requests`)
  });
  const latestReceipt = (id: string) => (receipts.data ?? []).slice().reverse().find((item) => item.literatureId === id);
  const result = query.data;
  if (query.isLoading) return <Loading />;
  if (!result?.topic) return <StateView kind={query.isError ? 'error' : 'empty'} title="暂无关联资源" />;
  const topic = result.topic;
  const handout = result.documents.find((item) => item.kind === 'handout');
  const paper = result.documents.find((item) => item.kind === 'paper');
  const journal = result.documents.find((item) => item.kind === 'journal');
  const resources: Recommendation[] = [
    { category: '课程', title: '刑事侦查学', reason: `在课程图谱中查看“${topic.name}”及其前置知识。`, to: `/c/${cid}/design/graph` },
    ...result.tasks.map((task) => ({ category: '课程资源', title: task.name, reason: `本任务点关联“${topic.name}”。`, to: `/c/${cid}/design/competency/taskpoints/${task.id}` })),
    { category: '思政资源', title: '依法勘验与权利保障', reason: '结合现场工作学习程序正义、证据保管与个人信息保护。', url: 'https://flk.npc.gov.cn/' },
    { category: '题目', title: '课程学习测验', reason: `完成课程任务中的测验，巩固“${topic.name}”相关内容。`, to: `/c/${cid}/student/tasks` },
    ...(paper ? [{ category: '论文', title: paper.title, reason: '用于比较不同情境下的取证和证据评价。', source: paper }] : []),
    ...(journal ? [{ category: '期刊', title: journal.title, reason: '阅读课程团队预设的期刊导读并练习核查文献出处。', source: journal }] : []),
    ...(handout ? [{ category: '图书', title: handout.title, reason: `结合讲义中的现场处置和证据审查案例复习“${topic.name}”。`, source: handout }] : []),
    { category: '互联网资源', title: '国家法律法规数据库', reason: '检索现行刑事诉讼法与相关规范。', url: 'https://flk.npc.gov.cn/' }
  ];
  const terms = question.toLowerCase().match(/[\u4e00-\u9fa5]{2}|[a-z]{3,}/g) ?? [];
  const matches = question ? result.documents.map((item) => {
    const pages = item.pages.map((content, index) => {
      const text = `${content.title} ${content.paragraphs.join(' ')}`.toLowerCase();
      return { index, score: terms.filter((term) => text.includes(term)).length, title: content.title };
    }).sort((a, b) => b.score - a.score);
    return { item, best: pages[0] };
  }).filter((entry) => entry.best?.score > 0).sort((a, b) => b.best.score - a.best.score) : [];
  const sourceUrl = safeUrl(reading?.sourceUrl);

  return <>
    <PageHeader title="资源推荐" />
    <Card title="按知识点查找">
      <Field label="知识点"><select className="select" value={topic.id} onChange={(event) => setKpId(event.target.value)}>
        {result.points.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}
      </select></Field>
    </Card>
    <div className="grid grid-3" style={{ marginBlock: 16 }}>
      {resources.map((resource, index) => <Card key={`${resource.category}-${index}`} title={resource.title} meta={resource.category}>
        <div className="stack">
          <p>{resource.reason}</p>
          {(resource.to || resource.url || resource.source) && <div className="btn-row">
            {resource.to && <Link className="btn btn-sm" to={resource.to}>查看</Link>}
            {resource.url && <a className="btn btn-sm" href={resource.url} target="_blank" rel="noreferrer">访问资源</a>}
            {resource.source && <button className="btn btn-sm" onClick={() => { setReading(resource.source!); setPage(0); }}>查看原文</button>}
            {isStudent && resource.source && <button className="btn btn-sm" onClick={() => setDelivery(resource.source!)}>文献传递</button>}
          </div>}
          {resource.source && latestReceipt(resource.source.id) && <span className="tag green">文献传递 · 已受理</span>}
        </div>
      </Card>)}
    </div>
    <Card title="按问题检索文献">
      <form className="stack" onSubmit={(event) => { event.preventDefault(); setQuestion(input.trim()); }}>
        <Field label="学习问题"><input className="input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="例如：现场保护有哪些要点？" /></Field>
        <button className="btn btn-primary" type="submit" disabled={!input.trim()}>检索文献</button>
      </form>
      {question && <div className="stack" style={{ marginTop: 16 }}>{matches.length ? matches.map(({ item, best }) =>
        <div key={item.id} className="between">
          <span>{item.title} · {best.title}</span>
          <div className="btn-row"><button className="btn btn-sm" onClick={() => { setReading(item); setPage(best.index); }}>查看原文</button>
            {isStudent && <button className="btn btn-sm" onClick={() => setDelivery(item)}>文献传递</button>}</div>
        </div>
      ) : <StateView title="本课程文献中未找到相关段落" description="可换用知识点名称检索。" />}</div>}
    </Card>
    <Modal open={!!reading} title={reading?.title ?? ''} wide onClose={() => setReading(null)} footer={reading && <>
      <button className="btn" onClick={() => setReading(null)}>返回推荐</button>
      <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button>
      <span>{page + 1} / {reading.pages.length}</span>
      <button className="btn" disabled={page + 1 >= reading.pages.length} onClick={() => setPage(page + 1)}>下一页</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => {
        const name = reading.preview ? `${reading.title}（原文预览）` : reading.title;
        const pdf = await generatePdf(reading.pages, `${name}.pdf`, name);
        downloadBlob(pdf.blob, pdf.fileName);
      })}>{reading.preview ? '下载预览 PDF' : '下载 PDF'}</button>
    </>}>
      {reading && <article className="stack">
        <div className="between">
          <div className="row"><span className="tag blue">{reading.preview ? '原文预览' : '在线原文'}</span><span className="caption">来源 · {reading.source || '课程文献库'}</span>
            {sourceUrl && <a className="link-btn" href={sourceUrl} target="_blank" rel="noreferrer">访问来源</a>}</div>
          {isStudent && <button className="btn btn-sm" onClick={() => setDelivery(reading)}>文献传递</button>}
        </div>
        <h3>{reading.pages[page]?.title}</h3>
        {reading.pages[page]?.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </article>}
    </Modal>
    {delivery && <DeliveryDialog key={delivery.id} base={base} source={delivery} previous={latestReceipt(delivery.id)} onClose={() => setDelivery(null)} />}
  </>;
}

function DeliveryDialog({ base, source, previous, onClose }: { base: string; source: RecommendedReading; previous?: DocumentDeliveryReceipt; onClose: () => void }) {
  const [method, setMethod] = useState<DocumentDeliveryMethod>('email');
  const [email, setEmail] = useState('');
  const [receipt, setReceipt] = useState(previous);
  const { run, busy, error } = useAsyncAction();
  const valid = method === 'course' || validDeliveryEmail(email.trim());
  async function submit() {
    const result = await run(() => request<DocumentDeliveryReceipt>('POST', `${base}/document-requests`, { literatureId: source.id, method, email }));
    if (result) setReceipt(result);
  }
  return <Modal open title="文献传递申请" onClose={onClose} closeDisabled={busy} footer={<>
    <button className="btn" onClick={onClose} disabled={busy}>{receipt ? '完成' : '取消'}</button>
    {!receipt && <button className="btn btn-primary" onClick={submit} disabled={busy || !valid}>{busy ? '提交中…' : '提交申请'}</button>}
  </>}>
    <div className="stack">
      <b>{source.title}</b>
      {receipt ? <div className="notice success" role="status">
        <b>已受理</b><p>课程团队已收到申请，接收方式为{DOCUMENT_DELIVERY_METHODS[receipt.method]}。</p><div className="caption">{receipt.id} · {fmtDate(receipt.receivedAt)}</div>
      </div> : <>
        <Field label="接收方式"><select className="select" value={method} onChange={(event) => setMethod(event.target.value === 'course' ? 'course' : 'email')}>
          <option value="email">电子邮件</option><option value="course">课程通知</option>
        </select></Field>
        {method === 'email' && <Field label="接收邮箱" error={email && !valid ? '请输入有效的邮箱地址' : undefined}>
          <input className="input" type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>}
        {error && <div className="notice danger" role="alert">{error}</div>}
      </>}
    </div>
  </Modal>;
}
