import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { toMessage } from '@/api/errors';
import { DataTable, Field, Loading, Modal } from '@/components/ui';
import {
  LITERATURE_DELIVERY_STATUS, readDeliveryPageRange, validDeliveryEmail, type LiteratureDeliveryRequest, type LiteratureDeliveryStatus
} from '@/domain/documentDelivery';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import type { Literature, LiteraturePage, SessionUser } from '@/types/domain';
import { fmtDate, useAsyncAction } from '../common';

const statusTone: Record<LiteratureDeliveryStatus, string> = { pending: 'orange', searching: 'blue', sent: 'green', rejected: 'red' };
type DeliveryView = 'form' | 'history' | 'inbox';

function formatRange(record: LiteratureDeliveryRequest) {
  return record.firstPage === record.lastPage ? `第 ${record.firstPage} 页` : `${record.firstPage}–${record.lastPage} 页`;
}

function DeliveryTimeline({ record }: { record: LiteratureDeliveryRequest }) {
  const finished = record.status === 'sent' || record.status === 'rejected';
  const steps = [
    { title: LITERATURE_DELIVERY_STATUS.pending, at: record.requestedAt, current: record.status === 'pending' },
    { title: LITERATURE_DELIVERY_STATUS.searching, at: record.searchStartedAt, current: record.status === 'searching',
      empty: finished && record.searchStartedAt === undefined ? '历史记录未登记检索时间' : finished ? '未开始' : '待开始' },
    { title: record.status === 'rejected' ? LITERATURE_DELIVERY_STATUS.rejected : LITERATURE_DELIVERY_STATUS.sent,
      at: record.processedAt, current: finished, empty: '待处理' }
  ];
  return <ol className="literature-delivery-steps" aria-label="文献传递处理时间线">
    {steps.map(({ title, at, current, empty }) => <li key={title} aria-current={current ? 'step' : undefined}>
      <strong>{title}</strong>
      {at ? <time dateTime={at}>{fmtDate(at)}</time> : <span>{empty}</span>}
    </li>)}
  </ol>;
}

export function LiteratureDelivery({ cid, literature, user }: {
  cid: string; literature: Pick<Literature, 'id' | 'title' | 'pageCount'>; user: SessionUser | null;
}) {
  const [view, setView] = useState<DeliveryView | null>(null);
  const [emailDraft, setEmailDraft] = useState<string>();
  const [range, setRange] = useState(`全部 ${literature.pageCount} 页`);
  const [purpose, setPurpose] = useState('');
  const [receipt, setReceipt] = useState<LiteratureDeliveryRequest>();
  const [selectedId, setSelectedId] = useState<string>();
  const [working, setWorking] = useState<string>();
  const [processing, setProcessing] = useState<{ record: LiteratureDeliveryRequest; status: 'sent' | 'rejected' }>();
  const operation = useRef<{ input: string; id: string | undefined }>();
  const { run, busy, error, setError } = useAsyncAction();
  const canProcess = user?.role === 'teacher' || user?.role === 'maintenance';
  const base = '/courses/' + encodeURIComponent(cid) + '/research';
  const endPoint = base + '/document-requests';
  const queryClient = useQueryClient();
  const historyKey = ['literature-delivery-history', cid, user?.userId];
  const inboxKey = ['literature-delivery-inbox', cid, user?.userId];
  const history = useQuery({
    queryKey: historyKey,
    queryFn: () => request<LiteratureDeliveryRequest[]>('GET', endPoint),
    enabled: view === 'form' || view === 'history',
    refetchInterval: ({ state }) => state.data?.some((item) => !item.sample && (item.status === 'pending' || item.status === 'searching')) ? 5000 : false
  });
  const inbox = useQuery({
    queryKey: inboxKey,
    queryFn: () => request<LiteratureDeliveryRequest[]>('GET', endPoint + '/inbox'),
    enabled: canProcess && view === 'inbox'
  });
  const accountAddress = user?.email || user?.account || '';
  const email = emailDraft ?? (validDeliveryEmail(accountAddress) ? accountAddress : history.data?.find((item) => !item.sample)?.email ?? '');
  const validRange = readDeliveryPageRange(range, literature.pageCount);
  const query = view === 'inbox' ? inbox : history;
  const latestReceipt = receipt && (history.data?.find(({ id }) => id === receipt.id) ?? receipt);
  const selected = view === 'history' ? history.data?.find(({ id }) => id === selectedId) : undefined;

  function open(next: DeliveryView | null) {
    setProcessing(undefined);
    setError(null);
    setView(next);
  }

  async function submit() {
    if (!validRange || !validDeliveryEmail(email.trim()) || busy || receipt) return;
    const body = { email: email.trim(), range, purpose };
    const input = JSON.stringify(body);
    if (operation.current?.input !== input) operation.current = { input, id: crypto.randomUUID?.() };
    const result = await run(() => request<LiteratureDeliveryRequest>(
      'POST', base + '/literatures/' + encodeURIComponent(literature.id) + '/document-requests', body,
      { idempotencyKey: operation.current?.id }
    ));
    if (result) {
      setReceipt(result);
      setSelectedId(result.id);
      void queryClient.invalidateQueries({ queryKey: historyKey });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
    }
  }

  async function downloadRequested(record: LiteratureDeliveryRequest) {
    setWorking(record.id);
    try {
      const info = await api.research.pdfInfo(cid, record.literatureId);
      const pages = (info.pages as LiteraturePage[]).filter((page) => page.pageNo >= record.firstPage && page.pageNo <= record.lastPage);
      const fileName = record.id + '.pdf';
      const pdf = await generatePdf(pages.map((page, i) => ({ ...page, pageNo: i + 1 })), fileName, info.title);
      downloadBlob(pdf.blob, fileName);
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setWorking(undefined);
    }
  }

  async function updateStatus(record: LiteratureDeliveryRequest, status: Exclude<LiteratureDeliveryStatus, 'pending'>) {
    const result = await run(() => request<LiteratureDeliveryRequest>('PUT', endPoint + '/' + encodeURIComponent(record.id), { status }),
      status === 'searching' ? '已开始馆际检索' : '处理结果已保存');
    if (result) {
      setProcessing(undefined);
      void queryClient.invalidateQueries({ queryKey: historyKey });
      void queryClient.invalidateQueries({ queryKey: inboxKey });
    }
  }

  const locked = busy || !!working;
  const title = view === 'history' ? '我的申请' : view === 'inbox' ? '处理文献传递申请' : '文献传递申请';
  return <>
    <button className="btn" onClick={() => open('form')}>文献传递</button>
    <Modal open={view !== null} title={title} wide={view !== 'form'} onClose={() => open(null)} closeDisabled={locked} footer={<>
      {view === 'form' ? <>
        {!receipt && <button className="btn" type="button" onClick={() => open('history')}>查看我的申请</button>}
        <button className="btn" type="button" disabled={locked} onClick={() => open(null)}>关闭</button>
        {!receipt && <button className="btn btn-primary" type="submit" form="literature-delivery-form" disabled={locked || !validRange || !validDeliveryEmail(email.trim())}>提交申请</button>}
      </> : <>
        {canProcess && <button className="btn" type="button" disabled={locked} onClick={() => open(view === 'inbox' ? 'history' : 'inbox')}>{view === 'inbox' ? '查看我的申请' : '处理申请'}</button>}
        <button className="btn" type="button" disabled={locked} onClick={() => open('form')}>返回申请表</button>
        <button className="btn" type="button" disabled={locked} onClick={() => open(null)}>关闭</button>
      </>}
    </>}>
      {error && <div className="notice warn" role="alert">{error}</div>}
      {view === 'form' ? <form id="literature-delivery-form" className="stack" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <strong>{literature.title}</strong>
        <Field label="接收邮箱" hint="文献服务人员将使用此邮箱处理申请"><input className="input" type="email" autoComplete="email" maxLength={254} required value={email} disabled={locked || !!receipt} onChange={(event) => setEmailDraft(event.target.value)} /></Field>
        <Field label="申请页范围" hint={`可填写单页或连续区间，如 1–${literature.pageCount}`} error={validRange ? undefined : `请输入 1 至 ${literature.pageCount} 之间的页码`}>
          <input className="input" value={range} maxLength={40} disabled={locked || !!receipt} onChange={(event) => setRange(event.target.value)} />
        </Field>
        <Field label="用途说明（选填）"><textarea className="textarea" maxLength={300} rows={3} value={purpose} disabled={locked || !!receipt} onChange={(event) => setPurpose(event.target.value)} /></Field>
        {latestReceipt && <div className="stack">
          <div className="notice success" role="status">
            <strong>申请已提交，编号 {latestReceipt.id}</strong>
            <p>{latestReceipt.status === 'sent' ? '已发送至邮箱' : '接收邮箱'} {latestReceipt.email}</p>
          </div>
          <DeliveryTimeline record={latestReceipt} />
          <div className="btn-row">
            <button className="link-btn" type="button" onClick={() => { setSelectedId(latestReceipt.id); open('history'); }}>查看我的申请</button>
            <button className="link-btn" type="button" onClick={() => { setReceipt(undefined); operation.current = undefined; }}>新建申请</button>
          </div>
        </div>}
      </form> : query.isPending ? <Loading /> : query.isError && !query.data ? <div className="notice warn" role="status">
        申请列表读取失败。<button className="link-btn" type="button" onClick={() => void query.refetch()}>重新加载</button>
      </div> : <>
        {view === 'inbox' && <p className="caption">开始馆际检索后下载申请页，通过邮箱发送后再标记已发送。</p>}
        <DataTable<LiteratureDeliveryRequest> rows={query.data ?? []} selectedKey={selected?.id} empty={<p>{view === 'inbox' ? '当前没有文献申请需要处理。' : '提交申请后可在此跟踪处理结果。'}</p>} columns={[
          { key: 'id', title: '编号', render: (record) => <>{record.id}{record.sample && <small className="caption" style={{ display: 'block' }}>参考记录</small>}</> },
          { key: 'literatureName', title: '文献名称' },
          { key: 'range', title: '页范围', render: formatRange },
          { key: 'status', title: '状态', render: (record) => <span className={'tag ' + statusTone[record.status]}>{LITERATURE_DELIVERY_STATUS[record.status]}</span> },
          { key: 'requestedAt', title: '申请时间', render: (record) => fmtDate(record.requestedAt) },
          { key: 'processedAt', title: '处理时间', render: (record) => record.processedAt ? fmtDate(record.processedAt) : '尚未处理' },
          ...(view === 'inbox' ? [{ key: 'process', title: '申请与处理', render: (record: LiteratureDeliveryRequest) => <>
            <div>{record.requesterName}</div><div className="caption" style={{ overflowWrap: 'anywhere' }}>{record.email}</div>
            {record.purpose && <div style={{ overflowWrap: 'anywhere' }}>{record.purpose}</div>}
            {(record.status === 'pending' || record.status === 'searching') && <div className="btn-row">
              {record.status === 'pending' && <button className="link-btn" type="button" disabled={locked} onClick={() => void updateStatus(record, 'searching')}>开始馆际检索</button>}
              <button className="link-btn" type="button" disabled={locked} onClick={() => void downloadRequested(record)}>{working === record.id ? '生成中' : '下载申请页'}</button>
              {(record.status === 'searching' || record.searchStartedAt === undefined) && <button className="link-btn" type="button" disabled={locked} onClick={() => setProcessing({ record, status: 'sent' })}>标记已发送</button>}
              <button className="link-btn" type="button" disabled={locked} onClick={() => setProcessing({ record, status: 'rejected' })}>拒绝</button>
            </div>}
          </> }] : [{ key: 'progress', title: '处理进度', render: (record: LiteratureDeliveryRequest) => <button className="link-btn" type="button"
            aria-expanded={selectedId === record.id} onClick={() => setSelectedId(selectedId === record.id ? undefined : record.id)}>查看进度</button> }])
        ]} />
        {selected && <section className="stack literature-delivery-history" aria-label={`申请 ${selected.id} 的处理进度`}>
          <strong>申请编号 {selected.id}{selected.sample ? ' · 参考记录' : ''}</strong>
          <DeliveryTimeline record={selected} />
        </section>}
        {processing && <div className="notice" role="status" style={{ marginTop: 12 }}>
          <p>{processing.status === 'sent' ? '确认文献已经通过邮箱发送' : '确认拒绝此申请'} · {processing.record.id}</p>
          <div className="btn-row">
            <button className="btn btn-sm" type="button" disabled={locked} onClick={() => setProcessing(undefined)}>取消</button>
            <button className="btn btn-sm btn-primary" type="button" disabled={locked} onClick={() => void updateStatus(processing.record, processing.status)}>确认处理结果</button>
          </div>
        </div>}
      </>}
    </Modal>
  </>;
}
