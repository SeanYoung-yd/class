import React, { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function PageHeader({ eyebrow, title, id, sub, actions, children }: { eyebrow?: string; title: ReactNode; id?: string; sub?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}{id && <span className="id mono">{id}</span>}</h1>
        {sub && <div className="sub">{sub}</div>}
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
    empty: ['暂无数据', '调整筛选条件或先创建一条记录。'],
    error: ['加载失败', '请重试；如持续失败请记录 traceId。'],
    forbidden: ['当前角色无此操作权限', '请使用具备相应权限的账号。'],
    locked: ['任务点尚未解锁', '完成前置任务点后自动解锁。'],
    loading: ['正在加载', '数据加载中，请稍候。'],
    pending: ['待提供/待核对', '证据或条款尚未提供，不计为已通过。'],
    readonly: ['只读视图', '当前模式不产生写操作。']
  };
  const [t, d] = defaults[kind];
  if (kind === 'loading') return <div className="state-view" aria-busy="true"><div className="skeleton sk-line" style={{ width: '32%', margin: '0 auto 10px' }} /><div className="skeleton sk-line" style={{ width: '58%', margin: '0 auto' }} /><div className="state-title" style={{ marginTop: 12 }}>{title ?? t}</div></div>;
  return (
    <div className={cx('state-view', kind)} role={kind === 'error' ? 'alert' : 'status'}>
      <div className="state-title">{title ?? t}</div>
      <div>{description ?? d}</div>
      {traceId && <div className="caption" style={{ marginTop: 6 }}>traceId: {traceId}</div>}
      {actions && <div className="state-actions">{actions}</div>}
    </div>
  );
}
export function Loading() { return <StateView kind="loading" />; }
export function Empty({ title, description, actions }: { title?: string; description?: ReactNode; actions?: ReactNode }) { return <StateView kind="empty" title={title} description={description} actions={actions} />; }

export function DemoBadge({ type = '演示数据', children }: { type?: string; children?: ReactNode }) {
  return <span className="demo-badge" title="演示环境结果，不代表真实采集或生产数据">{children ?? type}</span>;
}
export function SpecBadge({ specValid, durationSec, microcourse, reason }: { specValid: boolean; durationSec?: number; microcourse?: boolean; reason?: string }) {
  if (!specValid) return <span className="spec-badge" title={reason ?? '未执行 ffprobe/字幕扫描'}>未校验</span>;
  if (microcourse && durationSec != null) {
    return durationSec >= 300 && durationSec <= 900 ? <span className="tag green">微课 5–15 分钟合规</span> : <span className="tag red">不合规</span>;
  }
  return <span className="tag green">合规</span>;
}
export function AiBadge({ source = 'cached' }: { source?: string }) { return <span className="demo-badge ai">AI 生成 · {source === 'live' ? '实时代理' : '缓存结果'}</span>; }
export function ReviewBadge({ status, reviewer, reviewedAt }: { status: string; reviewer?: string | null; reviewedAt?: string | null }) {
  const map: Record<string, string> = { pending: '待人工审核', approved: '已审核通过', rejected: '已驳回' };
  const cls = status === 'rejected' ? 'reject' : status === 'pending' ? 'review' : '';
  return <span className={cx('demo-badge', cls)} title={reviewer ? `审核人：${reviewer} ${reviewedAt ?? ''}` : '尚未审核'}>{map[status] ?? status}</span>;
}
export function NonDemoTag() { return <span className="demo-badge nondemo">非演示能力 · 不计 16 分</span>; }
export function StatusTag({ status }: { status: string }) {
  const map: Record<string, string> = { 已发布: 'green', 已阅: 'green', 成功: 'green', 已完成: 'green', 已下发: 'blue', 进行中: 'blue', 待阅: 'orange', 待下发: 'orange', 待核对: 'orange', 待验收: 'orange', 草稿: 'gray', 失败: 'red', 阻断: 'red', 已驳回: 'red', matched: 'green', failed: 'red', success: 'green', pending: 'orange', approved: 'green', rejected: 'red', running: 'blue', queued: 'gray', succeeded: 'green' };
  return <span className={cx('tag', map[status] ?? 'gray')}>{status}</span>;
}
export function Progress({ value, tone = 'blue', label }: { value: number; tone?: 'blue'|'green'|'orange'|'red'; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return <div><div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label ?? '进度'}><span style={{ width: `${v}%` }} className={tone === 'blue' ? '' : tone} /></div>{label && <div className="caption" style={{ marginTop: 3 }}>{label}</div>}</div>;
}
export function Meter({ label, value, max = 100 }: { label: string; value: number; max?: number }) {
  return <div className="meter-row"><span className="truncate">{label}</span><div className="bar"><span style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div><span className="mono" style={{ textAlign: 'right' }}>{value}</span></div>;
}

export type Column<T> = { key: string; title: ReactNode; render?: (row: T, index: number) => ReactNode; align?: 'left'|'right'; width?: number|string; sortable?: boolean };
export function DataTable<T extends { id?: string }>({ columns, rows, caption, rowKey, empty, onRowClick, selectedKey }: { columns: Column<T>[]; rows: T[]; caption?: string; rowKey?: (row: T, i: number) => string; empty?: ReactNode; onRowClick?: (row: T) => void; selectedKey?: string }) {
  if (!rows.length) return <>{empty ?? <Empty />}</>;
  return (
    <div className="table-wrap">
      <table className="data">
        {caption && <caption>{caption}</caption>}
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={c.align === 'right' ? 'num' : undefined} style={{ width: c.width }}>{c.title}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, i) => {
            const key = rowKey ? rowKey(row, i) : (row.id ?? String(i));
            return <tr key={key} onClick={onRowClick ? () => onRowClick(row) : undefined} style={{ cursor: onRowClick ? 'pointer' : undefined }} className={selectedKey === key ? 'selected-row' : undefined}>{columns.map((c) => <td key={c.key} className={c.align === 'right' ? 'num' : undefined}>{c.render ? c.render(row, i) : String((row as any)[c.key] ?? '')}</td>)}</tr>;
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
  const isControl = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type);
  const control = isControl ? cloneElement(children as React.ReactElement<any>, { id: autoId, 'aria-describedby': error ? errId : undefined, 'aria-invalid': error ? true : undefined }) : children;
  return <div className="field"><label htmlFor={isControl ? autoId : undefined}>{label}</label>{control}{hint && !error && <div className="caption">{hint}</div>}{error && <div className="field-error" role="alert" id={errId}>{error}</div>}</div>;
}

export function Modal({ open, title, onClose, children, footer, wide }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'Tab' && ref.current) {
      const nodes = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!nodes.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }};
    document.addEventListener('keydown', onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('button, input, select, textarea')?.focus(), 30);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return <div className="modal-mask" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : '对话框'} ref={ref}><div className="modal-head"><h2 style={{ fontSize: 16 }}>{title}</h2><button className="close-btn" aria-label="关闭对话框" onClick={onClose}>×</button></div><div className="modal-body">{children}</div>{footer && <div className="modal-foot">{footer}</div>}</div></div>;
}
export function ConfirmDialog({ open, title, impact, confirmText = '确认执行', danger, onCancel, onConfirm, busy }: { open: boolean; title: string; impact: ReactNode; confirmText?: string; danger?: boolean; onCancel: () => void; onConfirm: () => void; busy?: boolean }) {
  return <Modal open={open} title={title} onClose={onCancel} footer={<><button className="btn" onClick={onCancel}>取消</button><button className={cx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onConfirm} disabled={busy}>{busy ? '处理中…' : confirmText}</button></>}><div className="notice warn" style={{ marginBottom: 12 }}>此操作会影响演示数据，请确认影响范围。</div><div>{impact}</div></Modal>;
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
  return <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '10px 18px', margin: 0 }}>{items.map(([k, v]) => <div key={k}><dt className="caption">{k}</dt><dd style={{ margin: 0, fontSize: 13 }}>{v}</dd></div>)}</dl>;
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

export function MiniBars({ data, width = 360, height = 140, color = '#1B4F8A' }: { data: { label: string; value: number; max?: number }[]; width?: number; height?: number; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.max ?? d.value));
  const bw = width / Math.max(1, data.length);
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="柱状图" style={{ width: '100%', height: 'auto' }}>
    {data.map((d, i) => {
      const h = (d.value / max) * (height - 34);
      return <g key={d.label}><rect x={i * bw + bw * 0.18} y={height - 22 - h} width={bw * 0.64} height={h} rx={3} fill={color} /><text x={i * bw + bw / 2} y={height - 8} textAnchor="middle" fontSize="8" fill="#5B6675">{d.label}</text><text x={i * bw + bw / 2} y={height - 26 - h} textAnchor="middle" fontSize="8" fill="#1F2937">{d.value}</text></g>;
    })}
  </svg>;
}
export function Sparkline({ values, width = 240, height = 54 }: { values: number[]; width?: number; height?: number }) {
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * (width - 8) + 4},${height - 4 - ((v - min) / Math.max(1, max - min)) * (height - 12)}`).join(' ');
  return <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="趋势线" style={{ width: '100%', height: 'auto' }}><polyline points={pts} fill="none" stroke="#1B4F8A" strokeWidth="2" /><polyline points={`4,${height - 4} ${pts} ${width - 4},${height - 4}`} fill="rgba(27,79,138,.08)" stroke="none" /></svg>;
}
