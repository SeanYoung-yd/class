import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { request } from '@/api/client';
import { competencyNodePath } from '@/app/navigation';
import { Card, InfoNote, Modal } from '@/components/ui';
import { practiceLabels, type PracticeKind } from '@/domain/learningPractice';
import { useAsyncAction } from '../common';
import { SelectField } from './PracticeFields';
import { SampleLadderReport } from './PracticeLearner';
import './learningPractice.css';

type CoursePractice = {
  tasks: { id: string; name: string; published: boolean }[];
  points: { id: string; title: string; kind: PracticeKind | null; published: boolean }[];
};
const kinds = Object.entries(practiceLabels) as [PracticeKind, string][];

export function CoursePracticeEntries({ cid, student, source }: { cid: string; student: boolean; source: 'practice' | 'student-practice' }) {
  const path = '/courses/' + encodeURIComponent(cid) + '/learning-practices';
  const q = useQuery({ queryKey: ['course-learning-practices', cid, student], queryFn: () => request<CoursePractice>('GET', path) });
  const [open, setOpen] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [kind, setKind] = useState<PracticeKind>('ladder');
  const [taskId, setTaskId] = useState('');
  const nav = useNavigate();
  const { run, busy, error } = useAsyncAction();
  const task = taskId || q.data?.tasks.find(({ published }) => published)?.id || q.data?.tasks[0]?.id || '';
  const points = q.data?.points ?? [];
  const hasSample = cid === 'COURSE-CSI-001' && q.isSuccess;
  const entry = `?from=${source}`;
  if (student && !points.length && !hasSample) return null;
  return <div className="learning-practice">
    <Card title="课程 AI 实践任务点" actions={!student && <button className="btn btn-primary" disabled={!q.data?.tasks.length} onClick={() => setOpen(true)}>添加课程实践</button>}>
      {(points.length > 0 || hasSample) && <div className="practice-template-grid">
        {hasSample && <button className="practice-type" onClick={() => setSampleOpen(true)}>
          <b>思维阶梯评估报告</b><small>材料归档 · 作答样例</small>
        </button>}
        {points.map((item) => <Link key={item.id} className="practice-type" to={competencyNodePath(cid, 'taskpoints', item.id, entry)}>
          <b>{item.title}</b><small>{item.kind ? practiceLabels[item.kind] : '待配置'} · {item.published ? '已发布' : '草稿'}</small>
        </Link>)}
      </div>}
      {q.isError && <InfoNote tone="danger">课程实践读取失败。 <button className="link-btn" onClick={() => q.refetch()}>重试</button></InfoNote>}
      {!points.length && !q.isLoading && !q.isError && <p className="caption">选择所属任务后可添加带完整配置的 AI 实践，或在已有 AI 实践任务点中编辑。</p>}
    </Card>
    {hasSample && <Modal title="思维阶梯评估报告" open={sampleOpen} wide onClose={() => setSampleOpen(false)}>
      <SampleLadderReport />
    </Modal>}
    {!student && <Modal title="添加课程实践" open={open} onClose={() => setOpen(false)} closeDisabled={busy}
      footer={<><button className="btn" disabled={busy} onClick={() => setOpen(false)}>取消</button>
        <button className="btn btn-primary" disabled={!task || busy} onClick={async () => {
          const result = await run(() => request<{ id: string }>('POST', path, { kind, taskId: task }), '课程实践任务点已创建');
          if (result) nav(competencyNodePath(cid, 'taskpoints', result.id, entry));
        }}>添加预设任务</button></>}>
      <div className="stack">
        <SelectField label="实践类型" value={kind} options={kinds} onChange={setKind} />
        <SelectField label="所属课程任务" value={task} options={(q.data?.tasks ?? []).map(({ id, name, published }) => [id, name + (published ? '' : '（未发布）')] as const)} onChange={setTaskId} />
        <InfoNote>预设包含完整的课程实践内容。添加后可编辑并发布。</InfoNote>
        {error && <InfoNote tone="danger">{error}</InfoNote>}
      </div>
    </Modal>}
  </div>;
}
