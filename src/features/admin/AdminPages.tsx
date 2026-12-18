import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, DataTable, StatCard, Toggle, Field, ConfirmDialog, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { ACADEMIC_SEARCH_LABEL, AI_MODE_LABEL, CAPTURE_MODE_LABEL, RECOGNITION_MODE_LABEL, SSO_MODE_LABEL, businessValueLabel, keyOfLabel } from '@/data/labels';

const EVIDENCE_STATUS: Record<string, string> = { provided: '已提供', pending: '待提供', not_applicable: '不适用' };

export function CompliancePage() {
  const q = useQuery({ queryKey: ['compliance'], queryFn: () => api.admin.compliance() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="平台设置 · 合规材料" title="合规材料清单" sub="未取得证书、测评或联调结果时保持待提供，不显示已完成。" actions={<button className="btn" onClick={() => window.print()}>导出/打印</button>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="材料项" value={q.data?.items?.length ?? 6} /><StatCard label="已提供" value={q.data?.provided ?? 0} /><StatCard label="待提供" value={q.data?.pending ?? 6} /><StatCard label="完成度" value={`${Math.round((q.data?.completeness ?? 0) * 100)}%`} note="不含不适用" /></div>
    <Card title="材料清单" meta="状态：已提供 / 待提供 / 不适用">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.code} columns={[
        { key: 'title', title: '材料项' },
        { key: 'status', title: '状态', render: (r: any) => <span className={cx('tag', r.status === 'provided' ? 'green' : r.status === 'not_applicable' ? 'gray' : 'orange')}>{EVIDENCE_STATUS[r.status] ?? '待提供'}</span> },
        { key: 'evidencePath', title: '文件位置', render: (r: any) => r.evidencePath ? <span className="mono">{r.evidencePath}</span> : <span className="caption">—</span> },
        { key: 'owner', title: '负责人' }, { key: 'note', title: '说明' }, { key: 'updatedAt', title: '更新', render: (r: any) => fmtDate(r.updatedAt) }
      ]} />
      <div className="notice warn" style={{ marginTop: 10 }}>登记“已提供”时必须填写真实文件位置；没有材料时保持待提供。</div>
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>AI 内容审核、统一认证与教务同步分别在对应页面查看。</InfoNote></div>
  </div>;
}

export function TenderResponsePage() {
  const q = useQuery({ queryKey: ['tender'], queryFn: () => api.admin.tender() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="平台设置 · 采购条款" title="采购条款响应" sub="条款原文以采购文件为准；未提供原件的条目统一标注待核对。" actions={<button className="btn" onClick={() => window.print()}>导出/打印</button>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="★ 指标" value="12" unit="项" note="一项不满足即无效" /><StatCard label="▲ 指标" value="19" unit="项" note="负偏离按采购文件规则处理" /><StatCard label="一般技术指标" value="9" unit="项" /><StatCard label="功能条款" value="14" unit="项" note="逐项核验" accent /></div>
    <div className="grid grid-2">
      {d.groups.map((g: any) => <Card key={g.tier} title={`${g.tier === 'star' ? '★' : g.tier === 'triangle' ? '▲' : g.tier === 'normal' ? '一般' : '功能'}条款（${g.count}）`} meta="条款与响应状态待核对">
        <div style={{ maxHeight: 360, overflowY: 'auto' }}><DataTable rows={g.items} rowKey={(r: any) => r.id} columns={[{ key: 'title', title: '指标' }, { key: 'clause', title: '条款' }, { key: 'response', title: '响应' }, { key: 'status', title: '状态', render: (r: any) => <span className="tag orange">{businessValueLabel(r.status)}</span> }]} /></div>
      </Card>)}
    </div>
    <div style={{ marginTop: 12 }}><InfoNote tone="warn">本页不编造条款原文或评分结论；现场核验记录在交付文档中维护。</InfoNote></div>
  </div>;
}

export function ScoreSheetPage() {
  return <div>
    <PageHeader eyebrow="平台设置 · 现场核验" title="现场核验记录" sub="现场核验材料在交付文档中维护，业务页面不展示内部计数。" />
    <Card title="记录位置"><InfoNote>现场核验由评审人员按交付文档中的检查表执行；本页不提供评分表或内部计数，避免把内部指标当作业务功能。</InfoNote><div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to="/settings">返回平台设置</Link><Link className="btn" to="/admin/compliance">查看合规材料</Link></div></Card>
  </div>;
}

export function AiReviewPage() {
  const q = useQuery({ queryKey: ['ai-generations'], queryFn: () => api.admin.aiGenerations() });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="平台设置 · AI 内容审核" title="AI 内容审核" sub="AI 内容固定带“AI 生成”标识；待审核或已驳回不得发布为正式成果。" actions={<span className="tag blue">通过率 {Math.round((q.data?.rate ?? 1) * 100)}%</span>} />
    <Card title="内容清单" meta="审核记录只追加，不覆盖历史">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'title', title: '标题' }, { key: 'module', title: '模块' },
        { key: 'source', title: '生成方式', render: (r: any) => <span className="tag blue">{r.source === 'cached' ? '知识库检索' : '实时生成'}</span> },
        { key: 'reviewStatus', title: '审核状态', render: (r: any) => <span className={cx('tag', r.reviewStatus === 'approved' ? 'green' : r.reviewStatus === 'rejected' ? 'red' : 'orange')}>{r.reviewStatus === 'approved' ? '已通过' : r.reviewStatus === 'rejected' ? '已驳回' : '待审核'}</span> },
        { key: 'reviewer', title: '审核人', render: (r: any) => r.reviewer ?? '—' },
        { key: 'actions', title: '操作', render: (r: any) => <div className="row" style={{ gap: 4 }}><button className="link-btn" disabled={busy} onClick={() => run(() => api.admin.reviewAi(r.id, { reviewStatus: 'approved', note: '审核通过' }), '已审核通过').then(() => q.refetch())}>通过</button><button className="link-btn danger" disabled={busy} onClick={() => run(() => api.admin.reviewAi(r.id, { reviewStatus: 'rejected', note: '需修订' }), '已驳回').then(() => q.refetch())}>驳回</button></div> }
      ]} />
      <div className="caption" style={{ marginTop: 8 }}>未审核内容不得导出为正式成果。</div>
    </Card>
  </div>;
}

export function IntegrationPage() {
  const q = useQuery({ queryKey: ['integration'], queryFn: () => api.admin.integration() });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="平台设置 · 统一认证与教务" title="统一认证与教务同步" sub="统一身份认证与教务接口尚未联调，当前使用本地账号与本地数据。" />
    <div className="grid grid-2">
      <Card title="统一身份认证" meta="本地账号"><div className="rp-stat"><span>模式</span><b>本地账号</b></div><div className="rp-stat"><span>状态</span><b>{businessValueLabel(q.data?.sso?.status)}</b></div><div className="rp-stat"><span>可登录账号</span><b>{q.data?.sso?.mappedUsers}</b></div><div className="notice" style={{ marginTop: 8 }}>{q.data?.sso?.note}</div></Card>
      <Card title="教务数据同步" meta="等待学校开放接口"><div className="rp-stat"><span>状态</span><b>{businessValueLabel(q.data?.academic?.status)}</b></div><div className="rp-stat"><span>最近成功</span><b>{q.data?.academic?.lastAt ? fmtDate(q.data.academic.lastAt) : '—'}</b></div><div className="rp-stat"><span>同步冲突</span><b>{q.data?.academic?.conflicts}</b></div><button className="btn btn-primary" style={{ marginTop: 8 }} disabled={busy} onClick={() => run(() => api.admin.syncAcademic(), '本地数据同步完成（未连接教务系统）').then(() => q.refetch())}>执行本地同步</button><div className="caption" style={{ marginTop: 6 }}>{q.data?.academic?.note}</div></Card>
    </div>
    <div style={{ marginTop: 12 }}><InfoNote tone="warn">统一认证与教务接口的真实联调尚未完成，合规材料中保持待提供。</InfoNote></div>
  </div>;
}

export function AssetSpecPage() {
  const q = useQuery({ queryKey: ['asset-specs'], queryFn: () => api.admin.assetSpecs() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="平台设置 · 素材规格" title="视频与字幕素材规格" sub="规格以内容方提供的素材与检测结果为准；未提供时保持待检测。" />
    <div className="grid grid-3" style={{ marginBottom: 12 }}><StatCard label="素材" value={q.data?.summary?.total ?? 3} /><StatCard label="检测通过" value={q.data?.summary?.valid ?? 0} /><StatCard label="待检测" value={q.data?.summary?.invalid ?? 3} accent /></div>
    <Card title="规格清单" meta="目标规格 1920×1080 / 25 帧每秒 / H.264 / AAC；字幕每行不超过 14 字">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.assetId} columns={[
        { key: 'assetId', title: '素材', render: (r: any) => <span className="mono">{r.assetId}</span> }, { key: 'name', title: '名称' },
        { key: 'duration', title: '时长', kind: 'number', render: (r: any) => `${r.declared.durationSec}s` },
        { key: 'resolution', title: '分辨率', render: (r: any) => `${r.declared.width}×${r.declared.height}` },
        { key: 'fps', title: '帧率', kind: 'number', render: (r: any) => r.declared.fps },
        { key: 'measured', title: '实测', render: (r: any) => r.measured ? '已读取' : '—' },
        { key: 'badge', title: '状态', render: (r: any) => <span className={cx('tag', r.specValid ? 'green' : 'orange')}>{r.specValid ? '检测通过' : '待检测'}</span> },
        { key: 'verifyStatus', title: '检测说明', render: (r: any) => r.specValidReason }
      ]} />
      <div className="notice warn" style={{ marginTop: 10 }}>未收到素材与检测结果时不显示“已达标”。</div>
    </Card>
  </div>;
}

export function DemoSettingsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['demo-settings'], queryFn: () => api.admin.settings() });
  const { run, busy } = useAsyncAction();
  const [s, setS] = useState<any>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const user = useSession((x) => x.user); const setUser = useSession((x) => x.setUser);
  useEffect(() => { if (q.data) setS(q.data.settings); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !s) return <StateView kind="error" />;
  const c = q.data?.counts ?? {};
  async function doReset() {
    const r = await run(() => api.admin.reset(), '数据已重置');
    if (r) { setResetOpen(false); await q.refetch(); }
  }
  return <div>
    <PageHeader eyebrow="平台设置" title="平台设置" sub="课程数据、AI 与考勤模式、数据重置；重置仅教师可见。" />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="能力模式">
          <div className="grid grid-2">
            <Field label="AI 内容"><select className="select" value={AI_MODE_LABEL[s.aiMode] ?? '知识库检索'} onChange={(e) => setS({ ...s, aiMode: keyOfLabel(AI_MODE_LABEL, e.target.value, 'cached') })}>{Object.keys(AI_MODE_LABEL).map((key) => <option key={key} value={AI_MODE_LABEL[key]}>{AI_MODE_LABEL[key]}</option>)}</select></Field>
            <Field label="考勤比对"><select className="select" value={RECOGNITION_MODE_LABEL[s.recognition] ?? '算法比对'} onChange={(e) => setS({ ...s, recognition: keyOfLabel(RECOGNITION_MODE_LABEL, e.target.value, 'algorithm') })}>{Object.keys(RECOGNITION_MODE_LABEL).map((key) => <option key={key} value={RECOGNITION_MODE_LABEL[key]}>{RECOGNITION_MODE_LABEL[key]}</option>)}</select></Field>
            <Field label="画面采集"><select className="select" value={CAPTURE_MODE_LABEL[s.capture] ?? '摄像头抓拍'} onChange={(e) => setS({ ...s, capture: keyOfLabel(CAPTURE_MODE_LABEL, e.target.value, 'camera') })}>{Object.keys(CAPTURE_MODE_LABEL).map((key) => <option key={key} value={CAPTURE_MODE_LABEL[key]}>{CAPTURE_MODE_LABEL[key]}</option>)}</select></Field>
            <Field label="学术检索"><select className="select" value={ACADEMIC_SEARCH_LABEL[s.academicSearch] ?? '本地索引'} onChange={(e) => setS({ ...s, academicSearch: keyOfLabel(ACADEMIC_SEARCH_LABEL, e.target.value, 'local') })}>{Object.keys(ACADEMIC_SEARCH_LABEL).map((key) => <option key={key} value={ACADEMIC_SEARCH_LABEL[key]}>{ACADEMIC_SEARCH_LABEL[key]}</option>)}</select></Field>
            <Field label="统一认证"><select className="select" value={SSO_MODE_LABEL[s.sso] ?? '本地账号'} onChange={(e) => setS({ ...s, sso: keyOfLabel(SSO_MODE_LABEL, e.target.value, 'local') })}>{Object.keys(SSO_MODE_LABEL).map((key) => <option key={key} value={SSO_MODE_LABEL[key]}>{SSO_MODE_LABEL[key]}</option>)}</select></Field>
            <div className="field"><span className="field-label">开关</span><div className="stack" style={{ gap: 4 }}><Toggle checked={!!s.maintenance} onChange={(v) => setS({ ...s, maintenance: v })} label="维护入口" /><Toggle checked={!!s.audit} onChange={(v) => setS({ ...s, audit: v })} label="操作审计" /></div></div>
          </div>
          <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">设置保存在本地，不改变外部服务配置。</span><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.admin.saveSettings(s), '已保存')}>保存设置</button></div>
        </Card>
        <Card title="数据重置" meta="仅教师可见" className="danger-zone">
          <div className="between"><div><b>重置课程数据</b><div className="caption">恢复学习、考试、考勤和通知的初始状态，保留课程结构及已上传素材。</div></div><button className="btn btn-danger" onClick={() => setResetOpen(true)}>一键重置</button></div>
        </Card>
      </div>
      <div className="stack">
        <Card title="管理入口"><div className="stack">
          <Link className="btn" to="/admin/compliance">合规材料</Link>
          <Link className="btn" to="/admin/ai-review">生成内容审核</Link>
          <Link className="btn" to="/admin/integration">统一认证与教务同步</Link>
          <Link className="btn" to="/admin/asset-spec">素材检测</Link>
        </div></Card>
        <Card title="数据概况"><div className="rp-stat"><span>知识点 / 节点 / 关系</span><b>{c.kps} / {c.nodes} / {c.edges}</b></div><div className="rp-stat"><span>任务点 / 门禁点</span><b>{c.taskPoints} / {c.gatePoints}</b></div><div className="rp-stat"><span>题库 / 学生 / 预警</span><b>{c.questions} / {c.students} / {c.warnings}</b></div><div className="rp-stat"><span>知识切片 / 公共库</span><b>{c.chunks} / {c.public}</b></div><div className="rp-stat"><span>展板 / 路径展板</span><b>{c.boards} / {c.pathBoards}</b></div></Card>
        <Card title="本地维护"><div className="rp-stat"><span>当前角色</span><b>{user?.role === 'maintenance' ? '维护人员' : '教师'}</b></div>{user?.role === 'maintenance' ? <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={async () => { const updated = await run(() => api.auth.maintenance(false)); if (updated) setUser(updated); }}>退出维护模式</button> : <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={async () => { const updated = await run(() => api.auth.maintenance(true)); if (updated) setUser(updated); }}>进入维护模式</button>}<div className="caption" style={{ marginTop: 6 }}>维护模式用于登记合规材料，不改变真实权限边界。</div></Card>
        <Card title="导出数据"><button className="btn" style={{ width: '100%' }} onClick={async () => { const r = await api.admin.exportStore(); const a = document.createElement('a'); a.href = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(r, null, 2))}`; a.download = r.fileName ?? 'educourse-data.json'; a.click(); }}>导出课程数据</button><div className="caption" style={{ marginTop: 6 }}>导出不含密码与访问令牌。</div></Card>
      </div>
    </div>
    <ConfirmDialog open={resetOpen} title="确认重置课程数据" danger confirmText="确认重置" impact={<div>将恢复初始学习记录、成绩、考勤、考试、查重报告和通知。已配置课程结构、知识库、课件、视频和三维素材保留。</div>} onCancel={() => setResetOpen(false)} onConfirm={doReset} busy={busy} />
  </div>;
}

export function DemoResetPage() { return <Navigate to="/settings#reset" replace />; }
