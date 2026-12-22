import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/api';
import { Card, DataTable, Field, Loading, Modal, Pagination, StateView } from '@/components/ui';
import { KNOWLEDGE_RELATION_LABELS } from '@/domain/knowledgeRelations';
import type { KnowledgePoint, KnowledgeRelationType, KpRelation } from '@/types/domain';
import { useAsyncAction } from '../common';

export const CATEGORY_COLORS: Record<string, string> = { 事实性: '#1668DC', 概念性: '#389E0D', 程序性: '#D46B08', 元认知: '#722ED1' };
const PRESET_TAGS = ['重点', '难点', '考点'];
const PAGE_SIZE = 12;
type RelationEntry = KpRelation & {
  relationType: KnowledgeRelationType;
  direction: 'in' | 'out';
  other: KnowledgePoint;
};
type RelationDetails = {
  kp: KnowledgePoint;
  relations: RelationEntry[];
  resources: { id: string; name: string; kind: string }[];
};
type KnowledgeResults = { items: KnowledgePoint[]; total: number; tags: string[]; categories: string[]; courses: { id: string; name: string }[] };

export function microcoursePath(point: Pick<KnowledgePoint, 'courseId' | 'id'>, graph?: string, fromProblem = false) {
  const params = new URLSearchParams({ kp: point.id });
  if (graph) params.set('graph', graph);
  if (fromProblem) params.set('from', 'problem');
  return `/c/${point.courseId}/content/media/microcourse?${params}`;
}

export function KnowledgeRelationDialog({ point, canEdit, onClose }: { point: KnowledgePoint; canEdit: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(point);
  const [target, setTarget] = useState('');
  const [needle, setNeedle] = useState('');
  const [type, setType] = useState<KnowledgeRelationType>('related');
  const [label, setLabel] = useState('');
  const [remove, setRemove] = useState<RelationEntry | null>(null);
  const { run, error, busy } = useAsyncAction();
  const details = useQuery<RelationDetails>({
    queryKey: ['kp-relations', current.courseId, current.id],
    queryFn: () => api.rules.kpRelations(current.courseId, current.id),
  });
  const choices = useQuery<KnowledgeResults>({
    queryKey: ['kp-relation-targets', current.courseId, needle, canEdit],
    queryFn: () => api.rules.kps(current.courseId, { allCourses: true, q: canEdit ? needle : undefined }),
  });
  async function refreshRelations() {
    await Promise.all([
      details.refetch(),
      queryClient.invalidateQueries({ queryKey: ['graphs', current.courseId] }),
      queryClient.invalidateQueries({ queryKey: ['graph', current.courseId] }),
    ]);
  }
  async function add() {
    const result = await run(() => api.rules.addKpRelation(current.courseId, current.id, {
      toKpId: target, relationType: type, relation: type === 'custom' ? label.trim() : undefined,
    }), '关联已保存');
    if (result) {
      setTarget('');
      setLabel('');
      await refreshRelations();
    }
  }
  async function removeRelation() {
    if (!remove) return;
    const result = await run(() => api.rules.deleteKpRelation(current.courseId, current.id, remove.id), '关联已删除');
    if (result) {
      setRemove(null);
      await refreshRelations();
    }
  }
  function openRelated(other: KnowledgePoint) {
    setCurrent(other);
    setTarget('');
    setNeedle('');
    setLabel('');
    setRemove(null);
  }
  return <Modal open title="知识点双向关联" onClose={onClose} footer={<button className="btn" onClick={onClose}>关闭</button>}>
    <div className="stack">
      <div className="between"><div><b>{current.name}</b><div className="caption">{current.category} · {current.tags.join('、')}</div></div><Link className="link-btn" to={microcoursePath(current)}>查看微课</Link></div>
      {error && <div className="notice danger" role="alert">{error}</div>}
      {details.isLoading ? <Loading /> : details.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => details.refetch()}>重试</button>} /> : <>
        <DataTable rows={details.data?.relations ?? []} rowKey={(row) => row.id} columns={[
          { key: 'relation', title: '关系', render: (row) => <span className="tag">{row.relation}</span> },
          { key: 'direction', title: '方向', render: (row) => row.relationType === 'related' ? '双向' : row.direction === 'out' ? '本知识点 → 对方' : '对方 → 本知识点' },
          { key: 'other', title: '关联知识点', render: (row) => <div><button className="link-btn" disabled={busy} onClick={() => openRelated(row.other)}>{row.other.name}</button><div className="caption">{choices.data?.courses.find((course) => course.id === row.other.courseId)?.name}</div><Link className="link-btn" to={microcoursePath(row.other)}>查看微课</Link></div> },
          ...(canEdit ? [{ key: 'actions', title: '操作', render: (row: RelationEntry) => <button className="link-btn danger" disabled={busy} onClick={() => setRemove(row)}>删除</button> }] : []),
        ]} empty={<div className="caption">暂无关联。</div>} />
        {remove && <div className="notice danger" role="group" aria-label="确认删除关联">
          <p>删除与「{remove.other.name}」的「{remove.relation}」关系？</p>
          <div className="btn-row"><button className="btn" onClick={() => setRemove(null)}>取消</button><button className="btn btn-danger" disabled={busy} onClick={removeRelation}>确认删除</button></div>
        </div>}
        {details.data?.resources.length ? <details><summary>关联资源（{details.data.resources.length}）</summary>{details.data.resources.map((resource) => <div key={resource.id} className="between"><span>{resource.name}</span><span className="tag">{resource.kind}</span></div>)}</details> : null}
      </>}
      {canEdit && <>
        <h3>新增关联</h3>
        <Field label="搜索目标"><input className="input" name="relationSearch" value={needle} placeholder="输入知识点名称" onChange={(event) => { setNeedle(event.target.value); setTarget(''); }} /></Field>
        <Field label="关联知识点"><select className="select" value={target} onChange={(event) => setTarget(event.target.value)} disabled={choices.isFetching}>
          <option value="">{choices.isFetching ? '正在加载…' : '选择其他知识点'}</option>
          {choices.data?.courses.map((course) => {
            const points = choices.data.items.filter((candidate) => candidate.courseId === course.id && candidate.id !== current.id);
            return points.length > 0 && <optgroup key={course.id} label={course.name}>{points.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}</optgroup>;
          })}
        </select></Field>
        {choices.isError && <div className="notice danger" role="alert">暂时无法获取关联知识点。 <button className="link-btn" onClick={() => choices.refetch()}>重试</button></div>}
        <Field label="关系类型"><select className="select" value={type} onChange={(event) => setType(event.target.value as KnowledgeRelationType)}>
          {Object.entries(KNOWLEDGE_RELATION_LABELS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></Field>
        {type === 'custom' && <Field label="自定义关系名称"><input className="input" name="relationLabel" value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} placeholder="输入关系名称，如证据补强" /></Field>}
        <p className="caption">{type === 'prerequisite' ? '先学习当前知识点，再学习所选知识点。' : type === 'successor' ? '从当前知识点指向后续知识点。' : '可从两端的知识点查看已保存的关系。'} 同一张图谱中的关系会显示在画布上。</p>
        <div className="btn-row"><button className="btn btn-primary" disabled={busy || !target || type === 'custom' && !label.trim()} onClick={add}>保存关联</button></div>
      </>}
    </div>
  </Modal>;
}

export function KnowledgeSearch({ cid, canEdit }: { cid: string; canEdit: boolean }) {
  const [text, setText] = useState('');
  const [tag, setTag] = useState('');
  const [category, setCategory] = useState('');
  const [allCourses, setAllCourses] = useState(false);
  const [grouping, setGrouping] = useState(false);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<KnowledgePoint | null>(null);
  const [tags, setTags] = useState('');
  const [classification, setClassification] = useState('');
  const [related, setRelated] = useState<KnowledgePoint | null>(null);
  const { run, busy } = useAsyncAction();
  const q = useQuery<KnowledgeResults>({
    queryKey: ['kps', cid, text, tag, category, allCourses, page],
    queryFn: () => api.rules.kps(cid, { q: text || undefined, tag: tag || undefined, category: category || undefined, allCourses, page, pageSize: PAGE_SIZE }),
  });
  const points = q.data?.items ?? [];
  const groups = grouping ? [...new Set(points.map((point) => point.category))].map((name) => ({ name, items: points.filter((point) => point.category === name) })) : [{ name: '', items: points }];
  function clear() { setText(''); setTag(''); setCategory(''); setPage(1); }
  async function saveTags() {
    if (!editing) return;
    const result = await run(() => api.rules.updateKp(editing.courseId, editing.id, { tags: tags.split(/[，,]/).map((label) => label.trim()).filter(Boolean), category: classification }), '知识点标签已保存');
    if (result) setEditing(null);
  }
  return <Card title="知识点检索">
    <div className="filter-bar">
      <Field label="范围"><select className="select" value={allCourses ? 'professional' : 'course'} onChange={(event) => { clear(); setAllCourses(event.target.value === 'professional'); }}>
        <option value="course">本课程</option><option value="professional">专业聚合</option>
      </select></Field>
      <Field label="名称"><input className="input" name="knowledgeSearch" value={text} onChange={(event) => { setText(event.target.value); setPage(1); }} placeholder="输入知识点名称" /></Field>
      <Field label="标签"><select className="select" value={tag} onChange={(event) => { setTag(event.target.value); setPage(1); }}><option value="">全部标签</option>{q.data?.tags.map((label) => <option key={label}>{label}</option>)}</select></Field>
      <Field label="分类"><select className="select" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="">全部分类</option>{q.data?.categories.map((label) => <option key={label}>{label}</option>)}</select></Field>
      <button className="btn" onClick={() => setGrouping((value) => !value)}>{grouping ? '全部卡片' : '按分类分组'}</button>
      <button className="btn" onClick={clear}>清除筛选</button>
    </div>
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : !points.length ? <StateView kind="empty" title="没有匹配的知识点" description="调整关键词或清除筛选。" /> : <div className="stack">
      {groups.map((group) => <section key={group.name}>{group.name && <h3>{group.name}</h3>}
        <div className="grid grid-3">{group.items.map((point) => <article key={point.id} className="card card-pad" style={{ boxShadow: 'none' }}>
          {allCourses && <div className="caption">{q.data?.courses.find((course) => course.id === point.courseId)?.name}</div>}
          <div className="between"><b>{point.name}</b><span className="tag">{point.category}</span></div>
          <div className="row" style={{ marginTop: 6 }}>{point.tags.slice(0, 4).map((label) => <span key={label} className="tag gray">{label}</span>)}</div>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <Link className="link-btn" to={microcoursePath(point)}>查看微课</Link>
            <button className="link-btn" onClick={() => setRelated(point)}>双向关联</button>
            {canEdit && <button className="link-btn" onClick={() => { setEditing(point); setTags(point.tags.join('，')); setClassification(point.category); }}>编辑标签</button>}
          </div>
        </article>)}</div>
      </section>)}
      <Pagination page={page} pageSize={PAGE_SIZE} total={q.data?.total ?? 0} onPage={setPage} />
    </div>}
    <Modal open={!!editing} title="编辑知识点标签" onClose={() => setEditing(null)} footer={<>
      <button className="btn" onClick={() => setEditing(null)}>取消</button>
      <button className="btn btn-primary" disabled={busy} onClick={saveTags}>保存</button>
    </>}>
      <div className="stack">
        <Field label="标签（逗号分隔）"><input className="input" name="knowledgeTags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="输入标签，如重点，难点" /></Field>
        <div className="btn-row">{PRESET_TAGS.map((label) => <button key={label} className="btn btn-sm" type="button" onClick={() => setTags((value) => [...new Set([...value.split(/[，,]/).map((item) => item.trim()).filter(Boolean), label])].join('，'))}>{label}</button>)}</div>
        <Field label="分类"><select className="select" value={classification} onChange={(event) => setClassification(event.target.value)}>{[...new Set([classification, ...Object.keys(CATEGORY_COLORS)])].map((label) => <option key={label}>{label}</option>)}</select></Field>
      </div>
    </Modal>
    {related && <KnowledgeRelationDialog key={related.id} point={related} canEdit={canEdit} onClose={() => setRelated(null)} />}
  </Card>;
}
