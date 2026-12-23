import { useEffect, useId, useRef, useState } from 'react';
import { Card, Field, cx } from '@/components/ui';
import { conditionLabel, type Condition, type Edge, type PracticeRole } from '@/domain/learningPractice';
import { practiceId } from '@/domain/learningPracticeTemplates';

export const splitTags = (value: string) => value.split(/[、，,\n]+/).map((item) => item.trim()).filter(Boolean);

export function TextField({ label, value, onChange, area, maxLength = 120 }: {
  label: string; value: string; onChange: (value: string) => void; area?: boolean; maxLength?: number;
}) {
  const id = useId();
  return <Field label={label}>
    {area ? <textarea id={id} className="textarea" rows={3} maxLength={maxLength === 120 ? 4000 : maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
      : <input id={id} className="input" maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />}
  </Field>;
}

export function ListField({ label, values, onChange, maxLength = 500 }: {
  label: string; values: string[]; onChange: (value: string[]) => void; maxLength?: number;
}) {
  const [text, setText] = useState<string | null>(null);
  return <TextField label={label} value={text ?? values.join('、')} maxLength={maxLength} onChange={(next) => {
    setText(next);
    onChange(splitTags(next));
  }} />;
}

export function SelectField<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void;
}) {
  const id = useId();
  return <Field label={label}>
    <select className="select" id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
      {options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  </Field>;
}

const conditions = [
  ['submit', '提交后完成'], ['keyword', '包含关键词'], ['score', '达到阈值'], ['turns', '达到对话轮次'],
] as const;

export function ConditionField({ label = '完成条件', condition, onChange }: {
  label?: string; condition: Condition; onChange: (condition: Condition) => void;
}) {
  const id = useId();
  return <div className="practice-condition">
    <SelectField label={label} value={condition.kind} options={conditions} onChange={(kind) => {
      if (kind === 'keyword') onChange({ kind, value: '' });
      else if (kind === 'score') onChange({ kind, value: 80 });
      else if (kind === 'turns') onChange({ kind, value: 1 });
      else onChange({ kind });
    }} />
    {condition.kind === 'keyword' && <TextField label="关键词" value={condition.value} onChange={(value) => onChange({ kind: 'keyword', value })} />}
    {(condition.kind === 'score' || condition.kind === 'turns') && <Field label={condition.kind === 'score' ? '分数阈值' : '轮次阈值'}>
      <input className="input" id={id} type="number" min={condition.kind === 'score' ? 0 : 1} max={condition.kind === 'score' ? 100 : 20} value={condition.value} onChange={(event) => onChange({ kind: condition.kind, value: Number(event.target.value) })} />
    </Field>}
  </div>;
}

export function RoleAvatar({ role }: { role: Pick<PracticeRole, 'avatar' | 'name'> }) {
  const safeImage = /^https:\/\//i.test(role.avatar);
  return <span className="practice-avatar" aria-hidden="true">{safeImage
    ? <img alt="" src={role.avatar} referrerPolicy="no-referrer" />
    : (role.avatar || role.name).slice(0, 2)}</span>;
}

export function RoleEditor({ roles, onChange, max = 10, remove, selected: highlighted }: {
  roles: PracticeRole[]; onChange: (roles: PracticeRole[]) => void; max?: number; remove?: (id: string) => void; selected?: string;
}) {
  const [selection, choose] = useState(highlighted ?? roles[0]?.id);
  const role = roles.find(({ id }) => id === selection) ?? roles[0];
  return <div className="stack">
    <div className="row practice-role-grid">
      {roles.map((entry) => <button className={cx('practice-role', role?.id === entry.id && 'is-selected')} onClick={() => choose(entry.id)} key={entry.id}>
        <RoleAvatar role={entry} /><span><b>{entry.name}</b><small>{entry.identity} · {entry.agent ? '智能体' : '学生角色'}</small></span>
      </button>)}
      <button className="btn btn-sm" disabled={roles.length >= max} onClick={() => {
        const id = practiceId();
        onChange([...roles, { id, name: '新角色', identity: '角色身份', personality: '请填写角色性格', avatar: '', agent: true }]);
        choose(id);
      }}>＋ 添加角色</button>
    </div>
    {role && (() => {
      const change = (update: Partial<PracticeRole>) => onChange(roles.map((entry) => entry.id === role.id ? { ...entry, ...update } : entry));
      return <div className="practice-form-grid">
        <TextField label="角色名" value={role.name} onChange={(name) => change({ name })} />
        <TextField label="身份" value={role.identity} onChange={(identity) => change({ identity })} />
        <TextField label="性格" value={role.personality} onChange={(personality) => change({ personality })} />
        <TextField label="头像（文字或 HTTPS 图片）" value={role.avatar} maxLength={240} onChange={(avatar) => change({ avatar })} />
        <label className="check"><input type="checkbox" checked={role.agent} onChange={(event) => change({ agent: event.target.checked })} />由智能体操控</label>
        <button className="btn btn-sm" onClick={() => remove ? remove(role.id) : onChange(roles.filter(({ id }) => id !== role.id))}>删除角色</button>
      </div>;
    })()}
  </div>;
}

type MapNode = { id: string; title: string; x: number; y: number; subtitle?: string };
const canvasWidth = 870;
const nodeWidth = 148;
const nodeHeight = 68;

export function PracticeMap({ nodes, edges, active, path = [], onSelect, onMove, title }: {
  nodes: MapNode[]; edges: Edge[]; active?: string; path?: string[];
  onSelect?: (id: string) => void; onMove?: (id: string, x: number, y: number) => void; title: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const height = Math.max(270, ...nodes.map(({ y }) => y + 100));
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !canvas.current) return;
    const ratio = Math.max(1, window.devicePixelRatio);
    canvas.current.width = canvasWidth * ratio;
    canvas.current.height = height * ratio;
    ctx.scale(ratio, ratio);
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const { from, to, condition } of edges) {
      const source = nodes.find(({ id }) => id === from);
      const target = nodes.find(({ id }) => id === to);
      if (!source || !target) continue;
      const forward = target.x >= source.x;
      const start = { x: source.x + (forward ? nodeWidth : 0), y: source.y + nodeHeight / 2 };
      const end = { x: target.x + (forward ? 0 : nodeWidth), y: target.y + nodeHeight / 2 };
      const horizontal = (start.x + end.x) / 2;
      const direction = forward ? 1 : -1;
      const traversed = path.some((id, index) => id === from && path[index + 1] === to);
      ctx.strokeStyle = ctx.fillStyle = traversed ? '#168765' : '#7692ad';
      ctx.lineWidth = traversed ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.bezierCurveTo(horizontal, start.y, horizontal, end.y, end.x, end.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - direction * 8, end.y - 4);
      ctx.lineTo(end.x - direction * 8, end.y + 4);
      ctx.closePath();
      ctx.fill();
      const label = conditionLabel(condition);
      const textWidth = Math.min(170, ctx.measureText(label).width + 16);
      const midY = (start.y + end.y) / 2 - 15;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(horizontal - textWidth / 2, midY - 9, textWidth, 18);
      ctx.fillStyle = '#344c63';
      ctx.fillText(label, horizontal, midY, 154);
    }
  }, [nodes, edges, path, height]);
  return <div className="practice-map-wrap" role="group" aria-label={title}>
    <div className="practice-map" ref={stage} style={{ height }}>
      <canvas ref={canvas} aria-hidden="true" style={{ width: canvasWidth, height }} />
      {nodes.map((node, index) => <button key={node.id} type="button"
        className={cx('practice-map-node', active === node.id && 'is-selected', path.includes(node.id) && 'is-visited')}
        style={{ left: node.x, top: node.y }}
        onClick={() => onSelect?.(node.id)}
        onKeyDown={(event) => {
          if (!onMove || !event.key.startsWith('Arrow')) return;
          event.preventDefault();
          const dx = event.key === 'ArrowLeft' ? -10 : event.key === 'ArrowRight' ? 10 : 0;
          const dy = event.key === 'ArrowUp' ? -10 : event.key === 'ArrowDown' ? 10 : 0;
          onMove(node.id, Math.max(0, Math.min(720, node.x + dx)), Math.max(0, Math.min(650, node.y + dy)));
        }}
        onPointerDown={(event) => {
          if (!onMove) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startX: event.clientX, startY: event.clientY, x: node.x, y: node.y };
          onSelect?.(node.id);
        }}
        onPointerMove={(event) => {
          const origin = drag.current;
          if (!onMove || !origin || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          onMove(node.id, Math.max(0, Math.min(720, origin.x + event.clientX - origin.startX)), Math.max(0, Math.min(650, origin.y + event.clientY - origin.startY)));
        }}
        onLostPointerCapture={() => { drag.current = null; }}>
        <small>{node.subtitle ?? '章节 ' + (index + 1)}</small><b>{node.title}</b>
      </button>)}
    </div>
  </div>;
}

export function EdgeEditor({ nodes, edges, onChange, label }: {
  nodes: { id: string; title: string }[]; edges: Edge[]; onChange: (edges: Edge[]) => void; label: string;
}) {
  const options = nodes.map(({ id, title }) => [id, title] as const);
  return <Card title={label} meta="先检查有条件的分支，再检查无条件分支" actions={<button className="btn btn-sm" disabled={nodes.length < 2 || edges.length >= 30} onClick={() => onChange([
    ...edges, { id: practiceId(), from: nodes[0].id, to: nodes[1].id, condition: { kind: 'submit' } },
  ])}>＋ 添加连线</button>}>
    {edges.length ? <div className="stack">{edges.map((edge) => {
      const change = (update: Partial<Edge>) => onChange(edges.map((entry) => entry.id === edge.id ? { ...entry, ...update } : entry));
      return <div className="practice-edge-row" key={edge.id}>
        <SelectField label="起点" value={edge.from} options={options} onChange={(from) => change({ from })} />
        <SelectField label="后续节点" value={edge.to} options={options} onChange={(to) => change({ to })} />
        <ConditionField label="流转条件" condition={edge.condition} onChange={(condition) => change({ condition })} />
        <button className="btn btn-sm" onClick={() => onChange(edges.filter(({ id }) => edge.id !== id))}>删除连线</button>
      </div>;
    })}</div> : <p className="caption">此流程没有连线</p>}
  </Card>;
}
