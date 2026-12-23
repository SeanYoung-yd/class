import { useState } from 'react';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { Card, InfoNote, Loading, Tabs, cx } from '@/components/ui';
import { nodeTypes, outputFields, type Chain, type ChainNode, type PracticeRole } from '@/domain/learningPractice';
import { useAsyncAction } from '../common';
import { ConditionField, EdgeEditor, PracticeMap, RoleEditor, SelectField, TextField } from './PracticeFields';
import { blankNode, practiceId } from '@/domain/learningPracticeTemplates';
import type { PracticeRequest } from './learningPracticeApi';

const steps = ['新建', '角色库', '节点', '连线', '记忆配置', '评估标准', '发布'];
const typeOptions = Object.entries(nodeTypes) as [ChainNode['type'], string][];
type Mapping = Chain['mappings'][number];
const fieldOptions = Object.entries(outputFields) as [Mapping['output'], string][];

export function chainNodes(config: Chain) {
  return config.nodes.map((node) => ({ ...node, subtitle: nodeTypes[node.type] }));
}

export function ChainEditor({ config, change, api, queryKey, onPublish }: {
  config: Chain; change: (config: Chain) => void; api: PracticeRequest; queryKey: QueryKey; onPublish: () => void;
}) {
  const [step, setStep] = useState(2);
  const [selected, setSelected] = useState(config.nodes[0].id);
  const node = config.nodes.find(({ id }) => id === selected) ?? config.nodes[0];
  const update = (id: string, value: Partial<ChainNode>) => change({ ...config, nodes: config.nodes.map((item) => item.id === id ? { ...item, ...value } : item) });
  const [roleTab, setRoleTab] = useState('chain');
  const [courseRoles, setCourseRoles] = useState<PracticeRole[] | null>(null);
  const { run, busy, error } = useAsyncAction();
  const library = useQuery({ queryKey: [...queryKey, 'course-roles'], queryFn: api.courseRoles, enabled: step === 1 && roleTab === 'course' });
  const libraryRoles = courseRoles ?? library.data ?? [];
  const entries = config.nodes.map(({ id, title }) => [id, title] as const);
  const updateMapping = (id: string, value: Partial<Mapping>) => change({ ...config, mappings: config.mappings.map((item) => item.id === id ? { ...item, ...value } : item) });

  return <div className="stack">
    <nav className="practice-seven" aria-label="任务链七步流程">
      {steps.map((name, index) => <button className={cx('practice-step', step === index && 'is-selected')} aria-current={step === index ? 'step' : undefined} onClick={() => setStep(index)} key={name}><span>{index + 1}</span>{name}</button>)}
    </nav>
    {step === 0 && <Card title="任务链基本信息"><div className="stack">
      <TextField label="任务名称" value={config.title} onChange={(title) => change({ ...config, title })} />
      <TextField label="任务链说明" area value={config.overview} onChange={(overview) => change({ ...config, overview })} />
    </div></Card>}
    {step === 1 && <Card title="角色库管理">
      <Tabs value={roleTab} onChange={setRoleTab} items={[{ key: 'chain', label: '任务链角色库' }, { key: 'course', label: '课程角色库' }]} />
      {roleTab === 'chain' ? <RoleEditor roles={config.roles} max={12} onChange={(roles) => change({ ...config, roles })} remove={(role) => change({
        ...config, roles: config.roles.filter(({ id }) => id !== role), nodes: config.nodes.map((entry) => ({ ...entry, roles: entry.roles.filter((id) => id !== role) })),
      })} /> : library.isLoading ? <Loading /> : <div className="stack">
        <RoleEditor roles={libraryRoles} max={30} onChange={setCourseRoles} />
        <div className="row"><button className="btn btn-primary" disabled={busy || courseRoles === null} onClick={async () => {
          const result = await run(() => api.saveCourseRoles(libraryRoles), '课程角色库已保存');
          if (result) { await library.refetch(); setCourseRoles(null); }
        }}>保存课程角色库</button>
        {libraryRoles.map((role) => <button className="btn btn-sm" disabled={config.roles.some(({ id }) => id === role.id) || config.roles.length >= 12} key={role.id} onClick={() => change({ ...config, roles: [...config.roles, { ...role }] })}>{'添加「' + role.name + '」到任务链'}</button>)}</div>
        {(error || library.isError) && <InfoNote tone="danger">{error || '课程角色库读取失败'}</InfoNote>}
      </div>}
    </Card>}
    {(step === 2 || step === 3) && <>
      <Card title="任务链画布" meta="拖动节点调整位置，点击节点查看配置" actions={<button className="btn btn-sm" disabled={config.nodes.length >= 12} onClick={() => {
        const next = blankNode('新节点', config.nodes.length);
        change({ ...config, nodes: [...config.nodes, next] });
        setSelected(next.id);
        setStep(2);
      }}>＋ 添加节点</button>}>
        <PracticeMap title="可拖拽任务链节点画布" nodes={chainNodes(config)} edges={config.edges} active={node.id} onSelect={setSelected} onMove={(id, x, y) => update(id, { x, y })} />
      </Card>
      {step === 2 && <Card title={nodeTypes[node.type] + '节点配置'} meta={node.type === 'dialog' ? '九项配置' : undefined} actions={
        <button className="btn btn-sm" disabled={config.nodes.length <= 1} onClick={() => change({
          ...config, nodes: config.nodes.filter(({ id }) => id !== node.id), edges: config.edges.filter(({ to, from }) => to !== node.id && from !== node.id), mappings: config.mappings.filter(({ to, from }) => to !== node.id && from !== node.id),
        })}>删除节点</button>
      }>
        <div className="practice-node-type"><SelectField label="节点类型" value={node.type} options={typeOptions} onChange={(type) => update(node.id, { type })} /></div>
        <div className="practice-node-fields" key={node.id}>
          <TextField label="任务名称" value={node.title} onChange={(title) => update(node.id, { title })} />
          <fieldset className="practice-role-checks"><legend>出场角色</legend>
            {config.roles.length ? config.roles.map((role) => <label key={role.id} className="check"><input type="checkbox" checked={node.roles.includes(role.id)} onChange={(event) => update(node.id, { roles: event.target.checked ? [...node.roles, role.id] : node.roles.filter((id) => id !== role.id) })} />{role.name}</label>) : <button className="link-btn" onClick={() => setStep(1)}>打开角色库</button>}
          </fieldset>
          <TextField label="记忆输入" value={node.memory} onChange={(memory) => update(node.id, { memory })} />
          <TextField label="任务要求" area value={node.requirements} onChange={(requirements) => update(node.id, { requirements })} />
          <TextField label="剧情内容" area value={node.plot} onChange={(plot) => update(node.id, { plot })} />
          <TextField label="开场白" area value={node.opening} onChange={(opening) => update(node.id, { opening })} />
          <TextField label="情景提示" area value={node.hint} onChange={(hint) => update(node.id, { hint })} />
          <TextField label="评分标准" area value={node.rubric} onChange={(rubric) => update(node.id, { rubric })} />
          <ConditionField condition={node.condition} onChange={(condition) => update(node.id, { condition })} />
        </div>
      </Card>}
      {step === 3 && <EdgeEditor label="条件分支" nodes={config.nodes} edges={config.edges} onChange={(edges) => change({ ...config, edges })} />}
    </>}
    {step === 4 && <Card title="记忆映射" meta="运行时把实际完成的上游节点结果传入下游" actions={<button className="btn btn-sm" disabled={config.nodes.length < 2 || config.mappings.length >= 36} onClick={() => change({
      ...config, mappings: [...config.mappings, { id: practiceId(), from: config.nodes[0].id, to: config.nodes[1].id, output: 'response', input: '记忆输入 ' + (config.mappings.length + 1) }],
    })}>＋ 添加映射</button>}>
      <div className="stack">{config.mappings.map((mapping) => <div className="practice-mapping-row" key={mapping.id}>
        <SelectField label="上游节点" value={mapping.from} options={entries} onChange={(from) => updateMapping(mapping.id, { from })} />
        <SelectField label="输出字段" value={mapping.output} options={fieldOptions} onChange={(output) => updateMapping(mapping.id, { output })} />
        <b className="practice-map-arrow" aria-hidden="true">→</b>
        <SelectField label="下游节点" value={mapping.to} options={entries} onChange={(to) => updateMapping(mapping.id, { to })} />
        <TextField label="记忆输入字段" value={mapping.input} onChange={(input) => updateMapping(mapping.id, { input })} />
        <button className="btn btn-sm" onClick={() => change({ ...config, mappings: config.mappings.filter(({ id }) => id !== mapping.id) })}>移除</button>
      </div>)}
      {!config.mappings.length && <p className="caption">尚未配置记忆映射</p>}</div>
    </Card>}
    {step === 5 && <Card title="评估标准">
      <div className="stack">
        <TextField label="综合评价口径" area value={config.criteria} onChange={(criteria) => change({ ...config, criteria })} />
        <p className="caption">节点得分按评分关键项覆盖计算。综合得分按实际完成节点的得分等权平均。</p>
        <div className="practice-form-grid">{config.nodes.map((item) => <TextField key={item.id} label={item.title + ' · 评分关键项（用顿号分隔）'} area value={item.rubric} onChange={(rubric) => update(item.id, { rubric })} />)}</div>
      </div>
    </Card>}
    {step === 6 && <Card title="发布任务链" meta={config.published ? '已发布' : '未发布'} actions={<button className="btn btn-primary" onClick={onPublish}>{config.published ? '保存发布版本' : '发布任务链'}</button>}>
      <dl className="practice-publish-summary">
        <div><dt>任务名称</dt><dd>{config.title}</dd></div><div><dt>流程节点</dt><dd>{config.nodes.length}</dd></div>
        <div><dt>条件连线</dt><dd>{config.edges.length}</dd></div><div><dt>记忆映射</dt><dd>{config.mappings.length}</dd></div>
      </dl>
      <p>发布后已获得该任务点学习权限的学生可进入。</p>
    </Card>}
  </div>;
}
