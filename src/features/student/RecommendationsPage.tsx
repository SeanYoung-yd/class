import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request } from '@/api/client';
import { Card, Field, Loading, Modal, PageHeader, StateView } from '@/components/ui';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { useAsyncAction, useCid } from '../common';
import type { LiteraturePage } from '@/types/domain';

interface Reading {
  id: string;
  title: string;
  pages: LiteraturePage[];
  kind: 'handout' | 'paper';
}
interface Recommendations {
  topic: { id: string; name: string; description: string } | null;
  points: { id: string; name: string }[];
  documents: Reading[];
  tasks: { id: string; name: string }[];
}
interface Recommendation {
  category: string;
  title: string;
  reason: string;
  to?: string;
  url?: string;
  source?: Reading;
  deliverable?: boolean;
}

export function RecommendationsPage() {
  const cid = useCid();
  const base = `/courses/${cid}/student`;
  const [kpId, setKpId] = useState('');
  const [input, setInput] = useState('');
  const [question, setQuestion] = useState('');
  const [reading, setReading] = useState<Reading | null>(null);
  const [page, setPage] = useState(0);
  const { run, busy } = useAsyncAction();
  const query = useQuery({ queryKey: ['recommendations', cid, kpId], queryFn: () =>
    request<Recommendations>('GET', `${base}/recommendations`, undefined, { query: { kpId } })
  });
  const result = query.data;
  if (query.isLoading) return <Loading />;
  if (!result?.topic) return <StateView kind={query.isError ? 'error' : 'empty'} title="暂无关联资源" />;
  const topic = result.topic;
  const handout = result.documents.find((item) => item.kind === 'handout');
  const paper = result.documents.find((item) => item.kind === 'paper');
  const resources: Recommendation[] = [
    { category: '课程', title: '刑事侦查学', reason: `在课程图谱中查看“${topic.name}”及其前置知识。`, to: `/c/${cid}/design/graph` },
    ...result.tasks.map((task) => ({ category: '课程资源', title: task.name, reason: `本任务点关联“${topic.name}”。`, to: `/c/${cid}/design/competency/taskpoints/${task.id}` })),
    { category: '思政资源', title: '依法勘验与权利保障', reason: '结合现场工作学习程序正义、证据保管与个人信息保护。', url: 'https://flk.npc.gov.cn/' },
    { category: '题目', title: '课程学习测验', reason: `完成课程任务中的测验，巩固“${topic.name}”相关内容。`, to: `/c/${cid}/student/tasks` },
    ...(paper ? [{ category: '论文', title: paper.title, reason: '用于比较不同情境下的取证和证据评价。', source: paper }] : []),
    { category: '期刊', title: '《中国刑事警察》', reason: '关注侦查实务、证据应用与执法规范研究。', deliverable: true },
    ...(handout ? [{ category: '图书', title: handout.title, reason: `结合讲义中的现场处置和证据审查案例复习“${topic.name}”。`, source: handout, deliverable: true }] : []),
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

  return <>
    <PageHeader title="资源推荐" actions={<Link className="btn" to={`/c/${cid}/overview`}>返回学习首页</Link>} />
    <Card title="按知识点查找">
      <Field label="知识点"><select className="select" value={topic.id} onChange={(event) => setKpId(event.target.value)}>
        {result.points.map((point) => <option key={point.id} value={point.id}>{point.name}</option>)}
      </select></Field>
    </Card>
    <div className="grid grid-3" style={{ marginBlock: 16 }}>
      {resources.map((resource, index) => <Card key={`${resource.category}-${index}`} title={resource.title} meta={resource.category}>
        <div className="stack">
          <p>{resource.reason}</p>
          <div className="btn-row">
            {resource.to && <Link className="btn btn-sm" to={resource.to}>查看</Link>}
            {resource.url && <a className="btn btn-sm" href={resource.url} target="_blank" rel="noreferrer">访问资源</a>}
            {resource.source && <button className="btn btn-sm" onClick={() => { setReading(resource.source!); setPage(0); }}>查看原文</button>}
            {resource.deliverable && <button className="btn btn-sm" disabled={busy} onClick={() =>
              run(() => request('POST', `${base}/document-requests`, { title: resource.title }), '申请已发送给任课教师')}>申请文献传递</button>}
          </div>
        </div>
      </Card>)}
    </div>
    <Card title="按问题检索文献">
      <form className="stack" onSubmit={(event) => { event.preventDefault(); setQuestion(input.trim()); }}>
        <Field label="学习问题"><input className="input" value={input} onChange={(event) => setInput(event.target.value)} placeholder="例如：现场保护有哪些要点？" /></Field>
        <button className="btn btn-primary" type="submit" disabled={!input.trim()}>检索文献</button>
      </form>
      {question && <div className="stack" style={{ marginTop: 16 }}>{matches.length ? matches.map(({ item, best }) =>
        <button key={item.id} className="btn" onClick={() => { setReading(item); setPage(best.index); }}>{item.title} · {best.title}</button>
      ) : <StateView title="本课程文献中未找到相关段落" description="可换用知识点名称检索。" />}</div>}
    </Card>
    <Modal open={!!reading} title={reading?.title ?? ''} wide onClose={() => setReading(null)} footer={reading && <>
      <button className="btn" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button>
      <span>{page + 1} / {reading.pages.length}</span>
      <button className="btn" disabled={page + 1 >= reading.pages.length} onClick={() => setPage(page + 1)}>下一页</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => {
        const pdf = await generatePdf(reading.pages, `${reading.title}.pdf`, reading.title);
        downloadBlob(pdf.blob, pdf.fileName);
      })}>下载 PDF</button>
    </>}>
      {reading && <div className="stack"><h3>{reading.pages[page]?.title}</h3>{reading.pages[page]?.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>}
    </Modal>
  </>;
}
