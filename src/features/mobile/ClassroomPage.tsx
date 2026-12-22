import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { CLASSROOM_ENTRY, mobileLearningPath } from '@/app/navigation';
import { httpMode, request } from '@/api/client';
import { useSession } from '@/app/session';
import { Card, Field, Loading, PageHeader, StateView, StatusTag } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { formatTeachingTime } from '@/domain/clock';
import type { ClassroomActivity, ClassroomMessage, ClassroomResponse } from '@/types/domain';
import { LiveClassroom } from './LiveClassroom';
import '../media/courseContent.css';

const activityLabels = {
  resource: '资料推送', checkin: '签到', question: '问答', rapid: '抢答', vote: '投票'
} as const;
const activityPlaceholders: Record<ClassroomActivity['kind'], { title: string; body: string }> = {
  resource: { title: '例如：现场勘验课前阅读', body: '说明资料的用途，以及学生需要阅读或完成的内容。' },
  checkin: { title: '例如：第 2 周课堂签到', body: '例如：请在上课后 5 分钟内完成签到。' },
  question: { title: '例如：现场保护课堂问答', body: '例如：到达现场后，为什么要先划定警戒范围？' },
  rapid: { title: '例如：现场勘验知识抢答', body: '填写抢答题目和作答要求。' },
  vote: { title: '例如：下节课案例主题投票', body: '说明投票议题，帮助学生选择。' }
};
type ActivityView = ClassroomActivity & { responses: ClassroomResponse[] };
interface ClassroomView {
  activities: ActivityView[];
  messages: ClassroomMessage[];
  roster: { id: string; name: string; completionRate: number }[];
}

export function ClassroomPage() {
  const cid = useCid();
  const user = useSession((state) => state.user);
  const teacher = user?.role !== 'student';
  const base = `/courses/${cid}/classroom`;
  const classroom = useQuery({ queryKey: ['classroom', cid, user?.userId], queryFn: () => request<ClassroomView>('GET', base), refetchInterval: httpMode === 'http' ? 1500 : false });
  const result = classroom.data;
  const { run, busy } = useAsyncAction();
  const [kind, setKind] = useState<ClassroomActivity['kind']>('resource');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [options, setOptions] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const liveSection = useRef<HTMLElement>(null);

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    const saved = await run(() => request('POST', `${base}/activities`, {
      kind, title, body, resourceUrl, options: options.split('\n')
    }), '活动已发布');
    if (saved) {
      setTitle('');
      setBody('');
      setOptions('');
      setResourceUrl('');
    }
  }

  return <>
    <PageHeader eyebrow="教学运行" title="课堂活动" actions={<>
      {result && <button type="button" className="btn btn-primary" onClick={() => {
        liveSection.current?.scrollIntoView({ block: 'start' });
        liveSection.current?.focus({ preventScroll: true });
      }}>课程直播</button>}
      <Link className="btn" to={mobileLearningPath(cid, 'graph', true)}>移动学习</Link>
      <Link className="btn" to={`/c/${cid}/notifications?${CLASSROOM_ENTRY}`}>通知中心</Link>
      <Link className="btn" to={`/c/${cid}/${teacher ? 'assessment' : 'student'}/exams?${CLASSROOM_ENTRY}`}>{teacher ? '管理考试' : '参加考试'}</Link>
    </>} />
    {classroom.isLoading ? <Loading /> : !result ? <StateView kind="error" /> : <div className="grid classroom-layout">
      <section className="classroom-live" ref={liveSection} tabIndex={-1} aria-label="课程直播"><LiveClassroom cid={cid} teacher={teacher} /></section>
      <div className="stack classroom-activities">
        {teacher && <Card title="发起活动">
          <form className="stack" onSubmit={publish}>
            <Field label="活动类型"><select className="select" value={activityLabels[kind]} onChange={(event) => {
              const selectedKind = (Object.keys(activityLabels) as ClassroomActivity['kind'][]).find((key) => activityLabels[key] === event.target.value);
              if (selectedKind) setKind(selectedKind);
            }}>{Object.values(activityLabels).map((label) => <option key={label}>{label}</option>)}</select></Field>
            <Field label="标题"><input className="input" required maxLength={100} placeholder={activityPlaceholders[kind].title} value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
            <Field label="活动内容"><textarea className="textarea" maxLength={2000} placeholder={activityPlaceholders[kind].body} value={body} onChange={(event) => setBody(event.target.value)} /></Field>
            {kind === 'resource' && <Field label="资料链接" hint="可选。请填写以 https:// 或 http:// 开头的完整网址。"><input className="input" type="url" placeholder="https://example.com/course-notes" value={resourceUrl} onChange={(event) => setResourceUrl(event.target.value)} /></Field>}
            {kind === 'vote' && <Field label="投票选项" hint="每行一个，至少填写两个不同的选项。"><textarea className="textarea" required placeholder={'现场勘验\n证据审查'} value={options} onChange={(event) => setOptions(event.target.value)} /></Field>}
            <button type="submit" className="btn btn-primary" disabled={busy}>发布活动</button>
          </form>
        </Card>}
        {result.activities.length === 0 && <Card title="活动列表"><StateView title="暂无课堂活动" description="活动发布后将在这里显示。" /></Card>}
        {result.activities.map((activity) => {
          const own = activity.responses.find((response) => response.studentId === user?.studentId);
          const answer = answers[activity.id] ?? '';
          return <Card key={activity.id} title={activity.title} meta={activityLabels[activity.kind]}
            actions={<StatusTag status={activity.closed ? 'completed' : 'in_progress'} label={activity.closed ? '已结束' : '开放中'} />}>
            <div className="stack">
              {activity.body && <p className="prewrap">{activity.body}</p>}
              {activity.resourceUrl && <a className="link-btn" href={activity.resourceUrl} target="_blank" rel="noreferrer">打开资料</a>}
              {teacher ? <>
                <p>{activity.responses.length} / {result.roster.length} 人已参与</p>
                {activity.kind === 'vote' && <ul>{activity.options.map((option) => <li key={option}>{option} · {activity.responses.filter((response) => response.answer === option).length} 票</li>)}</ul>}
                {activity.responses.map((response, index) => <div key={response.id} className="rp-stat">
                  <b>{activity.kind === 'rapid' && index === 0 ? '首位 · ' : ''}{result.roster.find((student) => student.id === response.studentId)?.name}</b>
                  <span>{response.answer}</span>
                </div>)}
                {!activity.closed && <button className="btn" disabled={busy} onClick={() => run(() => request('PUT', `${base}/activities/${activity.id}/close`), '活动已结束')}>结束活动</button>}
              </> : own ? <p className="notice success">已提交 · {own.answer}</p> : !activity.closed && <>
                {activity.kind === 'vote' && <Field label="请选择"><select className="select" value={answer} onChange={(event) => setAnswers((values) => ({ ...values, [activity.id]: event.target.value }))}>
                  <option value="">选择投票选项</option>{activity.options.map((option) => <option key={option}>{option}</option>)}
                </select></Field>}
                {(activity.kind === 'question' || activity.kind === 'rapid') && <Field label="我的答案"><textarea className="textarea" maxLength={2000} placeholder="在这里填写你的答案。" value={answer} onChange={(event) => setAnswers((values) => ({ ...values, [activity.id]: event.target.value }))} /></Field>}
                <button className="btn btn-primary" disabled={busy} onClick={() => run(() => request('POST', `${base}/activities/${activity.id}/respond`, { answer }), '已提交')}>
                  {activity.kind === 'checkin' ? '签到' : activity.kind === 'resource' ? '确认已读' : '提交'}
                </button>
              </>}
            </div>
          </Card>;
        })}
      </div>
      <Card className="classroom-chat" title="课程交流群" meta={httpMode === 'http' ? undefined : '同一浏览器的教师与学生窗口可同步消息'}>
        <div className="classroom-messages stack" aria-live="polite">
          {result.messages.length === 0 && <p className="caption">暂无消息</p>}
          {result.messages.map((entry) => <div key={entry.id} className="classroom-message">
            <b>{entry.author}</b><p className="prewrap">{entry.body}</p>
          </div>)}
        </div>
        <form className="stack" onSubmit={async (event) => {
          event.preventDefault();
          const saved = await run(() => request('POST', `${base}/messages`, { body: message }));
          if (saved) setMessage('');
        }}>
          <Field label="消息"><textarea className="textarea" maxLength={2000} placeholder="输入要发给课程交流群的消息。" value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
          <button className="btn btn-primary" disabled={busy || !message.trim()}>发送</button>
        </form>
      </Card>
    </div>}
  </>;
}

export function ExamListPage() {
  const cid = useCid();
  const [search] = useSearchParams();
  const entrySearch = search.get('entry') === 'classroom' ? `?${CLASSROOM_ENTRY}` : '';
  const user = useSession((state) => state.user);
  const teacher = user?.role !== 'student';
  const q = useQuery({
    queryKey: ['student-exams', cid, user?.userId], queryFn: () => api.assessment.exams(cid),
    refetchOnMount: 'always', refetchOnWindowFocus: true,
    refetchInterval: (query) => query.state.data?.items.some((exam) => exam.status === '未开始' || exam.status === '进行中') ? 10000 : false
  });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <StateView kind="error" title="暂时无法加载考试" actions={<button className="btn" onClick={() => void q.refetch()}>重试</button>} />;
  return <>
    <PageHeader title={teacher ? '考试作答预览' : '我的考试'} actions={teacher ? <Link className="btn" to={`/c/${cid}/assessment/exams${entrySearch}`}>管理考试</Link> : undefined} />
    {q.data.items.length ? <div className="grid grid-2">{q.data.items.map((exam) => {
      const status = exam.submitted ? '已提交' : exam.status;
      const available = teacher || exam.submitted || exam.started || status === '进行中' || status === '已发布';
      const label = teacher ? '预览试卷' : exam.submitted ? '查看答卷' : exam.started ? '继续作答' : '参加考试';
      return <Card key={exam.id} title={exam.name} meta={`${formatTeachingTime(exam.startAt)} 至 ${formatTeachingTime(exam.endAt)} · 作答 ${exam.durationMin} 分钟`} actions={<StatusTag status={status} />}>
        {available ? <Link className="btn btn-primary" to={`/c/${cid}/student/exams/${exam.id}${entrySearch}`}>{label}</Link>
          : <p className="caption">{status === '已结束' ? '本场考试已结束。' : '考试开放后可凭考试码入场。'}</p>}
      </Card>;
    })}</div> : <StateView title="暂无考试" description={teacher ? '可在考试管理页新建考试。' : '任课教师发布考试后，会在这里显示。'} />}
  </>;
}
