import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { TRIAL_ACCOUNTS } from '@/app/navigation';
import { PRODUCT, roleLabel } from '@/data/labels';
import { Field } from '@/components/ui';
import { toMessage } from '@/api/errors';

export function LoginPage() {
  const [account, setAccount] = useState('T-01');
  const [password, setPassword] = useState('edu2026');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const setUser = useSession((s) => s.setUser);
  const currentUser = useSession((s) => s.user);
  const rawRedirect = params.get('redirect') || '/courses';
  const redirect = rawRedirect.startsWith('/login') ? '/courses' : rawRedirect;
  useEffect(() => { document.title = `登录 · ${PRODUCT.name}`; }, []);
  if (currentUser) return <Navigate to="/courses" replace />;

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!account.trim() || !password) { setError('请输入账号和密码'); return; }
    setBusy(true); setError('');
    try {
      const user = await api.auth.login(account.trim(), password);
      setUser(user);
      nav(redirect, { replace: true });
    } catch (err) {
      setError(toMessage(err));
    } finally { setBusy(false); }
  }

  return (
    <div className="login-page">
      <section className="login-brand-panel">
        <div>
          <div className="login-logo"><div className="brand-mark">EC</div><div><div style={{ fontWeight: 650, fontSize: 18 }}>{PRODUCT.name}</div><div style={{ color: '#9DB6D2', fontSize: 12, letterSpacing: '.08em' }}>{PRODUCT.subtitle}</div></div></div>
          <h1 className="login-title">以证据为核心，<br />贯通课程建设与侦查实战教学</h1>
          <p className="login-desc">面向侦查学专业核心课程《刑事侦查学》，覆盖知识图谱、课程门户与三维展厅、内容资源、课堂考勤、AI 实践、组卷阅卷、学习分析与科研助手。</p>
          <div className="login-features">
            <div className="login-feature"><b>课程建设</b><span>图谱 · 任务 · 分层 · 门户</span></div>
            <div className="login-feature"><b>教学运行</b><span>考勤 · 实践 · 知识库 · 课件</span></div>
            <div className="login-feature"><b>考核分析</b><span>组卷 · 查重 · 阅卷 · 学情</span></div>
          </div>
        </div>
        <div className="login-foot">课程数据为教学示例，不采集真实个人信息</div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit} noValidate>
          <div className="eyebrow" style={{ color: 'var(--color-primary)', fontSize: 12, fontWeight: 650, letterSpacing: '.09em' }}>账号登录</div>
          <h2 style={{ marginTop: 4 }}>登录 {PRODUCT.name}</h2>
          <p className="sub">使用下方试用账号登录；切换账号请先退出当前账号。</p>
          {error && <div className="notice danger login-alert" role="alert">{error}</div>}
          <div className="stack" style={{ gap: 12 }}>
            <Field label="账号"><input className="input" value={account} autoComplete="username" onChange={(e) => setAccount(e.target.value)} aria-invalid={!!error} /></Field>
            <Field label="初始密码" hint="初始密码：edu2026"><input className="input" type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} /></Field>
            <button className="btn btn-primary btn-lg" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? '登录中…' : '登录'}</button>
          </div>
          <div className="demo-accounts">
            <div className="between" style={{ marginBottom: 4 }}><b style={{ fontSize: 12 }}>试用账号</b><span className="caption">点击填入</span></div>
            {TRIAL_ACCOUNTS.map((a) => <div className="demo-account" key={a.account}><div><b>{a.account}</b> <span className="muted">· {roleLabel(a.role)} · {a.name}</span><div className="caption">{a.note}</div></div><button type="button" onClick={() => { setAccount(a.account); setPassword('edu2026'); setError(''); }}>填入</button></div>)}
          </div>
        </form>
      </section>
    </div>
  );
}
