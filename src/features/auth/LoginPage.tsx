import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { TRIAL_ACCOUNTS } from '@/app/navigation';
import { PRODUCT, roleLabel } from '@/data/labels';
import { Field, Modal } from '@/components/ui';
import { toMessage } from '@/api/errors';

const branches = [
  { title: '现场保护', points: ['警戒范围', '现场记录'] },
  { title: '现场勘验', points: ['物证提取', '勘验笔录'] },
  { title: '证据审查', points: ['证据关联', '保管链'] }
];

export function LoginPage() {
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const setUser = useSession((s) => s.setUser);
  const currentUser = useSession((s) => s.user);
  const captcha = useQuery({ queryKey: ['login-captcha'], queryFn: api.auth.captcha, enabled: !currentUser, retry: false });
  if (currentUser) return <Navigate to="/c/COURSE-CSI-001/overview" replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!account.trim() || !password || !answer.trim() || !captcha.data) {
      setError('请输入账号、密码和验证码');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const user = await api.auth.login(account.trim(), password, { id: captcha.data.id, answer });
      const requestedPath = params.get('redirect') ?? '';
      const redirect = /^\/(?:c\/|m\/|courses$|settings$|admin\/)/.test(requestedPath)
        ? requestedPath : '/c/COURSE-CSI-001/overview';
      setUser(user);
      nav(redirect, { replace: true });
    } catch (err) {
      setError(toMessage(err));
      setAnswer('');
      await captcha.refetch();
    } finally { setBusy(false); }
  }

  return <div className="login-page">
    <section className="login-brand-panel">
      <div className="login-brand-content">
        <h1 className="login-title">{PRODUCT.name} <span className="product-mark">{PRODUCT.mark}</span></h1>
        <p className="login-subtitle">{PRODUCT.subtitle}</p>
        <p className="login-desc">用知识图谱组织课程内容，连接课堂教学与学生学习任务。</p>
        <figure className="login-preview" aria-label="刑事侦查学课程知识图谱">
          <figcaption className="login-preview-top">刑事侦查学 <span>知识图谱</span></figcaption>
          <div className="login-chart">
            <div className="login-chart-root">刑事侦查学</div>
            <div className="login-chart-branches">{branches.map((branch) => <div key={branch.title} className="login-chart-branch">
              <strong>{branch.title}</strong>
              <div>{branch.points.map((point) => <span key={point}>{point}</span>)}</div>
            </div>)}</div>
          </div>
        </figure>
      </div>
    </section>
    <section className="login-form-wrap">
      <form className="login-form" onSubmit={submit} noValidate>
        <h2>账号登录</h2>
        {error && <div className="notice danger login-alert" role="alert">{error}</div>}
        <div className="stack">
          <Field label="账号"><input className="input" value={account} autoComplete="username" onChange={(e) => setAccount(e.target.value)} /></Field>
          <Field label="密码"><input className="input" type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} /></Field>
          <div className="login-captcha">
            <Field label="验证码"><input className="input" inputMode="numeric" value={answer} autoComplete="off" onChange={(e) => setAnswer(e.target.value)} /></Field>
            <button type="button" className="btn captcha-code" title="换一个验证码" disabled={captcha.isFetching} onClick={() => { setAnswer(''); void captcha.refetch(); }}>{captcha.isFetching ? '获取中…' : captcha.data?.prompt ?? '获取验证码'}</button>
          </div>
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy || captcha.isFetching}>{busy ? '登录中…' : '登录'}</button>
          <button className="link-btn login-help" type="button" onClick={() => setHelpOpen(true)}>忘记密码</button>
        </div>
        <details className="login-accounts">
          <summary>体验账号</summary>
          <table className="data"><thead><tr><th>账号</th><th>角色</th><th>密码</th></tr></thead><tbody>
            {TRIAL_ACCOUNTS.map((item) => <tr key={item.account}><td>{item.account}</td><td>{roleLabel(item.role)}</td><td>edu2026</td></tr>)}
          </tbody></table>
        </details>
      </form>
    </section>
    <footer className="login-footer">{PRODUCT.name} {PRODUCT.version}</footer>
    <Modal open={helpOpen} title="找回密码" onClose={() => setHelpOpen(false)} footer={<button className="btn" onClick={() => setHelpOpen(false)}>关闭</button>}>
      请联系课程管理员重置账号密码。体验账号的密码可在登录表单下方查看。
    </Modal>
  </div>;
}
