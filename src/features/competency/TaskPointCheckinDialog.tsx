import { useEffect, useRef, useState } from 'react';
import QRCode from 'antd/es/qr-code';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { request } from '@/api/client';
import { DataTable, Field, Loading, Modal, StateView } from '@/components/ui';
import { taskPointTypeLabel } from '@/data/labels';
import { CHECKIN_SECONDS, type ManagedTaskPoint, type TaskCheckinSession } from '@/domain/taskPointResults';
import { fmtDate, useAsyncAction } from '../common';
import { downloadTaskPointCsv } from './taskPointCsv';
import './taskPointResults.css';

const nameOfTime = (value: string) => new Date(value).toLocaleTimeString('zh-CN', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
});

export function TaskPointCheckinDialog({ cid, point, onClose, startOnOpen }: {
  cid: string; point: ManagedTaskPoint; onClose: () => void; startOnOpen: boolean;
}) {
  const endpoint = `/courses/${cid}/taskpoints/${point.id}/sign-in-session`;
  const queryKey = ['task-checkin-session', cid, point.id];
  const cache = useQueryClient();
  const query = useQuery({
    queryKey, queryFn: () => request<TaskCheckinSession | null>('GET', endpoint),
    refetchInterval: (state) => state.state.data && !state.state.data.endedAt ? 1000 : false
  });
  const [now, setNow] = useState(Date.now);
  const autoOpened = useRef(false);
  const { run, busy, error } = useAsyncAction();
  const session = query.data;
  const remaining = session && !session.endedAt ? Math.max(0, Math.ceil((Date.parse(session.endsAt) - now) / 1000)) : 0;
  const running = remaining > 0;
  const signed = session?.rows.filter((row) => row.signedAt).length ?? 0;
  const total = session?.rows.length ?? 0;
  const rate = total ? (100 * signed / total).toFixed(1) : '0.0';

  async function start(sample: boolean) {
    const result = await run(() => request<TaskCheckinSession>('POST', endpoint, { action: 'start', sample }));
    if (result) {
      setNow(Date.now());
      cache.setQueryData(queryKey, result);
      void cache.invalidateQueries({ queryKey: ['taskpoint', cid, point.id] });
    }
  }

  async function stop() {
    if (!session) return;
    const result = await run(() => request<TaskCheckinSession>('POST', endpoint, { action: 'end', id: session.id }), '签到已结束');
    if (result) cache.setQueryData(queryKey, result);
  }

  useEffect(() => {
    if ((point.sample || startOnOpen) && query.isSuccess && query.data === null && !autoOpened.current) {
      autoOpened.current = true;
      void start(!!point.sample);
    }
  }, [point.sample, startOnOpen, query.isSuccess, query.data]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [running]);

  const studentUrl = session ? `${window.location.origin}${window.location.pathname}#/c/${cid}/design/competency/taskpoints/${point.id}?${new URLSearchParams({ checkin: session.code, round: session.id })}` : '';

  return <Modal open wide title={`${point.name} · ${taskPointTypeLabel(point.type)}`} onClose={onClose} closeDisabled={busy} footer={<>
    <button className="btn" disabled={busy} onClick={onClose}>关闭</button>
    {session && <button className="btn" onClick={() => downloadTaskPointCsv(point.name + (session.sample ? '（教学样例）' : '') + '签到表', [
      ['姓名', '学号', '状态', '签到时间', '记录来源'],
      ...session.rows.map((row) => [row.name, row.studentNo, row.signedAt ? '已签到' : '未签到', row.signedAt ? fmtDate(row.signedAt) : null, session.sample ? '教学样例' : '现场签到'])
    ])}>导出签到表</button>}
    {running ? <button className="btn btn-danger" disabled={busy} onClick={stop}>结束签到</button> :
      <>
        {point.sample && <button className="btn" disabled={busy || query.isPending} onClick={() => start(true)}>发起样例签到</button>}
        <button className="btn btn-primary" disabled={busy || query.isPending} onClick={() => start(false)}>{session ? '发起新一轮签到' : '发起签到'}</button>
      </>}
  </>}>
    <div className="stack">
      {error && <div className="notice danger" role="alert">{error}</div>}
      {query.isPending ? <Loading /> : query.isError ? <StateView kind="error" /> : session ? <>
        {session.sample && <div className="notice">教学样例 · 名单与签到记录用于查看操作流程。</div>}
        <div className="task-checkin-summary">
          <div>
            <span className={`tag ${running ? 'green' : 'gray'}`}>{running ? '签到进行中' : '已结束'}</span>
            <p><strong>已签到 {signed} 人</strong> / 应签到 {total} 人</p>
            <p><strong>签到率 {rate}%</strong></p>
          </div>
          {running && <>
            <div className="task-checkin-code"><span>签到码</span><strong>{session.code.slice(0, 3)} {session.code.slice(3)}</strong>
              <a className="link-btn" href={studentUrl} target="_blank" rel="noreferrer">打开学生签到页</a></div>
            <div className="task-checkin-timer" role="img" aria-label={`剩余 ${remaining} 秒`}>
              <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" /><circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={`${100 * remaining / CHECKIN_SECONDS} 100`} /></svg>
              <span><strong>{remaining}</strong> 秒</span>
            </div>
            <QRCode value={studentUrl} type="svg" size={118} bordered={false} role="img" aria-label="学生签到二维码" />
          </>}
        </div>
        <DataTable rows={session.rows} columns={[
          { key: 'name', title: '姓名' }, { key: 'studentNo', title: '学号' },
          { key: 'status', title: '签到状态', render: (row) => <span className={`tag ${row.signedAt ? 'green' : 'gray'}`}>{row.signedAt ? '已签到' : '未签到'}</span> },
          { key: 'signedAt', title: '签到时间', render: (row) => row.signedAt ? nameOfTime(row.signedAt) : '未签到' }
        ]} />
      </> : <div className="notice">发起后，学生可在 60 秒内扫码或输入签到码完成签到。</div>}
    </div>
  </Modal>;
}

export function StudentTaskPointCheckin({ cid, tpid, onSigned }: { cid: string; tpid: string; onSigned: () => void }) {
  const [params] = useSearchParams();
  const [code, setCode] = useState(() => params.get('checkin')?.match(/^\d{6}$/)?.[0] ?? '');
  const round = params.get('round');
  const endpoint = `/courses/${cid}/taskpoints/${tpid}`;
  const query = useQuery({
    queryKey: ['student-task-checkin', cid, tpid],
    queryFn: () => request<{ active: boolean; signed: boolean; legacy: boolean; id: string | null }>('GET', endpoint + '/sign-in-session'),
    refetchInterval: 2000
  });
  const { run, busy, error } = useAsyncAction();
  const [signedRound, setSignedRound] = useState<string | null>();

  async function submit() {
    const result = await run(() => request<{ ok: boolean }>('POST', endpoint + '/check-in', { code, sessionId: round }), '签到成功');
    if (result?.ok) {
      setSignedRound(query.data?.id);
      onSigned();
      void query.refetch();
    }
  }

  return <div className="stack" aria-label="任务点签到">
    {error && <div className="notice danger" role="alert">{error}</div>}
    {query.isPending ? <p>正在读取签到状态…</p> : query.isError ? <p>签到状态读取失败，可稍后重试。</p> :
      (signedRound !== undefined && signedRound === query.data?.id) || query.data?.signed ? <div className="notice success" role="status">签到成功</div> :
      query.data?.legacy ? <button className="btn btn-primary" disabled={busy} onClick={submit}>签到</button> :
      query.data?.active ? <form className="task-grade-edit" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <Field label="签到码"><input className="input" value={code} inputMode="numeric" autoComplete="off" maxLength={6}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} placeholder="输入 6 位数字" /></Field>
        <button className="btn btn-primary" disabled={busy || code.length !== 6}>确认签到</button>
      </form> : <p className="caption">请等待教师发起签到。</p>}
  </div>;
}
