import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { DEMO_ACCOUNTS, BRAND } from '@/app/navigation';
import { CAPABILITY } from '@/data/capability';
import { Field, InfoNote } from '@/components/ui';
import { toMessage } from '@/api/errors';

export function LoginPage() {
  const [account, setAccount] = useState('T-01');
  const [password, setPassword] = useState('demo123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const setUser = useSession((s) => s.setUser);
  const currentUser = useSession((s) => s.user);
  const rawRedirect = params.get('redirect') || '/courses';
  const redirect = rawRedirect.startsWith('/login') ? '/courses' : rawRedirect;
  useEffect(() => { document.title = '登录 · EduCourse 智课平台'; }, []);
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
          <div className="login-logo"><div className="brand-mark">EC</div><div><div style={{ fontWeight: 650, fontSize: 18 }}>{BRAND}</div><div style={{ color: '#9DB6D2', fontSize: 11, letterSpacing: '.08em' }}>云南警官学院 · 智慧课程建设项目</div></div></div>
          <h1 className="login-title">以证据为核心，<br />贯通课程建设与侦查实战教学</h1>
          <p className="login-desc">面向现场演示的 EduCourse 智课平台：知识图谱、岗位能力图谱、虚拟展厅、内容资源、课堂考勤、AI 实践、组卷阅卷、学情分析与 AI 科研助手，一条主课《刑事侦查学》走通全流程。</p>
          <div className="login-features">
            <div className="login-feature"><b>{CAPABILITY.demo} 项现场演示</b><span>建课 → 内容 → 教学 → 考核 → 分析 → 科研</span></div>
            <div className="login-feature"><b>1 教师 + 2 学生</b><span>T-01 / STU-01 / STU-02 演示账号</span></div>
            <div className="login-feature"><b>25 分钟主线</b><span>学情看板为非演示能力，可整段跳过</span></div>
          </div>
        </div>
        <div className="login-foot">演示系统 · 数据均为虚构或自制 · 非生产环境 · 不采集真实人脸/个人信息</div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit} noValidate>
          <div className="eyebrow" style={{ color: 'var(--color-primary)', fontSize: 11, fontWeight: 650, letterSpacing: '.09em' }}>SIGN IN</div>
          <h2 style={{ marginTop: 4 }}>登录 {BRAND}</h2>
          <p className="sub">使用下方演示账号登录；同一标签页切换账号需退出后重登。</p>
          {error && <div className="notice danger login-alert" role="alert">{error}</div>}
          <div className="stack" style={{ gap: 12 }}>
            <Field label="账号"><input className="input" value={account} autoComplete="username" onChange={(e) => setAccount(e.target.value)} aria-invalid={!!error} /></Field>
            <Field label="密码" hint="演示占位密码：demo123（Mock 校验，仅演示）"><input className="input" type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} /></Field>
            <button className="btn btn-primary btn-lg" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? '登录中…' : '登录'}</button>
          </div>
          <div className="demo-accounts">
            <div className="between" style={{ marginBottom: 4 }}><b style={{ fontSize: 12 }}>演示账号</b><span className="caption">点击填入</span></div>
            {DEMO_ACCOUNTS.map((a) => <div className="demo-account" key={a.account}><div><b>{a.account}</b> <span className="muted">· {a.role} · {a.name}</span><div className="caption">{a.note}</div></div><button type="button" onClick={() => { setAccount(a.account); setPassword('demo123'); setError(''); }}>填入</button></div>)}
          </div>
          <div style={{ marginTop: 14 }}><InfoNote>本页为纯前端 Mock 登录，不连接真实统一身份认证；页面与数据均为演示用途。项目主页：<a href="#/courses" onClick={(e) => { e.preventDefault(); if (!useSession.getState().user) setError('请先登录后再进入课程列表'); else nav('/courses'); }}>课程列表</a></InfoNote></div>
        </form>
      </section>
    </div>
  );
}
