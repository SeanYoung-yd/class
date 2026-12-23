import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, Field, InfoNote, Modal, cx } from '@/components/ui';
import { difficulties, questionSources, type Ladder } from '@/domain/learningPractice';
import { readDetectionFile, detectionFormats } from '@/features/dedup/parseDocx';
import { useAsyncAction } from '../common';
import { ListField, SelectField, TextField } from './PracticeFields';
import { practiceId } from '@/domain/learningPracticeTemplates';
import { type PracticeRequest } from './learningPracticeApi';

type Source = Ladder['source'];

export function LadderEditor({ config, change, courseName, api, queryKey }: {
  config: Ladder; change: (value: Ladder) => void; courseName: string; api: PracticeRequest; queryKey: readonly unknown[];
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [sourceNote, setSourceNote] = useState('');
  const [generation, setGeneration] = useState(0);
  function setDimension(id: string, patch: Partial<Ladder['dimensions'][number]>) {
    change({ ...config, dimensions: config.dimensions.map((item) => item.id === id ? { ...item, ...patch } : item) });
  }

  return <div className="stack">
    <div className="practice-setup-grid">
      <Card title="核心问题与题型">
        <div className="practice-form-grid">
          <TextField label="任务名称" value={config.title} onChange={(title) => change({ ...config, title })} />
          <Field label="所属课程"><input className="input" aria-label="所属课程" value={courseName} readOnly /></Field>
          <div className="practice-full"><TextField label="核心问题" value={config.core} area onChange={(core) => change({ ...config, core })} /></div>
          <div className="practice-full"><ListField label="任务标签（用顿号分隔）" values={config.tags} onChange={(tags) => change({ ...config, tags })} /></div>
        </div>
        <div className="practice-mode" role="group" aria-label="任务类型">
          {([
            ['quiz', '阶梯闯关', '客观题 · 正确后逐层解锁'],
            ['open', '主干生长', '主观题 · 按语义相似度判断'],
          ] as const).map(([id, name, desc]) => <button className={cx('practice-type', config.mode === id && 'is-selected')} key={id} aria-pressed={config.mode === id} onClick={() => change({ ...config, mode: id })}><b>{name}</b><small>{desc}</small></button>)}
        </div>
        {config.mode === 'open' && <Field label={'语义相似度 ' + config.threshold + '%'} hint="达到阈值后解锁下一层">
          <input aria-label="语义相似度阈值" className="practice-range" type="range" min="1" max="100" value={config.threshold} onChange={(event) => change({ ...config, threshold: Number(event.target.value) })} />
        </Field>}
      </Card>
      <Card title="出题设置" meta={config.sourceName || '按认知维度生成或选取题目'}>
        <div className="stack">
          <Field label="出题方式"><div className="practice-source-grid">
            {Object.entries(questionSources).map(([key, label]) => <button key={key} className={cx('btn', config.source === key && 'btn-primary')} onClick={() => { setSource(key as Source); setSourceNote(''); }}>{label}</button>)}
          </div></Field>
          <Field label="难度等级"><div className="practice-difficulty" role="group" aria-label="难度等级">
            {difficulties.map((level) => <button key={level} className={cx('btn btn-sm', config.difficulty === level && 'btn-primary')} aria-pressed={config.difficulty === level} onClick={() => change({ ...config, difficulty: level })}>{level}</button>)}
          </div></Field>
          {sourceNote && <InfoNote>{sourceNote}</InfoNote>}
          <p className="caption">生成后可逐层修改题干、选项与参考答案，确认无误后发布。</p>
        </div>
      </Card>
    </div>
    <Card title="认知维度" meta={'维度 ' + config.dimensions.length + '/5 · 每维度知识点 1–5'} actions={<button className="btn btn-sm" disabled={config.dimensions.length >= 5} onClick={() => change({
      ...config, dimensions: [...config.dimensions, { id: practiceId(), name: '新认知维度', points: ['知识点'], question: { prompt: '请填写本层题干', options: ['正确选项', '干扰选项'], answer: '正确选项' } }],
    })}>＋ 添加维度</button>}>
      <div className="practice-dimension-grid">
        {config.dimensions.map((dimension, index) => <section className="practice-dimension" key={dimension.id}>
          <header className="between">
            <b>{'第 ' + (index + 1) + ' 层'}</b>
            <span className="tag blue">{'知识点 ' + dimension.points.length + '/5'}</span>
            <button className="link-btn danger-text" disabled={config.dimensions.length <= 1} onClick={() => change({ ...config, dimensions: config.dimensions.filter(({ id }) => id !== dimension.id) })}>删除维度</button>
          </header>
          <TextField label="维度名称" value={dimension.name} onChange={(name) => setDimension(dimension.id, { name })} />
          <div className="stack practice-points">
            {dimension.points.map((point, pointIndex) => <div key={pointIndex} className="practice-point-edit">
              <TextField label={'知识点 ' + (pointIndex + 1)} value={point} onChange={(name) => setDimension(dimension.id, { points: dimension.points.map((old, index) => index === pointIndex ? name : old) })} />
              <button className="btn btn-sm" disabled={dimension.points.length <= 1} aria-label={'删除知识点 ' + (pointIndex + 1)} onClick={() => setDimension(dimension.id, { points: dimension.points.filter((_, idx) => idx !== pointIndex) })}>删除</button>
            </div>)}
            <button className="btn btn-sm" disabled={dimension.points.length >= 5} onClick={() => setDimension(dimension.id, { points: [...dimension.points, '新知识点'] })}>＋ 添加知识点</button>
          </div>
          <TextField label="本层题干" area value={dimension.question.prompt} onChange={(prompt) => setDimension(dimension.id, { question: { ...dimension.question, prompt } })} />
          {config.mode === 'quiz' && <ListField key={generation} label="备选项（用顿号分隔）" values={dimension.question.options} onChange={(options) => setDimension(dimension.id, { question: { ...dimension.question, options } })} />}
          <TextField label={config.mode === 'quiz' ? '正确选项全文' : '参考答案'} area={config.mode === 'open'} value={dimension.question.answer} onChange={(answer) => setDimension(dimension.id, { question: { ...dimension.question, answer } })} />
        </section>)}
      </div>
    </Card>
    {source && <QuestionSource key={source} source={source} config={config} api={api} queryKey={queryKey} onClose={() => setSource(null)} onGenerated={(result) => {
      change({ ...config, source, sourceName: result.label, dimensions: config.dimensions.map((item, index) => ({ ...item, question: result.questions[index] })) });
      setGeneration((value) => value + 1);
      const notes = {
        extract: '已从资料正文提取题目，请确认题干和答案。',
        bank: '已从课程题库导入题目。',
        preset: '已按所填知识点生成预设题目，请核对后发布。',
        model: '模型已按维度生成题目，请核对后发布。',
      };
      setSourceNote(notes[result.origin]);
      setSource(null);
    }} />}
  </div>;
}

function QuestionSource({ source, config, api, queryKey, onClose, onGenerated }: {
  source: Source; config: Ladder; api: PracticeRequest; queryKey: readonly unknown[]; onClose: () => void;
  onGenerated: (value: Awaited<ReturnType<PracticeRequest['questions']>>) => void;
}) {
  const needsCatalog = source === 'knowledge' || source === 'bank';
  const catalog = useQuery({ queryKey: [...queryKey, 'sources'], queryFn: api.sources, enabled: needsCatalog });
  const [document, setDocument] = useState('');
  const [file, setFile] = useState<File>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const { run, busy, error } = useAsyncAction();
  const valid = source === 'model' || source === 'attachment' && !!file || source === 'knowledge' && !!document || source === 'bank' && chosen.length === config.dimensions.length;
  const questions = catalog.data?.questions.filter((entry) => (config.mode === 'open' ? entry.type === 'short_answer' : entry.type === 'single') && entry.name.includes(filter)) ?? [];
  return <Modal open title={questionSources[source]} onClose={onClose} closeDisabled={busy} wide footer={<>
    <button className="btn" disabled={busy} onClick={onClose}>取消</button>
    <button className="btn btn-primary" disabled={!valid || busy} onClick={async () => {
      const value = await run(async () => api.questions({
        config: { ...config, source }, documentId: document, questionIds: chosen, fileName: file?.name,
        excerpt: file ? await readDetectionFile(file) : undefined,
      }));
      if (value) onGenerated(value);
    }}>{busy ? '正在准备题目…' : source === 'bank' ? '导入选中题目' : '生成题目'}</button>
  </>}>
    <div className="stack">
      <p>{'为 ' + config.dimensions.length + ' 个认知维度各准备一道题。难度为「' + config.difficulty + '」。'}</p>
      {source === 'attachment' && <Field label="选择有正文的附件" hint="支持文本、Word 和可提取文字的 PDF">
        <input type="file" aria-label="选择出题附件" accept={detectionFormats} onChange={(event) => setFile(event.target.files?.[0])} />
      </Field>}
      {source === 'knowledge' && <SelectField label="课程知识库文档" value={document} options={[[ '', '选择文档'], ...(catalog.data?.documents ?? []).map(({ id, name }) => [id, name] as const)]} onChange={setDocument} />}
      {source === 'bank' && <>
        <TextField label="搜索题干" value={filter} onChange={setFilter} />
        <p className="caption">{'已选择 ' + chosen.length + '/' + config.dimensions.length + '，按选择顺序关联认知维度。'}</p>
        <div className="practice-bank-list">{questions.slice(0, 60).map(({ id, name }) => <label key={id} className="check">
          <input type="checkbox" checked={chosen.includes(id)} disabled={!chosen.includes(id) && chosen.length >= config.dimensions.length} onChange={(event) => setChosen((items) => event.target.checked ? [...items, id] : items.filter((item) => item !== id))} /> {name}
        </label>)}
        {!questions.length && !catalog.isLoading && <span className="caption">未找到匹配的课程题目</span>}</div>
      </>}
      {catalog.isLoading && <p className="caption">正在读取课程资料…</p>}
      {(error || catalog.isError) && <InfoNote tone="danger">{error || '课程资料读取失败，请重试。'}</InfoNote>}
    </div>
  </Modal>;
}
