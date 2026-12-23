import { useState } from 'react';
import { request } from '@/api/client';
import { Card, Field, InfoNote } from '@/components/ui';
import { citationLabels, newId, referenceLabel, type Block, type Draft, type Reference } from './researchAgent';
import type { ResearchExport } from './researchAgentExport';

type Report = NonNullable<Draft['report']>;

export function ResearchReferences({ references }: { references: Reference[] }) {
  return references.length ? <ol className="agent-references">
    {references.map((reference) => <li key={reference.id}>
      {referenceLabel(reference)}
      {reference.link && /^(https?:\/\/|#\/c\/)/u.test(reference.link) && <a href={reference.link} target={reference.link.startsWith('#') ? undefined : '_blank'} rel="noreferrer">原文</a>}
    </li>)}
  </ol> : <p className="agent-muted">当前没有可引用的资料。</p>;
}

function ReportFigure({ block }: { block: Block }) {
  const figure = block.figure;
  if (figure?.kind === 'bar') {
    const values = figure.data ?? [];
    const max = Math.max(1, ...values.map(({ value }) => value));
    return <figure className="agent-figure"><figcaption>{block.text}</figcaption>
      {values.map(({ label, value }) => <div className="agent-metric-bar" key={label}>
        <span>{label}</span><meter min="0" max={max} value={value} aria-label={label} /><b>{value}</b>
      </div>)}
    </figure>;
  }
  if (figure?.kind === 'table') {
    return <figure className="agent-figure"><figcaption>{block.text}</figcaption>
      <table className="agent-table">
        <thead><tr>{figure.columns?.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{figure.rows?.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </figure>;
  }
  return null;
}

const downloads: { id: ResearchExport; name: string }[] = [
  { id: 'docx', name: 'Word' }, { id: 'pdf', name: 'PDF' }, { id: 'md', name: 'Markdown' }
];
const remake = ['PPT', '学术论文', '开题报告', '行业调研', 'AI教案'];

export function ResearchAgentReport({ report, path, onChange, model }: {
  report: Report; path: string; onChange: (report: Report) => void; model: boolean;
}) {
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const block = report.blocks.find((item) => item.id === selected);
  function patch(id: string, changes: Partial<Block>) {
    onChange({ ...report, blocks: report.blocks.map((item) => item.id === id ? { ...item, ...changes } : item) });
  }
  async function run(label: string, action: () => Promise<void>) {
    setError('');
    setFeedback('');
    setBusy(label);
    try { await action(); } catch (cause) { setError((cause as Error).message); } finally { setBusy(''); }
  }
  function download(format: ResearchExport, type?: string) {
    void run('正在生成下载文件', async () => {
      const { exportResearch, reshapeOutcome } = await import('./researchAgentExport');
      await exportResearch(type && type !== 'PPT' ? reshapeOutcome(report, type) : report, format);
    });
  }
  function rewrite(operation: string, block: Block) {
    void run('正在改写段落', async () => {
      const answer = await request<{ text: string; mode: 'preset' | 'model' }>('POST', path + '/rewrite', { operation, text: block.text }, { timeoutMs: 95000 });
      patch(block.id, { text: answer.text });
      setFeedback(answer.mode === 'model' ? 'AI 改写完成。' : '已使用预设规则完成改写。');
    });
  }
  let equation = 0;
  return <Card title="研究报告" actions={<div className="btn-row">
    <button className="btn btn-sm" aria-pressed={editing} disabled={!!busy} onClick={() => setEditing(!editing)}>{editing ? '完成块编辑' : '块编辑'}</button>
    {downloads.map(({ id, name }) => <button className="btn btn-sm" key={id} disabled={!!busy} onClick={() => download(id)}>下载 {name}</button>)}
  </div>}>
    {error && <InfoNote tone="danger">{error}</InfoNote>}
    {(busy || feedback) && <p role="status">{busy || feedback}</p>}
    {editing && <section className="agent-edit-panel stack">
      <Field label="报告标题"><input className="input" maxLength={200} value={report.title} disabled={!!busy} onChange={(event) => onChange({ ...report, title: event.target.value })} /></Field>
      <div className="btn-row" aria-label="块编辑工具条">
        <button className="btn btn-sm" disabled={!block || !!busy} aria-pressed={block?.style === 'bold'} onClick={() => block && patch(block.id, { style: block.style === 'bold' ? 'normal' : 'bold' })}>加粗</button>
        <button className="btn btn-sm" disabled={!block || !!busy} aria-pressed={block?.style === 'italic'} onClick={() => block && patch(block.id, { style: block.style === 'italic' ? 'normal' : 'italic' })}>斜体</button>
        <button className="btn btn-sm" disabled={!block || !!busy} aria-pressed={block?.kind === 'heading'} onClick={() => block && patch(block.id, { kind: block.kind === 'heading' ? 'text' : 'heading', level: 1 })}>标题</button>
        <button className="btn btn-sm" disabled={!block || !!busy} aria-pressed={block?.kind === 'list'} onClick={() => block && patch(block.id, { kind: block.kind === 'list' ? 'text' : 'list' })}>列表</button>
        <button className="btn btn-sm" disabled={!!busy} onClick={() => {
          const newest: Block = { id: newId(), kind: 'text', text: '' };
          onChange({ ...report, blocks: [...report.blocks, newest] }); setSelected(newest.id);
        }}>添加块</button>
        <button className="btn btn-sm" disabled={!block || !!busy} onClick={() => {
          onChange({ ...report, blocks: report.blocks.filter((item) => item.id !== selected) }); setSelected('');
        }}>删除块</button>
      </div>
      <div className="btn-row" aria-label="AI 改写">
        <b>AI 改写</b>
        {['润色', '缩写', '扩写'].map((label) => <button className="btn btn-sm" key={label} onClick={() => block && rewrite(label, block)}
          disabled={!block?.text.trim() || block.text.length > 8000 || !!busy || (block.kind !== 'text' && block.kind !== 'list')}>{label}</button>)}
        {!model && <span className="caption">当前使用预设改写规则。</span>}
      </div>
      {!block && <span className="caption">选择正文中的一个块进行编辑。</span>}
      {block && <Field label="编辑选中块"><textarea className="input agent-textarea" maxLength={12000} rows={5} value={block.text} disabled={!!busy} onChange={(event) => patch(block.id, { text: event.target.value })} /></Field>}
    </section>}
    <article className="agent-report">
      <header><p>DeepResearch 学术报告</p><h2>{report.title || '深度研究报告'}</h2><span>正文使用顺序编码引文。图、表和公式分别编号。</span></header>
      {report.blocks.map((item) => {
        const title = item.kind === 'heading' || item.kind === 'list' || item.kind === 'text';
        const text = <>{item.text || (editing ? '空白块' : '')}<sup>{citationLabels(item.referenceIds, report.references)}</sup></>;
        const level = item.level ?? 1;
        const Heading = level === 1 ? 'h3' : level === 2 ? 'h4' : 'h5';
        const content = item.kind === 'heading' ? <Heading>{text}</Heading>
          : item.kind === 'figure' ? <ReportFigure block={item} />
          : item.kind === 'equation' ? <div className="agent-equation"><span>{item.text}</span><b>（{++equation}）</b></div>
          : item.kind === 'list' ? <ul>{item.text.split('\n').map((line, index) => <li key={index}>{line}</li>)}<li className="agent-list-citation"><sup>{citationLabels(item.referenceIds, report.references)}</sup></li></ul>
          : <p>{text}</p>;
        return <div key={item.id} className={'agent-report-block agent-text-' + (item.style ?? 'normal') + (selected === item.id && editing ? ' agent-block-active' : '')}>
          {content}
          {editing && title && <button className="btn btn-sm agent-block-select" disabled={!!busy} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>选择此块</button>}
        </div>;
      })}
      <section><h3>参考文献</h3><ResearchReferences references={report.references} /></section>
    </article>
    <div className="agent-remake"><h3>成果再生成</h3><div className="btn-row">
      {remake.map((item) => <button className="btn" key={item} disabled={!!busy} onClick={() => download(item === 'PPT' ? 'pptx' : 'docx', item)}>{item}</button>)}
    </div></div>
  </Card>;
}
