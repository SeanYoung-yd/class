import { useEffect, useRef, useState } from 'react';
import { Card, InfoNote, Progress, StatCard, Tabs, cx } from '@/components/ui';
import { averageScore, conditionLabel, latestResults, nodeTypes, type Chain, type Ladder, type PracticeConfig, type PracticeResult, type PracticeRole, type PracticeRun, type Story } from '@/domain/learningPractice';
import { ladderTemplate } from '@/domain/learningPracticeTemplates';
import { getMedia, putMedia } from '@/lib/mediaStore';
import { useSession } from '@/app/session';
import { useAsyncAction } from '../common';
import { PracticeMap, RoleAvatar, TextField } from './PracticeFields';
import { chainNodes } from './ChainEditor';
import { storyNodes } from './StoryEditor';
import { type PracticeRequest, type PracticeView } from './learningPracticeApi';

const sampleTemplate = ladderTemplate('材料归档思维阶梯');
const sampleConfig: Ladder = {
  ...sampleTemplate,
  mode: 'open',
  dimensions: [
    ...sampleTemplate.dimensions.slice(0, 2),
    { id: 'd3', name: '综合应用', points: ['材料编号'], question: {
      prompt: '归档清单的编号应如何填写？', options: [], answer: '逐项登记唯一材料编号，并与原始记录核对。',
    } },
  ],
};
const sampleRun: PracticeRun = {
  revision: 1, version: 3, current: null, path: ['d1', 'd2', 'd3'],
  turns: {}, achievements: [], memory: {},
  results: [
    { node: 'd1', response: '核对材料来源和唯一编号。', score: 100, feedback: '已说明来源核验与编号。', passed: true },
    { node: 'd2', response: '记录交接时间、交接人和签收情况。', score: 100, feedback: '交接记录要素完整。', passed: true },
    { node: 'd3', response: '按材料页数排列。', score: 16, feedback: '请填写唯一材料编号，并与原始记录核对。', passed: false },
  ],
};

export function SampleLadderReport() {
  return <div className="stack">
    <InfoNote>材料归档思维阶梯的作答样例。第 1、2 层已通过，第 3 层需复习材料编号。样例得分不计入个人成绩。</InfoNote>
    <PracticeReport config={sampleConfig} run={sampleRun} />
  </div>;
}

const practiceSampleTopics: Record<string, string[]> = { d1: ['材料编号'], d2: ['交接时间'], d3: ['异常说明'] };
const practiceSampleConfig: Ladder = {
  ...sampleTemplate,
  mode: 'open',
  dimensions: sampleTemplate.dimensions.map((dimension) => ({
    ...dimension, points: practiceSampleTopics[dimension.id] ?? dimension.points
  }))
};

const practiceSampleRun: PracticeRun = {
  ...sampleRun,
  results: [
    { node: 'd1', response: '核对材料来源，为每项材料登记唯一编号。', score: 94, feedback: '来源和编号均已说明。', passed: true },
    { node: 'd2', response: '填写实际交接时间、交接人和签收人，并保留签收记录。', score: 92, feedback: '交接记录要素完整。', passed: true },
    { node: 'd3', response: '保留原记录，补充缺项并说明原因，注明复核结果。', score: 91.8, feedback: '补充、说明和复核步骤清楚。', passed: true }
  ]
};

const priorSampleResults: readonly PracticeResult[] = [
  { node: 'd1', response: '以封面标题区分各份材料。', score: 45, feedback: '请为每份材料登记唯一编号。', passed: false },
  { node: 'd1', response: '核对材料来源并给每份材料编号。', score: 89, feedback: '已记录材料来源和编号。', passed: true },
  { node: 'd2', response: '填写交接人和签收人。', score: 64, feedback: '需记录实际交接时间。', passed: false },
  { node: 'd2', response: '登记交接时间、交接人和签收人。', score: 87, feedback: '已补齐交接记录。', passed: true },
  { node: 'd3', response: '保留原记录并说明补充原因。', score: 90, feedback: '已说明异常处理办法。', passed: true }
];

export function PracticeReport({ config, run, priorRounds }: {
  config: PracticeConfig; run: PracticeRun; priorRounds?: readonly (readonly PracticeResult[])[];
}) {
  const results = latestResults(run);
  const score = averageScore(results, priorRounds ? 1 : 0);
  if (config.kind === 'ladder') {
    const attempts = priorRounds ? [...priorRounds.flat(), ...run.results] : run.results;
    const rows = config.dimensions.map((item) => {
      const dimensionAttempts = attempts.filter(({ node }) => node === item.id);
      return { name: item.name, value: dimensionAttempts.length ? Math.round(dimensionAttempts.filter(({ passed }) => passed).length * 100 / dimensionAttempts.length) : 0 };
    });
    const errors = config.dimensions.map((item) => ({ ...item, incorrect: attempts.filter(({ node, passed }) => node === item.id && !passed).length }));
    const missed = errors.filter(({ incorrect }) => incorrect).sort((a, b) => b.incorrect - a.incorrect);
    return <div className="stack">
      <div className="practice-report-stats">
        <StatCard label="本次得分" value={results.length ? score : '—'} unit="/100" accent />
        <StatCard label="已通过维度" value={results.filter(({ passed }) => passed).length} unit={'/' + config.dimensions.length} />
        {priorRounds
          ? <StatCard label="累计作答" value={priorRounds.length + 1} unit="轮" />
          : <StatCard label="累计作答次数" value={run.results.length} />}
      </div>
      <div className="practice-setup-grid">
        <Card title="各维度雷达图" meta="得分百分比按该维度的作答通过率计算"><Radar rows={rows} /></Card>
        <div className="stack">
          <Card title="高频错误知识点">
            {missed.length ? missed.map((item) => <div className="rp-stat" key={item.id}><span>{item.points.join('、')}</span><b>{item.incorrect} 次</b></div>) : <p className="caption">{results.length ? '本次学习没有错误记录。' : '完成作答后汇总错误知识点。'}</p>}
          </Card>
          <Card title="学习建议"><p>{missed.length ? '建议优先回顾「' + missed[0].points.join('、') + '」，对照核心问题说明每一步的判断依据。' : '回顾各层知识点之间的联系，并用自己的话总结核心问题。'}</p></Card>
        </div>
      </div>
    </div>;
  }
  if (config.kind === 'story') return <div className="stack">
    <Card title="本次剧情路径"><p>{run.path.map((id) => config.chapters.find((item) => item.id === id)?.title).join(' → ')}</p></Card>
    <Card title="成就卡" meta={run.current ? '到达该路径结局后解锁' : '本次故事已完成'}>
      <div className="practice-achievement-grid">{config.achievements.map((entry) => <article className="practice-achievement" key={entry.id}>
        <div className="practice-achievement-icon">{entry.icon}</div><strong>{entry.title}</strong>
        <span className={'tag ' + (run.achievements.includes(entry.id) ? 'green' : 'gray')}>{run.achievements.includes(entry.id) ? '已解锁' : '未解锁'}</span>
        <p>{entry.path.map((id) => config.chapters.find((item) => item.id === id)?.title).join(' → ')}</p>
      </article>)}</div>
      {!config.achievements.length && <p className="caption">该故事未配置成就卡。</p>}
    </Card>
  </div>;
  return <div className="stack">
    <div className="practice-report-stats"><StatCard label="综合得分" value={results.length ? score : '—'} unit="/100" accent /><StatCard label="完成节点" value={results.filter(({ passed }) => passed).length} /><StatCard label="学习进度" value={run.current ? '进行中' : '已完成'} /></div>
    <Card title="综合评价报告" meta="实际经过节点 · 独立得分和评语"><p>{config.criteria}</p>
      <div className="stack">{results.map((result) => <div className="practice-report-row" key={result.node}>
        <div><b>{config.nodes.find(({ id }) => id === result.node)?.title}</b><small>{result.passed ? '已通过' : '待达标'}</small></div>
        <Progress value={result.score} label={result.score + ' 分'} />
        <div>{result.feedback}{result.file && <> <button className="link-btn" onClick={async () => {
          const blob = await getMedia(result.file!.storageKey);
          if (!blob) return;
          const href = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = href;
          link.download = result.file!.name;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(href), 1000);
        }}>{result.file.name}</button></>}</div>
      </div>)}
      {!results.length && <p className="caption">完成节点后即可查看节点得分与评语。</p>}
      </div>
    </Card>
  </div>;
}

function Radar({ rows }: { rows: { name: string; value: number }[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const c = canvas.current.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 450, 260);
    const cx = 225, cy = 123, radius = 79;
    const count = Math.max(3, rows.length);
    const axis = (index: number) => -Math.PI / 2 + 2 * Math.PI * index / count;
    const polygon = (getScale: (index: number) => number) => {
      c.beginPath();
      for (let index = 0; index < count; index += 1) {
        const scale = getScale(index);
        const x = cx + Math.cos(axis(index)) * radius * scale;
        const y = cy + Math.sin(axis(index)) * radius * scale;
        if (index === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.closePath();
    };
    c.strokeStyle = '#c9d8e8';
    c.lineWidth = 1;
    for (const level of [.25, .5, .75, 1]) { polygon(() => level); c.stroke(); }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '13px "Microsoft YaHei", sans-serif';
    for (let index = 0; index < count; index += 1) {
      const angle = axis(index);
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      c.stroke();
      const row = rows[index];
      if (!row) continue;
      c.fillStyle = '#254663';
      c.fillText(row.name + ' ' + row.value + '%', cx + Math.cos(angle) * (radius + 43), cy + Math.sin(angle) * (radius + 20), 140);
    }
    polygon((index) => (rows[index]?.value ?? 0) / 100);
    c.fillStyle = 'rgba(28,117,180,.23)';
    c.fill();
    c.strokeStyle = '#1c75b4';
    c.lineWidth = 2;
    c.stroke();
  }, [rows]);
  return <canvas className="practice-radar" width={450} height={260} ref={canvas} role="img" aria-label={rows.map(({ name, value }) => name + ' ' + value + '%').join('，')} />;
}

function LadderPath({ config, run }: { config: Ladder; run: PracticeRun }) {
  return <div className="stack">
    <Card title="任务路径图" meta="根据答题结果逐层解锁">
      <ol className="practice-horizontal-path">{config.dimensions.map((item, index) => {
        const passed = run.results.some((result) => result.node === item.id && result.passed);
        return <li className={cx(run.current === item.id && 'is-selected', passed && 'is-visited')} key={item.id}>
          <small>{'第 ' + (index + 1) + ' 层'}</small><b>{item.name}</b><span>{passed ? '✓ 已通过' : run.current === item.id ? '当前层' : '🔒 未解锁'}</span>
        </li>;
      })}</ol>
    </Card>
    <Card title="知识图谱" meta="节点颜色表示知识点掌握率">
      <div className="practice-knowledge-map">{config.dimensions.map((item) => {
        const attempts = run.results.filter(({ node }) => node === item.id);
        const mastery = attempts.length ? Math.round(attempts.filter(({ passed }) => passed).length * 100 / attempts.length) : null;
        return <div key={item.id}><b>{item.name}</b>{item.points.map((point, index) => <span className={cx('practice-kp', mastery === null ? 'unknown' : mastery >= 75 ? 'known' : 'review')} key={index}>
          {point}<small>{mastery === null ? '待评估' : mastery + '%'}</small>
        </span>)}</div>;
      })}</div>
    </Card>
  </div>;
}

export function PracticeLearner({ config, run, api, cid, tpid, update }: {
  config: PracticeConfig; run: PracticeRun; api: PracticeRequest; cid: string; tpid: string; update: (view: PracticeView) => void;
}) {
  const [tab, setTab] = useState('learn');
  const [answer, setAnswer] = useState('');
  const [file, setFile] = useState<File>();
  const [message, setMessage] = useState('');
  const [suggestion, setSuggestion] = useState<{ text: string; source: 'model' | 'rules' }>();
  const [restart, setRestart] = useState(false);
  const { run: perform, busy, error } = useAsyncAction();
  const studentId = useSession((state) => state.user?.studentId);
  const showSampleReport = config.kind === 'ladder' && !run.results.length
    && cid === 'COURSE-CSI-001' && tpid === 'TP-028' && studentId === 'STU-01';
  const current = run.current;
  const canSubmit = answer.trim() && current;
  const chapter = config.kind === 'story' ? config.chapters.find(({ id }) => id === current) : undefined;
  const node = config.kind === 'chain' ? config.nodes.find(({ id }) => id === current) : undefined;
  const latest = run.results[run.results.length - 1];

  function clearDraft() { setAnswer(''); setMessage(''); setFile(undefined); setSuggestion(undefined); }
  async function submit() {
    if (!canSubmit) return;
    const next = await perform(async () => {
      let work;
      if (file) {
        if (!studentId) throw new Error('请重新登录学生账号');
        if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('请选择 15 MB 以内的非空作品文件');
        const uploaded = await putMedia('practice/' + cid + '/' + tpid + '/' + studentId + '/' + crypto.randomUUID(), file);
        if (!uploaded.persisted) throw new Error('作品上传失败，请重试');
        work = { name: file.name, storageKey: uploaded.storageKey };
      }
      return api.answer(run, answer, work);
    });
    if (!next) return;
    update(next);
    if (next.run?.current !== current) clearDraft();
    if (!next.run?.current) setTab('report');
  }

  return <div className="stack">
    <Tabs value={tab} onChange={setTab} items={[
      { key: 'learn', label: config.kind === 'ladder' ? '逐层作答' : config.kind === 'story' ? '多角色对话' : '连续学习' },
      { key: 'path', label: config.kind === 'story' ? '故事地图' : '任务路径图' },
      { key: 'report', label: config.kind === 'story' ? '成就卡' : config.kind === 'ladder' ? '评估报告' : '综合评价' },
    ]} />
    {error && <InfoNote tone="danger">{error} <button className="link-btn" onClick={async () => { const next = await perform(api.read); if (next) update(next); }}>同步任务进度</button></InfoNote>}
    {tab === 'path' && (config.kind === 'ladder' ? <LadderPath config={config} run={run} /> : <Card title={config.kind === 'story' ? '剧情分支' : '任务路径'}><PracticeMap
      title="已走过的节点路径" nodes={config.kind === 'story' ? storyNodes(config) : chainNodes(config)} edges={config.edges} active={current ?? undefined} path={run.path} /></Card>)}
    {tab === 'report' && (showSampleReport
      ? <>
        <InfoNote>教学样例 · 材料归档思维阶梯开放题评估。样例得分不计入个人成绩。</InfoNote>
        <PracticeReport config={practiceSampleConfig} run={practiceSampleRun} priorRounds={[priorSampleResults]} />
      </>
      : <PracticeReport config={config} run={run} />)}
    {tab === 'learn' && config.kind === 'ladder' && <>
      <Card title="核心问题" meta={config.difficulty + ' · ' + (config.mode === 'quiz' ? '阶梯闯关' : '主干生长 · 语义相似度阈值 ' + config.threshold + '%')}><p>{config.core}</p></Card>
      <div className="practice-ladder">
        {config.dimensions.map((dimension, index) => {
          const passed = run.results.some((result) => result.node === dimension.id && result.passed);
          const active = current === dimension.id;
          return <Card className={cx('practice-level', active && 'is-selected', passed && 'is-visited')} key={dimension.id}
            title={<span>{'第 ' + (index + 1) + ' 层 · ' + dimension.name}</span>} actions={<span className={cx('tag', passed ? 'green' : active ? 'blue' : 'gray')}>{passed ? '✓ 已答对' : active ? '当前层' : '🔒 未解锁'}</span>}>
            {active ? <div className="stack">
              <div className="row">{dimension.points.map((point, index) => <span key={index} className="tag blue">{point}</span>)}</div>
              <b>{dimension.question.prompt}</b>
              {config.mode === 'quiz' ? <div className="practice-answer-options">{dimension.question.options.map((option, index) => <label className="check" key={index}><input type="radio" name={'answer-' + dimension.id} checked={answer === option} onChange={() => setAnswer(option)} />{option}</label>)}</div>
                : <TextField label="本层答案" area value={answer} onChange={setAnswer} />}
              {latest?.node === dimension.id && !latest.passed && <InfoNote tone="warn">{latest.feedback}{config.mode === 'open' ? ' 本次' + (latest.source === 'model' ? '语义相似度为 ' : '文本相似度试评为 ') + latest.score + '%。' : ''}</InfoNote>}
              <button className="btn btn-primary" disabled={!canSubmit || busy} onClick={submit}>{busy ? '正在评估…' : '提交本层答案'}</button>
            </div> : <span className="caption">{passed ? dimension.points.join('、') : '答对当前层后解锁'}</span>}
          </Card>;
        })}
      </div>
    </>}
    {tab === 'learn' && config.kind !== 'ladder' && current && <>
      <div className="practice-setup-grid">
        <Card title={chapter?.title ?? node?.title} meta={config.kind === 'chain' && node ? nodeTypes[node.type] : '当前章节'}>
          <p>{chapter?.plot ?? node?.plot}</p>
          {node && <p><b>任务要求　</b>{node.requirements}</p>}
          {chapter && <div className="row">{chapter.points.map((point, index) => <span className="tag blue" key={index}>{point}</span>)}</div>}
        </Card>
        <Card title={config.kind === 'chain' ? '记忆输入与完成条件' : '章节完成条件'}>
          <p>{conditionLabel(chapter?.condition ?? node?.condition ?? { kind: 'submit' })}</p>
          {node?.memory && <p className="caption">{node.memory}</p>}
          {node?.hint && <p>{node.hint}</p>}
          {Object.entries(run.memory).map(([field, value]) => <div className="rp-stat" key={field}><b>{field}</b><span>{value}</span></div>)}
          <div className="row">{config.edges.filter(({ from }) => from === current).map((edge) => <span className="tag blue" key={edge.id}>{conditionLabel(edge.condition)}</span>)}</div>
        </Card>
      </div>
      {(chapter || node?.type === 'dialog') && <Card title="角色对话" meta={config.kind === 'story' ? '学生角色与智能体角色分列' : '情景对话节点'}>
        <Dialogue
          config={config} run={run} section={current} message={message} busy={busy} suggestion={suggestion}
          setMessage={setMessage} setSuggestion={setSuggestion}
          onSend={async () => {
            const next = await perform(() => api.dialogue(run, message));
            if (next) { update(next); setMessage(''); setSuggestion(undefined); }
          }}
          onAssist={async (mode) => {
            const next = await perform(() => api.assist(run, mode, message));
            if (next) setSuggestion(next);
          }} />
      </Card>}
      <Card title={node?.type === 'upload' ? '上传作品与结果' : '提交节点结果'}>
        <div className="stack">
          {node?.type === 'upload' && <label className="stack caption">作品文件（15 MB 以内）<input key={current} type="file" onChange={(event) => setFile(event.target.files?.[0])} /></label>}
          <TextField label={node?.type === 'upload' ? '作品说明' : '本节总结或分支选择'} area value={answer} onChange={setAnswer} />
          {latest?.node === current && !latest.passed && <InfoNote tone="warn">{latest.feedback}</InfoNote>}
          <div className="row"><button className="btn btn-primary" disabled={busy || !canSubmit || node?.type === 'upload' && !file} onClick={submit}>{busy ? '正在提交…' : '提交并继续'}</button>
            {message.trim() && <button className="btn" onClick={() => setAnswer(message)}>使用当前发言</button>}</div>
        </div>
      </Card>
    </>}
    {tab === 'learn' && config.kind !== 'ladder' && !current && <InfoNote tone="success">本次实践已完成。 <button className="link-btn" onClick={() => setTab('report')}>查看{config.kind === 'story' ? '成就卡' : '综合评价'}</button></InfoNote>}
    {(config.kind === 'story' || run.results.length >= 200) && <div className="row">
      {restart ? <><span>将清空当前练习进度，已计入课程的最高成绩继续保留。</span>
        <button className="btn btn-primary" disabled={busy} onClick={async () => {
          const next = await perform(() => api.restart(run), '已重新开始');
          if (next) { update(next); clearDraft(); setRestart(false); setTab('learn'); }
        }}>确认重玩</button><button className="btn" onClick={() => setRestart(false)}>取消</button></>
        : <button className="btn" onClick={() => setRestart(true)}>{config.kind === 'story' ? '重玩故事' : '重新开始'}</button>}
    </div>}
  </div>;
}

function Dialogue({ config, run, section, message, busy, suggestion, setMessage, setSuggestion, onSend, onAssist }: {
  config: Chain | Story; run: PracticeRun; section: string; message: string; busy: boolean;
  suggestion?: { text: string; source: 'model' | 'rules' }; setMessage: (value: string) => void;
  setSuggestion: (value: undefined) => void; onSend: () => void; onAssist: (mode: 'hint' | 'rewrite' | 'continue') => void;
}) {
  const node = config.kind === 'chain' ? config.nodes.find(({ id }) => id === section) : undefined;
  const chapter = config.kind === 'story' ? config.chapters.find(({ id }) => id === section) : undefined;
  const roles = config.kind === 'story' ? config.roles : config.roles.filter(({ id }) => node?.roles.includes(id));
  const learner = roles.find(({ agent }) => !agent) ?? { id: 'learner', name: '我', avatar: '我', identity: '学生角色', personality: '', agent: false };
  const turns = run.turns[section] ?? [];
  const initial = roles.filter(({ agent }) => agent).map((role, index) => ({
    role: role.id,
    text: index === 0 && node?.opening ? node.opening : index === 0 ? '请先说明你对当前情境的判断，并给出理由。' : '你可以先参考本章的「' + (chapter?.points.join('、') || node?.hint || '任务要求') + '」，我们一起核对依据。',
  }));
  const messages = [...initial, ...turns];
  const displayRoles: PracticeRole[] = [...roles.filter(({ agent }) => agent), learner];
  return <div className="stack">
    <div className="row practice-role-grid">{displayRoles.map((role) => <div className="practice-role" key={role.id}><RoleAvatar role={role} /><span><b>{role.name}</b><small>{role.identity} · {role.agent ? '智能体' : '学生'}</small></span></div>)}</div>
    <div className="practice-chat" aria-live="polite">
      {!turns.length && <div className="practice-chat-bubble learner"><RoleAvatar role={learner} /><div><b>{learner.name} · 学生角色</b><p>我已进入「{chapter?.title ?? node?.title}」，准备开始交流。</p></div></div>}
      {messages.map((entry, index) => {
        const role = displayRoles.find(({ id }) => id === entry.role) ?? learner;
        return <div className={cx('practice-chat-bubble', !role.agent && 'learner')} key={index}><RoleAvatar role={role} /><div><b>{role.name} · {role.identity}</b><p>{entry.text}</p></div></div>;
      })}
    </div>
    <TextField label="输入角色发言" area value={message} onChange={setMessage} />
    {suggestion && <InfoNote>
      <div><b>{suggestion.source === 'model' ? 'AI 发言建议' : '课程发言建议'}</b><p>{suggestion.text}</p></div>
      <button className="btn btn-sm" onClick={() => { setMessage(suggestion.text); setSuggestion(undefined); }}>使用建议</button>
    </InfoNote>}
    <div className="row">
      <button className="btn btn-primary" disabled={busy || !message.trim()} onClick={onSend}>{busy ? '处理中…' : '发送对话'}</button>
      <span className="caption">AI 对话辅助</span>
      <button className="btn" disabled={busy} onClick={() => onAssist('hint')}>提示</button>
      <button className="btn" disabled={busy} onClick={() => onAssist('rewrite')}>改写</button>
      <button className="btn" disabled={busy} onClick={() => onAssist('continue')}>继续</button>
    </div>
  </div>;
}
