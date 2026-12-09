import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { CAPABILITY, SCORE_SHEET, NIS_ITEMS } from '@/data/capability';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, DataTable, StatCard, StatusTag, Toggle, Field, Modal, SpecBadge, cx, Progress } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';

export function CompliancePage() {
  const q = useQuery({ queryKey: ['compliance'], queryFn: () => api.admin.compliance() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="后台 · 合规证据包（条件项）" title="CMP-01～06 合规证据" sub="默认 pending；未取得真实证书/测评/联调时不得显示“已通过”；provided 必须绑定真实存在且校验通过的文件。" actions={<><DemoBadge type="待提供/待测评" /><button className="btn" onClick={() => window.print()}>导出/打印</button></>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="证据项" value={q.data?.items?.length ?? 6} /><StatCard label="provided" value={q.data?.provided ?? 0} /><StatCard label="pending" value={q.data?.pending ?? 6} /><StatCard label="完成度" value={`${Math.round((q.data?.completeness ?? 0) * 100)}%`} note="不含 not_applicable" /></div>
    <Card title="证据清单" meta="状态只能 provided / pending / not_applicable；本轮未执行 TLS 扫描、等保测评、SSO/教务联调">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.code} columns={[
        { key: 'code', title: '编号', render: (r: any) => <span className="mono">{r.code}</span> }, { key: 'title', title: '合规项' },
        { key: 'status', title: '状态', render: (r: any) => <span className={cx('tag', r.status === 'provided' ? 'green' : r.status === 'not_applicable' ? 'gray' : 'orange')}>{r.status === 'provided' ? '已提供' : r.status === 'not_applicable' ? '不适用' : '待提供'}</span> },
        { key: 'evidencePath', title: '证据路径', render: (r: any) => r.evidencePath ? <span className="mono">{r.evidencePath}</span> : <span className="caption">null</span> },
        { key: 'owner', title: '负责人' }, { key: 'note', title: '说明' }, { key: 'updatedAt', title: '更新', render: (r: any) => fmtDate(r.updatedAt) }
      ]} />
      <div className="notice warn" style={{ marginTop: 10 }}>合规页为只读演示；登记 provided 需维护模式与真实证据。禁止用占位路径（如 compliance/tls-scan.txt）冒充已提供。</div>
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>AI 内容审核、SSO/教务状态可分别在“AI 生成与审核”“统一认证/教务同步”查看；未取得证据不写“已通过”。</InfoNote></div>
  </div>;
}

export function TenderResponsePage() {
  const q = useQuery({ queryKey: ['tender'], queryFn: () => api.admin.tender() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="后台 · 招标响应（条件项）" title="招标响应表" sub="★12 / ▲19 / 一般技术指标 9 分 / ●现场演示 14 项 16 分（3+6+7）；条款/分值清单未取得，统一“待核对”。" actions={<><DemoBadge type="条款待核对" /><button className="btn" onClick={() => window.print()}>导出/打印</button></>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="★ 指标" value="12" unit="项" note="一项不满足即无效" /><StatCard label="▲ 指标" value="19" unit="项" note="负偏离每项扣 1 分" /><StatCard label="一般技术指标" value="9" unit="分" /><StatCard label="● 现场演示" value="14" unit="项 / 16 分" note="3+6+7" accent /></div>
    <div className="grid grid-2">
      {d.groups.map((g: any) => <Card key={g.tier} title={`${g.tier === 'star' ? '★' : g.tier === 'triangle' ? '▲' : g.tier === 'normal' ? '一般' : '●'} 指标（${g.count}）`} meta={g.tier === 'star' ? '一项不满足即无效' : g.tier === 'triangle' ? '每项负偏离扣 1 分' : g.tier === 'normal' ? '一般技术指标 9 分' : '现场演示 14 项 16 分'}>
        <div style={{ maxHeight: 360, overflowY: 'auto' }}><DataTable rows={g.items} rowKey={(r: any) => r.id} columns={[{ key: 'title', title: '指标' }, { key: 'clause', title: '条款' }, { key: 'response', title: '响应' }, { key: 'status', title: '状态', render: (r: any) => <span className="tag orange">{r.status}</span> }]} /></div>
      </Card>)}
    </div>
    <div style={{ marginTop: 12 }}><Card title="未纳入演示范围（NIS-01～08）" meta="不建入口、不建种子、不写计数；不得用现有模块冒充"><div className="stack" style={{ gap: 4 }}>{NIS_ITEMS.map((x) => <div key={x} className="caption">· {x}</div>)}</div></Card></div>
    <div style={{ marginTop: 12 }}><InfoNote tone="warn">Q-13/Q-17/Q-19 待确认；本页不编造 12/19 项条款，也不生成“满足/负偏离”结论。现场演示评分表见 /admin/score-sheet。</InfoNote></div>
  </div>;
}

export function ScoreSheetPage() {
  const q = useQuery({ queryKey: ['score-sheet'], queryFn: () => api.admin.scoreSheet() });
  const { run, busy } = useAsyncAction();
  const [scores, setScores] = useState<Record<string, boolean>>({}); const [reviewer, setReviewer] = useState(''); const [device, setDevice] = useState(false);
  useEffect(() => { if (q.data?.saved) { setScores(q.data.saved.scores ?? {}); setReviewer(q.data.saved.reviewer ?? ''); setDevice(!!q.data.saved.deviceChecked); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const total = SCORE_SHEET.flatMap((g) => g.items.map((i) => ({ group: g.group, item: i })));
  return <div>
    <PageHeader eyebrow="后台 · 现场演示评分表（人工）" title="● 14 项现场演示评分表" sub="模块完整 3 + 功能完整 6 + 操作与运行 7 = 16 分；14 项逐项（3+6+5），7 分含数据贯通与现场稳定性；≤25:00。" actions={<><DemoBadge type="现场人工填写" /><button className="btn" onClick={() => window.print()}>打印评分表</button></>} />
    <div className="grid grid-3" style={{ marginBottom: 12 }}><StatCard label="模块完整" value="3" unit="分" note={SCORE_SHEET[0].items.join(' / ')} /><StatCard label="功能完整" value="6" unit="分" note={SCORE_SHEET[1].items.length + ' 项'} /><StatCard label="操作与运行" value="7" unit="分" note={`${SCORE_SHEET[2].items.length} 项 + 数据贯通/现场稳定性`} /></div>
    <Card title="评分明细" meta="14 项；不合并计分；现场操作，不接受录屏/远程">
      <DataTable rows={total} rowKey={(r: any) => r.item} columns={[
        { key: 'group', title: '分组' }, { key: 'item', title: '演示项' },
        { key: 'score', title: '勾选', render: (r: any) => <input type="checkbox" aria-label={`${r.item} 通过`} checked={!!scores[r.item]} onChange={(e) => setScores((s) => ({ ...s, [r.item]: e.target.checked }))} /> },
        { key: 'note', title: '备注', render: () => <span className="caption">—</span> }
      ]} />
      <div className="grid grid-2" style={{ marginTop: 10 }}><Field label="评分人"><input className="input" value={reviewer} onChange={(e) => setReviewer(e.target.value)} /></Field><div className="field"><span className="field-label">设备检查</span><label className="check"><input type="checkbox" checked={device} onChange={(e) => setDevice(e.target.checked)} />本机真实操作、备用浏览器/离线包已就绪</label></div></div>
      <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}><span className="caption">已勾选 {Object.values(scores).filter(Boolean).length}/14；≤25:00；评分为本地记录，不代表采购人验收结论。</span><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.admin.signScoreSheet({ scores, reviewer, deviceChecked: device }), '评分表已保存（本地）')}>保存评分记录</button></div>
    </Card>
    <div style={{ marginTop: 12 }}><Card title="设备检查清单" meta="D-014：真实产品现场操作、设备自带"><div className="grid grid-3">{q.data?.devices?.map((d: string) => <div key={d} className="row"><span className="tag green">✓</span>{d}</div>)}</div><div className="caption" style={{ marginTop: 8 }}>不提供远程桌面/录屏/静态截图替代；随机重复操作结果应一致。</div></Card></div>
  </div>;
}

export function AiReviewPage() {
  const q = useQuery({ queryKey: ['ai-generations'], queryFn: () => api.admin.aiGenerations() });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="后台 · AI 生成与审核" title="AI 内容审核" sub="AI 内容固定带“AI 生成”标识与来源；待审核/已驳回不得发布/计分；审核记录只追加不可改。" actions={<><DemoBadge type="AI 缓存结果" /><span className="tag blue">通过率 {Math.round((q.data?.rate ?? 1) * 100)}%</span></>} />
    <Card title="AI 内容清单" meta="3 条：1 通过 / 1 待审核 / 1 驳回">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: 'ID', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'title', title: '标题' }, { key: 'module', title: '模块' },
        { key: 'source', title: '来源', render: (r: any) => <span className="tag blue">{r.source === 'cached' ? '缓存结果' : '实时'}</span> },
        { key: 'reviewStatus', title: '审核状态', render: (r: any) => <span className={cx('tag', r.reviewStatus === 'approved' ? 'green' : r.reviewStatus === 'rejected' ? 'red' : 'orange')}>{r.reviewStatus === 'approved' ? '已通过' : r.reviewStatus === 'rejected' ? '已驳回' : '待审核'}</span> },
        { key: 'reviewer', title: '审核人', render: (r: any) => r.reviewer ?? '—' },
        { key: 'actions', title: '操作', render: (r: any) => <div className="row" style={{ gap: 4 }}><button className="link-btn" disabled={busy} onClick={() => run(() => api.admin.reviewAi(r.id, { reviewStatus: 'approved', note: '审核通过（演示）' }), '已审核通过').then(() => q.refetch())}>通过</button><button className="link-btn danger" disabled={busy} onClick={() => run(() => api.admin.reviewAi(r.id, { reviewStatus: 'rejected', note: '需修订（演示）' }), '已驳回').then(() => q.refetch())}>驳回</button></div> }
      ]} />
      <div className="caption" style={{ marginTop: 8 }}>未审核内容发布/计分返回 403 AI_REVIEW_REQUIRED；导出件同样带标识。</div>
    </Card>
  </div>;
}

export function IntegrationPage() {
  const q = useQuery({ queryKey: ['integration'], queryFn: () => api.admin.integration() });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="后台 · 统一认证/教务同步" title="SSO 与教务同步状态" sub="SSO 为 Mock；教务同步为 Mock；未执行真实联调，不伪造联调记录。" actions={<DemoBadge type="Mock 状态" />} />
    <div className="grid grid-2">
      <Card title="统一身份认证（SSO）" meta="VITE_SSO_MODE=mock"><div className="rp-stat"><span>模式</span><b>{q.data?.sso?.mode}</b></div><div className="rp-stat"><span>状态</span><b>{q.data?.sso?.status}</b></div><div className="rp-stat"><span>映射用户</span><b>{q.data?.sso?.mappedUsers}</b></div><div className="notice warn" style={{ marginTop: 8 }}>{q.data?.sso?.note}</div><div className="caption" style={{ marginTop: 6 }}>SSO 不可用时改用本地账号并记录降级。</div></Card>
      <Card title="教务同步" meta="幂等；失败保留上次成功；差异清单"><div className="rp-stat"><span>状态</span><b>{q.data?.academic?.status}</b></div><div className="rp-stat"><span>最近成功</span><b>{q.data?.academic?.lastAt ? fmtDate(q.data.academic.lastAt) : '—'}</b></div><div className="rp-stat"><span>Job</span><b className="mono">{q.data?.academic?.jobId}</b></div><div className="rp-stat"><span>冲突</span><b>{q.data?.academic?.conflicts}</b></div><button className="btn btn-primary" style={{ marginTop: 8 }} disabled={busy} onClick={() => run(() => api.admin.syncAcademic(), '演示同步完成（未连接真实教务）').then(() => q.refetch())}>触发教务同步（演示）</button><div className="caption" style={{ marginTop: 6 }}>{q.data?.academic?.note}</div></Card>
    </div>
    <div style={{ marginTop: 12 }}><InfoNote tone="warn">SSO/教务为 Mock，不构成真实联调证据；CMP-04/CMP-06 仍为 pending，见合规证据页。</InfoNote></div>
  </div>;
}

export function AssetSpecPage() {
  const q = useQuery({ queryKey: ['asset-specs'], queryFn: () => api.admin.assetSpecs() });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="后台 · 资产规格（条件项）" title="视频/字幕/微课资产规格" sub="target / measured 分列；specValid 默认 false；未执行 ffprobe 与字幕扫描时显示“未校验”。" actions={<DemoBadge type="未校验" />} />
    <div className="grid grid-3" style={{ marginBottom: 12 }}><StatCard label="资产" value={q.data?.summary?.total ?? 3} /><StatCard label="已校验" value={q.data?.summary?.valid ?? 0} /><StatCard label="未校验" value={q.data?.summary?.invalid ?? 3} accent /></div>
    <Card title="规格清单" meta="声明值 1920×1080 / 25fps / H.264 / AAC；字幕 ≤14 字/行">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.assetId} columns={[
        { key: 'assetId', title: '资产', render: (r: any) => <span className="mono">{r.assetId}</span> }, { key: 'name', title: '名称' },
        { key: 'duration', title: '时长', align: 'right', render: (r: any) => `${r.declared.durationSec}s` },
        { key: 'resolution', title: '分辨率', render: (r: any) => `${r.declared.width}×${r.declared.height}` },
        { key: 'fps', title: '帧率', align: 'right', render: (r: any) => r.declared.fps },
        { key: 'measured', title: '实测', render: (r: any) => r.measured ? '有' : 'null' },
        { key: 'badge', title: '徽标', render: (r: any) => <SpecBadge specValid={r.specValid} durationSec={r.declared.durationSec} microcourse={r.declared.isMicrocourse} reason={r.specValidReason} /> },
        { key: 'verifyStatus', title: '校验状态' }
      ]} />
      <div className="notice warn" style={{ marginTop: 10 }}>未执行 ffprobe/字幕扫描；specValid 只能由真实 verify:spec 结果写入。页面声明值不等于实测达标。</div>
    </Card>
  </div>;
}

export function DemoSettingsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['demo-settings'], queryFn: () => api.admin.settings() });
  const { run, busy } = useAsyncAction();
  const [s, setS] = useState<any>(null); const nav = useNavigate(); const logout = useSession((x) => x.logout); const user = useSession((x) => x.user); const setUser = useSession((x) => x.setUser);
  useEffect(() => { if (q.data) setS(q.data.settings); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !s) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="隐藏后台 · 演示设置" title="演示设置" sub="仅本地演示开关；不改变真实服务配置；维护入口不在左导航。" actions={<><DemoBadge type="本地设置" /><Link className="btn" to={`/c/${cid}/admin/demo-reset`}>演示重置</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <Card title="能力模式">
        <div className="grid grid-2">
          <Field label="AI 模式"><select className="select" value={s.aiMode} onChange={(e) => setS({ ...s, aiMode: e.target.value })}><option value="cached">cached（缓存结果）</option><option value="hybrid">hybrid（8s 回退）</option><option value="live">live（需真实服务）</option></select></Field>
          <Field label="识别模式"><select className="select" value={s.recognition} onChange={(e) => setS({ ...s, recognition: e.target.value })}><option value="simulated">simulated（模拟）</option><option value="live">live（需真实算法）</option></select></Field>
          <Field label="抓拍来源"><select className="select" value={s.capture} onChange={(e) => setS({ ...s, capture: e.target.value })}><option value="preset">preset（预置）</option><option value="camera_preview">camera_preview（仅本地预览）</option></select></Field>
          <Field label="学术检索"><select className="select" value={s.academicSearch} onChange={(e) => setS({ ...s, academicSearch: e.target.value })}><option value="local">local（本地索引）</option><option value="remote">remote（外部服务）</option></select></Field>
          <Field label="SSO"><select className="select" value={s.sso} onChange={(e) => setS({ ...s, sso: e.target.value })}><option value="mock">mock</option><option value="disabled">disabled</option><option value="oidc">oidc（需 IdP）</option></select></Field>
          <div className="field"><span className="field-label">开关</span><div className="stack" style={{ gap: 4 }}><Toggle checked={!!s.maintenance} onChange={(v) => setS({ ...s, maintenance: v })} label="本地维护入口" /><Toggle checked={!!s.audit} onChange={(v) => setS({ ...s, audit: v })} label="本地脱敏审计" /></div></div>
        </div>
        <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">设置仅存本地 Mock；不写仓库密钥。</span><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.admin.saveSettings(s), '演示设置已保存')}>保存设置</button></div>
      </Card>
      <div className="stack">
        <Card title="基线计数"><div className="rp-stat"><span>知识点 / 节点 / 边</span><b>64 / 82 / 93</b></div><div className="rp-stat"><span>任务点 / 门禁点</span><b>27 / 12</b></div><div className="rp-stat"><span>题库 / 学生 / 预警</span><b>200 / 40 / 2</b></div><div className="rp-stat"><span>公共库 / 模型 / 素材</span><b>520 / 120 / 520</b></div><div className="rp-stat"><span>展板 / 路径</span><b>40 / 4</b></div><div className="caption">重置后应回到以上基线。</div></Card>
        <Card title="危险操作"><button className="btn btn-danger" style={{ width: '100%' }} onClick={() => { if (confirm('重置将清空本轮学习记录、抓拍、规则改动、试卷/答卷/查重结果，并要求重新登录。确认？')) { api.admin.reset().then(() => { logout(); window.location.hash = '#/login'; window.location.reload(); }); } }}>一键重置演示数据</button><div className="caption" style={{ marginTop: 6 }}>入口不在左导航；重置前可导出 demo-store.json。</div></Card>
        <Card title="本地维护模式"><div className="rp-stat"><span>当前角色</span><b>{user?.role === 'maintenance' ? '本地维护' : '教师'}</b></div>{user?.role === 'maintenance' ? <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => { if (user) setUser({ ...user, role: 'teacher' }); }}>退出本地维护（回教师）</button> : <button className="btn btn-primary" style={{ width: '100%', marginTop: 8 }} onClick={() => { if (user) setUser({ ...user, role: 'maintenance' }); }}>进入本地维护模式</button>}<div className="caption" style={{ marginTop: 6 }}>仅本地演示，不是真实令牌安全边界；进入后可登记合规证据/触发教务同步（仍需真实证据）。</div><InfoNote tone="warn">合规证据写入仍要求真实文件与 sha256 校验，演示不预置 provided。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

export function DemoResetPage() {
  const q = useQuery({ queryKey: ['demo-status'], queryFn: () => api.admin.demoStatus() });
  const { run, busy } = useAsyncAction();
  const [confirm, setConfirm] = useState(false); const nav = useNavigate(); const logout = useSession((s) => s.logout);
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="隐藏后台 · 演示重置" title="演示重置" sub="清除本轮 overrides 并回种子基线；失败恢复 backup；完成后要求重新登录。" actions={<DemoBadge type="隐藏入口 · 不在左导航" />} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <Card title="影响范围">
        <div className="stack" style={{ gap: 6 }}>{['本轮学习记录与进度', '抓拍记录与临时图', '上传/录音（本地对象 URL）', '通知与已读状态', '门禁/选学/分层规则改动', '生成的试卷、答卷批注、互评、查重报告', '演示设置与审计'].map((x) => <div key={x} className="row"><span className="tag orange">将清除</span>{x}</div>)}</div>
        <div className="notice" style={{ marginTop: 10 }}>保留：归档文档、合规证据模板、招标响应框架、演示账号。</div>
        <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">事务：先写 backup → 清 overrides → 重建种子 → 校验计数 → 清会话。</span><button className="btn btn-danger" onClick={() => setConfirm(true)}>重置演示数据</button></div>
      </Card>
      <div className="stack">
        <Card title="当前基线"><div className="rp-stat"><span>seedVersion</span><b>{d.seedVersion}</b></div><div className="rp-stat"><span>schemaVersion</span><b>{d.schemaVersion}</b></div><div className="rp-stat"><span>知识点</span><b>{d.counts?.kps}</b></div><div className="rp-stat"><span>节点 / 边</span><b>{d.counts?.nodes}/{d.counts?.edges}</b></div><div className="rp-stat"><span>任务点</span><b>{d.counts?.taskPoints}</b></div><div className="rp-stat"><span>题库 / 学生</span><b>{d.counts?.questions}/{d.counts?.students}</b></div></Card>
        <Card title="最近审计"><div className="stack" style={{ gap: 4 }}>{d.audit?.slice(0, 5).map((a: any) => <div key={a.id} className="caption">{fmtDate(a.at)} · {a.action} · {a.target}</div>)}{!d.audit?.length && <span className="caption">暂无审计事件。</span>}</div></Card>
      </div>
    </div>
    <Modal open={confirm} title="确认重置演示数据" onClose={() => setConfirm(false)} footer={<><button className="btn" onClick={() => setConfirm(false)}>取消</button><button className="btn btn-danger" disabled={busy} onClick={async () => { const r = await run(() => api.admin.reset(), '重置完成，请重新登录'); if (r) { logout(); window.location.hash = '#/login'; window.location.reload(); } }}>{busy ? '重置中…' : '确认重置'}</button></>}>
      <div className="notice danger">将清除本轮所有 overrides、审计与抓拍，回到 2026.12.1 种子基线；完成后必须重新登录。此操作不可撤销（可先导出备份）。</div>
    </Modal>
  </div>;
}
