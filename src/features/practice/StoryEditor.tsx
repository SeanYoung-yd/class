import { useState } from 'react';
import { Card, Tabs } from '@/components/ui';
import type { Story } from '@/domain/learningPractice';
import { ConditionField, EdgeEditor, ListField, PracticeMap, RoleAvatar, RoleEditor, SelectField, TextField } from './PracticeFields';
import { practiceId } from '@/domain/learningPracticeTemplates';

export function storyNodes(config: Story) {
  const levels = new Map([[config.chapters[0].id, 0]]);
  for (let index = 0; index < config.chapters.length; index += 1) {
    for (const { from, to } of config.edges) {
      if (levels.has(from) && !levels.has(to)) levels.set(to, Math.min(3, levels.get(from)! + 1));
    }
  }
  const rows = [0, 0, 0, 0];
  return config.chapters.map(({ id, title }) => {
    const col = levels.get(id) ?? 3;
    return { id, title, x: 24 + col * 222, y: 40 + rows[col]++ * 100 };
  });
}

function completedPaths(config: Story) {
  const paths: string[][] = [];
  function visit(id: string, path: string[]) {
    if (path.includes(id) || paths.length >= 120) return;
    const next = [...path, id];
    const children = [...new Set(config.edges.filter(({ from }) => id === from).map(({ to }) => to))];
    if (!children.length) paths.push(next);
    else for (const child of children) visit(child, next);
  }
  visit(config.chapters[0].id, []);
  return paths;
}

export function StoryEditor({ config, change }: { config: Story; change: (config: Story) => void }) {
  const [tab, setTab] = useState('edit');
  const [selected, setSelected] = useState(config.chapters[0].id);
  const chapter = config.chapters.find(({ id }) => id === selected) ?? config.chapters[0];
  const update = (value: Partial<Story['chapters'][number]>) => change({ ...config, chapters: config.chapters.map((entry) => entry.id === chapter.id ? { ...entry, ...value } : entry) });
  const paths = completedPaths(config);
  return <div className="stack">
    <Card><TextField label="任务名称" value={config.title} onChange={(title) => change({ ...config, title })} /></Card>
    <Tabs value={tab} onChange={setTab} items={[{ key: 'edit', label: '角色与章节' }, { key: 'map', label: '故事地图与分支' }, { key: 'achievements', label: '成就卡' }]} />
    {tab === 'edit' && <>
      <Card title="故事角色" meta="一名学生角色与至少两名智能体角色"><RoleEditor roles={config.roles} onChange={(roles) => change({ ...config, roles })} /></Card>
      <div className="practice-setup-grid">
        <Card title="章节列表" actions={<button className="btn btn-sm" disabled={config.chapters.length >= 12} onClick={() => {
          const id = practiceId();
          change({ ...config, chapters: [...config.chapters, { id, title: '新章节', plot: '填写章节剧情。', points: ['课堂知识点'], condition: { kind: 'submit' } }] });
          setSelected(id);
        }}>＋ 新增章节</button>}>
          <div className="stack">{config.chapters.map((entry, index) => <button key={entry.id} className={'btn ' + (entry.id === chapter.id ? 'btn-primary' : '')} onClick={() => setSelected(entry.id)}>{index + 1} · {entry.title}</button>)}</div>
        </Card>
        <Card title="章节编辑" actions={<button className="btn btn-sm" disabled={config.chapters.length <= 1} onClick={() => change({
          ...config, chapters: config.chapters.filter(({ id }) => id !== chapter.id), edges: config.edges.filter(({ from, to }) => from !== chapter.id && to !== chapter.id), achievements: config.achievements.filter(({ path }) => !path.includes(chapter.id)),
        })}>删除章节</button>}>
          <div className="stack" key={chapter.id}>
            <TextField label="章节名称" value={chapter.title} onChange={(title) => update({ title })} />
            <TextField label="剧情正文" area value={chapter.plot} onChange={(plot) => update({ plot })} />
            <ListField label="关联知识点标签（用顿号分隔）" values={chapter.points} onChange={(points) => update({ points })} />
            <div className="row">{chapter.points.map((point, index) => <span className="tag blue" key={index}>{point}</span>)}</div>
            <ConditionField condition={chapter.condition} onChange={(condition) => update({ condition })} />
          </div>
        </Card>
      </div>
    </>}
    {tab === 'map' && <div className="stack">
      <Card title="故事地图总览" meta={config.roles.length + ' 个角色 · ' + config.chapters.length + ' 个章节 · ' + config.edges.length + ' 条条件连线'}>
        <div className="practice-overview">
          <div><b>角色</b>{config.roles.map((role) => <div key={role.id}><RoleAvatar role={role} /> {role.name}<small>{role.identity}</small></div>)}</div>
          <div><b>章节</b>{config.chapters.map((item, index) => <button className="link-btn" key={item.id} onClick={() => setSelected(item.id)}>{index + 1} · {item.title}</button>)}</div>
          <div><b>分支剧情</b><PracticeMap title="剧情分支连线图" nodes={storyNodes(config)} edges={config.edges} active={selected} onSelect={setSelected} /></div>
        </div>
      </Card>
      <EdgeEditor nodes={config.chapters} edges={config.edges} onChange={(edges) => change({ ...config, edges })} label="章节分支条件" />
    </div>}
    {tab === 'achievements' && <Card title="成就卡配置" meta="绑定章节路径 · 完成对应结局后解锁" actions={<button className="btn btn-sm" disabled={!paths.length || config.achievements.length >= 12} onClick={() => change({
      ...config, achievements: [...config.achievements, { id: practiceId(), path: paths[0], title: '新成就', icon: '🏅' }],
    })}>＋ 添加成就卡</button>}>
      <div className="practice-achievement-grid">{config.achievements.map((achievement) => {
        const updateAchievement = (value: Partial<Story['achievements'][number]>) => change({ ...config, achievements: config.achievements.map((entry) => entry.id === achievement.id ? { ...entry, ...value } : entry) });
        const options = paths.map((path) => [path.join('/'), path.map((id) => config.chapters.find((entry) => entry.id === id)?.title).join(' → ')] as const);
        return <div className="practice-achievement" key={achievement.id}>
          <div className="practice-achievement-icon">{achievement.icon}</div>
          <TextField label="成就名称" value={achievement.title} onChange={(title) => updateAchievement({ title })} />
          <TextField label="成就图标" value={achievement.icon} maxLength={12} onChange={(icon) => updateAchievement({ icon })} />
          <SelectField label="绑定路径" value={achievement.path.join('/')} options={options} onChange={(path) => updateAchievement({ path: path.split('/') })} />
          <button className="btn btn-sm" onClick={() => change({ ...config, achievements: config.achievements.filter(({ id }) => id !== achievement.id) })}>移除成就卡</button>
        </div>;
      })}</div>
    </Card>}
  </div>;
}
