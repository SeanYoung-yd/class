import React, { cloneElement, createContext, isValidElement, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { learningStatusLabel, materialLabel, publishLabel, reviewLabel, statusTone } from '@/data/labels';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function PageHeader({ eyebrow, title, id, sub, actions, children }: { eyebrow?: string; title: ReactNode; id?: string; sub?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-heading">
        <div className="page-heading-line">
          <div className="page-title"><h1 title={typeof title === 'string' ? title : undefined}>{title}</h1>{id && <span className="id mono">{id}</span>}</div>
          {sub ? <div className="page-context sub" title={typeof sub === 'string' ? sub : undefined}>{sub}</div>
            : eyebrow && <div className="page-context eyebrow" title={eyebrow}>{eyebrow}</div>}
        </div>
        {children}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
export function Card({ title, meta, actions, children, className, bodyClass }: { title?: ReactNode; meta?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && <div className="card-head"><div><h2>{title}</h2>{meta && <div className="meta">{meta}</div>}</div>{actions && <div className="btn-row">{actions}</div>}</div>}
      <div className={cx('card-body', bodyClass)}>{children}</div>
    </section>
  );
}
export function StatCard({ label, value, unit, note, accent }: { label: ReactNode; value: ReactNode; unit?: string; note?: ReactNode; accent?: boolean }) {
  return <div className={cx('stat-card', accent && 'accent')}><div className="stat-label">{label}</div><div className="stat-value">{value}{unit && <small>{unit}</small>}</div>{note && <div className="stat-note">{note}</div>}</div>;
}
export function StateView({ kind = 'empty', title, description, actions, traceId }: { kind?: 'empty'|'error'|'forbidden'|'locked'|'loading'|'pending'|'readonly'; title?: string; description?: ReactNode; actions?: ReactNode; traceId?: string }) {
  const defaults: Record<string, [string,string]> = {
    empty: ['暂无数据', '调整筛选条件，或先创建一条记录。'],
    error: ['服务异常，请稍后重试', '如持续出现异常，请联系课程管理员。'],
    forbidden: ['当前角色无此操作权限', '请使用具备相应权限的账号。'],
    locked: ['任务点尚未解锁', '完成前置任务点后自动解锁。'],
    loading: ['正在加载', '数据加载中，请稍候。'],
    pending: ['待补充', '资料尚未提供，暂不计为已完成。'],
    readonly: ['只读视图', '当前模式不产生写操作。']
  };
  const [t, d] = defaults[kind];
  if (kind === 'loading') return <PageSkeleton />;
  return (
    <div className={cx('state-view', kind)} role={kind === 'error' ? 'alert' : 'status'}>
      <div className="state-title">{title ?? t}</div>
      <div>{description ?? d}</div>
      {traceId && <div className="caption" style={{ marginTop: 6 }}>错误编号：{traceId}</div>}
      {actions && <div className="state-actions">{actions}</div>}
    </div>
  );
}
export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return <div className="page-skeleton" aria-busy="true" aria-label="正在加载"><div className="skeleton sk-line" style={{ width: '36%', height: 22 }} /><div className="grid grid-4" style={{ margin: '16px 0' }}>{Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton sk-card" />)}</div>{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton sk-line" style={{ width: `${88 - i * 8}%` }} />)}</div>;
}
export function Loading() { return <StateView kind="loading" />; }
export function Empty({ title, description, actions }: { title?: string; description?: ReactNode; actions?: ReactNode }) { return <StateView kind="empty" title={title} description={description} actions={actions} />; }

/** 兼容旧页面引用；不渲染任何内部标识。 */
export function DemoBadge(_props: { type?: string; children?: ReactNode }) { return null; }
export function SpecBadge({ specValid, material }: { specValid: boolean; durationSec?: number; microcourse?: boolean; reason?: string; material?: string }) {
  return <span className={cx('tag', specValid ? 'green' : 'orange')}>{material ?? (specValid ? '检测通过' : materialLabel('empty'))}</span>;
}
export function MaterialBadge({ status }: { status?: string }) {
  const label = materialLabel(status);
  return <span className={cx('tag', status === 'passed' ? 'green' : status === 'failed' ? 'red' : 'orange')}>{label}</span>;
}
export function AiBadge({ source = 'cached' }: { source?: string }) { return <span className="tag blue" title={source === 'live' ? '实时生成' : '课程知识库检索生成'}>AI 生成</span>; }
export function ReviewBadge({ status, reviewer, reviewedAt }: { status: string; reviewer?: string | null; reviewedAt?: string | null }) {
  const cls = status === 'rejected' ? 'red' : status === 'pending' ? 'orange' : 'green';
  return <span className={cx('tag', cls)} title={reviewer ? `审核人：${reviewer} ${reviewedAt ?? ''}` : '等待责任教师审核'}>{reviewLabel(status)}</span>;
}
export function NonDemoTag() { return null; }
const STATUS_TEXT: Record<string, string> = { not_started: '未开始', in_progress: '进行中', completed: '已完成', failed: '未通过', locked: '已锁定', unavailable: '不可用', queued: '未开始', running: '进行中', succeeded: '已完成', success: '已完成', pending: '待审核', approved: '已审核通过', rejected: '已驳回', draft: '草稿', published: '已发布' };
export function StatusTag({ status, label }: { status: string; label?: string }) {
  const text = label ?? STATUS_TEXT[status] ?? status;
  return <span className={cx('tag', statusTone(status))}>{text}</span>;
}
export function TaskProgressTag({ status, locked }: { status?: string; locked?: boolean }) {
  const state = locked && status !== 'completed' ? 'locked' : status ?? 'not_started';
  return <StatusTag status={state} label={state === 'in_progress' ? '学习中' : undefined} />;
}
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const text = label ?? learningStatusLabel(status);
  return <span className={cx('badge-status', statusTone(status))} aria-label={`状态：${text}`}><span className="dot" aria-hidden="true" />{text}</span>;
}
export function PublishBadge({ published }: { published: boolean }) {
  return <span className={cx('tag', published ? 'green' : 'gray')}>{publishLabel(published)}</span>;
}
export function Progress({ value, tone = 'blue', label }: { value: number; tone?: 'blue'|'green'|'orange'|'red'; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return <div><div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label ?? '进度'}><span style={{ width: `${v}%` }} className={tone === 'blue' ? '' : tone} /></div>{label && <div className="caption" style={{ marginTop: 3 }}>{label}</div>}</div>;
}
export function Meter({ label, value, max = 100 }: { label: string; value: number; max?: number }) {
  return <div className="meter-row"><span className="truncate">{label}</span><div className="bar"><span style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div><span className="mono" style={{ textAlign: 'right' }}>{value}</span></div>;
}

export type Column<T> = { key: string; title: ReactNode; render?: (row: T, index: number) => ReactNode; align?: 'left'|'right'|'center'; width?: number|string; sortable?: boolean; kind?: 'text'|'number'|'center' };
export function DataTable<T extends { id?: string }>({ columns, rows, caption, rowKey, empty, onRowClick, selectedKey }: { columns: Column<T>[]; rows: T[]; caption?: string; rowKey?: (row: T, i: number) => string; empty?: ReactNode; onRowClick?: (row: T) => void; selectedKey?: string }) {
  if (!rows.length) return <>{empty ?? <Empty />}</>;
  return (
    <div className={cx('table-wrap', rows.length > 15 && 'many')}>
      <table className="data">
        {caption && <caption>{caption}</caption>}
        <thead><tr>{columns.map((c, ci) => <th key={c.key} scope="col" className={cx(c.align === 'right' || c.kind === 'number' ? 'num' : c.align === 'center' ? 'center' : undefined)} style={{ width: c.width }}>{c.title}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, i) => {
            const key = rowKey ? rowKey(row, i) : (row.id ?? String(i));
            return <tr key={key} onClick={onRowClick ? () => onRowClick(row) : undefined} tabIndex={onRowClick ? 0 : undefined} onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick(row); } } : undefined} style={{ cursor: onRowClick ? 'pointer' : undefined }} className={selectedKey === key ? 'selected-row' : undefined}>{columns.map((c, ci) => { const align = c.align === 'right' || c.kind === 'number' ? 'num' : c.align === 'center' || (ci === 0 && !c.align) ? 'center' : undefined; const content = c.render ? c.render(row, i) : String((row as any)[c.key] ?? ''); return <td key={c.key} className={align} data-label={String(c.title)}>{content === '' ? '—' : content}</td>; })}</tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="pagination"><span>共 {total} 条 · 第 {page}/{pages} 页</span><span className="spacer" /><button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button><button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>下一页</button></div>;
}
export function FilterBar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return <div className="filter-bar">{children}{actions && <div style={{ marginLeft: 'auto' }} className="btn-row">{actions}</div>}</div>;
}
export function Field({ label, error, children, hint }: { label: string; error?: string; children: ReactNode; hint?: string }) {
  const autoId = useId();
  const errId = `${autoId}-err`;
  const hintId = `${autoId}-hint`;
  const isControl = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type);
  const input = isControl ? children as React.ReactElement<React.HTMLAttributes<HTMLElement> & { name?: string; required?: boolean }> : null;
  const id = input?.props.id ?? autoId;
  const description = [input?.props['aria-describedby'], error ? errId : hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  const control = input ? cloneElement(input, { id, name: input.props.name ?? label, 'aria-describedby': description, 'aria-invalid': error ? true : input.props['aria-invalid'] }) : children;
  return <div className="field"><label htmlFor={input ? id : undefined}>{label}{input?.props.required && <span className="field-required" aria-hidden="true"> *</span>}</label>{control}{hint && !error && <div className="caption" id={hintId}>{hint}</div>}{error && <div className="field-error" role="alert" id={errId}>{error}</div>}</div>;
}

const openDialogs: HTMLDivElement[] = [];

function dialogControls(dialog: HTMLDivElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, summary, [tabindex]'))
    .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') &&
      element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible');
}

export function Modal({ open, title, onClose, children, footer, wide, returnFocusRef, closeDisabled }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; returnFocusRef?: React.RefObject<HTMLElement>; closeDisabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = () => { if (!closeDisabled) onClose(); }; }, [onClose, closeDisabled]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const trigger = returnFocusRef?.current ?? document.activeElement;
    openDialogs.push(dialog);
    (dialogControls(dialog)[0] ?? dialog).focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || openDialogs.at(-1) !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const controls = dialogControls(dialog);
      const position = controls.findIndex((element) => element === document.activeElement);
      if (position === -1 || (event.shiftKey ? position === 0 : position === controls.length - 1)) {
        event.preventDefault();
        (controls[event.shiftKey ? controls.length - 1 : 0] ?? dialog).focus();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const wasTop = openDialogs.at(-1) === dialog;
      openDialogs.splice(openDialogs.lastIndexOf(dialog), 1);
      if (!wasTop) return;
      const remaining = openDialogs.at(-1);
      if (trigger instanceof HTMLElement && trigger.isConnected && (!remaining || remaining.contains(trigger))) {
        trigger.focus({ preventScroll: true });
      } else if (remaining) {
        (dialogControls(remaining)[0] ?? remaining).focus({ preventScroll: true });
      }
    };
  }, [open, returnFocusRef]);
  if (!open) return null;
  return <div className="modal-mask" onMouseDown={(e) => { if (e.target === e.currentTarget) closeRef.current(); }}><div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={ref}><div className="modal-head"><h2 id={titleId} style={{ fontSize: 16 }}>{title}</h2><button className="close-btn" aria-label="关闭对话框" onClick={onClose} disabled={closeDisabled}>×</button></div><div className="modal-body">{children}</div>{footer && <div className="modal-foot">{footer}</div>}</div></div>;
}
export function ConfirmDialog({ open, title, impact, confirmText = '确认执行', danger, onCancel, onConfirm, busy }: { open: boolean; title: string; impact: ReactNode; confirmText?: string; danger?: boolean; onCancel: () => void; onConfirm: () => void; busy?: boolean }) {
  return <Modal open={open} title={title} onClose={onCancel} footer={<><button className="btn" onClick={onCancel}>取消</button><button className={cx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm} disabled={busy}>{busy ? '处理中…' : confirmText}</button></>}><div className="notice warn" style={{ marginBottom: 12 }}>此操作会影响课程数据，请确认影响范围。</div><div>{impact}</div></Modal>;
}

type Toast = { id: string; type: 'success'|'error'|'warn'|'info'; text: string };
const ToastCtx = createContext<{ push: (type: Toast['type'], text: string) => void }>({ push: () => {} });
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((type: Toast['type'], text: string) => {
    const id = `t-${Date.now()}-${Math.random().toString(16).slice(2, 5)}`;
    setItems((s) => [...s, { id, type, text }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 3600);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return <ToastCtx.Provider value={value}>{children}<div className="toast-stack" role="status" aria-live="polite">{items.map((t) => <div key={t.id} className={cx('toast', t.type)}>{t.text}</div>)}</div></ToastCtx.Provider>;
}
export function useToast() { return useContext(ToastCtx); }

export function Tabs({ items, value, onChange }: { items: { key: string; label: ReactNode; count?: number }[]; value: string; onChange: (key: string) => void }) {
  return <div className="tabs" role="tablist">{items.map((it) => <button key={it.key} role="tab" aria-selected={value === it.key} className={cx('tab', value === it.key && 'active')} onClick={() => onChange(it.key)}>{it.label}{it.count != null && <span className="tag gray" style={{ marginLeft: 6 }}>{it.count}</span>}</button>)}</div>;
}
export function PillTabs({ items, value, onChange }: { items: { key: string; label: string }[]; value: string; onChange: (key: string) => void }) {
  return <div className="pill-tabs" role="group">{items.map((it) => <button key={it.key} onClick={() => onChange(it.key)} className={value === it.key ? 'active' : ''} aria-pressed={value === it.key}>{it.label}</button>)}</div>;
}
export function Meta({ items }: { items: [string, ReactNode][] }) {
  return <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '10px 18px', margin: 0 }}>{items.map(([k, v]) => <div key={k}><dt className="caption">{k}</dt><dd style={{ margin: 0, fontSize: 14 }}>{v}</dd></div>)}</dl>;
}
export function BarList({ rows, unit = '' }: { rows: { label: string; value: number; max?: number }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.max ?? r.value));
  return <div className="chart-fallback" role="list">{rows.map((r) => <div key={r.label} className="bar-row" role="listitem"><span className="truncate" title={r.label}>{r.label}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></div><span className="mono" style={{ textAlign: 'right' }}>{r.value}{unit}</span></div>)}</div>;
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} aria-label={label} />{label}</label>;
}
export function InlineError({ children }: { children: ReactNode }) { return <div className="notice danger" role="alert" style={{ marginTop: 8 }}>{children}</div>; }
export function InfoNote({ children, tone = 'info' }: { children: ReactNode; tone?: 'info'|'warn'|'danger'|'success' }) { return <div className={cx('notice', tone !== 'info' && tone)}>{children}</div>; }

export function ChartFrame({ title, unit, children, table, actions }: { title: string; unit?: string; children: ReactNode; table?: ReactNode; actions?: ReactNode }) {
  const [showTable, setShowTable] = useState(false);
  return <div className="chart-frame"><div className="chart-toolbar"><div><b style={{ fontSize: 14 }}>{title}</b>{unit && <span className="caption" style={{ marginLeft: 6 }}>单位：{unit}</span>}</div><div className="btn-row">{actions}<button className="btn btn-sm" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>{showTable ? '图表' : '数据表'}</button></div></div>{showTable && table ? table : children}</div>;
}
export function MiniBars({ data, width = 360, height = 140, color = '#1F4E8C' }: { data: { label: string; value: number; max?: number }[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.max ?? d.value));
  const bw = width / Math.max(1, data.length);
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="柱状图" style={{ width: '100%', height: 'auto' }}>
    <line x1="0" y1={height - 22} x2={width} y2={height - 22} stroke="#D9DEE6" />
    {data.map((d, i) => {
      const h = (d.value / max) * (height - 34);
      return <g key={d.label}><rect x={i * bw + bw * 0.18} y={height - 22 - h} width={bw * 0.64} height={h} rx={2} fill={color} /><text x={i * bw + bw / 2} y={height - 8} textAnchor="middle" fontSize="9" fill="#6B7280">{d.label}</text><text x={i * bw + bw / 2} y={height - 26 - h} textAnchor="middle" fontSize="9" fill="#1F2937">{d.value}</text></g>;
    })}
  </svg>;
}
export function Sparkline({ values, width = 240, height = 54 }: { values: number[]; width?: number; height?: number }) {
  if (!values.length) return <Empty title="暂无成绩记录" description="完成一次评分后这里会显示趋势。" />;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * (width - 8) + 4},${height - 4 - ((v - min) / Math.max(1, max - min)) * (height - 12)}`).join(' ');
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="成绩趋势" style={{ width: '100%', height: 'auto' }}><line x1="4" y1={height - 4} x2={width - 4} y2={height - 4} stroke="#D9DEE6" /><polyline points={pts} fill="none" stroke="#1F4E8C" strokeWidth="2" /></svg>;
}

export function FileDropzone({ accept, maxSize, label, hint, onFile, progress, progressText, error, disabled }: {
  accept: string; maxSize: number; label?: string; hint?: string; onFile: (file: File) => void;
  progress?: number; progressText?: string; error?: string; disabled?: boolean;
}) {
  const [drag, setDrag] = useState(false);
  const [fileError, setFileError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  function pick(file?: File | null) {
    if (!file || disabled) return;
    if (file.size > maxSize) {
      setFileError(`文件超过 ${Math.round(maxSize / 1024 / 1024)} MB，请选择较小的文件`);
      return;
    }
    const formats = accept.toLowerCase().split(',').map((format) => format.trim()).filter(Boolean);
    const name = file.name.toLowerCase();
    const mime = file.type.toLowerCase();
    if (formats.length && !formats.some((format) =>
      format.startsWith('.') ? name.endsWith(format) :
        format.endsWith('/*') ? mime.startsWith(format.slice(0, -1)) : mime === format
    )) {
      setFileError(`文件格式不支持，可选择 ${accept}`);
      return;
    }
    setFileError('');
    onFile(file);
  }
  return <div className={cx('drop-zone', drag && 'drag')} onDragOver={(e) => { e.preventDefault(); if (!disabled) setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }} onClick={() => inputRef.current?.click()} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inputRef.current?.click(); } }} role="button" tabIndex={0} aria-disabled={disabled || undefined} aria-label={label ?? '上传文件'}>
    <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{label ?? '拖拽文件到此处，或点击选择'}</div>
    <div className="caption" style={{ marginTop: 4 }}>{hint ?? `支持 ${accept}；单个文件不超过 ${Math.round(maxSize / 1024 / 1024)}MB`}</div>
    <input ref={inputRef} type="file" accept={accept} className="sr-only" aria-hidden="true" tabIndex={-1} disabled={disabled} onClick={(event) => event.stopPropagation()} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    {progress != null && <div className="progress" style={{ marginTop: 8 }} role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>}
    {progressText && <div className="caption" style={{ marginTop: 8 }}>{progressText}</div>}
    {(fileError || error) && <div className="field-error" role="alert" style={{ marginTop: 6 }}>{fileError || error}</div>}
  </div>;
}
